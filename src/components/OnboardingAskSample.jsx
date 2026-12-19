import React from "react";
import { ChefHat } from "lucide-react";
import { useTranslation } from "../i18n/useTranslation";
import { getOnboardingAskSample } from "../i18n/onboardingSamples";

/** 출처가 붙은 답변 예시. 미리 만든 내용이며 서버를 호출하지 않습니다. */
const OnboardingAskSample = () => {
  const { language, t } = useTranslation();
  const { question, answer, source } = getOnboardingAskSample(language);

  return (
    <div className="onboarding-ask">
      <p className="onboarding-ask-question">{question}</p>
      <div className="onboarding-ask-answer">
        <p>{answer}</p>
        <div className="ask-sources-block">
          <div className="ask-sources-label">{t("onboarding.sourceLabel")}</div>
          <div className="onboarding-ask-source">
            <ChefHat size={15} aria-hidden="true" />
            <span className="ask-source-info">
              <span className="ask-source-title">{source.title}</span>
              <span className="ask-source-date">{source.sourceHost}</span>
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};

export default OnboardingAskSample;
