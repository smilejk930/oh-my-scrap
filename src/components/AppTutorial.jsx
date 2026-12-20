import React, { useEffect, useEffectEvent, useRef, useState } from "react";
import { motion } from "framer-motion";
import { Check, Globe, Link2, MessageCircle, Share2 } from "lucide-react";
import { useTranslation } from "../i18n/useTranslation";
import { getOnboardingAskSample } from "../i18n/onboardingSamples";
import OnboardingSampleCard from "./OnboardingSampleCard";
import OnboardingAskSample from "./OnboardingAskSample";

const ShareDemo = () => {
  const { language, t } = useTranslation();
  const { source } = getOnboardingAskSample(language);
  return (
    <ol className="tutorial-share">
      <li>
        <p>{t("tutorial.shareStep1")}</p>
        <div className="onboarding-save-row">
          <Globe size={15} aria-hidden="true" />
          <span className="onboarding-save-url">{source.sourceHost}/udon</span>
          <span className="tutorial-share-icon">
            <Share2 size={15} aria-hidden="true" />
          </span>
        </div>
      </li>
      <li>
        <p>{t("tutorial.shareStep2")}</p>
        <div className="tutorial-share-apps" aria-hidden="true">
          <span className="tutorial-share-app">
            <MessageCircle size={20} />
          </span>
          <span className="tutorial-share-app is-target">
            <img src="/icon-oh-my-scrap.png" alt="" />
            <span>OhMyScrap</span>
          </span>
          <span className="tutorial-share-app">
            <Link2 size={20} />
          </span>
        </div>
      </li>
      <li>
        <p>{t("tutorial.shareStep3")}</p>
        <div className="onboarding-save-row">
          <Link2 size={15} aria-hidden="true" />
          <span className="onboarding-save-url">{source.sourceHost}/udon</span>
          <span className="onboarding-save-done">
            <Check size={12} strokeWidth={3} aria-hidden="true" />
            {t("onboarding.savedLabel")}
          </span>
        </div>
      </li>
    </ol>
  );
};

const STEPS = [
  { title: "tutorial.shareTitle", desc: "tutorial.shareDesc", Content: ShareDemo },
  { title: "onboarding.organizeTitle", desc: "onboarding.organizeDesc", Content: OnboardingSampleCard },
  { title: "onboarding.askTitle", desc: "onboarding.askDesc", Content: OnboardingAskSample },
];

/** 앱을 처음 쓸 때 공유로 저장 → 정리 → 질문을 한 단계씩 보여줍니다. 예시는 서버를 호출하지 않습니다. */
const AppTutorial = ({ onClose }) => {
  const { t } = useTranslation();
  const [step, setStep] = useState(0);
  const titleRef = useRef(null);
  const { title, desc, Content } = STEPS[step];
  const isLast = step === STEPS.length - 1;

  // Android 뒤로가기도 Escape로 전달됩니다. 이전 단계로 가고, 첫 단계에서는 닫습니다.
  const handleEscape = useEffectEvent(() => {
    if (step > 0) setStep(step - 1);
    else onClose();
  });

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === "Escape") handleEscape();
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, []);

  useEffect(() => {
    titleRef.current?.focus();
  }, [step]);

  return (
    <motion.div
      className="dialog-overlay tutorial-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tutorial-title"
      // 페이드인하면 뒤의 홈 화면이 잠깐 비치므로 처음부터 불투명하게 표시합니다.
      initial={false}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
    >
      <div className="tutorial-top">
        <span className="tutorial-count">
          {step + 1} / {STEPS.length}
        </span>
        {!isLast && (
          <button type="button" className="tutorial-skip" onClick={onClose}>
            {t("tutorial.skip")}
          </button>
        )}
      </div>

      <div key={step} className="tutorial-body">
        <h2 id="tutorial-title" ref={titleRef} tabIndex={-1} className="onboarding-heading">
          {t(title)}
        </h2>
        <p className="tutorial-desc">{t(desc)}</p>
        <Content />
      </div>

      <div className="tutorial-actions">
        {step > 0 && (
          <button type="button" className="btn btn-secondary" onClick={() => setStep(step - 1)}>
            {t("tutorial.back")}
          </button>
        )}
        <button
          type="button"
          className="btn tutorial-next"
          onClick={() => (isLast ? onClose() : setStep(step + 1))}
        >
          {t(isLast ? "tutorial.start" : "tutorial.next")}
        </button>
      </div>
    </motion.div>
  );
};

export default AppTutorial;
