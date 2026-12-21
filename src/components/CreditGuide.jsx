import React, { useEffect, useId, useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { formatResetTimeLocal } from "../services/gemini";
import { useAuth } from "../context/AuthContext";
import { useTranslation } from "../i18n/useTranslation";

const EDGE_GAP = 12;
const ANCHOR_GAP = 8;

/** 작업별 차감량을 { title, value, rows, notes }로 정리합니다. */
const buildGuide = (task, savesLink, { creditCosts: costs, limits, remaining }, t) => {
  const amount = (count) => t("credits.amount", { count });
  const videoLimit = t("credits.noteVideoLimit", {
    limit: limits.videoMultimodal,
    left: remaining.videoMultimodal,
  });

  if (task === "videoChat") {
    return {
      title: t("credits.titleAsk"),
      rows: [
        [t("credits.rowVideoShort"), amount(costs.videoShort)],
        [t("credits.rowVideoUpTo", { min: 50 }), amount(costs.videoLong)],
        [t("credits.rowVideoOver", { min: 50 }), amount(costs.ask), t("credits.rowFromSummary")],
      ],
      notes: [videoLimit, t("credits.noteChatFallback", { ask: costs.ask })],
    };
  }
  if (task === "video") {
    return {
      title: t("credits.titleSummary"),
      rows: [
        [t("credits.rowVideoShort"), amount(costs.videoShort)],
        [t("credits.rowVideoUpTo", { min: 20 }), amount(costs.videoLong)],
        [t("credits.rowVideoOver", { min: 20 }), amount(costs.summary), t("credits.rowFromDescription")],
      ],
      notes: [videoLimit, savesLink && t("credits.noteSaveFallback")].filter(Boolean),
    };
  }
  const titleKey = {
    ask: "credits.titleAsk",
    summary: "credits.titleSummary",
    organize: "credits.titleOrganize",
    insight: "credits.titleInsight",
  }[task];
  return {
    title: t(titleKey),
    value: amount(costs[task]),
    rows: [],
    notes: savesLink ? [t("credits.noteSaveFallback")] : [],
  };
};

/**
 * 크레딧 배지를 누르면 열리는 안내 창. 모달이나 스크롤 영역에 잘리지 않도록 body에 그립니다.
 * 투명한 배경이 바깥 누르기를 받아, 아래 모달은 닫히지 않고 안내만 닫힙니다.
 */
const CreditGuide = ({ anchorRef, task, savesLink, blockedText, onClose }) => {
  const { aiQuota } = useAuth();
  const { t, language } = useTranslation();
  const panelRef = useRef(null);
  const titleId = useId();

  useLayoutEffect(() => {
    const place = () => {
      const panel = panelRef.current;
      const anchor = anchorRef.current?.getBoundingClientRect();
      if (!panel || !anchor) return;
      const { offsetWidth: width, offsetHeight: height } = panel;
      const maxLeft = window.innerWidth - width - EDGE_GAP;
      const left = Math.max(EDGE_GAP, Math.min(anchor.right - width, maxLeft));
      const below = anchor.bottom + ANCHOR_GAP;
      const above = anchor.top - ANCHOR_GAP - height;
      const fitsBelow = below + height <= window.innerHeight - EDGE_GAP;
      const top = fitsBelow || above < EDGE_GAP ? below : above;
      const maxTop = window.innerHeight - height - EDGE_GAP;
      panel.style.left = `${left}px`;
      panel.style.top = `${Math.max(EDGE_GAP, Math.min(top, maxTop))}px`;
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [anchorRef]);

  useEffect(() => {
    const anchor = anchorRef.current;
    panelRef.current?.focus({ preventScroll: true });
    return () => anchor?.focus({ preventScroll: true });
  }, [anchorRef]);

  useEffect(() => {
    // Android 뒤로가기도 Escape로 전달됩니다. 아래 모달이 함께 닫히지 않도록 먼저 처리합니다.
    const handleKeyDown = (e) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [onClose]);

  const guide = blockedText
    ? { title: t("quota.sectionTitle"), rows: [], notes: [blockedText] }
    : buildGuide(task, savesLink, aiQuota, t);
  const resetTime = formatResetTimeLocal(aiQuota.creditsResetAt, language) || "00:00 UTC";
  const stop = (e) => e.stopPropagation();

  return createPortal(
    <div className="credit-guide" onClick={stop} onMouseDown={stop} onKeyDown={stop}>
      <div className="credit-guide-backdrop" onClick={onClose} />
      <div
        ref={panelRef}
        className="credit-guide-panel"
        role="dialog"
        aria-labelledby={titleId}
        tabIndex={-1}
      >
        <div className="credit-guide-row credit-guide-title">
          <strong id={titleId}>{guide.title}</strong>
          {guide.value && <span className="credit-guide-value">{guide.value}</span>}
        </div>
        {guide.rows.map(([label, value, hint]) => (
          <div className="credit-guide-row" key={label}>
            <span>
              {label}
              {hint && <small>{hint}</small>}
            </span>
            <span className="credit-guide-value">{value}</span>
          </div>
        ))}
        {guide.notes.map((note) => (
          <p key={note}>{note}</p>
        ))}
        {!blockedText && (
          <div className="credit-guide-balance">
            <div className="credit-guide-row">
              <span>{t("credits.balance")}</span>
              <span className="credit-guide-value">
                {aiQuota.remaining.credits}/{aiQuota.limits.credits}
              </span>
            </div>
            <div className="credit-guide-row">
              <span>{t("credits.balanceMonthly")}</span>
              <span className="credit-guide-value">
                {aiQuota.remaining.monthlyCredits}/{aiQuota.limits.monthlyCredits}
              </span>
            </div>
            <p>{t("credits.refillAt", { time: resetTime })}</p>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
};

export default CreditGuide;
