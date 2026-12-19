import React, { useRef, useState } from "react";
import { ImagePlus, Loader2 } from "lucide-react";
import { useTranslation } from "../i18n/useTranslation";

/**
 * 스크린샷 선택·드래그 앤 드롭·미리보기 영역.
 * 이미지 압축과 붙여넣기(Ctrl+V)는 이 컴포넌트를 쓰는 모달이 처리합니다.
 */
const ScreenshotPicker = ({ image, isProcessing, disabled, onSelectFile, onRemove }) => {
  const { t } = useTranslation();
  const [isDragOver, setIsDragOver] = useState(false);
  const fileInputRef = useRef(null);
  const isLocked = disabled || isProcessing;

  return (
    <>
      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) onSelectFile(file);
        }}
      />

      {image ? (
        <div className="screenshot-preview-frame">
          <img
            src={image.thumbnailDataUrl}
            alt={image.fileName || "screenshot preview"}
            className="screenshot-preview-img"
          />
          <div className="screenshot-preview-bar">
            <span className="screenshot-preview-meta">
              {image.fileName ? `${image.fileName} · ` : ""}
              {image.width}×{image.height}
            </span>
            <div style={{ display: "flex", gap: "6px" }}>
              <button
                type="button"
                className="dup-btn"
                disabled={isLocked}
                onClick={() => fileInputRef.current?.click()}
              >
                {t("dialog.screenshotReplace")}
              </button>
              <button type="button" className="dup-btn" disabled={isLocked} onClick={onRemove}>
                {t("dialog.screenshotRemove")}
              </button>
            </div>
          </div>
        </div>
      ) : (
        <button
          type="button"
          className={`screenshot-dropzone ${isDragOver ? "is-dragover" : ""}`}
          disabled={isLocked}
          onClick={() => fileInputRef.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            if (!isLocked) setIsDragOver(true);
          }}
          onDragLeave={() => setIsDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragOver(false);
            if (isLocked) return;
            const droppedFile = e.dataTransfer?.files?.[0];
            if (droppedFile) onSelectFile(droppedFile);
          }}
        >
          {isProcessing ? (
            <>
              <Loader2 className="animate-spin" size={22} color="var(--accent-color)" />
              <span className="screenshot-dropzone-title">{t("dialog.screenshotProcessing")}</span>
            </>
          ) : (
            <>
              <ImagePlus size={22} color="var(--accent-color)" />
              <span className="screenshot-dropzone-title">{t("dialog.screenshotDropPrompt")}</span>
              <span className="screenshot-dropzone-hint">{t("dialog.screenshotDropHint")}</span>
            </>
          )}
        </button>
      )}
    </>
  );
};

export default ScreenshotPicker;
