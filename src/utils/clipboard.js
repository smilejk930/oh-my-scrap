import { isNativePlatform } from "./externalLink";

/**
 * 클립보드 텍스트 읽기. Android WebView에서는 navigator.clipboard.readText()가
 * 막히므로 앱에서는 Capacitor Clipboard 플러그인을 쓰고, 웹에서는 기존 방식을 씁니다.
 */
export const readClipboardText = async () => {
  if (isNativePlatform()) {
    const { Clipboard } = await import("@capacitor/clipboard");
    const { type, value } = await Clipboard.read();
    return type === "text/plain" ? value : "";
  }
  return navigator.clipboard.readText();
};

/** 클립보드 텍스트 쓰기. 앱에서는 Capacitor Clipboard 플러그인을 씁니다. */
export const writeClipboardText = async (text) => {
  if (isNativePlatform()) {
    const { Clipboard } = await import("@capacitor/clipboard");
    await Clipboard.write({ string: text });
    return;
  }
  await navigator.clipboard.writeText(text);
};
