import React, { useEffect, useLayoutEffect, useState, useRef, useMemo, useCallback } from "react";
import { useAuth } from "../context/AuthContext";
import { useScraps } from "../context/ScrapContext";
import { useSpaces } from "../context/SpaceContext";
import { useFeedback } from "../context/FeedbackContext";
import { useTranslation } from "../i18n/useTranslation";
import {
  buildScrapSearchEntry,
  parseSearchQuery,
  matchScrapSearch,
} from "../utils/scrapSearch";
import { getScrapStatusFlags } from "../utils/scrapStatus";
import { subscribeSpaceArtifacts } from "../services/spaceArtifacts";
import { trackEvent } from "../services/telemetry";
import { MIN_READY_SCRAPS_FOR_SYNTHESIZE } from "../utils/spaceSynthesizePresets";
import ScrapItem from "./ScrapItem";
import ScrapDetailPane from "./ScrapDetailPane";
import RediscoverBanner from "./RediscoverBanner";
import AskArchiveModal from "./AskArchiveModal";
import SpaceRail, { SpaceFilterDropdown } from "./SpaceRail";
import MobileSpaceDrawer from "./MobileSpaceDrawer";
import MobileSearchOverlay from "./MobileSearchOverlay";
import MobileTagBrowserOverlay from "./MobileTagBrowserOverlay";
import UserAvatar from "./UserAvatar";
import SpaceModal from "./SpaceModal";
import SpaceAutoOrganizeModal from "./SpaceAutoOrganizeModal";
import SpaceSynthesizeModal from "./SpaceSynthesizeModal";
import ShareSpaceModal from "./ShareSpaceModal";
import SpaceIcon from "./SpaceIcon";
import { getSpaceColorTheme, readRailCollapsed, writeRailCollapsed } from "../utils/spaceMeta";
import {
  Search,
  LayoutGrid,
  List as ListIcon,
  X,
  Loader2,
  Plus,
  Sparkles,
  Pin,
  Pencil,
  Inbox,
  Wand2,
  FileText,
  Share2,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  ArrowUp,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { subDays, startOfDay } from "date-fns";

const DESKTOP_BREAKPOINT = 769;
const WIDE_DESKTOP_BREAKPOINT = 1100;
const DEFAULT_LIST_WIDTH = 370;
const MIN_LIST_WIDTH = 280;
const MAX_LIST_WIDTH = 560;
const MIN_DETAIL_WIDTH = 420;
const RESIZER_WIDTH = 14;
const LIST_WIDTH_STORAGE_KEY = "oms_desktop_list_width";

const readStoredListWidth = () => {
  if (typeof window === "undefined") return DEFAULT_LIST_WIDTH;
  try {
    const raw = Number(window.localStorage.getItem(LIST_WIDTH_STORAGE_KEY));
    if (Number.isFinite(raw) && raw >= MIN_LIST_WIDTH && raw <= MAX_LIST_WIDTH) {
      return raw;
    }
  } catch {
    // ignore storage failures
  }
  return DEFAULT_LIST_WIDTH;
};

const MenuBarsIcon = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path
      d="M3 5.75H13M3 10.25H13"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
    />
  </svg>
);

const ScrapList = ({
  viewMode,
  setViewMode,
  onAddClick,
  selectedScrapId,
  setSelectedScrapId,
  desktopHeaderActions,
  profile,
  onOpenTools,
  onOpenProfile,
  onScrollToTop,
}) => {
  const { user } = useAuth();
  const { scraps, loading } = useScraps();
  const { spaceMap, activeSpaceFilter, setActiveSpaceFilter } = useSpaces();
  const { toast } = useFeedback();
  const { t } = useTranslation();
  const [searchTerm, setSearchTerm] = useState("");
  const [filterDate, setFilterDate] = useState("all");
  const [selectedTag, setSelectedTag] = useState(null);
  const [statusFilter, setStatusFilter] = useState("all"); // 'all' | 'pinned'
  const [showAllTags, setShowAllTags] = useState(false);
  const [isAskOpen, setIsAskOpen] = useState(false);
  const [askInitialQuestion, setAskInitialQuestion] = useState("");
  const [isMobileDrawerOpen, setIsMobileDrawerOpen] = useState(false);
  const [isMobileSearchOpen, setIsMobileSearchOpen] = useState(false);
  const [isMobileTagBrowserOpen, setIsMobileTagBrowserOpen] = useState(false);
  const [spaceModalState, setSpaceModalState] = useState(null); // null | { space: object | null }
  const [isAutoOrganizeOpen, setIsAutoOrganizeOpen] = useState(false);
  const [synthesizeModalState, setSynthesizeModalState] = useState(null); // null | { tab: "create" | "saved" }
  const [shareModalState, setShareModalState] = useState(null); // null | { preselectedArtifactId: string | null }
  const [artifactSnapshot, setArtifactSnapshot] = useState(null); // { key: string, items: [] }
  const [mobileExpandedId, setMobileExpandedId] = useState(null);
  const [mobileFocusTick, setMobileFocusTick] = useState(0);
  const prevMobileExpandedIdRef = useRef(null);
  const lastTrackedQueryRef = useRef("");
  const scrimTouchStartRef = useRef(null);
  const scrimCloseBtnRef = useRef(null);

  useEffect(() => {
    const normalized = searchTerm.trim().toLowerCase();
    if (!normalized) {
      lastTrackedQueryRef.current = "";
      return undefined;
    }
    if (normalized === lastTrackedQueryRef.current) {
      return undefined;
    }
    const timer = setTimeout(() => {
      lastTrackedQueryRef.current = normalized;
      const hasFilter = Boolean(
        selectedTag ||
          filterDate !== "all" ||
          statusFilter !== "all" ||
          activeSpaceFilter !== "all"
      );
      trackEvent("archive_searched", { subKey: hasFilter ? "filtered" : "text" });
    }, 1500);
    return () => clearTimeout(timer);
  }, [searchTerm, selectedTag, filterDate, statusFilter, activeSpaceFilter]);
  const forceMobileScrollIdRef = useRef(null);
  const mobileFilterAnchorRef = useRef(null);

  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth >= DESKTOP_BREAKPOINT : true
  );
  const [isWideDesktop, setIsWideDesktop] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth >= WIDE_DESKTOP_BREAKPOINT : true
  );
  const [isDetailExpanded, setIsDetailExpanded] = useState(false);
  const [isRailCollapsed, setIsRailCollapsed] = useState(readRailCollapsed);
  const [listPaneWidth, setListPaneWidth] = useState(readStoredListWidth);

  const toggleRailCollapsed = useCallback(() => {
    setIsRailCollapsed((prev) => {
      const next = !prev;
      writeRailCollapsed(next);
      return next;
    });
  }, []);
  const [isResizing, setIsResizing] = useState(false);
  const [splitContainerWidth, setSplitContainerWidth] = useState(0);

  const searchHeaderRef = useRef(null);
  const searchInputRef = useRef(null);
  const tagBarRef = useRef(null);
  const splitBodyRef = useRef(null);
  const leftPaneRef = useRef(null);
  const [tagScrollState, setTagScrollState] = useState({ canLeft: false, canRight: false });

  useEffect(() => {
    const handleResize = () => {
      const nextIsDesktop = window.innerWidth >= DESKTOP_BREAKPOINT;
      setIsDesktop(nextIsDesktop);
      setIsWideDesktop(window.innerWidth >= WIDE_DESKTOP_BREAKPOINT);
      if (nextIsDesktop) {
        setIsMobileDrawerOpen(false);
        setIsMobileSearchOpen(false);
        setIsMobileTagBrowserOpen(false);
      }
    };
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  useEffect(() => {
    if (typeof document === "undefined") return undefined;
    const shouldLock = !isDesktop && isMobileDrawerOpen;
    document.body.classList.toggle("mobile-drawer-open", shouldLock);
    if (shouldLock) {
      scrimCloseBtnRef.current?.focus({ preventScroll: true });
    }
    return () => {
      document.body.classList.remove("mobile-drawer-open");
    };
  }, [isDesktop, isMobileDrawerOpen]);

  useEffect(() => {
    if (!isDesktop || loading) return undefined;
    const el = splitBodyRef.current;
    if (!el) return undefined;

    const updateWidth = () => {
      const next = el.clientWidth;
      setSplitContainerWidth((prev) => (prev === next ? prev : next));
    };

    const rafId = requestAnimationFrame(updateWidth);
    window.addEventListener("resize", updateWidth);

    let observer;
    if (typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(updateWidth);
      observer.observe(el);
    }

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", updateWidth);
      observer?.disconnect();
    };
  }, [isDesktop, loading]);

  const selectedScrap = useMemo(
    () => scraps.find((s) => s.id === selectedScrapId) || null,
    [scraps, selectedScrapId]
  );

  const effectiveDetailExpanded = Boolean(isDesktop && selectedScrap && isDetailExpanded);

  const maxAllowedListWidth =
    splitContainerWidth > 0
      ? Math.max(
          MIN_LIST_WIDTH,
          Math.min(MAX_LIST_WIDTH, splitContainerWidth - MIN_DETAIL_WIDTH - RESIZER_WIDTH)
        )
      : MAX_LIST_WIDTH;

  const effectiveListWidth = Math.min(Math.max(listPaneWidth, MIN_LIST_WIDTH), maxAllowedListWidth);

  const spaceCounts = useMemo(() => {
    const bySpaceId = new Map();
    let inbox = 0;
    for (const s of scraps) {
      if (s.spaceId && spaceMap.has(s.spaceId)) {
        bySpaceId.set(s.spaceId, (bySpaceId.get(s.spaceId) || 0) + 1);
      } else {
        inbox += 1;
      }
    }
    return {
      total: scraps.length,
      inbox,
      bySpaceId,
    };
  }, [scraps, spaceMap]);

  const scopedScraps = useMemo(() => {
    if (activeSpaceFilter === "inbox") {
      return scraps.filter((s) => !s.spaceId || !spaceMap.has(s.spaceId));
    }
    if (activeSpaceFilter !== "all" && spaceMap.has(activeSpaceFilter)) {
      return scraps.filter((s) => s.spaceId === activeSpaceFilter);
    }
    return scraps;
  }, [scraps, activeSpaceFilter, spaceMap]);

  const activeSpaceObj = useMemo(
    () =>
      activeSpaceFilter !== "all" && activeSpaceFilter !== "inbox"
        ? spaceMap.get(activeSpaceFilter) || null
        : null,
    [activeSpaceFilter, spaceMap]
  );

  const activeArtifactKey =
    user?.uid && activeSpaceObj?.id ? `${user.uid}:${activeSpaceObj.id}` : "";

  useEffect(() => {
    if (!activeArtifactKey || !user?.uid || !activeSpaceObj?.id) return undefined;
    return subscribeSpaceArtifacts(
      user.uid,
      activeSpaceObj.id,
      (items) => {
        setArtifactSnapshot({ key: activeArtifactKey, items });
      },
      () => {
        setArtifactSnapshot({ key: activeArtifactKey, items: [] });
      }
    );
  }, [activeArtifactKey, user?.uid, activeSpaceObj?.id]);

  const activeSpaceArtifacts = useMemo(
    () =>
      activeArtifactKey && artifactSnapshot?.key === activeArtifactKey
        ? artifactSnapshot.items
        : [],
    [activeArtifactKey, artifactSnapshot]
  );

  const readySpaceScraps = useMemo(
    () => scopedScraps.filter((s) => getScrapStatusFlags(s).isReady),
    [scopedScraps]
  );

  const scrapMap = useMemo(
    () => new Map(scraps.map((s) => [s.id, s])),
    [scraps]
  );

  // 현재 공간 범위 내 태그 집계 (빈도순 정렬)
  const tagStats = useMemo(() => {
    const counts = new Map();
    for (const scrap of scopedScraps) {
      const seenInItem = new Set();
      for (const rawTag of scrap.tags || []) {
        const clean = rawTag?.trim();
        if (!clean) continue;
        const lower = clean.toLowerCase();
        if (seenInItem.has(lower)) continue;
        seenInItem.add(lower);

        const existing = counts.get(lower);
        if (existing) {
          existing.count += 1;
        } else {
          counts.set(lower, { label: clean, lower, count: 1 });
        }
      }
    }
    return [...counts.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  }, [scopedScraps]);

  const orderedTagStats = useMemo(() => {
    if (!selectedTag) return tagStats;
    const selectedLower = selectedTag.toLowerCase();
    const activeItem = tagStats.find((item) => item.lower === selectedLower);
    const rest = tagStats.filter((item) => item.lower !== selectedLower);
    if (activeItem) {
      return [activeItem, ...rest];
    }
    return [{ label: selectedTag, lower: selectedLower, count: 0 }, ...rest];
  }, [tagStats, selectedTag]);

  // PC 마우스 휠 가로 스크롤 및 좌/우 오버플로 화살표 상태 동기화
  useEffect(() => {
    const el = tagBarRef.current;
    if (!el) return undefined;

    const updateScrollState = () => {
      if (showAllTags) {
        setTagScrollState((prev) =>
          prev.canLeft || prev.canRight ? { canLeft: false, canRight: false } : prev
        );
        return;
      }
      const canLeft = el.scrollLeft > 4;
      const canRight = el.scrollLeft + el.clientWidth < el.scrollWidth - 4;
      setTagScrollState((prev) =>
        prev.canLeft === canLeft && prev.canRight === canRight ? prev : { canLeft, canRight }
      );
    };

    const handleWheel = (e) => {
      if (showAllTags || el.scrollWidth <= el.clientWidth) return;
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        e.preventDefault();
        el.scrollLeft += e.deltaY;
      }
    };

    const rafId = requestAnimationFrame(updateScrollState);
    el.addEventListener("scroll", updateScrollState, { passive: true });
    el.addEventListener("wheel", handleWheel, { passive: false });

    let observer;
    if (typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(updateScrollState);
      observer.observe(el);
    }

    return () => {
      cancelAnimationFrame(rafId);
      el.removeEventListener("scroll", updateScrollState);
      el.removeEventListener("wheel", handleWheel);
      observer?.disconnect();
    };
  }, [loading, tagStats.length, selectedTag, showAllTags, isDesktop, effectiveDetailExpanded]);

  useEffect(() => {
    if (!selectedTag) return;
    const el = tagBarRef.current;
    if (!el) return;
    const prefersReducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    el.scrollTo({ left: 0, top: 0, behavior: prefersReducedMotion ? "auto" : "smooth" });
  }, [selectedTag]);

  const pinnedCount = useMemo(
    () => scopedScraps.filter((s) => Boolean(s.isPinned)).length,
    [scopedScraps]
  );

  const totalPinnedCount = useMemo(
    () => scraps.filter((s) => Boolean(s.isPinned)).length,
    [scraps]
  );

  const indexedScraps = useMemo(
    () =>
      scopedScraps.map((scrap, index) => ({
        scrap,
        index,
        searchEntry: buildScrapSearchEntry(scrap),
      })),
    [scopedScraps]
  );

  const parsedSearchQuery = useMemo(() => parseSearchQuery(searchTerm), [searchTerm]);

  // 필터링 + 관련성 검색 + 핀 고정 우선 정렬
  const filteredScraps = useMemo(() => {
    const selectedTagLower = selectedTag ? selectedTag.toLowerCase() : null;
    const now = new Date();
    const matched = [];

    for (const item of indexedScraps) {
      const { scrap, index, searchEntry } = item;

      // 1. 검색어 필터 (제목, 원제, 태그, 요약, 메모, URL)
      const searchMatch = matchScrapSearch(searchEntry, parsedSearchQuery);
      if (!searchMatch) continue;

      // 2. 태그 필터
      if (selectedTagLower) {
        const hasTag = scrap.tags?.some((tag) => tag?.trim().toLowerCase() === selectedTagLower);
        if (!hasTag) continue;
      }

      // 3. 상태 필터 (핀 고정)
      if (statusFilter === "pinned" && !scrap.isPinned) continue;

      // 4. 날짜 필터
      if (filterDate !== "all") {
        const createdAt = scrap.createdAt?.toDate ? scrap.createdAt.toDate() : null;
        if (!createdAt) continue;
        if (filterDate === "today" && createdAt < startOfDay(now)) continue;
        if (filterDate === "week" && createdAt < startOfDay(subDays(now, 7))) continue;
        if (filterDate === "month" && createdAt < startOfDay(subDays(now, 30))) continue;
        if (filterDate === "older" && createdAt >= startOfDay(subDays(now, 30))) continue;
      }

      matched.push({ scrap, index, score: searchMatch.score });
    }

    // 핀 고정 최상단 → 검색어 활성 시 관련성 점수순 → 최신순 유지
    matched.sort((a, b) => {
      const pinDiff = (b.scrap.isPinned ? 1 : 0) - (a.scrap.isPinned ? 1 : 0);
      if (pinDiff !== 0) return pinDiff;
      if (parsedSearchQuery && b.score !== a.score) return b.score - a.score;
      return a.index - b.index;
    });

    return matched.map((item) => item.scrap);
  }, [indexedScraps, parsedSearchQuery, selectedTag, statusFilter, filterDate]);

  const filteredScrapsRef = useRef(filteredScraps);

  useLayoutEffect(() => {
    filteredScrapsRef.current = filteredScraps;
  }, [filteredScraps]);

  useLayoutEffect(() => {
    const anchor = mobileFilterAnchorRef.current;
    if (!anchor) return;
    mobileFilterAnchorRef.current = null;

    if (isDesktop || viewMode !== "list" || mobileExpandedId !== anchor.id) {
      return;
    }

    const el = document.getElementById(`scrap-item-${anchor.id}`);
    if (!el) {
      return;
    }

    const currentTop = el.getBoundingClientRect().top;
    const delta = currentTop - anchor.top;
    if (Math.abs(delta) > 1) {
      window.scrollTo(0, Math.max(0, Math.round(window.scrollY + delta)));
    }
  }, [filteredScraps, isDesktop, viewMode, mobileExpandedId]);

  useLayoutEffect(() => {
    const prevId = prevMobileExpandedIdRef.current;
    const isForcedFocus =
      Boolean(mobileExpandedId) && forceMobileScrollIdRef.current === mobileExpandedId;

    if (prevId === mobileExpandedId && !isForcedFocus) {
      return;
    }
    prevMobileExpandedIdRef.current = mobileExpandedId;

    if (isDesktop || viewMode !== "list" || !mobileExpandedId) {
      forceMobileScrollIdRef.current = null;
      return;
    }

    const el = document.getElementById(`scrap-item-${mobileExpandedId}`);
    const headerEl = searchHeaderRef.current;
    if (!el || !headerEl) {
      forceMobileScrollIdRef.current = null;
      return;
    }

    forceMobileScrollIdRef.current = null;

    const stickyTop = parseFloat(window.getComputedStyle(headerEl).top) || 0;
    const stuckHeaderBottom = stickyTop + headerEl.offsetHeight;
    const currentHeaderBottom = headerEl.getBoundingClientRect().bottom;
    const gap = 6;
    const desiredTop = stuckHeaderBottom + gap;

    const rect = el.getBoundingClientRect();
    const bottomNav = document.querySelector("nav.mobile-only");
    const bottomNavHeight = bottomNav ? bottomNav.offsetHeight : 72;
    const usableBottom = window.innerHeight - bottomNavHeight - 12;

    const list = filteredScrapsRef.current;
    const prevIndex = prevId ? list.findIndex((s) => s.id === prevId) : -1;
    const nextIndex = list.findIndex((s) => s.id === mobileExpandedId);
    const collapsedAbove = prevIndex !== -1 && nextIndex !== -1 && prevIndex < nextIndex;
    const hadPrevExpanded = prevIndex !== -1 && prevId !== mobileExpandedId;

    const isTopObscured = rect.top < currentHeaderBottom + 4 || rect.top < desiredTop;
    const isLongOverflowing = rect.bottom > usableBottom;
    const isOpenedLowOnScreen = rect.top > window.innerHeight * 0.5 && isLongOverflowing;

    const shouldScrollToHeader =
      isForcedFocus ||
      isTopObscured ||
      (hadPrevExpanded && isLongOverflowing) ||
      isOpenedLowOnScreen;

    if (!shouldScrollToHeader) return;

    const targetScrollY = Math.max(0, Math.round(window.scrollY + rect.top - desiredTop));
    const shouldJumpInstantly = !isForcedFocus && (collapsedAbove || isTopObscured);

    if (shouldJumpInstantly) {
      window.scrollTo(0, targetScrollY);
    } else {
      window.scrollTo({ top: targetScrollY, behavior: "smooth" });
    }
  }, [mobileExpandedId, isDesktop, viewMode, mobileFocusTick]);

  const selectedIndex = useMemo(
    () => (selectedScrap ? filteredScraps.findIndex((s) => s.id === selectedScrap.id) : -1),
    [filteredScraps, selectedScrap]
  );

  const hasPrev = selectedIndex > 0;
  const hasNext = selectedIndex >= 0 && selectedIndex < filteredScraps.length - 1;

  const selectScrapAndReveal = useCallback(
    (scrapId, block = "nearest") => {
      if (!scrapId) return;
      setSelectedScrapId(scrapId);
      requestAnimationFrame(() => {
        const el = document.getElementById(`scrap-item-${scrapId}`);
        el?.scrollIntoView({ behavior: "smooth", block });
      });
    },
    [setSelectedScrapId]
  );

  const handlePrevScrap = useCallback(() => {
    if (selectedIndex > 0) {
      selectScrapAndReveal(filteredScraps[selectedIndex - 1].id);
    }
  }, [filteredScraps, selectedIndex, selectScrapAndReveal]);

  const handleNextScrap = useCallback(() => {
    if (selectedIndex >= 0 && selectedIndex < filteredScraps.length - 1) {
      selectScrapAndReveal(filteredScraps[selectedIndex + 1].id);
    } else if (selectedIndex === -1 && filteredScraps.length > 0) {
      selectScrapAndReveal(filteredScraps[0].id);
    }
  }, [filteredScraps, selectedIndex, selectScrapAndReveal]);

  const handleCloseDetail = useCallback(() => {
    setIsDetailExpanded(false);
    setSelectedScrapId(null);
  }, [setSelectedScrapId]);

  const captureMobileExpandedAnchor = useCallback(() => {
    if (isDesktop || viewMode !== "list" || !mobileExpandedId) {
      mobileFilterAnchorRef.current = null;
      return;
    }
    const el = document.getElementById(`scrap-item-${mobileExpandedId}`);
    if (!el) {
      mobileFilterAnchorRef.current = null;
      return;
    }
    mobileFilterAnchorRef.current = {
      id: mobileExpandedId,
      top: el.getBoundingClientRect().top,
    };
  }, [isDesktop, viewMode, mobileExpandedId]);

  const handleSearchChange = useCallback(
    (nextValue) => {
      setSearchTerm(nextValue);
      if (isDetailExpanded && nextValue.trim()) {
        setIsDetailExpanded(false);
      }
    },
    [isDetailExpanded]
  );

  const handleTagClick = useCallback(
    (tag) => {
      if (!tag) return;
      const nextTag =
        selectedTag && selectedTag.toLowerCase() === tag.toLowerCase() ? null : tag;

      if (!isDesktop) {
        if (mobileExpandedId) {
          const expandedScrap = scraps.find((s) => s.id === mobileExpandedId);
          const staysInFilter =
            !nextTag ||
            Boolean(
              expandedScrap?.tags?.some(
                (itemTag) => itemTag?.trim().toLowerCase() === nextTag.toLowerCase()
              )
            );

          if (staysInFilter) {
            captureMobileExpandedAnchor();
          } else {
            mobileFilterAnchorRef.current = null;
            setMobileExpandedId(null);
            if (typeof window !== "undefined" && window.scrollY > 0) {
              const prefersReducedMotion = window.matchMedia?.(
                "(prefers-reduced-motion: reduce)"
              ).matches;
              window.scrollTo({ top: 0, behavior: prefersReducedMotion ? "auto" : "smooth" });
            }
          }
        } else if (typeof window !== "undefined" && window.scrollY > 0) {
          const prefersReducedMotion = window.matchMedia?.(
            "(prefers-reduced-motion: reduce)"
          ).matches;
          window.scrollTo({ top: 0, behavior: prefersReducedMotion ? "auto" : "smooth" });
        }
      }

      setSelectedTag(nextTag);
      setIsDetailExpanded(false);
    },
    [isDesktop, selectedTag, mobileExpandedId, scraps, captureMobileExpandedAnchor]
  );

  const handleClearTagFilter = useCallback(() => {
    if (!selectedTag) return;
    captureMobileExpandedAnchor();
    setSelectedTag(null);
    setIsDetailExpanded(false);
  }, [selectedTag, captureMobileExpandedAnchor]);

  const handleResetAllFilters = useCallback(() => {
    captureMobileExpandedAnchor();
    setSearchTerm("");
    setSelectedTag(null);
    setFilterDate("all");
    setStatusFilter("all");
    if (scopedScraps.length === 0 && activeSpaceFilter !== "all") {
      setActiveSpaceFilter("all");
    }
    setIsDetailExpanded(false);
  }, [captureMobileExpandedAnchor, scopedScraps.length, activeSpaceFilter, setActiveSpaceFilter]);

  // PC 데스크톱 검색창 포커스 단축키 (Ctrl/Cmd+K, /)
  useEffect(() => {
    if (!isDesktop || isAskOpen) return undefined;

    const handleSearchShortcut = (e) => {
      if (document.querySelector(".dialog-overlay")) return;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
        return;
      }

      if (e.key === "/" && !e.metaKey && !e.ctrlKey && !e.altKey) {
        const active = document.activeElement;
        const tag = active?.tagName;
        if (
          tag === "INPUT" ||
          tag === "TEXTAREA" ||
          tag === "SELECT" ||
          active?.isContentEditable
        ) {
          return;
        }
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };

    document.addEventListener("keydown", handleSearchShortcut);
    return () => document.removeEventListener("keydown", handleSearchShortcut);
  }, [isDesktop, isAskOpen]);

  const handleFocusScrap = useCallback(
    (scrap) => {
      if (!scrap) return;
      setSearchTerm("");
      setSelectedTag(null);
      setFilterDate("all");
      setStatusFilter("all");
      if (
        activeSpaceFilter === "inbox"
          ? Boolean(scrap.spaceId)
          : activeSpaceFilter !== "all" && scrap.spaceId !== activeSpaceFilter
      ) {
        setActiveSpaceFilter("all");
      }
      setIsDetailExpanded(false);
      setSelectedScrapId(scrap.id);
      if (!isDesktop) {
        if (viewMode === "card") {
          setViewMode("list");
        }
        forceMobileScrollIdRef.current = scrap.id;
        setMobileExpandedId(scrap.id);
        setMobileFocusTick((n) => n + 1);
        return;
      }
      requestAnimationFrame(() => {
        const el = document.getElementById(`scrap-item-${scrap.id}`);
        el?.scrollIntoView({ behavior: "smooth", block: "center" });
      });
    },
    [
      activeSpaceFilter,
      setActiveSpaceFilter,
      isDesktop,
      setSelectedScrapId,
      setViewMode,
      viewMode,
    ]
  );

  // PC 데스크톱 키보드 탐색 (↑/↓ 이전·다음 이동, Esc 축소/닫기)
  useEffect(() => {
    if (!isDesktop || !selectedScrap || isAskOpen) return undefined;

    const handleKeyDown = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const active = document.activeElement;
      const tag = active?.tagName;
      if (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        active?.isContentEditable
      ) {
        return;
      }
      if (document.querySelector(".dialog-overlay")) return;

      if (e.key === "ArrowDown") {
        e.preventDefault();
        handleNextScrap();
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        handlePrevScrap();
      } else if (e.key === "Escape") {
        if (isDetailExpanded) {
          setIsDetailExpanded(false);
        } else {
          setSelectedScrapId(null);
        }
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [
    isDesktop,
    selectedScrap,
    isAskOpen,
    isDetailExpanded,
    handleNextScrap,
    handlePrevScrap,
    setSelectedScrapId,
  ]);

  const persistListWidth = useCallback((width) => {
    try {
      window.localStorage.setItem(LIST_WIDTH_STORAGE_KEY, String(Math.round(width)));
    } catch {
      // ignore storage errors
    }
  }, []);

  const handleSplitterPointerDown = useCallback(
    (e) => {
      if (e.button !== 0 && e.pointerType === "mouse") return;
      const bodyEl = splitBodyRef.current;
      if (!bodyEl) return;

      e.preventDefault();
      const bodyRect = bodyEl.getBoundingClientRect();
      const maxWidth = Math.max(
        MIN_LIST_WIDTH,
        Math.min(MAX_LIST_WIDTH, bodyRect.width - MIN_DETAIL_WIDTH - RESIZER_WIDTH)
      );

      let latestWidth = effectiveListWidth;
      setIsResizing(true);
      const prevCursor = document.body.style.cursor;
      const prevSelect = document.body.style.userSelect;
      document.body.style.cursor = "col-resize";
      document.body.style.userSelect = "none";

      const handleMove = (moveEvent) => {
        const rawWidth = moveEvent.clientX - bodyRect.left;
        const clamped = Math.round(Math.min(Math.max(rawWidth, MIN_LIST_WIDTH), maxWidth));
        latestWidth = clamped;
        setListPaneWidth(clamped);
      };

      const finish = () => {
        setIsResizing(false);
        document.body.style.cursor = prevCursor;
        document.body.style.userSelect = prevSelect;
        window.removeEventListener("pointermove", handleMove);
        window.removeEventListener("pointerup", finish);
        window.removeEventListener("pointercancel", finish);
        window.removeEventListener("blur", finish);
        persistListWidth(latestWidth);
      };

      window.addEventListener("pointermove", handleMove);
      window.addEventListener("pointerup", finish);
      window.addEventListener("pointercancel", finish);
      window.addEventListener("blur", finish);
    },
    [effectiveListWidth, persistListWidth]
  );

  const handleSplitterDoubleClick = useCallback(() => {
    const resetWidth = Math.min(DEFAULT_LIST_WIDTH, maxAllowedListWidth);
    setListPaneWidth(resetWidth);
    persistListWidth(resetWidth);
  }, [maxAllowedListWidth, persistListWidth]);

  const handleSplitterKeyDown = useCallback(
    (e) => {
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        const next = Math.max(MIN_LIST_WIDTH, effectiveListWidth - 20);
        setListPaneWidth(next);
        persistListWidth(next);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        const next = Math.min(maxAllowedListWidth, effectiveListWidth + 20);
        setListPaneWidth(next);
        persistListWidth(next);
      } else if (e.key === "Home") {
        e.preventDefault();
        handleSplitterDoubleClick();
      }
    },
    [effectiveListWidth, maxAllowedListWidth, persistListWidth, handleSplitterDoubleClick]
  );

  const openCreateSpaceModal = useCallback(() => {
    setSpaceModalState({ space: null });
  }, []);

  const openEditSpaceModal = useCallback((space) => {
    if (!space) return;
    setSpaceModalState({ space });
  }, []);

  const openAutoOrganizeModal = useCallback(() => {
    setIsAutoOrganizeOpen(true);
  }, []);

  const handleOpenSynthesize = useCallback(() => {
    if (readySpaceScraps.length < MIN_READY_SCRAPS_FOR_SYNTHESIZE) {
      toast.info(t("synthesize.minScrapsTooltip", { min: MIN_READY_SCRAPS_FOR_SYNTHESIZE }));
      return;
    }
    setSynthesizeModalState({ tab: "create" });
  }, [readySpaceScraps.length, toast, t]);

  const handleOpenSavedArtifacts = useCallback(() => {
    setSynthesizeModalState({ tab: "saved" });
  }, []);

  const openShareSpaceModal = useCallback(() => {
    setShareModalState({ preselectedArtifactId: null });
  }, []);

  const handleShareWithArtifact = useCallback((artifact) => {
    setSynthesizeModalState(null);
    setShareModalState({ preselectedArtifactId: artifact?.id || null });
  }, []);

  const scrollWindowTopInstant = useCallback(() => {
    if (typeof window !== "undefined" && window.scrollY > 0) {
      window.scrollTo({ top: 0, behavior: "auto" });
    }
  }, []);

  const handleDrawerSelectAll = useCallback(() => {
    setActiveSpaceFilter("all");
    setStatusFilter("all");
    setMobileExpandedId(null);
    setIsMobileDrawerOpen(false);
    scrollWindowTopInstant();
  }, [setActiveSpaceFilter, scrollWindowTopInstant]);

  const handleDrawerSelectInbox = useCallback(() => {
    setActiveSpaceFilter("inbox");
    setStatusFilter("all");
    setMobileExpandedId(null);
    setIsMobileDrawerOpen(false);
    scrollWindowTopInstant();
  }, [setActiveSpaceFilter, scrollWindowTopInstant]);

  const handleDrawerSelectPinned = useCallback(() => {
    setActiveSpaceFilter("all");
    setStatusFilter("pinned");
    setMobileExpandedId(null);
    setIsMobileDrawerOpen(false);
    scrollWindowTopInstant();
  }, [setActiveSpaceFilter, scrollWindowTopInstant]);

  const handleDrawerSelectSpace = useCallback(
    (spaceId) => {
      setActiveSpaceFilter(spaceId);
      setStatusFilter("all");
      setMobileExpandedId(null);
      setIsMobileDrawerOpen(false);
      scrollWindowTopInstant();
    },
    [setActiveSpaceFilter, scrollWindowTopInstant]
  );

  const handleDrawerCreateSpace = useCallback(() => {
    setIsMobileDrawerOpen(false);
    openCreateSpaceModal();
  }, [openCreateSpaceModal]);

  const handleDrawerEditSpace = useCallback(
    (space) => {
      setIsMobileDrawerOpen(false);
      openEditSpaceModal(space);
    },
    [openEditSpaceModal]
  );

  const handleDrawerAutoOrganize = useCallback(() => {
    setIsMobileDrawerOpen(false);
    openAutoOrganizeModal();
  }, [openAutoOrganizeModal]);

  const handleDrawerOpenSearch = useCallback(() => {
    setIsMobileSearchOpen(true);
  }, []);

  const handleDrawerOpenTags = useCallback(() => {
    setIsMobileTagBrowserOpen(true);
  }, []);

  const handleMobileSelectTag = useCallback(
    (nextTag, { switchToAllSpace = false } = {}) => {
      if (switchToAllSpace) {
        setActiveSpaceFilter("all");
      }
      setSelectedTag(nextTag || null);
      setMobileExpandedId(null);
      setIsMobileTagBrowserOpen(false);
      setIsMobileDrawerOpen(false);
      scrollWindowTopInstant();
    },
    [setActiveSpaceFilter, scrollWindowTopInstant]
  );

  const handleDrawerOpenAskAi = useCallback(() => {
    setIsMobileDrawerOpen(false);
    setAskInitialQuestion("");
    setIsAskOpen(true);
  }, []);

  const handleDrawerOpenTools = useCallback(() => {
    setIsMobileDrawerOpen(false);
    onOpenTools?.();
  }, [onOpenTools]);

  const handleMobileSearchAskAi = useCallback((queryText) => {
    setIsMobileSearchOpen(false);
    setIsMobileDrawerOpen(false);
    setAskInitialQuestion(queryText || "");
    setIsAskOpen(true);
  }, []);

  const handleScrimTouchStart = useCallback((e) => {
    if (e.touches.length !== 1) return;
    scrimTouchStartRef.current = {
      x: e.touches[0].clientX,
      y: e.touches[0].clientY,
    };
  }, []);

  const handleScrimTouchEnd = useCallback((e) => {
    const start = scrimTouchStartRef.current;
    scrimTouchStartRef.current = null;
    if (!start || e.changedTouches.length !== 1) return;
    const dx = e.changedTouches[0].clientX - start.x;
    const dy = e.changedTouches[0].clientY - start.y;
    if (dx < -48 && Math.abs(dx) > Math.abs(dy) * 1.4) {
      setIsMobileDrawerOpen(false);
    }
  }, []);

  if (loading) {
    if (!isDesktop) {
      return (
        <div className="mobile-shell">
          <div className="mobile-push-stage">
            <header className="mobile-header">
              <div style={{ width: "38px" }} />
              <div className="mobile-header-title-wrap">
                <img src="/icon-oh-my-scrap.png" alt="" className="brand-logo-mark" />
                <h1>Oh My Scrap</h1>
              </div>
              <div style={{ width: "38px" }} />
            </header>
            <div style={{ display: "flex", justifyContent: "center", padding: "60px", color: "var(--accent-color)" }}>
              <Loader2 className="animate-spin" size={32} />
            </div>
          </div>
        </div>
      );
    }
    return (
      <div style={{ display: "flex", justifyContent: "center", padding: "60px", color: "var(--accent-color)" }}>
        <Loader2 className="animate-spin" size={32} />
      </div>
    );
  }

  const isDefaultView =
    !searchTerm.trim() &&
    !selectedTag &&
    filterDate === "all" &&
    statusFilter === "all" &&
    activeSpaceFilter === "all";

  const renderSpaceHeaderBanner = () => {
    if (activeSpaceFilter === "all") return null;
    if (activeSpaceFilter === "inbox") {
      return (
        <div className="space-header-banner">
          <div className="space-header-banner-main">
            <span className="space-header-icon-box">
              <Inbox size={15} aria-hidden="true" />
            </span>
            <div className="space-header-copy">
              <div className="space-header-title-row">
                <h2 className="space-header-title">{t("space.inbox")}</h2>
                <span className="space-header-count">
                  {t("space.itemCount", { count: spaceCounts.inbox })}
                </span>
              </div>
              <p className="space-header-desc">{t("space.inboxDesc")}</p>
            </div>
          </div>
          {spaceCounts.inbox > 0 && (
            <div className="space-header-actions">
              <button
                type="button"
                className="space-header-action-btn is-accent"
                onClick={openAutoOrganizeModal}
              >
                <Sparkles size={13} aria-hidden="true" />
                <span>{t("space.organizeBtn")}</span>
              </button>
            </div>
          )}
        </div>
      );
    }
    if (!activeSpaceObj) return null;
    const theme = getSpaceColorTheme(activeSpaceObj.color);
    const spaceCount = spaceCounts.bySpaceId.get(activeSpaceObj.id) || 0;
    const canSynthesize = readySpaceScraps.length >= MIN_READY_SCRAPS_FOR_SYNTHESIZE;
    return (
      <div className="space-header-banner">
        <div className="space-header-banner-main">
          <span
            className="space-header-icon-box"
            style={{
              background: theme.bg,
              color: theme.fg,
              borderColor: theme.border,
            }}
          >
            <SpaceIcon iconKey={activeSpaceObj.icon} size={15} />
          </span>
          <div className="space-header-copy">
            <div className="space-header-title-row">
              <h2 className="space-header-title">{activeSpaceObj.name}</h2>
              <span className="space-header-count">
                {t("space.itemCount", { count: spaceCount })}
              </span>
            </div>
            {activeSpaceObj.description && (
              <p className="space-header-desc">{activeSpaceObj.description}</p>
            )}
          </div>
        </div>
        <div className="space-header-actions">
          <button
            type="button"
            className={`space-header-action-btn is-accent ${!canSynthesize ? "is-muted" : ""}`}
            onClick={handleOpenSynthesize}
            title={
              canSynthesize
                ? t("synthesize.createBtn")
                : t("synthesize.minScrapsTooltip", { min: MIN_READY_SCRAPS_FOR_SYNTHESIZE })
            }
          >
            <Wand2 size={13} aria-hidden="true" />
            <span>{t("synthesize.createBtn")}</span>
          </button>
          {activeSpaceArtifacts.length > 0 && (
            <button
              type="button"
              className="space-header-action-btn"
              onClick={handleOpenSavedArtifacts}
            >
              <FileText size={13} aria-hidden="true" />
              <span>{t("synthesize.savedBtn", { count: activeSpaceArtifacts.length })}</span>
            </button>
          )}
          <button
            type="button"
            className={`space-header-action-btn ${activeSpaceObj.shareId ? "is-shared" : ""}`}
            onClick={openShareSpaceModal}
          >
            <Share2 size={13} aria-hidden="true" />
            <span>{activeSpaceObj.shareId ? t("share.sharedBadgeBtn") : t("share.shareBtn")}</span>
          </button>
          <button
            type="button"
            className="space-header-action-btn"
            onClick={() => openEditSpaceModal(activeSpaceObj)}
          >
            <Pencil size={13} aria-hidden="true" />
            <span>{t("common.edit")}</span>
          </button>
        </div>
      </div>
    );
  };

  const renderSearchBar = (extraClass = "") => (
    <div className={`search-bar-wrapper ${extraClass}`.trim()}>
      <Search size={17} className="search-leading-icon" />
      <input
        ref={searchInputRef}
        className="search-input-with-actions"
        placeholder={t("list.searchPlaceholder")}
        aria-label={t("list.searchPlaceholder")}
        autoComplete="off"
        value={searchTerm}
        onChange={(e) => handleSearchChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            if (searchTerm) {
              e.preventDefault();
              handleSearchChange("");
            } else {
              e.currentTarget.blur();
            }
          } else if (e.key === "ArrowDown" && isDesktop && filteredScraps.length > 0) {
            e.preventDefault();
            e.currentTarget.blur();
            selectScrapAndReveal(filteredScraps[0].id);
          }
        }}
      />
      <div className="search-right-actions">
        {searchTerm ? (
          <button
            type="button"
            className="search-clear-btn"
            onClick={() => handleSearchChange("")}
            title={t("list.clearSearch")}
            aria-label={t("list.clearSearch")}
          >
            <X size={14} />
          </button>
        ) : (
          <kbd className="search-kbd-hint desktop-only" title={t("list.searchShortcutHint")}>
            /
          </kbd>
        )}
      </div>
    </div>
  );

  const renderActiveFilterSummary = () => {
    if (isDefaultView || filteredScraps.length === 0) return null;
    return (
      <div className="search-results-bar">
        <span>{t("list.searchResultsCount", { count: filteredScraps.length })}</span>
        <button
          type="button"
          className="search-reset-link"
          onClick={handleResetAllFilters}
        >
          {t("list.resetFilters")}
        </button>
      </div>
    );
  };

  const renderEmptyState = () => {
    if (scraps.length === 0) {
      return <div className="scrap-empty-state">{t("list.empty")}</div>;
    }
    if (scopedScraps.length === 0 && activeSpaceFilter !== "all") {
      return (
        <div className="scrap-empty-state has-actions">
          <p className="scrap-empty-message">
            {activeSpaceFilter === "inbox"
              ? t("space.inboxEmpty")
              : t("space.spaceEmpty")}
          </p>
          <div className="scrap-empty-actions">
            <button
              type="button"
              className="empty-reset-btn"
              onClick={() => setActiveSpaceFilter("all")}
            >
              {t("space.viewAllScraps")}
            </button>
          </div>
        </div>
      );
    }
    return (
      <div className="scrap-empty-state has-actions">
        <p className="scrap-empty-message">{t("list.noSearchResults")}</p>
        <div className="scrap-empty-actions">
          <button
            type="button"
            className="empty-reset-btn"
            onClick={handleResetAllFilters}
          >
            {t("list.resetFilters")}
          </button>
          {searchTerm.trim() && (
            <button
              type="button"
              className="ask-ai-btn"
              onClick={() => {
                setAskInitialQuestion(searchTerm);
                setIsAskOpen(true);
              }}
            >
              <Sparkles size={13} />
              <span>{t("list.askAiInstead")}</span>
            </button>
          )}
        </div>
      </div>
    );
  };

  const renderDateAndStatusPills = ({ includePinned = true } = {}) => (
    <div className="date-status-filter-row">
      {[
        { key: "all", labelKey: "list.filterAll" },
        { key: "today", labelKey: "list.filterToday" },
        { key: "week", labelKey: "list.filterWeek" },
        { key: "month", labelKey: "list.filterMonth" },
        { key: "older", labelKey: "list.filterOlder" },
      ].map((f) => (
        <button
          key={f.key}
          type="button"
          className={`filter-pill ${filterDate === f.key ? "active" : ""}`}
          onClick={() => {
            captureMobileExpandedAnchor();
            setFilterDate(f.key);
          }}
        >
          {t(f.labelKey)}
        </button>
      ))}

      {includePinned && (
        <>
          <span className="filter-divider" />

          <button
            type="button"
            className={`filter-pill icon ${statusFilter === "pinned" ? "active" : ""}`}
            onClick={() => {
              captureMobileExpandedAnchor();
              setStatusFilter((prev) => (prev === "pinned" ? "all" : "pinned"));
            }}
          >
            <Pin size={12} />
            <span>{t("common.pinned")}</span>
            {pinnedCount > 0 && <span className="pill-count">{pinnedCount}</span>}
          </button>
        </>
      )}
    </div>
  );

  const renderTagFilterBar = () => {
    if (tagStats.length === 0 && !selectedTag) return null;
    return (
      <div className="tag-filter-wrapper">
        <div className="tag-filter-track">
          {!showAllTags && tagScrollState.canLeft && (
            <button
              type="button"
              className="tag-scroll-btn left desktop-only"
              onClick={() => tagBarRef.current?.scrollBy({ left: -260, behavior: "smooth" })}
              title={t("list.scrollTagsLeft")}
              aria-label={t("list.scrollTagsLeft")}
            >
              <ChevronLeft size={15} />
            </button>
          )}

          <div
            ref={tagBarRef}
            className={`tag-filter-bar ${showAllTags ? "expanded" : ""}`}
          >
            <button
              type="button"
              className={`tag-chip ${!selectedTag ? "active" : ""}`}
              onClick={handleClearTagFilter}
            >
              {t("list.allTags")}
            </button>
            {orderedTagStats.map((tItem) => {
              const isActive = selectedTag?.toLowerCase() === tItem.lower;
              return (
                <button
                  key={tItem.lower}
                  type="button"
                  className={`tag-chip ${isActive ? "active is-selected-tag" : ""}`}
                  onClick={() => handleTagClick(tItem.label)}
                  title={
                    isActive
                      ? t("list.clearTagFilter", { tag: tItem.label })
                      : t("detail.filterByTag", { tag: tItem.label })
                  }
                  aria-pressed={isActive}
                >
                  <span>#{tItem.label}</span>
                  <span className="tag-chip-count">{tItem.count}</span>
                  {isActive && <X size={12} className="tag-chip-clear-icon" aria-hidden="true" />}
                </button>
              );
            })}
          </div>

          {!showAllTags && tagScrollState.canRight && (
            <button
              type="button"
              className="tag-scroll-btn right desktop-only"
              onClick={() => tagBarRef.current?.scrollBy({ left: 260, behavior: "smooth" })}
              title={t("list.scrollTagsRight")}
              aria-label={t("list.scrollTagsRight")}
            >
              <ChevronRight size={15} />
            </button>
          )}
        </div>

        {(tagScrollState.canLeft || tagScrollState.canRight || showAllTags) && (
          <button
            type="button"
            className={`tag-expand-btn ${showAllTags ? "active" : ""}`}
            onClick={() => setShowAllTags((prev) => !prev)}
            title={showAllTags ? t("list.collapseTags") : t("list.showAllTags")}
          >
            {showAllTags ? (
              <>
                <ChevronUp size={13} />
                <span>{t("list.less")}</span>
              </>
            ) : (
              <>
                <ChevronDown size={13} />
                <span>{t("list.allWithCount", { count: tagStats.length })}</span>
              </>
            )}
          </button>
        )}
      </div>
    );
  };

  if (isDesktop) {
    const showDesktopRail = isWideDesktop && !effectiveDetailExpanded;
    const showTopBarBrand = !showDesktopRail || isRailCollapsed;

    return (
      <div
        className={`scrap-workspace ${selectedScrap ? "has-detail" : ""} ${
          effectiveDetailExpanded ? "is-focus-mode" : ""
        }`}
      >
        {showDesktopRail && (
          <SpaceRail
            counts={spaceCounts}
            collapsed={isRailCollapsed}
            onToggleCollapse={toggleRailCollapsed}
            onOpenCreateSpace={openCreateSpaceModal}
            onEditSpace={openEditSpaceModal}
            onOpenAutoOrganize={openAutoOrganizeModal}
          />
        )}

        <div className="desktop-main-column">
          {/* 고정 상단 데스크톱 크롬 (헤더 + 검색 + 필터) */}
          <div className="desktop-chrome">
            <div className="desktop-top-bar">
              {showTopBarBrand && (
                <div className="brand-lockup">
                  <img src="/icon-oh-my-scrap.png" alt="" className="brand-logo-mark" />
                  <h1 className="desktop-brand-title">Oh My Scrap</h1>
                </div>
              )}

              <div className="desktop-search-group">
                {renderSearchBar("desktop-search-bar")}
                <button
                  type="button"
                  className="desktop-ask-ai-btn"
                  onClick={() => {
                    setAskInitialQuestion(searchTerm);
                    setIsAskOpen(true);
                  }}
                  title={t("list.askAiTitle")}
                >
                  <Sparkles size={15} aria-hidden="true" />
                  <span className="desktop-ask-ai-label">{t("list.askAi")}</span>
                </button>
              </div>

              <div className="desktop-top-controls">
                <div className="desktop-view-toggle">
                  <button
                    type="button"
                    onClick={() => setViewMode("list")}
                    className={`desktop-view-btn ${viewMode === "list" ? "active" : ""}`}
                    title={t("nav.listView")}
                    aria-label={t("nav.listView")}
                  >
                    <ListIcon size={17} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode("card")}
                    className={`desktop-view-btn ${viewMode === "card" ? "active" : ""}`}
                    title={t("nav.cardView")}
                    aria-label={t("nav.cardView")}
                  >
                    <LayoutGrid size={17} />
                  </button>
                </div>

                {onAddClick && (
                  <motion.button
                    whileTap={{ scale: 0.94 }}
                    type="button"
                    onClick={onAddClick}
                    className="desktop-add-btn"
                    title={t("nav.addScrap")}
                  >
                    <Plus size={15} />
                    <span>{t("nav.add")}</span>
                  </motion.button>
                )}

                {desktopHeaderActions}
              </div>
            </div>

            {!effectiveDetailExpanded && (
              <div className="desktop-filter-rows">
                <div className="desktop-filter-first-row">
                  {!isWideDesktop && (
                    <SpaceFilterDropdown
                      counts={spaceCounts}
                      onOpenCreateSpace={openCreateSpaceModal}
                      onEditSpace={openEditSpaceModal}
                      onOpenAutoOrganize={openAutoOrganizeModal}
                    />
                  )}
                  {renderDateAndStatusPills()}
                </div>
                {renderTagFilterBar()}
              </div>
            )}
          </div>

          {/* 독립 스크롤 2단 분할 본문 */}
          <div
            ref={splitBodyRef}
            className={`scrap-split-body ${selectedScrap ? "is-split" : ""} ${
              isResizing ? "is-resizing" : ""
            }`}
          >
            <div
              ref={leftPaneRef}
              className={`scrap-left-pane ${selectedScrap ? "is-split-list" : ""} ${
                effectiveDetailExpanded ? "is-hidden" : ""
              }`}
              style={
                selectedScrap && !effectiveDetailExpanded
                  ? { width: `${effectiveListWidth}px`, flexBasis: `${effectiveListWidth}px` }
                  : undefined
              }
            >
              {isDefaultView && (
                <RediscoverBanner scraps={scraps} onSelectScrap={handleFocusScrap} />
              )}

              {renderSpaceHeaderBanner()}

              {renderActiveFilterSummary()}

              {filteredScraps.length === 0 ? (
                renderEmptyState()
              ) : (
                <div
                  className={
                    viewMode === "list"
                      ? "scrap-list"
                      : `scrap-grid ${selectedScrap ? "split-active" : ""}`
                  }
                >
                  {filteredScraps.map((scrap) => (
                    <ScrapItem
                      key={scrap.id}
                      scrap={scrap}
                      mode={viewMode}
                      isDesktop
                      isCompactSplit={Boolean(selectedScrap)}
                      isSelected={selectedScrap?.id === scrap.id}
                      onSelect={() => setSelectedScrapId(scrap.id)}
                      onDelete={(id) => {
                        if (selectedScrapId === id) {
                          setIsDetailExpanded(false);
                          setSelectedScrapId(null);
                        }
                        if (mobileExpandedId === id) {
                          setMobileExpandedId(null);
                        }
                      }}
                      onTagClick={handleTagClick}
                      activeTag={selectedTag}
                      parsedSearchQuery={parsedSearchQuery}
                      onOpenCreateSpace={openCreateSpaceModal}
                    />
                  ))}
                </div>
              )}
            </div>

            {selectedScrap && !effectiveDetailExpanded && (
              <div
                role="separator"
                aria-orientation="vertical"
                aria-label={t("detail.resizePane")}
                aria-valuemin={MIN_LIST_WIDTH}
                aria-valuemax={maxAllowedListWidth}
                aria-valuenow={effectiveListWidth}
                tabIndex={0}
                className={`split-resizer ${isResizing ? "active" : ""}`}
                title={t("detail.resizePane")}
                onPointerDown={handleSplitterPointerDown}
                onDoubleClick={handleSplitterDoubleClick}
                onKeyDown={handleSplitterKeyDown}
              >
                <span className="split-resizer-pill" />
              </div>
            )}

            {selectedScrap && (
              <ScrapDetailPane
                key={selectedScrap.id}
                scrap={selectedScrap}
                onClose={handleCloseDetail}
                onTagClick={handleTagClick}
                activeTag={selectedTag}
                isExpanded={effectiveDetailExpanded}
                onToggleExpand={() => setIsDetailExpanded((prev) => !prev)}
                hasPrev={hasPrev}
                hasNext={hasNext}
                onPrev={handlePrevScrap}
                onNext={handleNextScrap}
                currentIndex={selectedIndex}
                totalCount={filteredScraps.length}
                onOpenCreateSpace={openCreateSpaceModal}
              />
            )}
          </div>
        </div>

        <AnimatePresence>
          {isAskOpen && (
            <AskArchiveModal
              onClose={() => setIsAskOpen(false)}
              initialQuestion={askInitialQuestion}
              initialSpaceId={activeSpaceFilter}
            />
          )}
        </AnimatePresence>

        <AnimatePresence>
          {spaceModalState && (
            <SpaceModal
              key={spaceModalState.space?.id || "new-space"}
              space={spaceModalState.space}
              onClose={() => setSpaceModalState(null)}
            />
          )}
        </AnimatePresence>

        <AnimatePresence>
          {isAutoOrganizeOpen && (
            <SpaceAutoOrganizeModal onClose={() => setIsAutoOrganizeOpen(false)} />
          )}
        </AnimatePresence>

        <AnimatePresence>
          {synthesizeModalState && activeSpaceObj && (
            <SpaceSynthesizeModal
              key={`${activeSpaceObj.id}-${synthesizeModalState.tab}`}
              space={activeSpaceObj}
              readyScraps={readySpaceScraps}
              savedArtifacts={activeSpaceArtifacts}
              scrapMap={scrapMap}
              initialTab={synthesizeModalState.tab}
              onClose={() => setSynthesizeModalState(null)}
              onSelectScrap={handleFocusScrap}
              onShareWithArtifact={handleShareWithArtifact}
            />
          )}
        </AnimatePresence>

        <AnimatePresence>
          {shareModalState && activeSpaceObj && (
            <ShareSpaceModal
              key={`${activeSpaceObj.id}-${shareModalState.preselectedArtifactId || "none"}`}
              space={activeSpaceObj}
              spaceScraps={scopedScraps}
              savedArtifacts={activeSpaceArtifacts}
              preselectedArtifactId={shareModalState.preselectedArtifactId}
              onClose={() => setShareModalState(null)}
            />
          )}
        </AnimatePresence>
      </div>
    );
  }

  const renderMobileHeaderTitle = () => {
    if (activeSpaceFilter === "inbox") {
      return (
        <>
          <Inbox size={15} className="mobile-header-context-icon" aria-hidden="true" />
          <h1>{t("space.inboxShort")}</h1>
        </>
      );
    }
    if (activeSpaceObj) {
      const theme = getSpaceColorTheme(activeSpaceObj.color);
      return (
        <>
          <span
            className="mobile-header-space-icon"
            style={{
              background: theme.bg,
              color: theme.fg,
              borderColor: theme.border,
            }}
          >
            <SpaceIcon iconKey={activeSpaceObj.icon} size={13} />
          </span>
          <h1>{activeSpaceObj.name}</h1>
        </>
      );
    }
    if (statusFilter === "pinned") {
      return (
        <>
          <Pin size={15} className="mobile-header-context-icon" aria-hidden="true" />
          <h1>{t("common.pinned")}</h1>
        </>
      );
    }
    return (
      <>
        <img src="/icon-oh-my-scrap.png" alt="" className="brand-logo-mark" />
        <h1>Oh My Scrap</h1>
      </>
    );
  };

  // Mobile Push-Drawer Layout
  return (
    <div className={`mobile-shell ${isMobileDrawerOpen ? "is-drawer-open" : ""}`}>
      <MobileSpaceDrawer
        isOpen={isMobileDrawerOpen}
        onClose={() => setIsMobileDrawerOpen(false)}
        counts={spaceCounts}
        totalPinnedCount={totalPinnedCount}
        tagCount={tagStats.length}
        selectedTag={selectedTag}
        statusFilter={statusFilter}
        onSelectAll={handleDrawerSelectAll}
        onSelectInbox={handleDrawerSelectInbox}
        onSelectPinned={handleDrawerSelectPinned}
        onOpenTags={handleDrawerOpenTags}
        onSelectSpace={handleDrawerSelectSpace}
        onOpenCreateSpace={handleDrawerCreateSpace}
        onEditSpace={handleDrawerEditSpace}
        onOpenAutoOrganize={handleDrawerAutoOrganize}
        onOpenSearch={handleDrawerOpenSearch}
        onOpenAskAi={handleDrawerOpenAskAi}
        onOpenTools={handleDrawerOpenTools}
        viewMode={viewMode}
        setViewMode={setViewMode}
      />

      <div
        className={`mobile-push-stage ${isMobileDrawerOpen ? "is-shifted" : ""}`}
        aria-hidden={isMobileDrawerOpen ? "true" : undefined}
      >
        <header ref={searchHeaderRef} className="mobile-only mobile-header">
          <button
            type="button"
            className="mobile-drawer-trigger-btn"
            onClick={() => setIsMobileDrawerOpen(true)}
            aria-label={t("nav.openMenu")}
            aria-expanded={isMobileDrawerOpen}
          >
            <MenuBarsIcon />
          </button>

          <div className="mobile-header-title-wrap">{renderMobileHeaderTitle()}</div>

          <button
            type="button"
            onClick={() => onOpenProfile?.()}
            className="mobile-profile-btn"
            title={t("nav.editProfileTitle", {
              name: profile?.displayName || profile?.email || "",
            })}
            aria-label={t("nav.editProfile")}
          >
            <UserAvatar
              displayName={profile?.displayName}
              email={profile?.email}
              photoDataUrl={profile?.photoDataUrl}
              size={34}
            />
          </button>
        </header>

        <div className="flex-column mobile-feed-body">
          <div className="flex-column mobile-filter-block">
            <div className="flex-between" style={{ gap: "10px" }}>
              {renderDateAndStatusPills({ includePinned: false })}
            </div>
            {selectedTag && (
              <div className="mobile-active-tag-bar">
                <button
                  type="button"
                  className="tag-chip active is-selected-tag"
                  onClick={handleClearTagFilter}
                  title={t("list.clearTagFilter", { tag: selectedTag })}
                >
                  <span>#{selectedTag}</span>
                  <X size={12} className="tag-chip-clear-icon" aria-hidden="true" />
                </button>
              </div>
            )}
          </div>

          {/* 타임캡슐 / 랜덤 재발견 배너 */}
          {isDefaultView && (
            <RediscoverBanner scraps={scraps} onSelectScrap={handleFocusScrap} />
          )}

          {renderSpaceHeaderBanner()}

          {renderActiveFilterSummary()}

          {filteredScraps.length === 0 ? (
            renderEmptyState()
          ) : (
            <div className="scrap-container" style={{ display: "block" }}>
              <div
                className="scrap-left-pane"
                style={{
                  flex: "auto",
                  minWidth: 0,
                  display: "flex",
                  flexDirection: "column",
                  gap: "12px",
                }}
              >
                <div className={viewMode === "list" ? "scrap-list" : "scrap-grid"}>
                  {filteredScraps.map((scrap) => (
                    <ScrapItem
                      key={scrap.id}
                      scrap={scrap}
                      mode={viewMode}
                      isDesktop={false}
                      isSelected={selectedScrap?.id === scrap.id}
                      onSelect={() => setSelectedScrapId(scrap.id)}
                      onDelete={(id) => {
                        if (selectedScrapId === id) {
                          setSelectedScrapId(null);
                        }
                        if (mobileExpandedId === id) {
                          setMobileExpandedId(null);
                        }
                      }}
                      onTagClick={handleTagClick}
                      activeTag={selectedTag}
                      parsedSearchQuery={parsedSearchQuery}
                      isMobileExpanded={mobileExpandedId === scrap.id}
                      onToggleMobileExpand={() =>
                        setMobileExpandedId((prev) => (prev === scrap.id ? null : scrap.id))
                      }
                      onOpenCreateSpace={openCreateSpaceModal}
                    />
                  ))}
                </div>
              </div>
            </div>
          )}

          <div className="mobile-only mobile-bottom-spacer" />
        </div>
      </div>

      <div
        className={`mobile-push-scrim ${isMobileDrawerOpen ? "is-open" : ""}`}
        onClick={() => setIsMobileDrawerOpen(false)}
        onTouchStart={handleScrimTouchStart}
        onTouchEnd={handleScrimTouchEnd}
        aria-hidden={!isMobileDrawerOpen}
      >
        <button
          ref={scrimCloseBtnRef}
          type="button"
          className="mobile-drawer-trigger-btn is-scrim-close"
          tabIndex={isMobileDrawerOpen ? 0 : -1}
          onClick={(e) => {
            e.stopPropagation();
            setIsMobileDrawerOpen(false);
          }}
          aria-label={t("nav.closeMenu")}
        >
          <MenuBarsIcon />
        </button>
      </div>

      <nav className={`mobile-only mobile-bottom-nav ${isMobileDrawerOpen ? "is-shifted" : ""}`}>
        <div className="mobile-nav-actions">
          <motion.button
            type="button"
            whileTap={{ scale: 0.92 }}
            onClick={() => onScrollToTop?.()}
            className="mobile-scroll-top-btn"
            title={t("nav.scrollToTopTitle")}
            aria-label={t("nav.scrollToTopTitle")}
          >
            <ArrowUp size={15} />
            <span>{t("nav.scrollToTop")}</span>
          </motion.button>

          {onAddClick && (
            <motion.button
              type="button"
              whileTap={{ scale: 0.92 }}
              onClick={onAddClick}
              className="mobile-add-btn"
            >
              <Plus size={16} />
              <span>{t("nav.add")}</span>
            </motion.button>
          )}
        </div>
      </nav>

      <AnimatePresence>
        {isMobileSearchOpen && (
          <MobileSearchOverlay
            scraps={scraps}
            activeSpaceFilter={activeSpaceFilter}
            activeSpaceObj={activeSpaceObj}
            spaceMap={spaceMap}
            onClose={() => setIsMobileSearchOpen(false)}
            onAskAiWithQuery={handleMobileSearchAskAi}
            onOpenTools={() => onOpenTools?.()}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {isMobileTagBrowserOpen && (
          <MobileTagBrowserOverlay
            scraps={scraps}
            activeSpaceFilter={activeSpaceFilter}
            activeSpaceObj={activeSpaceObj}
            spaceMap={spaceMap}
            selectedTag={selectedTag}
            onSelectTag={handleMobileSelectTag}
            onClose={() => setIsMobileTagBrowserOpen(false)}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {isAskOpen && (
          <AskArchiveModal
            onClose={() => setIsAskOpen(false)}
            initialQuestion={askInitialQuestion}
            initialSpaceId={activeSpaceFilter}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {spaceModalState && (
          <SpaceModal
            key={spaceModalState.space?.id || "new-space"}
            space={spaceModalState.space}
            onClose={() => setSpaceModalState(null)}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {isAutoOrganizeOpen && (
          <SpaceAutoOrganizeModal onClose={() => setIsAutoOrganizeOpen(false)} />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {synthesizeModalState && activeSpaceObj && (
          <SpaceSynthesizeModal
            key={`${activeSpaceObj.id}-${synthesizeModalState.tab}`}
            space={activeSpaceObj}
            readyScraps={readySpaceScraps}
            savedArtifacts={activeSpaceArtifacts}
            scrapMap={scrapMap}
            initialTab={synthesizeModalState.tab}
            onClose={() => setSynthesizeModalState(null)}
            onSelectScrap={handleFocusScrap}
            onShareWithArtifact={handleShareWithArtifact}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {shareModalState && activeSpaceObj && (
          <ShareSpaceModal
            key={`${activeSpaceObj.id}-${shareModalState.preselectedArtifactId || "none"}`}
            space={activeSpaceObj}
            spaceScraps={scopedScraps}
            savedArtifacts={activeSpaceArtifacts}
            preselectedArtifactId={shareModalState.preselectedArtifactId}
            onClose={() => setShareModalState(null)}
          />
        )}
      </AnimatePresence>
    </div>
  );
};

export default ScrapList;
