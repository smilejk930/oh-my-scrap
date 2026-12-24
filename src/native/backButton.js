/**
 * Android 뒤로가기 처리. 가장 위에 열린 것 하나만 닫고, 닫을 것이 없으면 앱을 백그라운드로 보냅니다.
 */

// 열려 있으면 Escape로 닫히는 화면들입니다. 처리 중이라 닫을 수 없는 모달도 앱이 나가지 않게 막습니다.
const ESCAPABLE_SELECTOR = [
  ".app-tour",
  ".dialog-overlay",
  ".scrap-detail-overlay",
  ".tag-browser-overlay",
  ".mobile-search-overlay",
  ".mobile-space-drawer.is-open",
  ".space-popover-menu",
  ".credit-guide",
].join(", ");

const handlers = [];

/** 오버레이가 아닌 상태(펼친 카드 등)를 뒤로가기로 닫게 등록합니다. 해제 함수를 반환합니다. */
export const pushBackHandler = (handler) => {
  handlers.push(handler);
  return () => {
    const index = handlers.lastIndexOf(handler);
    if (index !== -1) handlers.splice(index, 1);
  };
};

/** 뒤로가기로 닫아야 하는 창이 열려 있는지 확인합니다. */
export const hasOpenOverlay = () => Boolean(document.querySelector(ESCAPABLE_SELECTOR));

/** 무엇이든 처리했으면 true, 닫을 것이 없으면 false를 반환합니다. */
export const handleBack = () => {
  if (hasOpenOverlay()) {
    document.body.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })
    );
    return true;
  }
  const handler = handlers.at(-1);
  if (handler) {
    handler();
    return true;
  }
  // 약관·관리자·공유 공간 페이지에서는 홈으로 돌아갑니다(App의 popstate 처리 사용).
  if (window.location.pathname !== "/") {
    window.history.replaceState({}, "", "/");
    window.dispatchEvent(new PopStateEvent("popstate"));
    return true;
  }
  return false;
};
