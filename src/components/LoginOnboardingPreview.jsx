import React from "react";
import { useTranslation } from "../i18n/useTranslation";
import OnboardingScenes from "./OnboardingScenes";

const LoginOnboardingPreview = () => {
  const { t } = useTranslation();
  return (
    <section className="login-onboarding-panel" aria-label={t("onboarding.heading")}>
      <h2 className="onboarding-heading">{t("onboarding.heading")}</h2>
      <OnboardingScenes />
    </section>
  );
};

export default LoginOnboardingPreview;
