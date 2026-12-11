import React, { useMemo, useState } from "react";
import {
  ChefHat,
  Code2,
  PlayCircle,
  MapPin,
  ShoppingBag,
  Check,
  Sparkles,
  Globe,
} from "lucide-react";
import { useTranslation } from "../i18n/useTranslation";
import {
  ONBOARDING_DOMAIN_ORDER,
  getOnboardingSamples,
} from "../i18n/onboardingSamples";

const DOMAIN_ICONS = {
  recipe: ChefHat,
  tech: Code2,
  video: PlayCircle,
  place: MapPin,
  product: ShoppingBag,
};

const parsePreviewSections = (summary = "") => {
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

const isPreviewChecklistHeader = (header = "") => {
  const lower = header.toLowerCase();
  return (
    lower.includes("재료") ||
    lower.includes("ingredient") ||
    lower.includes("만드는 법") ||
    lower.includes("instruction") ||
    lower.includes("食材") ||
    lower.includes("制作步骤") ||
    lower.includes("材料") ||
    lower.includes("作り方")
  );
};

const renderPreviewTimestamps = (text) => {
  const regex = /\[(\d{1,2}:\d{2}(?::\d{2})?)\]/g;
  const parts = [];
  let lastIndex = 0;
  let match;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    const ts = match[1];
    parts.push(
      <span key={`${match.index}-${ts}`} className="timestamp-pill timestamp-pill-static">
        {ts}
      </span>
    );
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }

  return parts.length > 0 ? parts : text;
};

const LoginOnboardingPreview = () => {
  const { language, t } = useTranslation();
  const [activeDomain, setActiveDomain] = useState("recipe");
  const [checkedKeys, setCheckedKeys] = useState(() => new Set(["1:0"]));

  const samples = useMemo(() => getOnboardingSamples(language), [language]);
  const sample = samples[activeDomain] || samples.recipe;
  const sections = useMemo(() => parsePreviewSections(sample.fullSummary), [sample.fullSummary]);
  const ActiveIcon = DOMAIN_ICONS[sample.domain] || Sparkles;

  const toggleSampleCheck = (key) => {
    setCheckedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  return (
    <section
      className="login-onboarding-panel"
      aria-label={t("onboarding.heading")}
    >
      <div className="login-onboarding-intro">
        <span className="onboarding-badge">
          <Sparkles size={12} aria-hidden="true" />
          <span>{t("onboarding.badge")}</span>
        </span>
        <h2 className="onboarding-heading">{t("onboarding.heading")}</h2>
        <p className="onboarding-subtitle">{t("onboarding.subtitle")}</p>
      </div>

      <div
        className="onboarding-domain-tabs"
        role="tablist"
        aria-label={t("onboarding.tabsAriaLabel")}
      >
        {ONBOARDING_DOMAIN_ORDER.map((domainKey) => {
          const item = samples[domainKey];
          const Icon = DOMAIN_ICONS[domainKey] || Sparkles;
          const isActive = activeDomain === domainKey;
          return (
            <button
              key={domainKey}
              type="button"
              role="tab"
              aria-selected={isActive}
              className={`onboarding-domain-tab ${isActive ? "is-active" : ""}`}
              onClick={() => setActiveDomain(domainKey)}
            >
              <Icon size={13} aria-hidden="true" />
              <span>{t(item.domainLabelKey)}</span>
            </button>
          );
        })}
      </div>

      <div className="onboarding-preview-card" role="tabpanel">
        <div className="onboarding-sample-header">
          <div className="onboarding-sample-top-meta">
            <span className={`onboarding-domain-pill is-${sample.domain}`}>
              <ActiveIcon size={12} aria-hidden="true" />
              <span>{t(sample.domainLabelKey)}</span>
            </span>
            <span className="onboarding-host-pill">
              <Globe size={11} aria-hidden="true" />
              <span>{sample.sourceHost}</span>
            </span>
          </div>

          <h3 className="onboarding-sample-title">{sample.title}</h3>

          <div className="onboarding-sample-tags">
            {sample.tags.map((tag) => (
              <span key={tag} className="item-tag-pill static">
                #{tag}
              </span>
            ))}
          </div>
        </div>

        <div className="smart-summary-root compact onboarding-summary-body">
          <div className="smart-summary-sections">
            {sections.map((section, sIdx) => {
              const checklistMode =
                sample.domain === "recipe" && isPreviewChecklistHeader(section.header || "");
              return (
                <div
                  key={`${sample.domain}-${section.header || sIdx}`}
                  className="smart-summary-section"
                >
                  {section.header && (
                    <div className="smart-summary-section-header">{section.header}</div>
                  )}
                  <div className="smart-summary-section-body">
                    {section.lines.map((line, lIdx) => {
                      const isBullet = /^[-•*]\s+/.test(line);
                      const cleanLine = line.replace(/^[-•*]\s+/, "");

                      if (checklistMode) {
                        const key = `${sIdx}:${lIdx}`;
                        const isChecked = checkedKeys.has(key);
                        return (
                          <button
                            key={key}
                            type="button"
                            className={`recipe-check-row ${isChecked ? "checked" : ""}`}
                            onClick={() => toggleSampleCheck(key)}
                            aria-pressed={isChecked}
                          >
                            <span className={`recipe-checkbox ${isChecked ? "checked" : ""}`}>
                              {isChecked && <Check size={11} strokeWidth={3} />}
                            </span>
                            <span className="recipe-check-text">{cleanLine}</span>
                          </button>
                        );
                      }

                      if (isBullet) {
                        return (
                          <div key={`${sIdx}-${lIdx}`} className="smart-summary-bullet">
                            <span className="smart-summary-bullet-dot">•</span>
                            <span>{renderPreviewTimestamps(cleanLine)}</span>
                          </div>
                        );
                      }

                      return (
                        <p key={`${sIdx}-${lIdx}`} className="smart-summary-line">
                          {renderPreviewTimestamps(line)}
                        </p>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="onboarding-preview-footer">
          {activeDomain === "recipe"
            ? t("onboarding.interactiveHint")
            : t("onboarding.sampleFootnote")}
        </div>
      </div>
    </section>
  );
};

export default LoginOnboardingPreview;
