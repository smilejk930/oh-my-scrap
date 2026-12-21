import { getOnboardingAskSample } from "../i18n/onboardingSamples";

/** 이 휴대폰에서 튜토리얼을 봤다는 기록. 새로 가입하면 지워 다시 보여줍니다. */
export const TUTORIAL_SEEN_KEY = "oms_app_tutorial_seen";

export const TOUR_SCRAP_ID = "tour-sample";

/**
 * 앱 튜토리얼 단계. `scene`은 실제로 열 화면, `target`은 밝게 비출 요소(화면에 보이는 첫 번째)입니다.
 * `scroll`은 목록 안의 요소처럼 화면 밖에 있을 수 있는 대상에만 씁니다.
 */
export const TOUR_STEPS = [
  { id: "add", scene: "home", target: '[data-tour="add"]' },
  { id: "link", scene: "add", target: ".add-scrap-dialog-box .dialog-url-row" },
  { id: "card", scene: "home", target: `#scrap-item-${TOUR_SCRAP_ID}`, scroll: true },
  {
    id: "summary",
    scene: "detail",
    target: `#scrap-item-${TOUR_SCRAP_ID} .smart-summary-root, .detail-pane-card .smart-summary-root`,
    scroll: true,
  },
  {
    id: "note",
    scene: "detail",
    target: `#scrap-item-${TOUR_SCRAP_ID} .user-note-box, .detail-pane-card .user-note-box`,
    scroll: true,
  },
  {
    id: "chat",
    scene: "detail",
    target: `#scrap-item-${TOUR_SCRAP_ID} .scrap-chat-panel, .detail-pane-card .scrap-chat-panel`,
    scroll: true,
  },
  { id: "spaces", scene: "menu", target: '[data-tour="spaces"]' },
  { id: "insight", scene: "insight", target: ".synthesize-modal-box .synthesize-preset-grid" },
  { id: "ask", scene: "menu", target: '[data-tour="ask"]' },
  { id: "answer", scene: "ask", target: ".ask-messages .ask-bubble.assistant" },
];

/** 튜토리얼 동안 실제 화면에 채울 예시. 저장하지 않고 AI도 호출하지 않습니다. */
export const getTourSample = (language) => {
  const { question, answer, source } = getOnboardingAskSample(language);
  const scrap = {
    id: TOUR_SCRAP_ID,
    url: `https://${source.sourceHost}/udon`,
    title: source.title,
    tags: source.tags,
    fullSummary: source.fullSummary,
    contentType: source.domain,
    status: "ready",
  };
  return {
    scrap,
    space: { id: "tour-space", name: source.tags[0], icon: "utensils", color: "teal" },
    spaceScraps: [1, 2, 3].map((n) => ({ ...scrap, id: `${TOUR_SCRAP_ID}-${n}` })),
    messages: [
      { id: "tour-question", role: "user", text: question },
      { id: "tour-answer", role: "assistant", text: answer, matchedScraps: [scrap] },
    ],
  };
};
