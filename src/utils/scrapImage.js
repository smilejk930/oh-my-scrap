export const SCRAP_IMAGE_MAX_INPUT_BYTES = 15 * 1024 * 1024;
export const SCRAP_ANALYSIS_MAX_WIDTH = 1280;
export const SCRAP_ANALYSIS_MAX_HEIGHT = 1920;
export const SCRAP_ANALYSIS_MAX_BASE64_LENGTH = 1_400_000;
export const SCRAP_THUMBNAIL_MAX_DIM = 480;
export const SCRAP_THUMBNAIL_MAX_DATA_URL_LENGTH = 90_000;

const WEBP_ANALYSIS_QUALITIES = [0.82, 0.72, 0.60];
const JPEG_ANALYSIS_QUALITIES = [0.82, 0.72, 0.60, 0.48];
const WEBP_THUMB_QUALITIES = [0.76, 0.64, 0.52, 0.40];
const JPEG_THUMB_QUALITIES = [0.76, 0.62, 0.48, 0.36];
const ANALYSIS_SCALES = [1, 0.85, 0.7];
const THUMB_SCALES = [1, 0.75, 0.55];
const DATA_URL_REGEX = /^data:(image\/(?:webp|jpeg));base64,([A-Za-z0-9+/=]+)$/;

const createScrapImageError = (code, message) => {
  const err = new Error(message);
  err.code = code;
  return err;
};

const loadImageFromFile = (file) =>
  new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();

    img.onload = () => {
      resolve({ img, objectUrl });
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(createScrapImageError("LOAD_FAILED", "Could not load selected image"));
    };

    img.src = objectUrl;
  });

const fitDimensions = (naturalWidth, naturalHeight, maxWidth, maxHeight) => {
  const ratio = Math.min(1, maxWidth / naturalWidth, maxHeight / naturalHeight);
  return {
    width: Math.max(1, Math.round(naturalWidth * ratio)),
    height: Math.max(1, Math.round(naturalHeight * ratio)),
  };
};

const encodeScaledWithinLimit = (
  img,
  { maxWidth, maxHeight, scales, webpQualities, jpegQualities, maxBase64Length, maxDataUrlLength }
) => {
  const base = fitDimensions(img.naturalWidth, img.naturalHeight, maxWidth, maxHeight);
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw createScrapImageError("COMPRESS_FAILED", "Canvas 2D context unavailable");
  }

  for (const scale of scales) {
    const width = Math.max(1, Math.round(base.width * scale));
    const height = Math.max(1, Math.round(base.height * scale));
    canvas.width = width;
    canvas.height = height;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";

    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    for (const quality of webpQualities) {
      const dataUrl = canvas.toDataURL("image/webp", quality);
      const match = dataUrl.match(DATA_URL_REGEX);
      if (!match || match[1] !== "image/webp") break;
      const base64Ok = maxBase64Length == null || match[2].length <= maxBase64Length;
      const totalOk = maxDataUrlLength == null || dataUrl.length <= maxDataUrlLength;
      if (base64Ok && totalOk) {
        return { dataUrl, mimeType: match[1], data: match[2] };
      }
    }

    ctx.fillStyle = "#fbfbfb";
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    for (const quality of jpegQualities) {
      const dataUrl = canvas.toDataURL("image/jpeg", quality);
      const match = dataUrl.match(DATA_URL_REGEX);
      if (!match) continue;
      const base64Ok = maxBase64Length == null || match[2].length <= maxBase64Length;
      const totalOk = maxDataUrlLength == null || dataUrl.length <= maxDataUrlLength;
      if (base64Ok && totalOk) {
        return { dataUrl, mimeType: match[1], data: match[2] };
      }
    }
  }

  throw createScrapImageError("COMPRESS_FAILED", "Could not compress image within limit");
};

/**
 * Compresses a user-selected or shared screenshot into an AI analysis payload
 * (aspect-ratio preserving, up to 1280x1920) and a lightweight Firestore Data URL thumbnail.
 */
export const processScrapImage = async (file) => {
  if (
    !file ||
    typeof file.type !== "string" ||
    !file.type.startsWith("image/") ||
    file.type === "image/svg+xml"
  ) {
    throw createScrapImageError("INVALID_TYPE", "Unsupported image format");
  }

  if (typeof file.size === "number" && file.size > SCRAP_IMAGE_MAX_INPUT_BYTES) {
    throw createScrapImageError("FILE_TOO_LARGE", "Image exceeds 15MB limit");
  }

  const { img, objectUrl } = await loadImageFromFile(file);

  try {
    if (!img.naturalWidth || !img.naturalHeight) {
      throw createScrapImageError("LOAD_FAILED", "Image has invalid dimensions");
    }

    const analysisEncoded = encodeScaledWithinLimit(img, {
      maxWidth: SCRAP_ANALYSIS_MAX_WIDTH,
      maxHeight: SCRAP_ANALYSIS_MAX_HEIGHT,
      scales: ANALYSIS_SCALES,
      webpQualities: WEBP_ANALYSIS_QUALITIES,
      jpegQualities: JPEG_ANALYSIS_QUALITIES,
      maxBase64Length: SCRAP_ANALYSIS_MAX_BASE64_LENGTH,
      maxDataUrlLength: null,
    });

    const thumbEncoded = encodeScaledWithinLimit(img, {
      maxWidth: SCRAP_THUMBNAIL_MAX_DIM,
      maxHeight: SCRAP_THUMBNAIL_MAX_DIM,
      scales: THUMB_SCALES,
      webpQualities: WEBP_THUMB_QUALITIES,
      jpegQualities: JPEG_THUMB_QUALITIES,
      maxBase64Length: null,
      maxDataUrlLength: SCRAP_THUMBNAIL_MAX_DATA_URL_LENGTH,
    });

    return {
      analysisImage: {
        mimeType: analysisEncoded.mimeType,
        data: analysisEncoded.data,
      },
      thumbnailDataUrl: thumbEncoded.dataUrl,
      width: img.naturalWidth,
      height: img.naturalHeight,
      fileName: typeof file.name === "string" ? file.name : "",
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
};

/** 붙여넣기 이벤트의 클립보드에서 첫 번째 이미지 파일을 꺼냅니다. */
export const extractImageFileFromClipboardData = (clipboardData) => {
  const items = clipboardData?.items;
  if (!items) return null;
  for (const item of items) {
    if (
      item.kind === "file" &&
      typeof item.type === "string" &&
      item.type.startsWith("image/") &&
      item.type !== "image/svg+xml"
    ) {
      return item.getAsFile();
    }
  }
  return null;
};

const IMAGE_ERROR_KEYS = {
  INVALID_TYPE: "dialog.imageErrorInvalidType",
  FILE_TOO_LARGE: "dialog.imageErrorTooLarge",
  LOAD_FAILED: "dialog.imageErrorLoad",
  COMPRESS_FAILED: "dialog.imageErrorCompress",
};

/** `processScrapImage` 오류를 화면에 보여줄 문구로 바꿉니다. */
export const getScrapImageErrorMessage = (err, t) =>
  IMAGE_ERROR_KEYS[err?.code]
    ? t(IMAGE_ERROR_KEYS[err.code])
    : err?.message || t("dialog.imageErrorLoad");
