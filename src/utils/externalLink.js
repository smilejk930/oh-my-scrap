let customExternalUrlOpener = null;

/**
 * Validates that a URL uses an explicit http(s) protocol.
 */
export const sanitizeHttpUrl = (rawUrl, baseUrl = undefined) => {
  if (!rawUrl || typeof rawUrl !== "string") return null;
  try {
    const parsed = baseUrl ? new URL(rawUrl, baseUrl) : new URL(rawUrl);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.href;
    }
    return null;
  } catch {
    return null;
  }
};

/**
 * Detects whether the app is running inside a Capacitor native container.
 */
export const isNativePlatform = () =>
  typeof window !== "undefined" && Boolean(window.Capacitor?.isNativePlatform?.());

/** 앱 안에서는 주소가 앱 전용 호스트이므로, 남에게 보여줄 링크에는 실제 웹 주소를 씁니다. */
export const getPublicOrigin = () =>
  typeof window === "undefined" || isNativePlatform()
    ? "https://ohmyscrap.app"
    : window.location.origin;

/**
 * Allows native wrappers (e.g., Capacitor Browser plugin) to register a custom URL opener.
 */
export const registerExternalUrlOpener = (openerFn) => {
  customExternalUrlOpener = typeof openerFn === "function" ? openerFn : null;
};

const openInWebFallback = (safeUrl) => {
  if (typeof window === "undefined") return;
  const popup = window.open(safeUrl, "_blank", "noopener,noreferrer");
  if (!popup && typeof document !== "undefined") {
    const anchor = document.createElement("a");
    anchor.href = safeUrl;
    anchor.target = "_blank";
    anchor.rel = "noopener noreferrer";
    anchor.style.display = "none";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  }
};

/**
 * Opens an external http(s) URL using the registered native opener, Capacitor Browser plugin,
 * or standard browser tab fallback while blocking unsafe URL schemes.
 */
export const openExternalUrl = async (rawUrl) => {
  const safeUrl = sanitizeHttpUrl(rawUrl);
  if (!safeUrl) {
    console.warn("[openExternalUrl] Blocked unsafe URL:", rawUrl);
    return false;
  }

  if (customExternalUrlOpener) {
    try {
      await customExternalUrlOpener(safeUrl);
      return true;
    } catch (err) {
      console.warn("[openExternalUrl] Custom opener failed, falling back:", err);
    }
  }

  const capacitorBrowser =
    typeof window !== "undefined" ? window.Capacitor?.Plugins?.Browser : null;
  if (capacitorBrowser && typeof capacitorBrowser.open === "function") {
    try {
      await capacitorBrowser.open({ url: safeUrl });
      return true;
    } catch (err) {
      console.warn("[openExternalUrl] Capacitor Browser.open failed, falling back:", err);
    }
  }

  openInWebFallback(safeUrl);
  return true;
};
