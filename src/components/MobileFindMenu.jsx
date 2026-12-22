import React, { useEffect, useId, useRef, useState } from "react";
import { Search, Sparkles, X } from "lucide-react";
import { useTranslation } from "../i18n/useTranslation";
import { pushBackHandler } from "../native/backButton";

/**
 * 모바일 하단의 찾기 버튼. 누르면 위로 'AI에게 묻기'와 '검색'이 펼쳐집니다.
 * `forcedOpen`은 튜토리얼이 단계에 맞춰 여닫을 때만 씁니다.
 */
const MobileFindMenu = ({ onOpenSearch, onOpenAskAi, forcedOpen }) => {
  const { t } = useTranslation();
  const [isRequested, setIsOpen] = useState(false);
  const isOpen = forcedOpen ?? isRequested;
  const toggleRef = useRef(null);
  const optionsId = useId();

  useEffect(() => {
    if (!isOpen) return undefined;
    const removeBackHandler = pushBackHandler(() => setIsOpen(false));
    const handleKeyDown = (e) => {
      if (e.key !== "Escape") return;
      setIsOpen(false);
      toggleRef.current?.focus();
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      removeBackHandler();
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  const choose = (action) => {
    setIsOpen(false);
    action();
  };

  return (
    <>
      {isOpen && !forcedOpen && (
        <div className="mobile-find-backdrop" onClick={() => setIsOpen(false)} aria-hidden="true" />
      )}
      <button
        ref={toggleRef}
        type="button"
        className={`mobile-find-btn ${isOpen ? "is-open" : ""}`}
        onClick={() => setIsOpen((open) => !open)}
        title={t("nav.findMenu")}
        aria-label={t("nav.findMenu")}
        aria-expanded={isOpen}
        aria-controls={isOpen ? optionsId : undefined}
      >
        {isOpen ? (
          <X key="close" size={20} className="mobile-find-icon" aria-hidden="true" />
        ) : (
          <span key="find" className="mobile-find-icon">
            <Search size={19} aria-hidden="true" />
            <Sparkles size={11} className="mobile-find-spark" aria-hidden="true" />
          </span>
        )}
      </button>
      {isOpen && (
        <div id={optionsId} className="mobile-find-options" data-tour="ask" role="group" aria-label={t("nav.findMenu")}>
          <button type="button" className="mobile-find-option is-ai" onClick={() => choose(onOpenAskAi)}>
            <Sparkles size={17} aria-hidden="true" />
            <span>{t("list.askAi")}</span>
          </button>
          <button type="button" className="mobile-find-option" onClick={() => choose(onOpenSearch)}>
            <Search size={17} aria-hidden="true" />
            <span>{t("list.searchShort")}</span>
          </button>
        </div>
      )}
    </>
  );
};

export default MobileFindMenu;
