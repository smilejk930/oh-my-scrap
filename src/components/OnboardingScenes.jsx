import React from "react";
import { Check, Link2 } from "lucide-react";
import { useTranslation } from "../i18n/useTranslation";
import { getOnboardingAskSample } from "../i18n/onboardingSamples";
import OnboardingSampleCard from "./OnboardingSampleCard";
import OnboardingAskSample from "./OnboardingAskSample";

/** 저장 → 정리 → 질문 세 장면. 로그인 전 화면과 도구 메뉴의 사용법에서 함께 씁니다. */
const OnboardingScenes = () => {
  const { language, t } = useTranslation();
  const { source } = getOnboardingAskSample(language);

  const scenes = [
    {
      key: "save",
      content: (
        <div className="onboarding-save-row">
          <Link2 size={15} aria-hidden="true" />
          <span className="onboarding-save-url">{source.sourceHost}/udon</span>
          <span className="onboarding-save-done">
            <Check size={12} strokeWidth={3} aria-hidden="true" />
            {t("onboarding.savedLabel")}
          </span>
        </div>
      ),
    },
    { key: "organize", content: <OnboardingSampleCard /> },
    { key: "ask", content: <OnboardingAskSample /> },
  ];

  return (
    <ol className="onboarding-scenes">
      {scenes.map(({ key, content }) => (
        <li key={key} className="onboarding-scene">
          <h3 className="onboarding-scene-title">{t(`onboarding.${key}Title`)}</h3>
          <p className="onboarding-scene-desc">{t(`onboarding.${key}Desc`)}</p>
          {content}
        </li>
      ))}
    </ol>
  );
};

export default OnboardingScenes;
