import React from "react";
import { Clipboard } from "lucide-react";
import { useTranslation } from "../i18n/useTranslation";

/** 저장한 스크랩이 없을 때의 첫 화면. 사용법은 실제 화면 위의 튜토리얼로 다시 볼 수 있습니다. */
const FirstSaveWelcome = ({ onAddClick, onOpenGuide }) => {
  const { t } = useTranslation();

  return (
    <section className="first-save-welcome">
      <h2 className="onboarding-heading">{t("welcome.title")}</h2>
      <p className="first-save-desc">{t("welcome.desc")}</p>
      <div className="first-save-actions">
        <button type="button" className="first-save-btn is-primary" onClick={onAddClick}>
          <Clipboard size={15} aria-hidden="true" />
          <span>{t("welcome.pasteBtn")}</span>
        </button>
      </div>
      <button type="button" className="first-save-guide-link" onClick={onOpenGuide}>
        {t("welcome.guideBtn")}
      </button>
    </section>
  );
};

export default FirstSaveWelcome;
