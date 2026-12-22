import React, { useEffect, useRef, useState } from "react";
import {
  Loader2,
  ExternalLink,
  User,
  CopyPlus,
  ArrowLeft,
  ArrowUp,
  Square,
  CheckSquare,
  FileText,
  Sparkles,
  StickyNote,
  Flag,
} from "lucide-react";
import { AnimatePresence } from "framer-motion";
import { getSharedSpace } from "../services/sharedSpaces";
import { openSafeUrl } from "../services/scraper";
import { SHARE_REPORT_REASONS, sendShareReport } from "../services/aiReports";
import { trackPublicShareView } from "../services/telemetry";
import { useTranslation } from "../i18n/useTranslation";
import { getOrderedLanguageOptions } from "../i18n/translations";
import { getSpaceColorTheme } from "../utils/spaceMeta";
import SpaceIcon from "./SpaceIcon";
import SpaceArtifactView from "./SpaceArtifactView";
import MarkdownContent from "./MarkdownContent";
import ReportDialog from "./ReportDialog";

const CONTENT_TYPE_LABEL_KEYS = {
  recipe: "summary.typeRecipe",
  tech: "summary.typeTech",
  video: "summary.typeVideo",
  place: "summary.typePlace",
  product: "summary.typeProduct",
};

const asText = (val) => (typeof val === "string" ? val : "");

const getHostname = (rawUrl) => {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./i, "");
  } catch {
    return "";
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

const getItemDomId = (idx) => `shared-item-${idx}`;

const scrollToElement = (el, block) => {
  const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  el.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block });
  el.focus({ preventScroll: true });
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

const PublicSpacePage = ({ shareId, user, onRequestClone, onGoHome }) => {
  const { language, setLanguage, t } = useTranslation();
  const [loadState, setLoadState] = useState(null); // { shareId, data, error }
  const [selectedArtifactIdx, setSelectedArtifactIdx] = useState(0);
  const [localChecked, setLocalChecked] = useState({});
  const [jumpedItemId, setJumpedItemId] = useState(null);
  const [isReportOpen, setIsReportOpen] = useState(false);
  const [reportedShareId, setReportedShareId] = useState(null);
  const jumpOriginRef = useRef(null);
  const trackedViewsRef = useRef(new Set());

  useEffect(() => {
    if (!shareId) return undefined;
    let cancelled = false;

    getSharedSpace(shareId)
      .then((data) => {
        if (cancelled) return;
        setLoadState({ shareId, data, error: false });
        if (data && !trackedViewsRef.current.has(shareId)) {
          trackedViewsRef.current.add(shareId);
          void trackPublicShareView(shareId);
        }
      })
      .catch((err) => {
        console.error("Failed to load shared space:", err);
        if (cancelled) return;
        setLoadState({ shareId, data: null, error: true });
      });

    return () => {
      cancelled = true;
    };
  }, [shareId]);

  const loading = Boolean(shareId) && loadState?.shareId !== shareId;
  const sharedSpace = loadState?.shareId === shareId ? loadState.data : null;

  const toggleCheck = (itemIdx, lineKey) => {
    const key = `${shareId}::${itemIdx}::${lineKey}`;
    setLocalChecked((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleSelectSource = (item, originEl) => {
    const card = document.getElementById(item.id);
    if (!card) return;
    jumpOriginRef.current = originEl;
    setJumpedItemId(item.id);
    scrollToElement(card, "start");
  };

  const handleReturnToInsight = () => {
    const originEl = jumpOriginRef.current;
    jumpOriginRef.current = null;
    setJumpedItemId(null);
    if (originEl?.isConnected) scrollToElement(originEl, "center");
  };

  const artifacts = (Array.isArray(sharedSpace?.artifacts) ? sharedSpace.artifacts : [])
    .filter((a) => a && typeof a === "object" && typeof a.content === "string")
    .map((a) => ({
      presetType: asText(a.presetType) || "executive_briefing",
      title: asText(a.title) || t("publicSpace.insightsHeading"),
      content: a.content,
      hasSourceRefs: Array.isArray(a.sourceRefs),
      sourceScrapIds: (Array.isArray(a.sourceRefs) ? a.sourceRefs : []).map((ref, idx) =>
        Number.isInteger(ref) && ref >= 0 ? getItemDomId(ref) : `unavailable-${idx + 1}`
      ),
    }));
  const items = (Array.isArray(sharedSpace?.items) ? sharedSpace.items : [])
    .map((item, snapshotIdx) => ({ item, snapshotIdx }))
    .filter(({ item }) => item && typeof item === "object")
    .map(({ item, snapshotIdx }) => ({
      id: getItemDomId(snapshotIdx),
      url: asText(item.url),
      title: asText(item.title) || t("common.untitled"),
      contentType: asText(item.contentType),
      fullSummary: asText(item.fullSummary),
      userNote: asText(item.userNote),
      tags: Array.isArray(item.tags)
        ? item.tags.filter((tag) => typeof tag === "string" && tag.trim()).map((tag) => tag.trim())
        : [],
    }));
  const itemMap = new Map(items.map((item) => [item.id, item]));
  const safeTitle = asText(sharedSpace?.title);
  const safeDescription = asText(sharedSpace?.description);
  const safeCuratorName = asText(sharedSpace?.curatorName);
  const safeArtifactIdx =
    selectedArtifactIdx >= 0 && selectedArtifactIdx < artifacts.length ? selectedArtifactIdx : 0;
  const activeArtifact = artifacts[safeArtifactIdx] || null;
  const theme = getSpaceColorTheme(asText(sharedSpace?.color));
  const updatedStr = formatDateShort(sharedSpace?.updatedAt);

  return (
    <div className="public-space-root">
      <header className="public-space-topbar">
        <div className="public-space-topbar-inner">
          <button
            type="button"
            className="public-space-brand-btn"
            onClick={onGoHome}
          >
            <img src="/icon-oh-my-scrap.png" alt="" className="brand-logo-mark" />
            <span>Oh My Scrap</span>
          </button>

          <div className="public-space-topbar-right">
            <div
              className="language-toggle"
              role="group"
              aria-label={t("tools.languageTitle")}
            >
              {getOrderedLanguageOptions(language).map((opt) => (
                <button
                  key={opt.code}
                  type="button"
                  className={`lang-btn ${language === opt.code ? "active" : ""}`}
                  aria-pressed={language === opt.code}
                  onClick={() => setLanguage(opt.code)}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {sharedSpace && (
              <button
                type="button"
                className="public-space-clone-btn"
                onClick={() => onRequestClone?.(sharedSpace)}
              >
                <CopyPlus size={14} aria-hidden="true" />
                <span>
                  {user ? t("publicSpace.cloneCtaSignedIn") : t("publicSpace.cloneCta")}
                </span>
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="public-space-main">
        {loading ? (
          <div className="public-space-status-card">
            <Loader2 className="animate-spin" size={28} color="var(--accent-color)" />
            <p>{t("common.loading")}</p>
          </div>
        ) : !sharedSpace ? (
          <div className="public-space-status-card">
            <h1 className="public-space-notfound-title">{t("publicSpace.notFoundTitle")}</h1>
            <p className="public-space-notfound-desc">{t("publicSpace.notFoundDesc")}</p>
            <button type="button" className="public-space-home-btn" onClick={onGoHome}>
              <ArrowLeft size={14} aria-hidden="true" />
              <span>{t("publicSpace.goHomeBtn")}</span>
            </button>
          </div>
        ) : (
          <div className="public-space-container">
            <section className="public-space-hero">
              <div className="public-space-hero-meta">
                <span
                  className="space-header-icon-box"
                  style={{
                    background: theme.bg,
                    color: theme.fg,
                    borderColor: theme.border,
                  }}
                >
                  <SpaceIcon iconKey={asText(sharedSpace.icon)} size={17} />
                </span>
                <span className="public-space-readonly-pill">{t("publicSpace.readonlyBadge")}</span>
                {safeCuratorName && (
                  <span className="public-space-curator-pill">
                    <User size={12} aria-hidden="true" />
                    <span>{t("publicSpace.curatedBy", { name: safeCuratorName })}</span>
                  </span>
                )}
                {updatedStr && <span className="public-space-date">{updatedStr}</span>}
              </div>

              <h1 className="public-space-title">{safeTitle}</h1>
              {safeDescription && (
                <p className="public-space-desc">{safeDescription}</p>
              )}
              <div className="public-space-stats">
                <span>{t("publicSpace.statsScraps", { count: items.length })}</span>
                {artifacts.length > 0 && (
                  <span>· {t("publicSpace.statsArtifacts", { count: artifacts.length })}</span>
                )}
              </div>
            </section>

            {artifacts.length > 0 && activeArtifact && (
              <section className="public-space-section">
                <div className="public-space-section-head">
                  <Sparkles size={15} color="var(--accent-color)" aria-hidden="true" />
                  <h2>{t("publicSpace.insightsHeading")}</h2>
                </div>

                {artifacts.length > 1 && (
                  <div className="public-space-artifact-tabs">
                    {artifacts.map((art, idx) => (
                      <button
                        key={`${art.title}-${idx}`}
                        type="button"
                        className={`public-space-artifact-tab ${safeArtifactIdx === idx ? "is-active" : ""}`}
                        onClick={() => {
                          setSelectedArtifactIdx(idx);
                          setJumpedItemId(null);
                        }}
                      >
                        <FileText size={13} aria-hidden="true" />
                        <span>{art.title}</span>
                      </button>
                    ))}
                  </div>
                )}

                <div className="public-space-artifact-panel">
                  <SpaceArtifactView
                    artifact={activeArtifact}
                    orderedSourceScraps={[]}
                    scrapMap={itemMap}
                    isSaved={false}
                    onSave={null}
                    onRegenerate={null}
                    onDelete={null}
                    onSelectScrap={activeArtifact.hasSourceRefs ? handleSelectSource : null}
                    missingSourceLabel={t("publicSpace.sourceNotShared")}
                    onShareWithArtifact={null}
                  />
                </div>
              </section>
            )}

            <section className="public-space-section">
              <div className="public-space-section-head">
                <h2>{t("publicSpace.scrapsHeading", { count: items.length })}</h2>
              </div>

              {items.length === 0 ? (
                <div className="public-space-empty">{t("publicSpace.emptyItems")}</div>
              ) : (
                <div className="public-space-items-grid">
                  {items.map((item, idx) => {
                    const host = getHostname(item.url);
                    const typeKey = CONTENT_TYPE_LABEL_KEYS[item.contentType];
                    const sections = parseSummarySections(item.fullSummary || "");
                    return (
                      <article
                        key={item.id}
                        id={item.id}
                        tabIndex={-1}
                        className={`public-space-card ${jumpedItemId === item.id ? "is-jump-target" : ""}`}
                      >
                        {jumpedItemId === item.id && (
                          <button
                            type="button"
                            className="public-space-return-btn"
                            onClick={handleReturnToInsight}
                          >
                            <ArrowUp size={14} aria-hidden="true" />
                            <span>{t("publicSpace.returnToInsight")}</span>
                          </button>
                        )}
                        <div className="public-space-card-head">
                          <div className="public-space-card-meta">
                            {typeKey && (
                              <span className="public-space-type-pill">{t(typeKey)}</span>
                            )}
                            {host && <span className="public-space-host">{host}</span>}
                          </div>
                          <button
                            type="button"
                            className="public-space-ext-btn"
                            onClick={() => openSafeUrl(item.url)}
                            aria-label={t("common.openOriginal")}
                            title={t("common.openOriginal")}
                          >
                            <ExternalLink size={14} aria-hidden="true" />
                          </button>
                        </div>

                        <h3 className="public-space-card-title">
                          <button
                            type="button"
                            className="public-space-card-link"
                            onClick={() => openSafeUrl(item.url)}
                          >
                            {item.title}
                          </button>
                        </h3>

                        {item.tags.length > 0 && (
                          <div className="public-space-tags">
                            {item.tags.map((tag, tIdx) => (
                              <span key={`${tag}-${tIdx}`} className="tag-badge">
                                {tag}
                              </span>
                            ))}
                          </div>
                        )}

                        {sections.length > 0 && (
                          <div className="public-space-summary">
                            {sections.map((sec, sIdx) => {
                              const checklist = sec.header && isChecklistSection(sec.header);
                              return (
                                <div key={`sec-${sIdx}`} className="public-space-summary-sec">
                                  {sec.header && (
                                    <div className="public-space-summary-label">{sec.header}</div>
                                  )}
                                  {checklist ? (
                                    <ul className="public-space-checklist">
                                      {sec.lines.map((rawLine, lIdx) => {
                                        const cleanLine = rawLine.replace(/^[-•*]\s*/, "");
                                        const checkKey = `${shareId}::${idx}::${sIdx}-${lIdx}`;
                                        const checked = Boolean(localChecked[checkKey]);
                                        return (
                                          <li key={checkKey}>
                                            <button
                                              type="button"
                                              className={`public-space-check-item ${checked ? "is-checked" : ""}`}
                                              onClick={() => toggleCheck(idx, `${sIdx}-${lIdx}`)}
                                            >
                                              {checked ? (
                                                <CheckSquare size={14} aria-hidden="true" />
                                              ) : (
                                                <Square size={14} aria-hidden="true" />
                                              )}
                                              <span>{cleanLine}</span>
                                            </button>
                                          </li>
                                        );
                                      })}
                                    </ul>
                                  ) : (
                                    <div className="public-space-summary-lines">
                                      {sec.lines.map((line, lIdx) => (
                                        <p key={`l-${lIdx}`}>{line}</p>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {item.userNote && (
                          <div className="public-space-curator-note">
                            <StickyNote size={13} aria-hidden="true" style={{ flexShrink: 0, marginTop: "2px" }} />
                            <div className="public-space-curator-note-body">
                              <div className="public-space-note-label">
                                {t("publicSpace.curatorNoteLabel")}
                              </div>
                              <MarkdownContent
                                content={item.userNote}
                                variant="note"
                                preserveLineBreaks
                                className="public-space-curator-note-content"
                              />
                            </div>
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}
            </section>

            <button
              type="button"
              className="ai-report-link public-space-report-btn"
              disabled={reportedShareId === shareId}
              onClick={() => setIsReportOpen(true)}
            >
              <Flag size={13} aria-hidden="true" />
              <span>{t(reportedShareId === shareId ? "report.sentBtn" : "report.shareBtn")}</span>
            </button>
          </div>
        )}
      </main>

      <AnimatePresence>
        {isReportOpen && sharedSpace && (
          <ReportDialog
            title={t("report.shareTitle")}
            reasons={SHARE_REPORT_REASONS}
            privacyNote={t("report.sharePrivacyNote")}
            onSubmit={(report) => sendShareReport({ shareId, ...report })}
            onClose={() => setIsReportOpen(false)}
            onSent={() => {
              setReportedShareId(shareId);
              setIsReportOpen(false);
            }}
          />
        )}
      </AnimatePresence>

      {sharedSpace && (
        <div className="public-space-bottom-cta">
          <div className="public-space-bottom-cta-inner">
            <div className="public-space-bottom-copy">
              <strong>{t("publicSpace.bottomBannerTitle")}</strong>
              <span>{t("publicSpace.bottomBannerDesc")}</span>
            </div>
            <button
              type="button"
              className="public-space-clone-btn"
              onClick={() => onRequestClone?.(sharedSpace)}
            >
              <CopyPlus size={15} aria-hidden="true" />
              <span>
                {user ? t("publicSpace.cloneCtaSignedIn") : t("publicSpace.cloneCta")}
              </span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default PublicSpacePage;
