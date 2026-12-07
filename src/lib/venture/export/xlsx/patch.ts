/**
 * Minimal, lossless .xlsx patcher. Only the parts we change are rewritten;
 * every other zip entry (drawings, images, comments, styles, VML) is copied
 * byte for byte, so logos and layout survive. ExcelJS-style rebuilds drop
 * drawings, which is why this works on the raw OOXML instead.
 */
import { strFromU8, strToU8, unzipSync, zipSync, type Zippable } from "fflate";

export type CellValue = string | number | null;

export interface CellWrite {
  sheet: string;
  cell: string;
  value: CellValue;
}

export class XlsxPatchError extends Error {}

const escapeXml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const unescapeXml = (s: string) => s.replace(/&quot;/g, "\"").replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
// XML 1.0 forbids most control characters; founder text is untrusted.
const stripInvalid = (s: string) => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, "");

function attrs(tag: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of tag.matchAll(/([\w:]+)="([^"]*)"/g)) out[m[1]] = unescapeXml(m[2]);
  return out;
}

export function colToNumber(col: string): number {
  return col.split("").reduce((n, ch) => n * 26 + (ch.charCodeAt(0) - 64), 0);
}

export function splitRef(ref: string): { col: string; row: number } {
  const m = /^([A-Z]{1,3})(\d+)$/.exec(ref);
  if (!m) throw new XlsxPatchError(`Bad cell reference: ${ref}`);
  return { col: m[1], row: Number(m[2]) };
}

export class Workbook {
  private files: Record<string, Uint8Array>;
  private sheetPaths = new Map<string, string>();
  private dirty = new Map<string, string>();

  constructor(bytes: Uint8Array) {
    this.files = unzipSync(bytes);
    const workbook = this.text("xl/workbook.xml");
    const rels = this.text("xl/_rels/workbook.xml.rels");
    const targets = new Map<string, string>();
    for (const m of rels.matchAll(/<Relationship\b[^>]*\/?>/g)) {
      const a = attrs(m[0]);
      targets.set(a.Id, a.Target);
    }
    for (const m of workbook.matchAll(/<sheet\b[^>]*\/>/g)) {
      const a = attrs(m[0]);
      const target = targets.get(a["r:id"]);
      if (!target) continue;
      const path = target.startsWith("/") ? target.slice(1) : `xl/${target}`;
      this.sheetPaths.set(a.name, path);
    }
  }

  sheetNames(): string[] {
    return [...this.sheetPaths.keys()];
  }

  has(path: string): boolean {
    return path in this.files;
  }

  paths(): string[] {
    return Object.keys(this.files);
  }

  bytesOf(path: string): Uint8Array | undefined {
    return this.files[path];
  }

  text(path: string): string {
    if (this.dirty.has(path)) return this.dirty.get(path)!;
    const bytes = this.files[path];
    if (!bytes) throw new XlsxPatchError(`Missing part: ${path}`);
    return strFromU8(bytes);
  }

  private setText(path: string, xml: string) {
    this.dirty.set(path, xml);
  }

  sheetPath(sheet: string): string {
    const path = this.sheetPaths.get(sheet);
    if (!path) throw new XlsxPatchError(`No sheet named "${sheet}" (names must match exactly, including spaces).`);
    return path;
  }

  sheetXml(sheet: string): string {
    return this.text(this.sheetPath(sheet));
  }

  /** Returns the raw `<c>` element for a cell, if present. */
  cellXml(sheet: string, ref: string): string | undefined {
    const xml = this.sheetXml(sheet);
    const m = new RegExp(`<c r="${ref}"(?:\\s[^>]*?)?(?:/>|>[\\s\\S]*?</c>)`).exec(xml);
    return m?.[0];
  }

  isFormula(sheet: string, ref: string): boolean {
    return /<f[\s>/]/.test(this.cellXml(sheet, ref) ?? "");
  }

  setCell(sheet: string, ref: string, value: CellValue) {
    const path = this.sheetPath(sheet);
    const xml = this.text(path);
    const { row } = splitRef(ref);
    const existing = new RegExp(`<c r="${ref}"((?:\\s[^>]*?)?)(?:/>|>([\\s\\S]*?)</c>)`).exec(xml);
    if (existing && /<f[\s>/]/.test(existing[2] ?? "")) {
      throw new XlsxPatchError(`${sheet}!${ref} holds a formula; inputs only.`);
    }
    const style = existing ? /\bs="(\d+)"/.exec(existing[1] ?? "")?.[1] : undefined;
    const cell = renderCell(ref, value, style);
    if (existing) {
      this.setText(path, xml.slice(0, existing.index) + cell + xml.slice(existing.index + existing[0].length));
      return;
    }
    this.setText(path, insertCell(xml, row, ref, cell));
  }

  apply(writes: CellWrite[]) {
    for (const w of writes) this.setCell(w.sheet, w.cell, w.value);
  }

  /** Ask Excel/LibreOffice to recompute every formula on open (cached values are stale). */
  forceFullCalcOnLoad() {
    const path = "xl/workbook.xml";
    let xml = this.text(path);
    if (/<calcPr\b/.test(xml)) {
      xml = xml.replace(/<calcPr\b([^>]*?)\/?>(?:<\/calcPr>)?/, (_m, rest: string) => {
        const cleaned = rest.replace(/\s*fullCalcOnLoad="[^"]*"/, "");
        return `<calcPr${cleaned} fullCalcOnLoad="1"/>`;
      });
    } else {
      xml = xml.replace(/(<\/definedNames>|<\/sheets>)(?![\s\S]*<\/definedNames>)/, `$1<calcPr fullCalcOnLoad="1"/>`);
    }
    this.setText(path, xml);
    this.dropCalcChain();
  }

  private dropCalcChain() {
    if (!this.has("xl/calcChain.xml")) return;
    delete this.files["xl/calcChain.xml"];
    this.setText("[Content_Types].xml", this.text("[Content_Types].xml").replace(/<Override[^>]*calcChain[^>]*\/>/g, ""));
    this.setText("xl/_rels/workbook.xml.rels", this.text("xl/_rels/workbook.xml.rels").replace(/<Relationship[^>]*calcChain[^>]*\/>/g, ""));
  }

  toBytes(): Uint8Array {
    const out: Zippable = {};
    for (const [path, bytes] of Object.entries(this.files)) {
      out[path] = this.dirty.has(path) ? strToU8(this.dirty.get(path)!) : bytes;
    }
    return zipSync(out, { level: 6 });
  }
}

function renderCell(ref: string, value: CellValue, style?: string): string {
  const s = style ? ` s="${style}"` : "";
  if (value === null || value === "") return `<c r="${ref}"${s}/>`;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return `<c r="${ref}"${s}/>`;
    return `<c r="${ref}"${s}><v>${value}</v></c>`;
  }
  const textValue = escapeXml(stripInvalid(value)).slice(0, 32_000);
  return `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${textValue}</t></is></c>`;
}

function insertCell(xml: string, row: number, ref: string, cell: string): string {
  const rowRe = new RegExp(`<row r="${row}"([^>]*?)(/>|>([\\s\\S]*?)</row>)`);
  const m = rowRe.exec(xml);
  if (m) {
    if (m[2] === "/>") {
      const replaced = `<row r="${row}"${m[1]}>${cell}</row>`;
      return xml.slice(0, m.index) + replaced + xml.slice(m.index + m[0].length);
    }
    const inner = m[3];
    const target = colToNumber(splitRef(ref).col);
    let insertAt = inner.length;
    for (const c of inner.matchAll(/<c r="([A-Z]+)\d+"/g)) {
      if (colToNumber(c[1]) > target) { insertAt = c.index!; break; }
    }
    const newInner = inner.slice(0, insertAt) + cell + inner.slice(insertAt);
    const replaced = `<row r="${row}"${m[1]}>${newInner}</row>`;
    return xml.slice(0, m.index) + replaced + xml.slice(m.index + m[0].length);
  }
  // No such row: insert it in order inside <sheetData>.
  const newRow = `<row r="${row}">${cell}</row>`;
  if (/<sheetData\s*\/>/.test(xml)) return xml.replace(/<sheetData\s*\/>/, `<sheetData>${newRow}</sheetData>`);
  let insertAt = xml.indexOf("</sheetData>");
  for (const r of xml.matchAll(/<row r="(\d+)"/g)) {
    if (Number(r[1]) > row) { insertAt = r.index!; break; }
  }
  if (insertAt < 0) throw new XlsxPatchError("Sheet has no sheetData.");
  return xml.slice(0, insertAt) + newRow + xml.slice(insertAt);
}
