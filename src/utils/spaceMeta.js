export const MAX_SPACES = 30;

export const SPACE_ICON_KEYS = [
  "folder",
  "sparkles",
  "code",
  "utensils",
  "map-pin",
  "shopping-bag",
  "play-circle",
  "book-open",
  "briefcase",
  "heart",
  "lightbulb",
  "globe",
];

export const SPACE_COLOR_KEYS = ["teal", "slate", "sage", "amber", "rose", "indigo"];

const SPACE_COLOR_THEMES = {
  teal: {
    bg: "#dbeaea",
    fg: "#016a71",
    border: "rgba(1, 106, 113, 0.24)",
  },
  slate: {
    bg: "#eef1f1",
    fg: "#3c4f57",
    border: "rgba(60, 79, 87, 0.22)",
  },
  sage: {
    bg: "rgba(1, 107, 29, 0.09)",
    fg: "#016b1d",
    border: "rgba(1, 107, 29, 0.22)",
  },
  amber: {
    bg: "rgba(180, 118, 22, 0.11)",
    fg: "#7c4e08",
    border: "rgba(180, 118, 22, 0.24)",
  },
  rose: {
    bg: "rgba(162, 53, 68, 0.09)",
    fg: "#a23544",
    border: "rgba(162, 53, 68, 0.22)",
  },
  indigo: {
    bg: "rgba(63, 81, 181, 0.09)",
    fg: "#334296",
    border: "rgba(63, 81, 181, 0.22)",
  },
};

export const getSpaceColorTheme = (colorKey) =>
  SPACE_COLOR_THEMES[colorKey] || SPACE_COLOR_THEMES.teal;

export const buildAvailableSpacesPayload = (spaces = [], { autoOnly = true } = {}) => {
  const result = [];
  for (const sp of Array.isArray(spaces) ? spaces : []) {
    if (!sp?.id || !sp?.name) continue;
    if (autoOnly && sp.autoClassify === false) continue;
    result.push({
      id: sp.id,
      name: String(sp.name).trim().slice(0, 60),
      description: String(sp.description || "").trim().slice(0, 120),
    });
    if (result.length >= MAX_SPACES) break;
  }
  return result;
};

export const RAIL_COLLAPSED_STORAGE_KEY = "oms_space_rail_collapsed";

export const readRailCollapsed = () => {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(RAIL_COLLAPSED_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
};

export const writeRailCollapsed = (collapsed) => {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(RAIL_COLLAPSED_STORAGE_KEY, collapsed ? "1" : "0");
  } catch {
    // ignore storage failures
  }
};
