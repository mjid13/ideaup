import { Fragment, useMemo } from "react";
import { parseMarkdown, type BlockNode, type InlineNode } from "@/lib/markdown/parse";
import { cn } from "@/lib/utils";

/** Renders a rich-text (Markdown subset) field as React elements — no HTML injection. */
export function RichText({ text, className }: { text: string; className?: string }) {
  const blocks = useMemo(() => parseMarkdown(text), [text]);
  return (
    <div dir="auto" className={cn("space-y-2 text-sm text-foreground", className)}>
      <Blocks nodes={blocks} />
    </div>
  );
}

function Blocks({ nodes }: { nodes: BlockNode[] }) {
  return (
    <>
      {nodes.map((block, i) => {
        switch (block.type) {
          case "heading": {
            const sizes = { 1: "text-base font-semibold", 2: "text-sm font-semibold", 3: "text-sm font-medium" } as const;
            const Tag = (`h${block.level + 2}`) as "h3" | "h4" | "h5";
            return (
              <Tag key={i} className={cn("pt-1 text-foreground", sizes[block.level])}>
                <Inline nodes={block.children} />
              </Tag>
            );
          }
          case "paragraph":
            return (
              <p key={i}>
                <Inline nodes={block.children} />
              </p>
            );
          case "list": {
            const Tag = block.ordered ? "ol" : "ul";
            return (
              <Tag
                key={i}
                start={block.ordered && block.start !== 1 ? block.start : undefined}
                className={cn("space-y-1 ps-5", block.ordered ? "list-decimal" : "list-disc")}
              >
                {block.items.map((item, j) => (
                  <li key={j}>
                    <Inline nodes={item} />
                  </li>
                ))}
              </Tag>
            );
          }
          case "quote":
            return (
              <blockquote key={i} className="space-y-2 border-s-2 border-border ps-3 text-muted-foreground italic">
                <Blocks nodes={block.children} />
              </blockquote>
            );
          case "rule":
            return <hr key={i} className="border-border" />;
        }
      })}
    </>
  );
}

function Inline({ nodes }: { nodes: InlineNode[] }) {
  return (
    <>
      {nodes.map((node, i) => {
        switch (node.type) {
          case "text":
            return <Fragment key={i}>{node.value}</Fragment>;
          case "break":
            return <br key={i} />;
          case "strong":
            return (
              <strong key={i} className="font-semibold">
                <Inline nodes={node.children} />
              </strong>
            );
          case "em":
            return (
              <em key={i}>
                <Inline nodes={node.children} />
              </em>
            );
          case "strike":
            return (
              <s key={i}>
                <Inline nodes={node.children} />
              </s>
            );
          case "code":
            return (
              <code key={i} className="rounded bg-muted px-1 py-0.5 font-mono text-[0.85em]">
                {node.value}
              </code>
            );
          case "link":
            return (
              <a key={i} href={node.href} target="_blank" rel="noopener noreferrer nofollow" className="text-primary underline underline-offset-2">
                <Inline nodes={node.children} />
              </a>
            );
        }
      })}
    </>
  );
}
