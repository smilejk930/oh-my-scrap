import { useLayoutEffect, useRef } from "react";

/**
 * `viewKey`가 바뀌면 스크롤을 맨 위로 되돌립니다. 같은 스크롤 영역에서 내용만 바꾸는 화면(탭, 문서 전환, 검색 결과)에 씁니다.
 * `containerRef`가 없으면 페이지 전체를 대상으로 합니다.
 */
export const useScrollTopOnChange = (viewKey, containerRef = null) => {
  const prevKeyRef = useRef(viewKey);

  useLayoutEffect(() => {
    if (prevKeyRef.current === viewKey) return;
    prevKeyRef.current = viewKey;
    if (!containerRef) window.scrollTo(0, 0);
    else if (containerRef.current) containerRef.current.scrollTop = 0;
  }, [viewKey, containerRef]);
};
