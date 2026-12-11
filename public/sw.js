// Oh My Scrap PWA Service Worker (Web Share Target 및 설치 지원용)
const SHARE_CACHE_NAME = "oms-share-target-v1";
const SHARED_IMAGE_CACHE_PATH = "/__oms_shared_image__";
const MAX_SHARED_IMAGE_BYTES = 15 * 1024 * 1024;

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

const handleShareTargetPost = async (request) => {
  try {
    const formData = await request.formData();
    const redirectParams = new URLSearchParams();

    const title = formData.get("title");
    const text = formData.get("text");
    const url = formData.get("url");

    if (typeof title === "string" && title.trim()) {
      redirectParams.set("title", title.trim().slice(0, 500));
    }
    if (typeof text === "string" && text.trim()) {
      redirectParams.set("text", text.trim().slice(0, 2000));
    }
    if (typeof url === "string" && url.trim()) {
      redirectParams.set("url", url.trim().slice(0, 2048));
    }

    const files = formData.getAll("images");
    const imageFile = files.find(
      (item) =>
        item &&
        typeof item === "object" &&
        typeof item.type === "string" &&
        item.type.startsWith("image/") &&
        item.type !== "image/svg+xml" &&
        typeof item.size === "number" &&
        item.size > 0 &&
        item.size <= MAX_SHARED_IMAGE_BYTES
    );

    if (imageFile && typeof caches !== "undefined") {
      const cache = await caches.open(SHARE_CACHE_NAME);
      const headers = new Headers({
        "Content-Type": imageFile.type || "image/png",
      });
      if (typeof imageFile.name === "string" && imageFile.name.trim()) {
        headers.set("X-Share-Filename", encodeURIComponent(imageFile.name.trim().slice(0, 120)));
      }
      await cache.put(SHARED_IMAGE_CACHE_PATH, new Response(imageFile, { status: 200, headers }));
      redirectParams.set("sharedImage", "1");
    }

    const queryString = redirectParams.toString();
    return Response.redirect(queryString ? `/?${queryString}` : "/", 303);
  } catch {
    return Response.redirect("/", 303);
  }
};

// 동일 출처 POST /share-target 및 페이지 탐색(navigate) 요청만 안전하게 처리하고, Firebase 예약 경로(/__/) 및 외부 API는 건드리지 않음
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (
    url.origin === self.location.origin &&
    url.pathname === "/share-target" &&
    event.request.method === "POST"
  ) {
    event.respondWith(handleShareTargetPost(event.request));
    return;
  }

  if (event.request.mode !== "navigate") return;
  if (url.origin !== self.location.origin || url.pathname.startsWith("/__/")) return;
  event.respondWith(fetch(event.request));
});
