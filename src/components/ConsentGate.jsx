import React, { useEffect, useState } from "react";
import { AnimatePresence } from "framer-motion";
import { AlertCircle, Loader2, Share2, CopyPlus } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useSignOut } from "../context/useSignOut";
import { useFeedback } from "../context/FeedbackContext";
import { useTranslation } from "../i18n/useTranslation";
import { getOrderedLanguageOptions } from "../i18n/translations";
import { LegalModal } from "./LegalModal";
import ProfileModal from "./ProfileModal";

const SLOW_CHECK_MS = 5000;

const useLeaveButton = (leave) => {
  const { toast } = useFeedback();
  const { t } = useTranslation();
  return async () => {
    try {
      await leave();
    } catch (error) {
      console.error("Failed to sign out:", error);
      toast.error(t("auth.signOutError"));
    }
  };
};

/**
 * 동의 여부를 서버에서 확인하는 동안 앱 대신 표시합니다. 확인이 늦어지면 다시 시도하거나 로그아웃할 수 있습니다.
 */
export const ConsentChecking = () => {
  const { t } = useTranslation();
  const handleSignOut = useLeaveButton(useSignOut());
  const [isSlow, setIsSlow] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setIsSlow(true), SLOW_CHECK_MS);
    return () => clearTimeout(timer);
  }, []);

  return (
    <div className="login-shell">
      <main className="login-main consent-checking" role="status">
        <Loader2 size={22} className="animate-spin" aria-hidden="true" />
        <p>{isSlow ? t("consent.checkingSlow") : t("consent.checking")}</p>
        {isSlow && (
          <div className="consent-exit">
            <button type="button" className="consent-link" onClick={() => window.location.reload()}>
              {t("consent.retry")}
            </button>
            <span aria-hidden="true">·</span>
            <button type="button" className="consent-link" onClick={handleSignOut}>
              {t("auth.signOut")}
            </button>
          </div>
        )}
      </main>
    </div>
  );
};

/**
 * 현재 약관 버전에 동의하지 않은 로그인 사용자에게 앱 대신 표시하는 화면입니다.
 * 신규 사용자는 동의해야 가입이 완료되고, 취소하면 로그인하면서 만들어진 계정도 삭제됩니다.
 * 기존 사용자는 동의하지 않아도 로그아웃하거나 계정을 삭제할 수 있습니다.
 */
const ConsentGate = ({ pendingAction = "" }) => {
  const { acceptTerms, cancelSignup, isNewAccount } = useAuth();
  const handleSignOut = useLeaveButton(useSignOut());
  const handleCancelSignup = useLeaveButton(cancelSignup);
  const { language, setLanguage, t } = useTranslation();
  const [ageChecked, setAgeChecked] = useState(false);
  const [termsChecked, setTermsChecked] = useState(false);
  const [privacyChecked, setPrivacyChecked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [legalDoc, setLegalDoc] = useState(null);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const allChecked = ageChecked && termsChecked && privacyChecked;

  const handleAccept = async (e) => {
    e.preventDefault();
    if (!allChecked || saving) return;
    setSaving(true);
    setErrorMsg("");
    try {
      // 서버에 저장되면 설정 구독이 갱신되어 이 화면이 사라집니다.
      await acceptTerms();
    } catch (error) {
      console.error("Failed to save consent:", error);
      setErrorMsg(t("consent.saveError"));
      setSaving(false);
    }
  };

  return (
    <div className="login-shell">
      <main className="login-main">
        <form className="login-signin-card consent-card" onSubmit={handleAccept}>
          <img src="/icon-oh-my-scrap.png" alt="" className="login-brand-mark" />
          <h1 className="consent-title">{isNewAccount ? t("consent.signupTitle") : t("consent.title")}</h1>
          <p className="login-tagline">{isNewAccount ? t("consent.signupSubtitle") : t("consent.subtitle")}</p>

          {pendingAction && (
            <div className="login-share-notice">
              {pendingAction === "clone" ? (
                <CopyPlus size={14} aria-hidden="true" />
              ) : (
                <Share2 size={14} aria-hidden="true" />
              )}
              <span>{t("consent.pendingNotice")}</span>
            </div>
          )}

          <div className="consent-checks">
            <label className="consent-check">
              <input
                type="checkbox"
                checked={ageChecked}
                onChange={(e) => setAgeChecked(e.target.checked)}
                disabled={saving}
              />
              <span>{t("consent.ageLabel")}</span>
            </label>
            <div className="consent-check-row">
              <label className="consent-check">
                <input
                  type="checkbox"
                  checked={termsChecked}
                  onChange={(e) => setTermsChecked(e.target.checked)}
                  disabled={saving}
                />
                <span>{t("consent.termsLabel")}</span>
              </label>
              <button type="button" className="consent-link" onClick={() => setLegalDoc("terms")}>
                {t("consent.view")}
              </button>
            </div>
            <div className="consent-check-row">
              <label className="consent-check">
                <input
                  type="checkbox"
                  checked={privacyChecked}
                  onChange={(e) => setPrivacyChecked(e.target.checked)}
                  disabled={saving}
                />
                <span>{t("consent.privacyLabel")}</span>
              </label>
              <button type="button" className="consent-link" onClick={() => setLegalDoc("privacy")}>
                {t("consent.view")}
              </button>
            </div>
          </div>

          <div className="consent-notice">
            <p>{t("consent.privacyNotice")}</p>
            <p>{t("consent.aiNotice")}</p>
          </div>

          {errorMsg && (
            <div className="profile-error-banner" role="alert">
              <AlertCircle size={15} style={{ flexShrink: 0 }} />
              <span>{errorMsg}</span>
            </div>
          )}

          <button
            type="submit"
            className="btn consent-submit"
            disabled={!allChecked || saving}
          >
            {saving
              ? t("consent.saving")
              : isNewAccount
                ? t("consent.signupAccept")
                : t("consent.accept")}
          </button>

          <div className="consent-exit">
            {isNewAccount ? (
              <button
                type="button"
                className="consent-link"
                onClick={handleCancelSignup}
                disabled={saving}
              >
                {t("consent.cancelSignup")}
              </button>
            ) : (
              <>
                <button type="button" className="consent-link" onClick={handleSignOut}>
                  {t("auth.signOut")}
                </button>
                <span aria-hidden="true">·</span>
                <button type="button" className="consent-link" onClick={() => setIsDeleteOpen(true)}>
                  {t("account.deleteTrigger")}
                </button>
              </>
            )}
          </div>
        </form>

        <div className="login-footer">
          <div
            className="language-toggle login-lang-toggle"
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
        </div>
      </main>

      <AnimatePresence>
        {isDeleteOpen && (
          <ProfileModal
            initialShowDelete
            onClose={() => setIsDeleteOpen(false)}
            onOpenLegal={setLegalDoc}
          />
        )}
      </AnimatePresence>
      <AnimatePresence>
        {legalDoc && (
          <LegalModal docType={legalDoc} onSwitchDoc={setLegalDoc} onClose={() => setLegalDoc(null)} />
        )}
      </AnimatePresence>
    </div>
  );
};

export default ConsentGate;
