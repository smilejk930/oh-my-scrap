import React, { useMemo } from "react";
import { ChefHat, Code2, PlayCircle, MapPin, ShoppingBag, RotateCcw, Check, Loader2, AlertCircle, Info } from "lucide-react";
import { extractYoutubeVideoId, openSafeUrl } from "../services/scraper";
import { useScraps } from "../context/ScrapContext";
import { getScrapStatusFlags } from "../utils/scrapStatus";
import { useTranslation } from "../i18n/useTranslation";
import AiReportButton from "./AiReportButton";

const TYPE_META = {
  recipe: {
    labelKey: "summary.typeRecipe",
    Icon: ChefHat,
    bg: "rgba(180, 118, 22, 0.10)",
    color: "#7C4E08",
    border: "rgba(180, 118, 22, 0.22)",
  },
  tech: {
    labelKey: "summary.typeTech",
    Icon: Code2,
    bg: "#dbeaea",
    color: "#016a71",
    border: "rgba(1, 106, 113, 0.22)",
  },
  video: {
    labelKey: "summary.typeVideo",
    Icon: PlayCircle,
    bg: "rgba(162, 53, 68, 0.09)",
    color: "#a23544",
    border: "rgba(162, 53, 68, 0.22)",
  },
  place: {
    labelKey: "summary.typePlace",
    Icon: MapPin,
    bg: "rgba(1, 107, 29, 0.09)",
    color: "#016b1d",
    border: "rgba(1, 107, 29, 0.22)",
  },
  product: {
    labelKey: "summary.typeProduct",
    Icon: ShoppingBag,
    bg: "#eef1f1",
    color: "#0b2833",
    border: "#d7dbdd",
  },
};

const VALID_TYPES = new Set(["general", "recipe", "tech", "video", "place", "product"]);

const inferContentTypeFromSummary = (summary = "") => {
  if (!summary) return "general";
  if (/\[(?:재료|만드는 법|Ingredients|Instructions|食材|制作步骤|材料|作り方)\]/i.test(summary)) return "recipe";
  if (/\[(?:핵심 문제|해결책·아키텍처|Core Problem|Solution & Architecture|核心问题|解决方案与架构|核心課題|解決策・アーキテクチャ)\]/i.test(summary)) return "tech";
  if (/\[(?:타임라인 요약|3줄 핵심 요약|Timeline|时间线摘要|三点核心摘要|タイムライン要約|3行要点)\]/i.test(summary)) return "video";
  if (/\[(?:위치·특징|추천 메뉴·팁|Location & Highlights|位置与特色|推荐与贴士|場所・特徴|おすすめ・ヒント)\]/i.test(summary)) return "place";
  if (/\[(?:핵심 스펙·특징|Key Specs & Features|Pros|核心规格与特点|优点|主なスペック・特徴|メリット)\]/i.test(summary)) return "product";
  return "general";
};

const parseSummarySections = (summary = "") => {
  const lines = String(summary).split(/\r?\n/);
  const sections = [];
  let current = { header: null, lines: [] };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    const headerMatch = trimmed.match(/^\[([^\]]+)\]$/);
    if (headerMatch) {
      if (current.header !== null || current.lines.length > 0) {
        sections.push(current);
      }
      current = { header: headerMatch[1].trim(), lines: [] };
    } else if (trimmed) {
      current.lines.push(trimmed);
    }
  }
  if (current.header !== null || current.lines.length > 0) {
    sections.push(current);
  }
  return sections;
};

const isChecklistSection = (header = "") => {
  const lower = header.toLowerCase();
  return (
    lower.includes("재료") ||
    lower.includes("ingredient") ||
    lower.includes("만드는 법") ||
    lower.includes("instruction") ||
    lower.includes("食材") ||
    lower.includes("配料") ||
    lower.includes("制作步骤") ||
    lower.includes("做法") ||
    lower.includes("步骤") ||
    lower.includes("材料") ||
    lower.includes("作り方") ||
    lower.includes("手順")
  );
};

const parseTimestampToSeconds = (ts) => {
  const parts = ts.split(":").map((n) => Number(n));
  if (parts.some((n) => Number.isNaN(n))) return null;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return null;
};

const renderTextWithTimestamps = (text, youtubeId, formatJumpTitle) => {
  const regex = /\[(\d{1,2}:\d{2}(?::\d{2})?)\]/g;
  const parts = [];
  let lastIndex = 0;
  let match;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    const ts = match[1];
    const seconds = parseTimestampToSeconds(ts);
    if (youtubeId && seconds !== null) {
      parts.push(
        <button
          key={`${match.index}-${ts}`}
          type="button"
          className="timestamp-pill"
          title={formatJumpTitle ? formatJumpTitle(ts) : `Jump to ${ts}`}
          onClick={(e) => {
            e.stopPropagation();
            openSafeUrl(`https://www.youtube.com/watch?v=${youtubeId}&t=${seconds}s`);
          }}
        >
          {ts}
        </button>
      );
    } else {
      parts.push(
        <span key={`${match.index}-${ts}`} className="timestamp-pill timestamp-pill-static">
          {ts}
        </span>
      );
    }
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }

  return parts.length > 0 ? parts : text;
};

const SmartSummaryView = ({ scrap, compact = false }) => {
  const { toggleCheckedItem, resetCheckedItems } = useScraps();
  const { t } = useTranslation();
  const fullSummary = scrap?.fullSummary || "";
  const scrapUrl = scrap?.url;
  const rawContentType = scrap?.contentType;
  const rawCheckedItems = scrap?.checkedItems;

  const youtubeId = useMemo(() => extractYoutubeVideoId(scrapUrl), [scrapUrl]);
  const formatJumpTitle = (ts) => t("summary.jumpTo", { time: ts });

  const effectiveType = useMemo(() => {
    if (rawContentType && VALID_TYPES.has(rawContentType) && rawContentType !== "general") {
      return rawContentType;
    }
    const inferred = inferContentTypeFromSummary(fullSummary);
    if (inferred !== "general") return inferred;
    return rawContentType || "general";
  }, [rawContentType, fullSummary]);

  const sections = useMemo(() => parseSummarySections(fullSummary), [fullSummary]);
  const hasStructuredHeaders = sections.some((s) => s.header !== null);
  const checkedSet = useMemo(
    () => new Set(Array.isArray(rawCheckedItems) ? rawCheckedItems : []),
    [rawCheckedItems]
  );
  const { status, isProcessing, isFailed } = getScrapStatusFlags(scrap);
  const errorMessage = typeof scrap?.errorMessage === "string" ? scrap.errorMessage.trim() : "";

  if (!fullSummary.trim()) {
    if (isProcessing) {
      return (
        <div className={`smart-summary-root ${compact ? "compact" : ""}`}>
          <div className="smart-summary-pending-box" role="status">
            <Loader2 size={15} className="animate-spin" aria-hidden="true" />
            <span>
              {t(status === "processing" ? "status.analyzingSummary" : "status.pendingSummary")}
            </span>
          </div>
        </div>
      );
    }

    if (isFailed && errorMessage) {
      return (
        <div className={`smart-summary-root ${compact ? "compact" : ""}`}>
          <div className="smart-summary-error-box" role="alert">
            <AlertCircle size={15} style={{ flexShrink: 0, marginTop: "1px" }} aria-hidden="true" />
            <span>{errorMessage}</span>
          </div>
        </div>
      );
    }

    if (errorMessage) {
      return (
        <div className={`smart-summary-root ${compact ? "compact" : ""}`}>
          <div className="smart-summary-notice-box" role="note">
            <Info size={15} style={{ flexShrink: 0, marginTop: "2px" }} aria-hidden="true" />
            <span>{errorMessage}</span>
          </div>
        </div>
      );
    }

    return (
      <p style={{ fontSize: "var(--fs-14)", color: "var(--text-secondary)", margin: 0 }}>
        {t("summary.noSummary")}
      </p>
    );
  }

  const typeBadge = TYPE_META[effectiveType] || null;
  const TypeIcon = typeBadge?.Icon;

  return (
    <div className={`smart-summary-root ${compact ? "compact" : ""}`}>
      {isFailed && errorMessage && (
        <div className="smart-summary-error-box" role="alert">
          <AlertCircle size={15} style={{ flexShrink: 0, marginTop: "1px" }} aria-hidden="true" />
          <span>{errorMessage}</span>
        </div>
      )}
      {typeBadge && (
        <div className="smart-summary-top-row">
          <span
            className="content-type-badge"
            style={{ background: typeBadge.bg, color: typeBadge.color, borderColor: typeBadge.border }}
          >
            <TypeIcon size={12} />
            <span>{t(typeBadge.labelKey)}</span>
          </span>
          {effectiveType === "recipe" && checkedSet.size > 0 && (
            <button
              type="button"
              className="recipe-reset-btn"
              onClick={(e) => {
                e.stopPropagation();
                resetCheckedItems(scrap.id);
              }}
              title={t("summary.resetChecklist")}
            >
              <RotateCcw size={12} />
              <span>{t("summary.resetWithCount", { count: checkedSet.size })}</span>
            </button>
          )}
        </div>
      )}

      {!hasStructuredHeaders ? (
        <p className="smart-summary-prose">
          {renderTextWithTimestamps(fullSummary, youtubeId, formatJumpTitle)}
        </p>
      ) : (
        <div className="smart-summary-sections">
          {sections.map((section, sIdx) => {
            const checklistMode = effectiveType === "recipe" && isChecklistSection(section.header || "");
            return (
              <div key={`${section.header || "intro"}-${sIdx}`} className="smart-summary-section">
                {section.header && (
                  <div className="smart-summary-section-header">{section.header}</div>
                )}
                <div className="smart-summary-section-body">
                  {section.lines.map((line, lIdx) => {
                    const isBullet = /^[-•*]\s+/.test(line);
                    const cleanLine = line.replace(/^[-•*]\s+/, "");

                    if (checklistMode) {
                      const itemKey = `${sIdx}:${lIdx}:${cleanLine.slice(0, 24)}`;
                      const isChecked = checkedSet.has(itemKey);
                      return (
                        <button
                          key={itemKey}
                          type="button"
                          className={`recipe-check-row ${isChecked ? "checked" : ""}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleCheckedItem(scrap, itemKey);
                          }}
                        >
                          <span className={`recipe-checkbox ${isChecked ? "checked" : ""}`}>
                            {isChecked && <Check size={11} strokeWidth={3} />}
                          </span>
                          <span className="recipe-check-text">
                            {renderTextWithTimestamps(cleanLine, youtubeId, formatJumpTitle)}
                          </span>
                        </button>
                      );
                    }

                    if (isBullet) {
                      return (
                        <div key={`${sIdx}-${lIdx}`} className="smart-summary-bullet">
                          <span className="smart-summary-bullet-dot">•</span>
                          <span>{renderTextWithTimestamps(cleanLine, youtubeId, formatJumpTitle)}</span>
                        </div>
                      );
                    }

                    return (
                      <p key={`${sIdx}-${lIdx}`} className="smart-summary-line">
                        {renderTextWithTimestamps(line, youtubeId, formatJumpTitle)}
                      </p>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
      {Boolean(fullSummary.trim()) && (
        <div className="ai-disclaimer-note summary">
          <span>{t("legal.aiDisclaimerSummary")}</span>
          <AiReportButton key={scrap.id} surface="summary" content={fullSummary} />
        </div>
      )}
    </div>
  );
};

export default SmartSummaryView;
