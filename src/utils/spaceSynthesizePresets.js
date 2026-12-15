export const MIN_READY_SCRAPS_FOR_SYNTHESIZE = 2;

export const SYNTHESIZE_PRESETS = [
  {
    id: "executive_briefing",
    labelKey: "synthesize.presetBriefing",
    descKey: "synthesize.presetBriefingDesc",
    iconKey: "sparkles",
  },
  {
    id: "comparison_table",
    labelKey: "synthesize.presetComparison",
    descKey: "synthesize.presetComparisonDesc",
    iconKey: "table",
  },
  {
    id: "action_itinerary",
    labelKey: "synthesize.presetItinerary",
    descKey: "synthesize.presetItineraryDesc",
    iconKey: "list-checks",
  },
  {
    id: "draft_outline",
    labelKey: "synthesize.presetOutline",
    descKey: "synthesize.presetOutlineDesc",
    iconKey: "file-text",
  },
  {
    id: "custom_prompt",
    labelKey: "synthesize.presetCustom",
    descKey: "synthesize.presetCustomDesc",
    iconKey: "pen-line",
  },
];

const PRESET_MAP = new Map(SYNTHESIZE_PRESETS.map((p) => [p.id, p]));

export const getPresetMeta = (presetType) =>
  PRESET_MAP.get(presetType) || SYNTHESIZE_PRESETS[0];

/**
 * 공간 내 스크랩들의 `contentType` 분포를 분석해 가장 적합한 2차 가공 프리셋 ID를 추천합니다.
 */
export const recommendPresetForScraps = (scraps = []) => {
  const list = Array.isArray(scraps) ? scraps : [];
  if (list.length === 0) return "executive_briefing";

  const counts = {
    general: 0,
    recipe: 0,
    tech: 0,
    video: 0,
    place: 0,
    product: 0,
  };

  for (const s of list) {
    const type = typeof s?.contentType === "string" && s.contentType in counts
      ? s.contentType
      : "general";
    counts[type] += 1;
  }

  const total = list.length;
  const comparisonCount = counts.product;
  const itineraryCount = counts.place + counts.recipe;
  const outlineCount = counts.tech + counts.video;

  if (
    comparisonCount > 0 &&
    (comparisonCount / total >= 0.34 ||
      comparisonCount >= Math.max(counts.place, counts.recipe, counts.tech))
  ) {
    return "comparison_table";
  }

  if (itineraryCount / total >= 0.4) {
    return "action_itinerary";
  }

  if (outlineCount / total >= 0.45 && counts.tech >= 1) {
    return "draft_outline";
  }

  return "executive_briefing";
};
