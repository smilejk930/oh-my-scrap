import React from "react";
import { ExternalLink, Loader2, Pencil, Pin, RefreshCw, RotateCw, Trash2 } from "lucide-react";
import { useTranslation } from "../i18n/useTranslation";

/**
 * 모바일 상세 보기의 버튼 줄. 목록에서 펼친 카드와 상세 오버레이가 함께 사용합니다.
 * onOpen·onRetry·onReAnalyze를 넘기지 않으면 해당 버튼을 숨깁니다.
 */
const ScrapActionRow = ({
  isPinned = false,
  isRetrying = false,
  onOpen,
  onTogglePin,
  onEdit,
  onRetry,
  onReAnalyze,
  onDelete,
  className = "",
}) => {
  const { t } = useTranslation();
  const iconButton = (Icon, label, onClick, { modifier = "", size = 15, ...props } = {}) => (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-label={label}
      className={`mobile-action-square ${modifier}`}
      {...props}
    >
      <Icon size={size} className={Icon === Loader2 ? "animate-spin" : undefined} aria-hidden="true" />
    </button>
  );

  return (
    <div className={`mobile-action-row ${className}`}>
      {onOpen && (
        <button type="button" className="btn btn-secondary mobile-action-open" onClick={onOpen}>
          <ExternalLink size={15} aria-hidden="true" />
          {t("common.viewOriginal")}
        </button>
      )}
      {iconButton(Pin, t(isPinned ? "common.unpin" : "common.pin"), onTogglePin, {
        modifier: isPinned ? "active" : "",
      })}
      {iconButton(Pencil, t("common.edit"), onEdit)}
      {onRetry &&
        iconButton(isRetrying ? Loader2 : RotateCw, t("detail.retry"), onRetry, {
          modifier: "is-accent",
          disabled: isRetrying,
        })}
      {onReAnalyze &&
        iconButton(RefreshCw, t("common.reAnalyze"), onReAnalyze, { modifier: "is-accent" })}
      {iconButton(Trash2, t("common.delete"), onDelete, { modifier: "is-danger", size: 16 })}
    </div>
  );
};

export default ScrapActionRow;
