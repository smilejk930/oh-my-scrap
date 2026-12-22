import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource/inter/latin-400.css";
import "@fontsource/inter/latin-500.css";
import "@fontsource/inter/latin-600.css";
import "@fontsource/inter/latin-700.css";
import "@fontsource/inter/latin-ext-400.css";
import "@fontsource/inter/latin-ext-500.css";
import "@fontsource/newsreader/latin-300.css";
import "@fontsource/newsreader/latin-400.css";
import "@fontsource/newsreader/latin-500.css";
import "@fontsource/newsreader/latin-400-italic.css";
import "@fontsource/newsreader/latin-ext-400.css";
import "@fontsource/jetbrains-mono/latin-400.css";
import "@fontsource/jetbrains-mono/latin-500.css";
import "@fontsource-variable/noto-serif-kr";
import "./index.css";
import App from "./App.jsx";
import ErrorBoundary from "./components/ErrorBoundary.jsx";
import { watchUnhandledErrors } from "./services/errorReport";
import { isNativePlatform } from "./utils/externalLink";

// PWA 설치 및 모바일 Share Target 지원을 위한 Service Worker 등록 (네이티브 WebView 제외)
if (isNativePlatform()) {
  import("./native/index.js")
    .then(({ initNativeApp }) => initNativeApp())
    .catch((error) => console.error("Failed to initialize native features:", error));
} else if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {
      // 로컬 개발 또는 비지원 환경에서는 조용히 무시
    });
  });
}

watchUnhandledErrors();

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>
);
