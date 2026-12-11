export const PROFILE_IMAGE_SIZE = 256;
export const PROFILE_IMAGE_MAX_INPUT_BYTES = 10 * 1024 * 1024;
export const PROFILE_IMAGE_MAX_DATA_URL_LENGTH = 150000;
export const PROFILE_DISPLAY_NAME_MAX_LENGTH = 50;

const ALLOWED_PHOTO_DATA_URL_REGEX = /^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/;
const WEBP_QUALITIES = [0.84, 0.72, 0.58, 0.45];
const JPEG_QUALITIES = [0.82, 0.7, 0.55, 0.42];

export const isValidProfilePhotoDataUrl = (value) =>
  typeof value === "string" &&
  value.length > 23 &&
  value.length <= PROFILE_IMAGE_MAX_DATA_URL_LENGTH &&
  ALLOWED_PHOTO_DATA_URL_REGEX.test(value);

const createProfileImageError = (code, message) => {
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
      reject(createProfileImageError("LOAD_FAILED", "Could not load selected image"));
    };

    img.src = objectUrl;
  });

/**
 * Compresses and center-crops a user-selected image file into a 256x256 square Data URL
 * suitable for storing inside Firestore `users/{uid}` documents.
 */
export const compressProfileImage = async (file) => {
  if (
    !file ||
    typeof file.type !== "string" ||
    !file.type.startsWith("image/") ||
    file.type === "image/svg+xml"
  ) {
    throw createProfileImageError("INVALID_TYPE", "Unsupported image format");
  }

  if (typeof file.size === "number" && file.size > PROFILE_IMAGE_MAX_INPUT_BYTES) {
    throw createProfileImageError("FILE_TOO_LARGE", "Image exceeds 10MB limit");
  }

  const { img, objectUrl } = await loadImageFromFile(file);

  try {
    if (!img.naturalWidth || !img.naturalHeight) {
      throw createProfileImageError("LOAD_FAILED", "Image has invalid dimensions");
    }

    const side = Math.min(img.naturalWidth, img.naturalHeight);
    const sx = Math.floor((img.naturalWidth - side) / 2);
    const sy = Math.floor((img.naturalHeight - side) / 2);

    const canvas = document.createElement("canvas");
    canvas.width = PROFILE_IMAGE_SIZE;
    canvas.height = PROFILE_IMAGE_SIZE;

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw createProfileImageError("COMPRESS_FAILED", "Canvas 2D context unavailable");
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, sx, sy, side, side, 0, 0, PROFILE_IMAGE_SIZE, PROFILE_IMAGE_SIZE);

    for (const quality of WEBP_QUALITIES) {
      const dataUrl = canvas.toDataURL("image/webp", quality);
      if (!dataUrl.startsWith("data:image/webp;base64,")) {
        break;
      }
      if (isValidProfilePhotoDataUrl(dataUrl)) {
        return dataUrl;
      }
    }

    // Fallback to JPEG with neutral surface fill for transparent PNG/GIF sources
    ctx.clearRect(0, 0, PROFILE_IMAGE_SIZE, PROFILE_IMAGE_SIZE);
    ctx.fillStyle = "#eef1f1";
    ctx.fillRect(0, 0, PROFILE_IMAGE_SIZE, PROFILE_IMAGE_SIZE);
    ctx.drawImage(img, sx, sy, side, side, 0, 0, PROFILE_IMAGE_SIZE, PROFILE_IMAGE_SIZE);

    for (const quality of JPEG_QUALITIES) {
      const dataUrl = canvas.toDataURL("image/jpeg", quality);
      if (isValidProfilePhotoDataUrl(dataUrl)) {
        return dataUrl;
      }
    }

    throw createProfileImageError("COMPRESS_FAILED", "Could not compress image within limit");
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
};
