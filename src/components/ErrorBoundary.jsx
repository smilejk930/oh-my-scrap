import React from "react";
import { reportClientError } from "../services/errorReport";
import { resolveInitialLanguage, translate } from "../i18n/translations";
import { buildFeedbackMailto } from "../utils/feedbackMail";

// 오류가 난 컨텍스트에 기대지 않도록 언어를 직접 읽습니다.
const readLanguage = () => {
  let stored = null;
  try {
    stored = window.localStorage.getItem("oms_language");
  } catch {
    // storage unavailable
  }
  return resolveInitialLanguage(stored, window.navigator.languages);
};

/** 화면을 그리다 오류가 나면 흰 화면 대신 다시 열기와 의견 보내기를 보여줍니다. */
class ErrorBoundary extends React.Component {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error) {
    reportClientError("render", error);
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    const language = readLanguage();
    return (
      <div className="login-shell" lang={language}>
        <main className="login-main">
          <div className="login-signin-card consent-card update-card" role="alert">
            <img src="/icon-oh-my-scrap.png" alt="" className="login-brand-mark" />
            <h1 className="consent-title">{translate(language, "crash.title")}</h1>
            <p className="login-tagline">{translate(language, "crash.message")}</p>
            <button
              type="button"
              className="btn consent-submit"
              onClick={() => window.location.reload()}
            >
              {translate(language, "crash.reload")}
            </button>
            <a
              className="consent-link"
              href={buildFeedbackMailto({
                subject: translate(language, "crash.mailSubject"),
                context: window.navigator.userAgent,
              })}
            >
              {translate(language, "feedback.title")}
            </a>
          </div>
        </main>
      </div>
    );
  }
}

export default ErrorBoundary;
