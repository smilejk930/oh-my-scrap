import React from "react";
import { useTranslation } from "../i18n/useTranslation";

/** 서버가 더 이상 지원하지 않는 버전의 앱에서 앱 대신 표시하는 화면입니다. */
const UpdateGate = ({ onUpdate }) => {
  const { t } = useTranslation();
  return (
    <div className="login-shell">
      <main className="login-main">
        <div className="login-signin-card consent-card update-card">
          <img src="/icon-oh-my-scrap.png" alt="" className="login-brand-mark" />
          <h1 className="consent-title">{t("update.title")}</h1>
          <p className="login-tagline">{t("update.message")}</p>
          <button type="button" className="btn consent-submit" onClick={onUpdate}>
            {t("update.action")}
          </button>
        </div>
      </main>
    </div>
  );
};

export default UpdateGate;
