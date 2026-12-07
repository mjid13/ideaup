"""Dev-only: dump every sheet of an .xlsx template (cells, formulas, merges,
data validations) as plain text, so the requirement registry and cell maps can
be checked against the real file. Usage: python3 -I dump-template.py FILE.xlsx
"""
import sys
import zipfile
from xml.etree import ElementTree as ET

M = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
R = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}"

z = zipfile.ZipFile(sys.argv[1])
ss = []
if "xl/sharedStrings.xml" in z.namelist():
    ss = ["".join(t.text or "" for t in si.iter(M + "t"))
          for si in ET.fromstring(z.read("xl/sharedStrings.xml")).findall(M + "si")]
wb = ET.fromstring(z.read("xl/workbook.xml"))
rels = {r.get("Id"): r.get("Target") for r in ET.fromstring(z.read("xl/_rels/workbook.xml.rels"))}
for s in wb.find(M + "sheets"):
    tgt = rels[s.get(R + "id")].lstrip("/")
    tgt = tgt if tgt.startswith("xl/") else "xl/" + tgt
    root = ET.fromstring(z.read(tgt))
    merges = [m.get("ref") for m in root.iter(M + "mergeCell")]
    dv = []
    for d in root.iter(M + "dataValidation"):
        f1 = d.find(M + "formula1")
        dv.append((d.get("sqref"), f1.text if f1 is not None else ""))
    print(f"\n### SHEET [{s.get('name')}] {tgt} state={s.get('state')}")
    print("MERGES", " ".join(merges))
    if dv:
        print("DV", dv)
    for c in root.iter(M + "c"):
        f = c.find(M + "f")
        v = c.find(M + "v")
        val = v.text if v is not None else ""
        if c.get("t") == "s" and val:
            val = ss[int(val)]
        if c.get("t") == "inlineStr":
            val = "".join(t.text or "" for t in c.iter(M + "t"))
        if f is not None:
            print(f"{c.get('r')} ={f.text or '[shared si=' + str(f.get('si')) + ']'}")
        elif val:
            print(f"{c.get('r')} : {val.strip()[:90]!r}")
