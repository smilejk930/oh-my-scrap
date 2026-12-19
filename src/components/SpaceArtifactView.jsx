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
} from "lucide-react";
import { useFeedback } from "../context/FeedbackContext";
import { useTranslation } from "../i18n/useTranslation";
import { trackEvent } from "../services/telemetry";
import { parseMarkdownBlocks } from "../utils/markdown";
import { getPresetMeta } from "../utils/spaceSynthesizePresets";
import MarkdownContent, { InlineMarkdown } from "./MarkdownContent";
import AiReportButton from "./AiReportButton";
import { writeClipboardText } from "../utils/clipboard";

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

const CITATION_SPLIT_RE = /(\[(?:Source|출처|出典|来源|S)\s*\d+\]|\[ID:[A-Za-z0-9_-]{1,128}\])/gi;
const SOURCE_NUM_RE = /^\[(?:Source|출처|出典|来源|S)\s*(\d+)\]$/i;
const DIRECT_ID_RE = /^\[ID:([A-Za-z0-9_-]{1,128})\]$/;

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
          <InlineMarkdown text={seg} codeClassName="artifact-inline-code" />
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
      await writeClipboardText(text);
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

      <MarkdownContent
        blocks={blocks}
        variant="artifact"
        renderInline={renderInlineWithCitations}
        getChecklistChecked={(item) => {
          const toggleKey = `${artifactKey}::${item.lineIdx}`;
          return toggleKey in checkedOverrides ? checkedOverrides[toggleKey] : item.checked;
        }}
        onToggleChecklist={handleToggleChecklist}
      />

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

        <AiReportButton
          key={artifactKey}
          surface="insight"
          content={`${typeof artifact?.title === "string" ? artifact.title : ""}\n\n${artifact?.content || ""}`}
          className="artifact-action-btn"
          iconSize={14}
        />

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
