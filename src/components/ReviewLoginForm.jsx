import React, { useState } from "react";
import { useAuth } from "../context/AuthContext";
import { useTranslation } from "../i18n/useTranslation";

/** Google 로그인이 막히는 스토어 심사자를 위한 로그인입니다. 앱의 로그인 화면에만 표시합니다. */
const ReviewLoginForm = () => {
  const { loginForReview } = useAuth();
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [id, setId] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [errorKey, setErrorKey] = useState("");

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setErrorKey("");
    try {
      await loginForReview({ id, password });
    } catch (error) {
      console.error("Review sign-in failed:", error);
      setErrorKey(error?.code === "INVALID_CREDENTIALS" ? "auth.reviewWrong" : "auth.reviewError");
      setBusy(false);
    }
  };

  return (
    <div className="review-login">
      <button
        type="button"
        className="review-login-toggle"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
      >
        {t("auth.reviewSignIn")}
      </button>
      {open && (
        <form className="review-login-form" onSubmit={handleSubmit}>
          <input
            type="text"
            className="review-login-input"
            aria-label={t("auth.reviewId")}
            placeholder={t("auth.reviewId")}
            value={id}
            onChange={(event) => setId(event.target.value)}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            autoComplete="username"
            required
          />
          <input
            type="password"
            className="review-login-input"
            aria-label={t("auth.reviewPassword")}
            placeholder={t("auth.reviewPassword")}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete="current-password"
            required
          />
          {errorKey && (
            <p className="review-login-error" role="alert">
              {t(errorKey)}
            </p>
          )}
          <button type="submit" className="login-google-btn" disabled={busy}>
            {t("auth.reviewSubmit")}
          </button>
        </form>
      )}
    </div>
  );
};

export default ReviewLoginForm;
