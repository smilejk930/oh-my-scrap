import React, { useState } from "react";
import { Clipboard, MessageSquare } from "lucide-react";
import { useTranslation } from "../i18n/useTranslation";
import OnboardingSampleCard from "./OnboardingSampleCard";
import OnboardingAskSample from "./OnboardingAskSample";

/** 저장한 스크랩이 없을 때의 첫 화면. 예시는 저장되지 않고 AI 횟수도 쓰지 않습니다. */
const FirstSaveWelcome = ({ onAddClick }) => {
  const { t } = useTranslation();
  const [isSampleOpen, setIsSampleOpen] = useState(false);
  const [isAnswerOpen, setIsAnswerOpen] = useState(false);

  return (
    <section className="first-save-welcome">
      <h2 className="onboarding-heading">{t("welcome.title")}</h2>
      <p className="first-save-desc">{t("welcome.desc")}</p>
      <div className="first-save-actions">
        <button type="button" className="first-save-btn is-primary" onClick={onAddClick}>
          <Clipboard size={15} aria-hidden="true" />
          <span>{t("welcome.pasteBtn")}</span>
        </button>
        <button
          type="button"
          className="first-save-btn"
          aria-expanded={isSampleOpen}
          onClick={() => setIsSampleOpen((prev) => !prev)}
        >
          {t(isSampleOpen ? "welcome.closeSampleBtn" : "welcome.sampleBtn")}
        </button>
      </div>

      {isSampleOpen && (
        <div className="first-save-sample">
          <p className="first-save-sample-note">{t("welcome.sampleNote")}</p>
          <OnboardingSampleCard />
          {isAnswerOpen ? (
            <OnboardingAskSample />
          ) : (
            <button type="button" className="first-save-btn" onClick={() => setIsAnswerOpen(true)}>
              <MessageSquare size={15} aria-hidden="true" />
              <span>{t("welcome.sampleAskBtn")}</span>
            </button>
          )}
        </div>
      )}
    </section>
  );
};

export default FirstSaveWelcome;
