import { App } from "@capacitor/app";
import { Browser } from "@capacitor/browser";
import { registerExternalUrlOpener } from "../utils/externalLink";
import { handleBack } from "./backButton";

/** 앱(Capacitor)에서만 실행합니다. 웹에서는 이 모듈을 불러오지 않습니다. */
export const initNativeApp = () => {
  registerExternalUrlOpener((url) => Browser.open({ url }));
  void App.addListener("backButton", () => {
    if (!handleBack()) void App.minimizeApp();
  });
};
