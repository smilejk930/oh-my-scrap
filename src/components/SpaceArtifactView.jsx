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
import { expandGroupedCitations, replaceCitations, splitCitations } from "../utils/citations";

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
  missingSourceLabel = "",
}) => {
  const { toast, confirm } = useFeedback();
  const { t } = useTranslation();
  const missingLabel = missingSourceLabel || t("artifact.missingSource");

  // Ephemeral checkbox toggles keyed by artifact identity + line index
  const artifactKey = artifact?.id || `${artifact?.presetType || "draft"}-${artifact?.title || ""}`;
  const [checkedOverrides, setCheckedOverrides] = useState({});

  const blocks = useMemo(
    () => parseMarkdownBlocks(expandGroupedCitations(artifact?.content)),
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

    const content = expandGroupedCitations(artifact?.content);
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

    const citations = splitCitations(content).filter((part) => typeof part !== "string");
    for (const { index } of citations) {
      if (index >= 1 && index <= orderedPositionIds.length) {
        pushEntry(orderedPositionIds[index - 1], index);
      }
    }
    for (const { id } of citations) {
      if (id) pushEntry(id, positionIndexMap.get(id) || null);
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

  const getCitationLabel = ({ index, id }) => {
    const position = index ?? orderedPositionIds.indexOf(id) + 1;
    return position > 0
      ? t("artifact.sourceLabel", { index: position })
      : t("artifact.sourceLabelUnknown");
  };

  const renderInlineWithCitations = (text, keyPrefix) => {
    if (!text) return null;
    return splitCitations(text).map((part, idx) => {
      const key = `${keyPrefix}-seg-${idx}`;
      if (typeof part === "string") {
        return (
          <React.Fragment key={key}>
            <InlineMarkdown text={part} codeClassName="artifact-inline-code" />
          </React.Fragment>
        );
      }

      const label = getCitationLabel(part);
      if (!onSelectScrap) {
        return (
          <span key={key} className="artifact-cite-chip is-readonly">
            {label}
          </span>
        );
      }
      const targetId = part.id || orderedPositionIds[part.index - 1];
      const target =
        scrapMap?.get(targetId) || orderedSourceScraps.find((s) => s?.id === targetId) || null;
      if (!target) {
        return (
          <span key={key} className="artifact-cite-chip is-missing" title={missingLabel}>
            {label}
          </span>
        );
      }
      const targetTitle = target.title || t("common.unanalyzedScrap");
      return (
        <button
          key={key}
          type="button"
          className="artifact-cite-chip"
          title={targetTitle}
          aria-label={`${label}: ${targetTitle}`}
          onClick={(e) => {
            // 체크리스트 항목 안의 출처를 눌러도 체크 상태는 바뀌지 않아야 합니다.
            e.stopPropagation();
            onSelectScrap(target, e.currentTarget);
          }}
        >
          {label}
        </button>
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
    const body = replaceCitations(artifact.content, (cite) => `[${getCitationLabel(cite)}]`);
    const text = `# ${safeTitle}\n\n${body}`.trim();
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
                  onClick={(e) => onSelectScrap(scrap, e.currentTarget)}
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
                  <span className="artifact-source-title">{missingLabel}</span>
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
