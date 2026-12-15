import { useState } from "react";
import { Code2, Copy, Check } from "lucide-react";

/**
 * Parses inline tokens: **bold**, `code`, *italic*
 */
function renderInlineTokens(text) {
  if (!text) return null;

  // Regex matches: **bold**, `code`, *italic*
  const regex = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g;
  const parts = text.split(regex);

  return parts.map((part, index) => {
    if (!part) return null;

    // Bold text (Subtopics, key terms)
    if (part.startsWith("**") && part.endsWith("**") && part.length >= 4) {
      const content = part.slice(2, -2);
      return (
        <strong
          key={index}
          className="font-bold text-zinc-100 tracking-wide"
        >
          {content}
        </strong>
      );
    }

    // Inline Code
    if (part.startsWith("`") && part.endsWith("`") && part.length >= 2) {
      const content = part.slice(1, -1);
      return (
        <code
          key={index}
          className="px-1.5 py-0.5 mx-0.5 rounded-md bg-zinc-800/90 text-blue-300 font-mono text-[11px] sm:text-xs border border-zinc-700/60 font-medium select-all"
        >
          {content}
        </code>
      );
    }

    // Italic text
    if (part.startsWith("*") && part.endsWith("*") && part.length >= 2) {
      const content = part.slice(1, -1);
      return (
        <em key={index} className="italic text-zinc-300">
          {content}
        </em>
      );
    }

    return <span key={index}>{part}</span>;
  });
}

/**
 * CodeBlock Component: Renders code in a distinct shaded panel with copy button
 */
function CodeBlock({ code, lang = "" }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.error("Failed to copy code:", err);
    }
  };

  return (
    <div className="my-3 rounded-xl border border-zinc-800/90 bg-zinc-950 overflow-hidden shadow-lg shadow-black/40">
      {/* Code panel header with distinct shade */}
      <div className="flex items-center justify-between px-3.5 py-1.5 bg-zinc-900 border-b border-zinc-800/80 text-zinc-400">
        <div className="flex items-center gap-1.5 font-mono text-[11px] font-semibold text-zinc-300 uppercase tracking-wider">
          <Code2 size={13} className="text-blue-400 shrink-0" />
          <span>{lang || "code"}</span>
        </div>
        <button
          onClick={handleCopy}
          type="button"
          className="flex items-center gap-1 px-2 py-0.5 rounded text-[11px] text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition"
          title="Copy code to clipboard"
        >
          {copied ? (
            <>
              <Check size={12} className="text-emerald-400" />
              <span className="text-emerald-400 font-medium">Copied!</span>
            </>
          ) : (
            <>
              <Copy size={12} />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>

      {/* Code body with deep dark background shade */}
      <div className="p-3.5 bg-black/75 overflow-x-auto">
        <pre className="font-mono text-xs sm:text-[13px] text-zinc-200 leading-relaxed font-normal selection:bg-blue-600/40">
          <code>{code}</code>
        </pre>
      </div>
    </div>
  );
}

/**
 * Parses markdown string into blocks (headings, lists, code blocks, paragraphs)
 */
function parseMarkdownBlocks(text) {
  if (!text) return [];

  const lines = text.split("\n");
  const blocks = [];
  let inCode = false;
  let codeLang = "";
  let codeLines = [];
  let currentList = null;
  let currentParagraph = [];

  const flushParagraph = () => {
    if (currentParagraph.length > 0) {
      blocks.push({
        type: "paragraph",
        text: currentParagraph.join("\n")
      });
      currentParagraph = [];
    }
  };

  const flushList = () => {
    if (currentList) {
      blocks.push(currentList);
      currentList = null;
    }
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // Check code fence (```)
    if (line.trim().startsWith("```")) {
      if (!inCode) {
        flushParagraph();
        flushList();
        inCode = true;
        codeLang = line.trim().slice(3).trim();
        codeLines = [];
      } else {
        inCode = false;
        blocks.push({
          type: "code",
          lang: codeLang,
          code: codeLines.join("\n")
        });
        codeLines = [];
        codeLang = "";
      }
      continue;
    }

    if (inCode) {
      codeLines.push(line);
      continue;
    }

    // Empty line separates paragraphs and lists
    if (!line.trim()) {
      flushParagraph();
      flushList();
      continue;
    }

    // Headings: ###, ##, #
    const headingMatch = line.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      flushParagraph();
      flushList();
      blocks.push({
        type: "heading",
        level: headingMatch[1].length,
        text: headingMatch[2]
      });
      continue;
    }

    // Numbered list: "1. **Title**:"
    const orderedListMatch = line.match(/^(\d+)\.\s+(.+)$/);
    if (orderedListMatch) {
      flushParagraph();
      if (!currentList || currentList.type !== "ordered-list") {
        flushList();
        currentList = {
          type: "ordered-list",
          items: []
        };
      }
      currentList.items.push({
        num: orderedListMatch[1],
        text: orderedListMatch[2]
      });
      continue;
    }

    // Bullet list: "- " or "* "
    const unorderedListMatch = line.match(/^[-*]\s+(.+)$/);
    if (unorderedListMatch) {
      flushParagraph();
      if (!currentList || currentList.type !== "unordered-list") {
        flushList();
        currentList = {
          type: "unordered-list",
          items: []
        };
      }
      currentList.items.push({
        text: unorderedListMatch[1]
      });
      continue;
    }

    // Indented sub-bullet: "   - " or "   * "
    const indentedBulletMatch = line.match(/^\s{2,}[-*]\s+(.+)$/);
    if (indentedBulletMatch) {
      if (currentList) {
        currentList.items.push({
          indented: true,
          text: indentedBulletMatch[1]
        });
        continue;
      }
    }

    // Normal paragraph line
    flushList();
    currentParagraph.push(line);
  }

  // End flushes
  if (inCode && codeLines.length > 0) {
    blocks.push({
      type: "code",
      lang: codeLang,
      code: codeLines.join("\n")
    });
  }
  flushParagraph();
  flushList();

  return blocks;
}

/**
 * Main MarkdownRenderer Component
 */
export default function MarkdownRenderer({ content = "" }) {
  if (!content) return null;

  const blocks = parseMarkdownBlocks(content);

  return (
    <div className="space-y-2.5 text-zinc-200 text-xs sm:text-sm leading-relaxed">
      {blocks.map((block, idx) => {
        if (block.type === "code") {
          return <CodeBlock key={idx} code={block.code} lang={block.lang} />;
        }

        if (block.type === "heading") {
          if (block.level === 1) {
            return (
              <h1
                key={idx}
                className="text-base sm:text-lg font-bold text-zinc-100 mt-4 mb-2 border-b border-zinc-800 pb-1"
              >
                {renderInlineTokens(block.text)}
              </h1>
            );
          }
          if (block.level === 2) {
            return (
              <h2
                key={idx}
                className="text-sm sm:text-base font-bold text-zinc-100 mt-3.5 mb-1.5"
              >
                {renderInlineTokens(block.text)}
              </h2>
            );
          }
          // level 3 & 4: Subtopics
          return (
            <h3
              key={idx}
              className="text-xs sm:text-sm font-bold text-blue-300 mt-3 mb-1.5 flex items-center gap-1.5"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-blue-400 shrink-0" />
              <span>{renderInlineTokens(block.text)}</span>
            </h3>
          );
        }

        if (block.type === "ordered-list") {
          return (
            <div key={idx} className="space-y-1.5 my-2 pl-0.5">
              {block.items.map((item, itemIdx) => {
                if (item.indented) {
                  return (
                    <div
                      key={itemIdx}
                      className="ml-5 flex items-start gap-2 text-zinc-300 text-xs sm:text-[13px] my-1"
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-zinc-500 mt-1.5 shrink-0" />
                      <div className="flex-1 leading-relaxed">
                        {renderInlineTokens(item.text)}
                      </div>
                    </div>
                  );
                }

                return (
                  <div
                    key={itemIdx}
                    className="flex items-start gap-2 text-zinc-200 text-xs sm:text-sm"
                  >
                    <span className="shrink-0 font-mono font-semibold text-blue-400 text-xs mt-0.5">
                      {item.num}.
                    </span>
                    <div className="flex-1 leading-relaxed">
                      {renderInlineTokens(item.text)}
                    </div>
                  </div>
                );
              })}
            </div>
          );
        }

        if (block.type === "unordered-list") {
          return (
            <div key={idx} className="space-y-1.5 my-2 pl-0.5">
              {block.items.map((item, itemIdx) => (
                <div
                  key={itemIdx}
                  className={`flex items-start gap-2 text-zinc-200 text-xs sm:text-sm ${
                    item.indented ? "ml-5 text-zinc-300 text-xs sm:text-[13px]" : ""
                  }`}
                >
                  <span
                    className={`rounded-full shrink-0 mt-2 ${
                      item.indented
                        ? "w-1 h-1 bg-zinc-500"
                        : "w-1.5 h-1.5 bg-blue-400"
                    }`}
                  />
                  <div className="flex-1 leading-relaxed">
                    {renderInlineTokens(item.text)}
                  </div>
                </div>
              ))}
            </div>
          );
        }

        // Paragraph
        return (
          <p key={idx} className="leading-relaxed text-zinc-200">
            {renderInlineTokens(block.text)}
          </p>
        );
      })}
    </div>
  );
}
