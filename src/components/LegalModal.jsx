import React, { useEffect, useRef } from "react";
import { motion } from "framer-motion";
import { ArrowLeft, X, ShieldCheck, FileText, Bot } from "lucide-react";
import { useTranslation } from "../i18n/useTranslation";
import { getLegalDocument } from "../i18n/legalContent";
import { getOrderedLanguageOptions } from "../i18n/translations";
import { openExternalUrl } from "../utils/externalLink";
import { useScrollTopOnChange } from "../utils/useScrollTopOnChange";

const URL_SPLIT_REGEX = /(https:\/\/[\w./?=&%#-]*[\w/])/;

const LinkedText = ({ text }) =>
  text.split(URL_SPLIT_REGEX).map((part, idx) =>
    idx % 2 === 1 ? (
      <a
        key={idx}
        href={part}
        target="_blank"
        rel="noopener noreferrer"
        onClick={(e) => {
          e.preventDefault();
          openExternalUrl(part);
        }}
      >
        {part}
      </a>
    ) : (
      part
    )
  );

const LegalDocumentSections = ({ doc }) => (
  <div className="legal-doc-body">
    <div className="legal-doc-meta">
      <p className="legal-doc-subtitle">{doc.subtitle}</p>
      <span className="legal-doc-updated">{doc.updatedLabel}</span>
    </div>
    {doc.sections.map((section) => (
      <section key={section.heading} className="legal-doc-section">
        <h3>{section.heading}</h3>
        {section.paragraphs.map((p, idx) => (
          <p key={idx}><LinkedText text={p} /></p>
        ))}
        {section.codeBlock && (
          <pre className="legal-code-block">
            <code>{section.codeBlock}</code>
          </pre>
        )}
      </section>
    ))}
  </div>
);

export const LegalPage = ({ docType = "privacy", onSwitchDoc, onBack }) => {
  const { language, setLanguage, t } = useTranslation();
  const doc = getLegalDocument(docType, language);

  return (
    <div className="legal-page-shell">
      <header className="legal-page-topbar">
        <div className="legal-page-topbar-inner">
          <div className="legal-page-brand-group">
            <button type="button" className="legal-back-btn" onClick={onBack}>
              <ArrowLeft size={15} />
              <span>{t("legal.backToApp")}</span>
            </button>
            <div className="brand-lockup" aria-hidden="true">
              <img src="/icon-oh-my-scrap.png" alt="" className="brand-logo-mark" />
              <span className="legal-brand-name">Oh My Scrap</span>
            </div>
          </div>

          <div className="legal-page-controls">
            <div className="legal-doc-tabs" role="tablist" aria-label={t("legal.sectionTitle")}>
              <button
                type="button"
                role="tab"
                aria-selected={docType === "terms"}
                className={`legal-doc-tab ${docType === "terms" ? "active" : ""}`}
                onClick={() => onSwitchDoc("terms")}
              >
                <FileText size={13} />
                <span>{t("legal.terms")}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={docType === "privacy"}
                className={`legal-doc-tab ${docType === "privacy" ? "active" : ""}`}
                onClick={() => onSwitchDoc("privacy")}
              >
                <ShieldCheck size={13} />
                <span>{t("legal.privacy")}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={docType === "bot"}
                className={`legal-doc-tab ${docType === "bot" ? "active" : ""}`}
                onClick={() => onSwitchDoc("bot")}
              >
                <Bot size={13} />
                <span>{t("legal.botPolicy")}</span>
              </button>
            </div>

            <div className="language-toggle" role="group" aria-label={t("tools.languageTitle")}>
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
          </div>
        </div>
      </header>

      <main className="legal-page-main">
        <article className="legal-page-card">
          <h1 className="legal-page-title">{doc.title}</h1>
          <LegalDocumentSections doc={doc} />
        </article>
      </main>
    </div>
  );
};

export const LegalModal = ({ docType = "privacy", onSwitchDoc, onClose }) => {
  const { language, t } = useTranslation();
  const doc = getLegalDocument(docType, language);
  const scrollRef = useRef(null);
  useScrollTopOnChange(docType, scrollRef);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key !== "Escape") return;
      // 프로필·도구 모달 위에 열리므로, 아래 모달까지 함께 닫히지 않게 먼저 처리합니다.
      e.stopPropagation();
      onClose();
    };
    document.addEventListener("keydown", handleKeyDown, true);
    return () => document.removeEventListener("keydown", handleKeyDown, true);
  }, [onClose]);

  return (
    <motion.div
      className="dialog-overlay"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <motion.div
        className="dialog-box legal-modal-box"
        role="dialog"
        aria-modal="true"
        aria-labelledby="legal-modal-title"
        initial={{ opacity: 0, y: 36 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 36 }}
        transition={{ type: "spring", damping: 26, stiffness: 280 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="dialog-header">
          <h2 id="legal-modal-title">{doc.title}</h2>
          <button
            type="button"
            onClick={onClose}
            className="icon-circle-btn"
            aria-label={t("common.close")}
          >
            <X size={16} />
          </button>
        </div>

        <div className="legal-doc-tabs" role="tablist" aria-label={t("legal.sectionTitle")}>
          <button
            type="button"
            role="tab"
            aria-selected={docType === "terms"}
            className={`legal-doc-tab ${docType === "terms" ? "active" : ""}`}
            onClick={() => onSwitchDoc("terms")}
          >
            <FileText size={13} />
            <span>{t("legal.terms")}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={docType === "privacy"}
            className={`legal-doc-tab ${docType === "privacy" ? "active" : ""}`}
            onClick={() => onSwitchDoc("privacy")}
          >
            <ShieldCheck size={13} />
            <span>{t("legal.privacy")}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={docType === "bot"}
            className={`legal-doc-tab ${docType === "bot" ? "active" : ""}`}
            onClick={() => onSwitchDoc("bot")}
          >
            <Bot size={13} />
            <span>{t("legal.botPolicy")}</span>
          </button>
        </div>

        <div ref={scrollRef} className="legal-modal-scroll">
          <LegalDocumentSections doc={doc} />
        </div>
      </motion.div>
    </motion.div>
  );
};
