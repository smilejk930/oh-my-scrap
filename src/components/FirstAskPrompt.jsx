import React, { useState } from "react";
import { MessageSquare, X } from "lucide-react";
import { useTranslation } from "../i18n/useTranslation";
import { getScrapStatusFlags } from "../utils/scrapStatus";

// 마지막으로 닫은 스크랩 ID를 저장합니다. 같은 브라우저를 쓰는 다른 계정에는 영향을 주지 않습니다.
const DISMISSED_STORAGE_KEY = "oms_first_ask_dismissed";

const readDismissedId = () => {
  try {
    return window.localStorage.getItem(DISMISSED_STORAGE_KEY) || "";
  } catch {
    return "";
  }
};

/** 첫 스크랩의 요약이 끝났을 때 질문 하나만 제안합니다. 질문하거나 닫으면 다시 나오지 않습니다. */
const FirstAskPrompt = ({ scraps, onAsk }) => {
  const { t } = useTranslation();
  const [dismissedId, setDismissedId] = useState(readDismissedId);

  const scrap = scraps.length === 1 ? scraps[0] : null;
  if (
    !scrap ||
    scrap.id === dismissedId ||
    !getScrapStatusFlags(scrap).isReady ||
    !scrap.fullSummary?.trim()
  ) {
    return null;
  }

  const dismiss = () => {
    setDismissedId(scrap.id);
    try {
      window.localStorage.setItem(DISMISSED_STORAGE_KEY, scrap.id);
    } catch {
      // ignore storage failures
    }
  };

  return (
    <div className="first-ask-prompt">
      <p className="first-ask-text">{t("welcome.firstAskText")}</p>
      <button
        type="button"
        className="first-save-btn is-primary"
        onClick={() => {
          dismiss();
          onAsk(scrap.id);
        }}
      >
        <MessageSquare size={15} aria-hidden="true" />
        <span>{t("welcome.firstAskBtn")}</span>
      </button>
      <button
        type="button"
        className="icon-circle-btn"
        onClick={dismiss}
        aria-label={t("common.close")}
      >
        <X size={15} />
      </button>
    </div>
  );
};

export default FirstAskPrompt;
