import React, { useMemo, useState } from "react";
import {
  Check,
  Copy,
  RefreshCw,
  Trash2,
  Share2,
  BookmarkCheck,
  Sparkles,
  Table,
  ListChecks,
  FileText,
  PenLine,
  Loader2,
  ExternalLink,
  Square,
  CheckSquare,
} from "lucide-react";
import { useFeedback } from "../context/FeedbackContext";
import { useTranslation } from "../i18n/useTranslation";
import { trackEvent } from "../services/telemetry";
import { getPresetMeta } from "../utils/spaceSynthesizePresets";

const PresetBadgeIcon = ({ iconKey, size = 13 }) => {
  switch (iconKey) {
    case "table":
      return <Table size={size} aria-hidden="true" />;
    case "list-checks":
      return <ListChecks size={size} aria-hidden="true" />;
    case "file-text":
      return <FileText size={size} aria-hidden="true" />;
    case "pen-line":
      return <PenLine size={size} aria-hidden="true" />;
    default:
      return <Sparkles size={size} aria-hidden="true" />;
  }
};

const isTableRowLine = (line) => {
  const trimmed = line.trim();
  return trimmed.startsWith("|") && trimmed.includes("|", 1);
};

const isTableSeparatorLine = (line) => {
  const trimmed = line.trim();
  return /^\|?(?:\s*:?-{2,}:?\s*\|)+\s*(?::?-{2,}:?\s*\|?)?$/.test(trimmed);
};

const splitTableCells = (line) => {
  const trimmed = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  return trimmed.split("|").map((cell) => cell.trim());
};

const TASK_ITEM_RE = /^(?:[-*+]|\d+[.)])\s+\[([ xX])\]\s+(.*)$/;
const UNORDERED_ITEM_RE = /^[-*+]\s+(.*)$/;
const ORDERED_ITEM_RE = /^\d+[.)]\s+(.*)$/;
const HEADING_RE = /^(#{1,4})\s+(.*)$/;
const HR_RE = /^(?:[-*_]\s*){3,}$/;
const BLOCKQUOTE_RE = /^>\s?(.*)$/;
const FENCE_RE = /^```/;

/**
 * Raw HTML을 허용하지 않는 안전한 순수 마크다운 블록 파서
 */
const parseMarkdownBlocks = (markdown) => {
  const lines = String(markdown || "").replace(/\r\n?/g, "\n").split("\n");
  const blocks = [];
  let i = 0;

  while (i < lines.length) {
    const raw = lines[i];
    const trimmed = raw.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    if (FENCE_RE.test(trimmed)) {
      const codeLines = [];
      i += 1;
      while (i < lines.length && !FENCE_RE.test(lines[i].trim())) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1;
      blocks.push({ type: "code", text: codeLines.join("\n") });
      continue;
    }

    const headingMatch = trimmed.match(HEADING_RE);
    if (headingMatch) {
      blocks.push({
        type: "heading",
        level: Math.min(4, Math.max(2, headingMatch[1].length + 1)),
        text: headingMatch[2].trim(),
      });
      i += 1;
      continue;
    }

    if (HR_RE.test(trimmed) && !isTableRowLine(trimmed)) {
      blocks.push({ type: "hr" });
      i += 1;
      continue;
    }

    if (
      isTableRowLine(trimmed) &&
      i + 1 < lines.length &&
      isTableSeparatorLine(lines[i + 1])
    ) {
      const headers = splitTableCells(trimmed);
      i += 2;
      const rows = [];
      while (i < lines.length && isTableRowLine(lines[i].trim())) {
        rows.push(splitTableCells(lines[i].trim()));
        i += 1;
      }
      blocks.push({ type: "table", headers, rows });
      continue;
    }

    if (TASK_ITEM_RE.test(trimmed)) {
      const items = [];
      while (i < lines.length) {
        const m = lines[i].trim().match(TASK_ITEM_RE);
        if (!m) break;
        items.push({ lineIdx: i, checked: m[1].toLowerCase() === "x", text: m[2].trim() });
        i += 1;
      }
      blocks.push({ type: "checklist", items });
      continue;
    }

    if (UNORDERED_ITEM_RE.test(trimmed)) {
      const items = [];
      while (i < lines.length) {
        const tLine = lines[i].trim();
        if (TASK_ITEM_RE.test(tLine)) break;
        const m = tLine.match(UNORDERED_ITEM_RE);
        if (!m) break;
        items.push(m[1].trim());
        i += 1;
      }
      blocks.push({ type: "ul", items });
      continue;
    }

    if (ORDERED_ITEM_RE.test(trimmed)) {
      const items = [];
      while (i < lines.length) {
        const tLine = lines[i].trim();
        if (TASK_ITEM_RE.test(tLine)) break;
        const m = tLine.match(ORDERED_ITEM_RE);
        if (!m) break;
        items.push(m[1].trim());
        i += 1;
      }
      blocks.push({ type: "ol", items });
      continue;
    }

    if (BLOCKQUOTE_RE.test(trimmed)) {
      const quoteLines = [];
      while (i < lines.length) {
        const m = lines[i].trim().match(BLOCKQUOTE_RE);
        if (!m) break;
        quoteLines.push(m[1].trim());
        i += 1;
      }
      blocks.push({ type: "quote", text: quoteLines.join(" ") });
      continue;
    }

    const paraLines = [];
    while (i < lines.length) {
      const tLine = lines[i].trim();
      if (
        !tLine ||
        FENCE_RE.test(tLine) ||
        HEADING_RE.test(tLine) ||
        HR_RE.test(tLine) ||
        TASK_ITEM_RE.test(tLine) ||
        UNORDERED_ITEM_RE.test(tLine) ||
        ORDERED_ITEM_RE.test(tLine) ||
        BLOCKQUOTE_RE.test(tLine) ||
        (isTableRowLine(tLine) && i + 1 < lines.length && isTableSeparatorLine(lines[i + 1]))
      ) {
        break;
      }
      paraLines.push(tLine);
      i += 1;
    }
    if (paraLines.length > 0) {
      blocks.push({ type: "p", text: paraLines.join(" ") });
    } else {
      i += 1;
    }
  }

  return blocks;
};

const INLINE_FORMAT_RE = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*)/g;
const CITATION_SPLIT_RE = /(\[(?:Source|출처|出典|来源|S)\s*\d+\]|\[ID:[A-Za-z0-9_-]{1,128}\])/gi;
const SOURCE_NUM_RE = /^\[(?:Source|출처|出典|来源|S)\s*(\d+)\]$/i;
const DIRECT_ID_RE = /^\[ID:([A-Za-z0-9_-]{1,128})\]$/;

const renderFormattedPlainChunk = (text, keyPrefix) => {
  if (!text) return null;
  const parts = String(text).split(INLINE_FORMAT_RE);
  return parts.map((part, idx) => {
    if (!part) return null;
    const key = `${keyPrefix}-${idx}`;
    if (part.startsWith("`") && part.endsWith("`") && part.length >= 2) {
      return (
        <code key={key} className="artifact-inline-code">
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith("**") && part.endsWith("**") && part.length >= 4) {
      return <strong key={key}>{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith("*") && part.endsWith("*") && part.length >= 2) {
      return <em key={key}>{part.slice(1, -1)}</em>;
    }
    return <React.Fragment key={key}>{part}</React.Fragment>;
  });
};

const formatDateShort = (val) => {
  if (!val) return "";
  try {
    const d = typeof val.toDate === "function" ? val.toDate() : new Date(val);
    if (Number.isNaN(d.getTime())) return "";
    return d.toISOString().slice(0, 10);
  } catch {
    return "";
  }
};

const SpaceArtifactView = ({
  artifact,
  orderedSourceScraps = [],
  scrapMap,
  isSaved = false,
  saving = false,
  deleting = false,
  onSave,
  onRegenerate,
  onDelete,
  onSelectScrap,
  onShareWithArtifact = null,
}) => {
  const { toast, confirm } = useFeedback();
  const { t } = useTranslation();

  // Ephemeral checkbox toggles keyed by artifact identity + line index
  const artifactKey = artifact?.id || `${artifact?.presetType || "draft"}-${artifact?.title || ""}`;
  const [checkedOverrides, setCheckedOverrides] = useState({});

  const blocks = useMemo(
    () => parseMarkdownBlocks(artifact?.content || ""),
    [artifact?.content]
  );

  const presetMeta = getPresetMeta(artifact?.presetType);

  const orderedPositionIds = useMemo(() => {
    if (Array.isArray(artifact?.sourceScrapIds) && artifact.sourceScrapIds.length > 0) {
      return artifact.sourceScrapIds.filter((id) => typeof id === "string" && id);
    }
    return (Array.isArray(orderedSourceScraps) ? orderedSourceScraps : [])
      .map((s) => s?.id)
      .filter((id) => typeof id === "string" && id);
  }, [artifact, orderedSourceScraps]);

  const sourceList = useMemo(() => {
    const positionIndexMap = new Map();
    orderedPositionIds.forEach((id, idx) => {
      if (!positionIndexMap.has(id)) {
        positionIndexMap.set(id, idx + 1);
      }
    });

    const content = typeof artifact?.content === "string" ? artifact.content : "";
    const citedEntries = [];
    const seenIds = new Set();

    const pushEntry = (id, explicitIndex = null) => {
      if (typeof id !== "string" || !id || seenIds.has(id)) return;
      seenIds.add(id);
      const scrap =
        scrapMap?.get(id) ||
        orderedSourceScraps.find((s) => s?.id === id) ||
        null;
      const sourceIndex =
        explicitIndex !== null
          ? explicitIndex
          : positionIndexMap.get(id) || citedEntries.length + 1;
      citedEntries.push({ id, scrap, sourceIndex });
    };

    const numRe = /\[(?:Source|출처|出典|来源|S)\s*(\d+)\]/gi;
    let numMatch;
    while ((numMatch = numRe.exec(content)) !== null) {
      const n = Number(numMatch[1]);
      if (Number.isInteger(n) && n >= 1 && n <= orderedPositionIds.length) {
        pushEntry(orderedPositionIds[n - 1], n);
      }
    }

    const idRe = /\[ID:([A-Za-z0-9_-]{1,128})\]/g;
    let idMatch;
    while ((idMatch = idRe.exec(content)) !== null) {
      pushEntry(idMatch[1], positionIndexMap.get(idMatch[1]) || null);
    }

    if (Array.isArray(artifact?.citedScrapIds)) {
      for (const id of artifact.citedScrapIds) {
        if (typeof id === "string" && positionIndexMap.has(id)) {
          pushEntry(id, positionIndexMap.get(id));
        }
      }
    }

    if (citedEntries.length > 0) {
      return citedEntries.sort((a, b) => a.sourceIndex - b.sourceIndex);
    }

    return orderedPositionIds.map((id, idx) => ({
      id,
      scrap:
        scrapMap?.get(id) ||
        orderedSourceScraps.find((s) => s?.id === id) ||
        null,
      sourceIndex: idx + 1,
    }));
  }, [artifact, orderedPositionIds, scrapMap, orderedSourceScraps]);

  const resolveCitationScrap = (token) => {
    const numMatch = token.match(SOURCE_NUM_RE);
    if (numMatch) {
      const idx = Number(numMatch[1]) - 1;
      if (idx >= 0 && idx < orderedPositionIds.length) {
        const targetId = orderedPositionIds[idx];
        return (
          scrapMap?.get(targetId) ||
          orderedSourceScraps.find((s) => s?.id === targetId) ||
          null
        );
      }
      return null;
    }
    const idMatch = token.match(DIRECT_ID_RE);
    if (idMatch) {
      const id = idMatch[1];
      return scrapMap?.get(id) || orderedSourceScraps.find((s) => s?.id === id) || null;
    }
    return null;
  };

  const renderInlineWithCitations = (text, keyPrefix) => {
    if (!text) return null;
    const segments = String(text).split(CITATION_SPLIT_RE);
    return segments.map((seg, idx) => {
      if (!seg) return null;
      const key = `${keyPrefix}-seg-${idx}`;
      if (SOURCE_NUM_RE.test(seg) || DIRECT_ID_RE.test(seg)) {
        if (!onSelectScrap) {
          return (
            <span key={key} className="artifact-cite-chip is-readonly">
              {seg}
            </span>
          );
        }
        const target = resolveCitationScrap(seg);
        if (target) {
          return (
            <button
              key={key}
              type="button"
              className="artifact-cite-chip"
              title={target.title || t("common.unanalyzedScrap")}
              onClick={() => onSelectScrap(target)}
            >
              {seg}
            </button>
          );
        }
        return (
          <span
            key={key}
            className="artifact-cite-chip is-missing"
            title={t("artifact.missingSource")}
          >
            {seg}
          </span>
        );
      }
      return (
        <React.Fragment key={key}>
          {renderFormattedPlainChunk(seg, key)}
        </React.Fragment>
      );
    });
  };

  const handleToggleChecklist = (lineIdx, defaultChecked) => {
    const toggleKey = `${artifactKey}::${lineIdx}`;
    setCheckedOverrides((prev) => {
      const current = toggleKey in prev ? prev[toggleKey] : defaultChecked;
      return { ...prev, [toggleKey]: !current };
    });
  };

  const handleCopyMarkdown = async () => {
    if (!artifact?.content) return;
    const safeTitle = typeof artifact?.title === "string" ? artifact.title : "";
    const text = `# ${safeTitle}\n\n${artifact.content}`.trim();
    try {
      await navigator.clipboard.writeText(text);
      trackEvent("artifact_copied", { subKey: artifact.presetType || "executive_briefing" });
      toast.success(t("artifact.copiedToast"));
    } catch {
      toast.error(t("tools.clipboardDenied"));
    }
  };

  const handleDeleteClick = async () => {
    if (!onDelete || deleting) return;
    const ok = await confirm({
      title: t("artifact.deleteBtn"),
      message: t("artifact.deleteConfirm"),
      confirmLabel: t("common.delete"),
      cancelLabel: t("common.cancel"),
      tone: "danger",
    });
    if (!ok) return;
    onDelete(artifact);
  };

  const createdStr = formatDateShort(artifact?.createdAt);

  return (
    <div className="artifact-view">
      <div className="artifact-header">
        <div className="artifact-meta-row">
          <span className="artifact-preset-pill">
            <PresetBadgeIcon iconKey={presetMeta.iconKey} size={12} />
            <span>{t(presetMeta.labelKey)}</span>
          </span>
          {createdStr && <span className="artifact-meta-date">{createdStr}</span>}
          {isSaved && (
            <span className="artifact-saved-indicator">
              <BookmarkCheck size={12} aria-hidden="true" />
              <span>{t("artifact.savedBadge")}</span>
            </span>
          )}
        </div>
        <h3 className="artifact-title">{typeof artifact?.title === "string" ? artifact.title : ""}</h3>
      </div>

      <div className="artifact-body">
        {blocks.map((block, bIdx) => {
          const bKey = `blk-${bIdx}`;
          if (block.type === "heading") {
            if (block.level <= 2) {
              return <h4 key={bKey} className="artifact-h2">{renderInlineWithCitations(block.text, bKey)}</h4>;
            }
            if (block.level === 3) {
              return <h5 key={bKey} className="artifact-h3">{renderInlineWithCitations(block.text, bKey)}</h5>;
            }
            return <h6 key={bKey} className="artifact-h4">{renderInlineWithCitations(block.text, bKey)}</h6>;
          }
          if (block.type === "hr") {
            return <hr key={bKey} className="artifact-divider" />;
          }
          if (block.type === "code") {
            return (
              <pre key={bKey} className="artifact-code-block">
                <code>{block.text}</code>
              </pre>
            );
          }
          if (block.type === "quote") {
            return (
              <blockquote key={bKey} className="artifact-quote">
                {renderInlineWithCitations(block.text, bKey)}
              </blockquote>
            );
          }
          if (block.type === "table") {
            return (
              <div key={bKey} className="artifact-table-wrap">
                <table className="artifact-table">
                  <thead>
                    <tr>
                      {block.headers.map((h, hIdx) => (
                        <th key={`${bKey}-th-${hIdx}`}>
                          {renderInlineWithCitations(h, `${bKey}-th-${hIdx}`)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {block.rows.map((row, rIdx) => (
                      <tr key={`${bKey}-tr-${rIdx}`}>
                        {block.headers.map((_, cIdx) => (
                          <td key={`${bKey}-td-${rIdx}-${cIdx}`}>
                            {renderInlineWithCitations(row[cIdx] || "", `${bKey}-td-${rIdx}-${cIdx}`)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          }
          if (block.type === "checklist") {
            return (
              <ul key={bKey} className="artifact-checklist">
                {block.items.map((item) => {
                  const toggleKey = `${artifactKey}::${item.lineIdx}`;
                  const checked =
                    toggleKey in checkedOverrides ? checkedOverrides[toggleKey] : item.checked;
                  return (
                    <li key={`${bKey}-chk-${item.lineIdx}`}>
                      <button
                        type="button"
                        className={`artifact-checklist-item ${checked ? "is-checked" : ""}`}
                        onClick={() => handleToggleChecklist(item.lineIdx, item.checked)}
                      >
                        {checked ? (
                          <CheckSquare size={15} className="artifact-check-icon" aria-hidden="true" />
                        ) : (
                          <Square size={15} className="artifact-check-icon" aria-hidden="true" />
                        )}
                        <span className="artifact-check-text">
                          {renderInlineWithCitations(item.text, `${bKey}-chk-${item.lineIdx}`)}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            );
          }
          if (block.type === "ul") {
            return (
              <ul key={bKey} className="artifact-list">
                {block.items.map((item, idx) => (
                  <li key={`${bKey}-li-${idx}`}>
                    {renderInlineWithCitations(item, `${bKey}-li-${idx}`)}
                  </li>
                ))}
              </ul>
            );
          }
          if (block.type === "ol") {
            return (
              <ol key={bKey} className="artifact-list is-ordered">
                {block.items.map((item, idx) => (
                  <li key={`${bKey}-oli-${idx}`}>
                    {renderInlineWithCitations(item, `${bKey}-oli-${idx}`)}
                  </li>
                ))}
              </ol>
            );
          }
          return (
            <p key={bKey} className="artifact-p">
              {renderInlineWithCitations(block.text, bKey)}
            </p>
          );
        })}
      </div>

      {sourceList.length > 0 && (
        <div className="artifact-sources-section">
          <div className="artifact-sources-label">{t("artifact.sourcesTitle")}</div>
          <div className="artifact-sources-grid">
            {sourceList.map(({ id, scrap, sourceIndex }) =>
              scrap && onSelectScrap ? (
                <button
                  key={id}
                  type="button"
                  className="artifact-source-card"
                  onClick={() => onSelectScrap(scrap)}
                >
                  <span className="artifact-source-index">{sourceIndex}</span>
                  <span className="artifact-source-title">
                    {scrap.title || t("common.unanalyzedScrap")}
                  </span>
                  <ExternalLink size={12} aria-hidden="true" style={{ flexShrink: 0, opacity: 0.55 }} />
                </button>
              ) : (
                <div key={id} className="artifact-source-card is-missing">
                  <span className="artifact-source-index">{sourceIndex}</span>
                  <span className="artifact-source-title">{t("artifact.missingSource")}</span>
                </div>
              )
            )}
          </div>
        </div>
      )}

      <div className="artifact-actions-bar">
        {!isSaved && onSave && (
          <button
            type="button"
            className="artifact-action-btn is-primary"
            onClick={onSave}
            disabled={saving}
          >
            {saving ? (
              <Loader2 size={14} className="animate-spin" aria-hidden="true" />
            ) : (
              <Check size={14} aria-hidden="true" />
            )}
            <span>{t("artifact.saveBtn")}</span>
          </button>
        )}

        <button
          type="button"
          className="artifact-action-btn"
          onClick={handleCopyMarkdown}
          disabled={saving || deleting}
        >
          <Copy size={14} aria-hidden="true" />
          <span>{t("artifact.copyBtn")}</span>
        </button>

        {!isSaved && onRegenerate && (
          <button
            type="button"
            className="artifact-action-btn"
            onClick={onRegenerate}
            disabled={saving}
          >
            <RefreshCw size={14} aria-hidden="true" />
            <span>{t("synthesize.regenerateBtn")}</span>
          </button>
        )}

        {isSaved && onShareWithArtifact && (
          <button
            type="button"
            className="artifact-action-btn is-accent"
            onClick={() => onShareWithArtifact(artifact)}
            disabled={deleting}
          >
            <Share2 size={14} aria-hidden="true" />
            <span>{t("artifact.shareWithArtifact")}</span>
          </button>
        )}

        {isSaved && onDelete && (
          <button
            type="button"
            className="artifact-action-btn is-danger"
            onClick={handleDeleteClick}
            disabled={deleting}
          >
            {deleting ? (
              <Loader2 size={14} className="animate-spin" aria-hidden="true" />
            ) : (
              <Trash2 size={14} aria-hidden="true" />
            )}
            <span>{t("artifact.deleteBtn")}</span>
          </button>
        )}
      </div>
    </div>
  );
};

export default SpaceArtifactView;
