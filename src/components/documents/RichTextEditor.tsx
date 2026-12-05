"use client";

import { useRef, useState, type KeyboardEvent } from "react";
import { Bold, Eye, Heading, Italic, Link, List, ListOrdered, PenLine, Strikethrough, TextQuote } from "lucide-react";
import { useAppTranslations } from "@/components/i18n/use-app-translations";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { RichText } from "@/components/documents/RichText";
import { continueList, insertLink, toggleLinePrefix, toggleWrap, type EditState } from "@/lib/markdown/edit";
import { cn } from "@/lib/utils";

type Action = (state: EditState) => EditState;

/**
 * Rich-text field for the business documents. The value is stored as a small
 * Markdown subset (see src/lib/markdown/parse.ts) so existing plain-text
 * entries stay valid and MCP/export consumers still get readable text. The
 * toolbar and shortcuts insert the formatting, and Preview shows exactly how
 * the document view will render it.
 */
export function RichTextEditor({
  value,
  onChange,
  onBlur,
  placeholder,
  rows = 4,
  className,
  "aria-label": ariaLabel,
}: {
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  placeholder?: string;
  rows?: number;
  className?: string;
  "aria-label"?: string;
}) {
  const t = useAppTranslations();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [mode, setMode] = useState<"write" | "preview">("write");

  function apply(action: Action) {
    const el = textareaRef.current;
    if (!el) return;
    const next = action({ value, selectionStart: el.selectionStart, selectionEnd: el.selectionEnd });
    onChange(next.value);
    // Restore focus and selection after React commits the new value.
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(next.selectionStart, next.selectionEnd);
    });
  }

  const tools: Array<{ label: string; shortcut?: string; icon: typeof Bold; action: Action }> = [
    { label: "Bold", shortcut: "Ctrl+B", icon: Bold, action: (s) => toggleWrap(s, "**", t("bold text")) },
    { label: "Italic", shortcut: "Ctrl+I", icon: Italic, action: (s) => toggleWrap(s, "*", t("italic text")) },
    { label: "Strikethrough", icon: Strikethrough, action: (s) => toggleWrap(s, "~~", t("text")) },
    { label: "Heading", icon: Heading, action: (s) => toggleLinePrefix(s, "heading") },
    { label: "Bulleted list", icon: List, action: (s) => toggleLinePrefix(s, "bullet") },
    { label: "Numbered list", icon: ListOrdered, action: (s) => toggleLinePrefix(s, "ordered") },
    { label: "Quote", icon: TextQuote, action: (s) => toggleLinePrefix(s, "quote") },
    { label: "Link", shortcut: "Ctrl+K", icon: Link, action: (s) => insertLink(s, t("link text")) },
  ];

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    const mod = e.metaKey || e.ctrlKey;
    if (mod && !e.shiftKey && !e.altKey) {
      const key = e.key.toLowerCase();
      const action = key === "b" ? tools[0].action : key === "i" ? tools[1].action : key === "k" ? tools[7].action : undefined;
      if (action) {
        e.preventDefault();
        apply(action);
        return;
      }
    }
    if (e.key === "Enter" && !e.shiftKey && !mod && !e.altKey && !e.nativeEvent.isComposing) {
      const el = e.currentTarget;
      const next = continueList({ value, selectionStart: el.selectionStart, selectionEnd: el.selectionEnd });
      if (next) {
        e.preventDefault();
        onChange(next.value);
        requestAnimationFrame(() => el.setSelectionRange(next.selectionStart, next.selectionEnd));
      }
    }
  }

  return (
    <div
      className={cn(
        "w-full rounded-lg border border-input transition-colors focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50 dark:bg-input/30",
        className
      )}
    >
      <div className="flex flex-wrap items-center gap-0.5 border-b border-input px-1.5 py-1">
        {tools.map((tool) => (
          <Tooltip key={tool.label}>
            <TooltipTrigger
              type="button"
              aria-label={t(tool.label)}
              disabled={mode === "preview"}
              // Keep the textarea's selection: don't let the button steal focus on mousedown.
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => apply(tool.action)}
              className="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-40"
            >
              <tool.icon className="size-3.5" />
            </TooltipTrigger>
            <TooltipContent>
              {t(tool.label)}
              {tool.shortcut && <span className="ms-1.5 opacity-70">{tool.shortcut}</span>}
            </TooltipContent>
          </Tooltip>
        ))}
        <button
          type="button"
          onClick={() => setMode(mode === "write" ? "preview" : "write")}
          aria-pressed={mode === "preview"}
          className="ms-auto inline-flex h-7 items-center gap-1 rounded-md px-2 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          {mode === "write" ? <Eye className="size-3.5" /> : <PenLine className="size-3.5" />}
          {mode === "write" ? t("Preview") : t("Write")}
        </button>
      </div>

      {mode === "write" ? (
        <textarea
          ref={textareaRef}
          dir="auto"
          rows={rows}
          aria-label={ariaLabel}
          placeholder={placeholder}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onBlur={onBlur}
          onKeyDown={onKeyDown}
          className="field-sizing-content block min-h-20 w-full resize-y bg-transparent px-2.5 py-2 text-base outline-none placeholder:text-muted-foreground md:text-sm"
        />
      ) : (
        <div className="min-h-20 px-2.5 py-2">
          {value.trim() ? <RichText text={value} /> : <p className="text-sm text-muted-foreground italic">{t("Nothing to preview yet.")}</p>}
        </div>
      )}
    </div>
  );
}
