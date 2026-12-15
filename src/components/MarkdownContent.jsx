import React, { useMemo } from "react";
import { Square, CheckSquare } from "lucide-react";
import { parseMarkdownBlocks, tokenizeInlineMarkdown } from "../utils/markdown";

const VARIANT_CLASSES = {
  artifact: {
    root: "artifact-body",
    h2: "artifact-h2",
    h3: "artifact-h3",
    h4: "artifact-h4",
    hr: "artifact-divider",
    codeBlock: "artifact-code-block",
    inlineCode: "artifact-inline-code",
    quote: "artifact-quote",
    tableWrap: "artifact-table-wrap",
    table: "artifact-table",
    checklist: "artifact-checklist",
    checklistItem: "artifact-checklist-item",
    checkIcon: "artifact-check-icon",
    checkText: "artifact-check-text",
    list: "artifact-list",
    p: "artifact-p",
  },
  chat: {
    root: "md-content is-chat",
    h2: "md-h2",
    h3: "md-h3",
    h4: "md-h4",
    hr: "md-divider",
    codeBlock: "md-code-block",
    inlineCode: "md-inline-code",
    quote: "md-quote",
    tableWrap: "md-table-wrap",
    table: "md-table",
    checklist: "md-checklist",
    checklistItem: "md-checklist-item",
    checkIcon: "md-check-icon",
    checkText: "md-check-text",
    list: "md-list",
    p: "md-p",
  },
  note: {
    root: "md-content is-note",
    h2: "md-h2",
    h3: "md-h3",
    h4: "md-h4",
    hr: "md-divider",
    codeBlock: "md-code-block",
    inlineCode: "md-inline-code",
    quote: "md-quote",
    tableWrap: "md-table-wrap",
    table: "md-table",
    checklist: "md-checklist",
    checklistItem: "md-checklist-item",
    checkIcon: "md-check-icon",
    checkText: "md-check-text",
    list: "md-list",
    p: "md-p",
  },
};

/**
 * Raw HTML 없이 인라인 마크다운 토큰을 순수 React 엘리먼트로 렌더링합니다.
 */
export const InlineMarkdown = ({ text, codeClassName = "md-inline-code" }) => {
  const tokens = tokenizeInlineMarkdown(text);
  if (tokens.length === 0) return null;

  return tokens.map((token, idx) => {
    if (token.type === "br") {
      return <br key={idx} />;
    }
    if (token.type === "code") {
      return (
        <code key={idx} className={codeClassName}>
          {token.text}
        </code>
      );
    }
    if (token.type === "strong") {
      return <strong key={idx}>{token.text}</strong>;
    }
    if (token.type === "del") {
      return <del key={idx}>{token.text}</del>;
    }
    if (token.type === "em") {
      return <em key={idx}>{token.text}</em>;
    }
    return <React.Fragment key={idx}>{token.text}</React.Fragment>;
  });
};

/**
 * 채팅 버블 및 공간 아티팩트 공용 순수 React 마크다운·표 렌더러.
 */
const MarkdownContent = ({
  content,
  blocks: precomputedBlocks,
  variant = "chat",
  preserveLineBreaks = false,
  renderInline,
  getChecklistChecked,
  onToggleChecklist,
  className = "",
}) => {
  const cls = VARIANT_CLASSES[variant] || VARIANT_CLASSES.chat;

  const blocks = useMemo(() => {
    if (Array.isArray(precomputedBlocks)) {
      return precomputedBlocks;
    }
    return parseMarkdownBlocks(content || "");
  }, [precomputedBlocks, content]);

  const renderChunk = (text, keyPrefix) => {
    if (typeof renderInline === "function") {
      return renderInline(text, keyPrefix);
    }
    return <InlineMarkdown text={text} codeClassName={cls.inlineCode} />;
  };

  const rootClassName = className ? `${cls.root} ${className}` : cls.root;

  return (
    <div className={rootClassName}>
      {blocks.map((block, bIdx) => {
        const bKey = `blk-${bIdx}`;

        if (block.type === "heading") {
          if (block.level <= 2) {
            return (
              <h4 key={bKey} className={cls.h2}>
                {renderChunk(block.text, bKey)}
              </h4>
            );
          }
          if (block.level === 3) {
            return (
              <h5 key={bKey} className={cls.h3}>
                {renderChunk(block.text, bKey)}
              </h5>
            );
          }
          return (
            <h6 key={bKey} className={cls.h4}>
              {renderChunk(block.text, bKey)}
            </h6>
          );
        }

        if (block.type === "hr") {
          return <hr key={bKey} className={cls.hr} />;
        }

        if (block.type === "code") {
          return (
            <pre key={bKey} className={cls.codeBlock}>
              <code>{block.text}</code>
            </pre>
          );
        }

        if (block.type === "quote") {
          return (
            <blockquote key={bKey} className={cls.quote}>
              {renderChunk(block.text, bKey)}
            </blockquote>
          );
        }

        if (block.type === "table") {
          const colClass = block.headers.length <= 2 ? "cols-2" : "cols-many";
          return (
            <div key={bKey} className={cls.tableWrap}>
              <table className={`${cls.table} ${colClass}`}>
                <thead>
                  <tr>
                    {block.headers.map((h, hIdx) => {
                      const align = block.alignments?.[hIdx];
                      const style =
                        align === "center" || align === "right"
                          ? { textAlign: align }
                          : undefined;
                      return (
                        <th key={`${bKey}-th-${hIdx}`} style={style}>
                          {renderChunk(h, `${bKey}-th-${hIdx}`)}
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody>
                  {block.rows.map((row, rIdx) => (
                    <tr key={`${bKey}-tr-${rIdx}`}>
                      {block.headers.map((_, cIdx) => {
                        const align = block.alignments?.[cIdx];
                        const style =
                          align === "center" || align === "right"
                            ? { textAlign: align }
                            : undefined;
                        return (
                          <td key={`${bKey}-td-${rIdx}-${cIdx}`} style={style}>
                            {renderChunk(row[cIdx] ?? "", `${bKey}-td-${rIdx}-${cIdx}`)}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }

        if (block.type === "checklist") {
          return (
            <ul key={bKey} className={cls.checklist}>
              {block.items.map((item) => {
                const checked =
                  typeof getChecklistChecked === "function"
                    ? Boolean(getChecklistChecked(item))
                    : Boolean(item.checked);
                const itemClassName = `${cls.checklistItem} ${checked ? "is-checked" : ""}`;
                const inner = (
                  <>
                    {checked ? (
                      <CheckSquare size={15} className={cls.checkIcon} aria-hidden="true" />
                    ) : (
                      <Square size={15} className={cls.checkIcon} aria-hidden="true" />
                    )}
                    <span className={cls.checkText}>
                      {renderChunk(item.text, `${bKey}-chk-${item.lineIdx}`)}
                    </span>
                  </>
                );

                return (
                  <li key={`${bKey}-chk-${item.lineIdx}`}>
                    {typeof onToggleChecklist === "function" ? (
                      <button
                        type="button"
                        className={itemClassName}
                        onClick={() => onToggleChecklist(item.lineIdx, item.checked)}
                      >
                        {inner}
                      </button>
                    ) : (
                      <div className={itemClassName}>{inner}</div>
                    )}
                  </li>
                );
              })}
            </ul>
          );
        }

        if (block.type === "ul") {
          return (
            <ul key={bKey} className={cls.list}>
              {block.items.map((item, idx) => (
                <li key={`${bKey}-li-${idx}`}>
                  {renderChunk(item, `${bKey}-li-${idx}`)}
                </li>
              ))}
            </ul>
          );
        }

        if (block.type === "ol") {
          return (
            <ol key={bKey} className={`${cls.list} is-ordered`}>
              {block.items.map((item, idx) => (
                <li key={`${bKey}-oli-${idx}`}>
                  {renderChunk(item, `${bKey}-oli-${idx}`)}
                </li>
              ))}
            </ol>
          );
        }

        if (preserveLineBreaks && Array.isArray(block.lines) && block.lines.length > 1) {
          return (
            <p key={bKey} className={cls.p}>
              {block.lines.map((line, lIdx) => (
                <React.Fragment key={`${bKey}-ln-${lIdx}`}>
                  {lIdx > 0 && <br />}
                  {renderChunk(line, `${bKey}-ln-${lIdx}`)}
                </React.Fragment>
              ))}
            </p>
          );
        }

        return (
          <p key={bKey} className={cls.p}>
            {renderChunk(block.text, bKey)}
          </p>
        );
      })}
    </div>
  );
};

export default MarkdownContent;
