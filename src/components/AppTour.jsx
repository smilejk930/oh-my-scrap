import React, { useEffect, useEffectEvent, useRef } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "../i18n/useTranslation";
import { TOUR_STEPS } from "../utils/appTour";
import { isNativePlatform } from "../utils/externalLink";

const HOLE_PADDING = 6;
const BUBBLE_GAP = 14;
const EDGE = 12;
const MIN_HOLE_HEIGHT = 72;
// 화면이 바뀌는 동안에는 말풍선을 감추고, 대상이 멈추면 보여줍니다.
const SETTLE_MS = 280;
const SETTLE_FRAMES = 3;
const TARGET_TIMEOUT_MS = 3000;

const clamp = (value, min, max) => Math.max(min, Math.min(value, max));

/** 설치 여부나 화면 크기에 따라 쓰는 방법이 다른 단계는 설명을 따로 둡니다. */
const getDescKey = (id) => {
  if (id === "link" && !isNativePlatform()) return "tutorial.linkDescWeb";
  if (id === "ask" && window.innerWidth <= 768) return "tutorial.askDescMobile";
  return `tutorial.${id}Desc`;
};

const findTarget = (selector) =>
  [...document.querySelectorAll(selector)].find((el) => {
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }) || null;

/** 스크롤 영역에 가려진 부분을 뺀, 실제로 보이는 영역을 구합니다. */
const getVisibleRect = (el) => {
  let { left, top, right, bottom } = el.getBoundingClientRect();
  for (let parent = el.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
    if (!/auto|scroll/.test(getComputedStyle(parent).overflowY)) continue;
    const box = parent.getBoundingClientRect();
    left = Math.max(left, box.left);
    top = Math.max(top, box.top);
    right = Math.min(right, box.right);
    bottom = Math.min(bottom, box.bottom);
  }
  return right > left && bottom > top ? { left, top, right, bottom } : null;
};

/** 대상 주위만 남기고 어둡게 한 뒤, 대상의 아래나 위에 말풍선을 놓습니다. 대상이 없으면 가운데에 둡니다. */
const place = (root, hole, bubble, rect) => {
  const safe = getComputedStyle(root);
  const vw = root.clientWidth;
  const vh = root.clientHeight;
  const top = parseFloat(safe.paddingTop) + EDGE;
  const bottom = vh - parseFloat(safe.paddingBottom) - EDGE;
  const { offsetWidth: bw, offsetHeight: bh } = bubble;

  if (!rect) {
    Object.assign(hole.style, { left: `${vw / 2}px`, top: `${vh / 2}px`, width: "0px", height: "0px" });
    bubble.style.transform = `translate(${(vw - bw) / 2}px, ${(vh - bh) / 2}px)`;
    bubble.dataset.side = "none";
    return;
  }

  const left = Math.max(4, rect.left - HOLE_PADDING);
  const right = Math.min(vw - 4, rect.right + HOLE_PADDING);
  let holeTop = Math.max(4, rect.top - HOLE_PADDING);
  let holeBottom = Math.min(vh - 4, rect.bottom + HOLE_PADDING);
  const fitsBelow = holeBottom + BUBBLE_GAP + bh <= bottom;
  const fitsAbove = holeTop - BUBBLE_GAP - bh >= top;
  // 대상이 길어 위아래 모두 자리가 없으면 비추는 영역을 줄여 말풍선과 겹치지 않게 합니다.
  if (!fitsBelow && !fitsAbove) {
    holeBottom = bottom - bh - BUBBLE_GAP;
    holeTop = Math.max(4, Math.min(holeTop, holeBottom - MIN_HOLE_HEIGHT));
  }
  const below = fitsBelow || !fitsAbove;
  const bubbleTop = below ? holeBottom + BUBBLE_GAP : holeTop - BUBBLE_GAP - bh;
  const center = (left + right) / 2;
  const bubbleLeft = clamp(center - bw / 2, EDGE, Math.max(EDGE, vw - bw - EDGE));

  Object.assign(hole.style, {
    left: `${left}px`,
    top: `${holeTop}px`,
    width: `${right - left}px`,
    height: `${holeBottom - holeTop}px`,
  });
  bubble.style.transform = `translate(${bubbleLeft}px, ${bubbleTop}px)`;
  bubble.style.setProperty("--tour-arrow-x", `${clamp(center - bubbleLeft, 22, bw - 22)}px`);
  bubble.dataset.side = below ? "below" : "above";
};

/** 실제 화면 위에서 대상을 비추고 말풍선으로 설명합니다. 화면 전환은 `step`을 받은 App과 ScrapList가 합니다. */
const AppTour = ({ step, onStepChange, onClose }) => {
  const { t } = useTranslation();
  const rootRef = useRef(null);
  const holeRef = useRef(null);
  const bubbleRef = useRef(null);
  const { id } = TOUR_STEPS[step];
  const isLast = step === TOUR_STEPS.length - 1;

  const goNext = () => (isLast ? onClose() : onStepChange(step + 1));

  // Android 뒤로가기도 Escape로 전달됩니다. 아래에 열린 실제 화면이 먼저 닫히지 않도록 여기서 멈춥니다.
  const handleKeyDown = useEffectEvent((e) => {
    e.stopPropagation();
    if (e.key === "Escape") {
      e.preventDefault();
      if (step > 0) onStepChange(step - 1);
      else onClose();
    } else if (e.key === "Tab") {
      const buttons = [...bubbleRef.current.querySelectorAll("button")];
      const index = buttons.indexOf(document.activeElement);
      const next = index === -1 ? 0 : index + (e.shiftKey ? -1 : 1);
      e.preventDefault();
      buttons.at(next % buttons.length)?.focus();
    }
  });

  useEffect(() => {
    const listener = (e) => handleKeyDown(e);
    window.addEventListener("keydown", listener, true);
    return () => window.removeEventListener("keydown", listener, true);
  }, []);

  useEffect(() => {
    const root = rootRef.current;
    const hole = holeRef.current;
    const bubble = bubbleRef.current;
    const { target, scroll } = TOUR_STEPS[step];
    const startedAt = performance.now();
    let rafId = 0;
    let shown = false;
    let scrolled = !scroll;
    let lastKey = "";
    let stableFrames = 0;

    delete root.dataset.ready;
    place(root, hole, bubble, null);

    const tick = () => {
      const el = findTarget(target);
      if (el && !scrolled) {
        scrolled = true;
        const isTall = el.offsetHeight > window.innerHeight * 0.4;
        el.scrollIntoView({ block: isTall ? "start" : "center", behavior: "instant" });
      }
      const rect = el ? getVisibleRect(el) : null;
      const key = rect ? [rect.left, rect.top, rect.right, rect.bottom].map(Math.round).join() : "";
      stableFrames = key && key === lastKey ? stableFrames + 1 : 0;
      lastKey = key;

      const elapsed = performance.now() - startedAt;
      if (!shown && elapsed >= SETTLE_MS && (stableFrames >= SETTLE_FRAMES || elapsed >= TARGET_TIMEOUT_MS)) {
        shown = true;
        root.dataset.ready = "true";
        bubble.focus({ preventScroll: true });
      }
      if (shown) place(root, hole, bubble, rect);
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [step]);

  // 비춘 곳을 직접 눌러도 다음으로 넘어갑니다. 실제 버튼은 눌리지 않습니다.
  const handleOverlayClick = (e) => {
    if (!rootRef.current.dataset.ready || bubbleRef.current.contains(e.target)) return;
    const rect = holeRef.current.getBoundingClientRect();
    const inside =
      e.clientX >= rect.left && e.clientX <= rect.right && e.clientY >= rect.top && e.clientY <= rect.bottom;
    if (inside) goNext();
  };

  return createPortal(
    <div ref={rootRef} className="app-tour" onClick={handleOverlayClick}>
      <div ref={holeRef} className="app-tour-hole" aria-hidden="true" />
      <div
        ref={bubbleRef}
        className="app-tour-bubble"
        role="dialog"
        aria-modal="true"
        aria-labelledby="app-tour-title"
        aria-describedby="app-tour-desc"
        tabIndex={-1}
      >
        <h2 id="app-tour-title">{t(`tutorial.${id}Title`)}</h2>
        <p id="app-tour-desc">{t(getDescKey(id))}</p>
        <div className="app-tour-actions">
          <span className="app-tour-count">
            {step + 1} / {TOUR_STEPS.length}
          </span>
          {!isLast && (
            <button type="button" className="app-tour-skip" onClick={onClose}>
              {t("tutorial.skip")}
            </button>
          )}
          {step > 0 && (
            <button type="button" className="btn btn-secondary" onClick={() => onStepChange(step - 1)}>
              {t("tutorial.back")}
            </button>
          )}
          <button type="button" className="btn app-tour-next" onClick={goNext}>
            {t(isLast ? "tutorial.start" : "tutorial.next")}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default AppTour;
