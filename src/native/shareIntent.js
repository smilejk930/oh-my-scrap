import { Capacitor, registerPlugin } from "@capacitor/core";

// android/app/src/main/java/app/ohmyscrap/ShareIntentPlugin.java, ios/App/App/ShareIntentPlugin.swift
const ShareIntent = registerPlugin("ShareIntent");

const readImage = async (image) => {
  if (!image?.path) return null;
  try {
    const response = await fetch(Capacitor.convertFileSrc(image.path));
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const blob = await response.blob();
    return new File([blob], image.name || "shared-screenshot.png", {
      type: image.mimeType || blob.type || "image/png",
    });
  } catch (error) {
    console.warn("Failed to read shared image:", error);
    return null;
  }
};

/**
 * 다른 앱의 공유 시트에서 받은 내용을 전달합니다. 앱이 공유로 새로 켜진 경우도 포함됩니다.
 * @param {(share: { title: string, text: string, image: File | null }) => void} callback
 * @returns {() => void} 해제 함수
 */
export const subscribeNativeShare = (callback) => {
  // 이 플러그인이 없는 이전 앱에서는 아무것도 하지 않습니다.
  if (!Capacitor.isPluginAvailable("ShareIntent")) return () => {};
  let active = true;
  // 구독 전에 도착한 공유도 네이티브에 보관되므로, 알림을 받으면 항상 꺼내 옵니다.
  const consume = async () => {
    const share = await ShareIntent.consumePending();
    if (!share?.received) return;
    const image = await readImage(share.image);
    if (active) callback({ title: share.title || "", text: share.text || "", image });
  };
  const run = () =>
    consume().catch((error) => console.warn("Failed to read shared content:", error));

  const listener = ShareIntent.addListener("shareReceived", run);
  run();
  return () => {
    active = false;
    void listener.then((handle) => handle.remove());
  };
};
