export const DOMAIN_CHAT_CHIP_IDS = {
  recipe: ["scale_servings", "shopping_list", "simplify_substitutes"],
  tech: ["apply_checklist", "explain_simply", "tradeoffs_risks"],
  video: ["key_actions", "chapter_summary", "critical_questions"],
  place: ["visit_checklist", "course_idea", "pros_cons"],
  product: ["buy_or_skip", "spec_check", "alternatives"],
  general: ["three_actions", "simple_analogy", "blind_spots"],
};

/**
 * contentType에 해당하는 기본 정적 액션 칩 3종을 반환합니다.
 */
export const getDomainChatChips = (contentType, t) => {
  const domain = Object.prototype.hasOwnProperty.call(DOMAIN_CHAT_CHIP_IDS, contentType)
    ? contentType
    : "general";
  const ids = DOMAIN_CHAT_CHIP_IDS[domain];
  return ids.map((id) => ({
    key: `${domain}-${id}`,
    id,
    label: t(`chat.chips.${domain}.${id}.label`),
    prompt: t(`chat.chips.${domain}.${id}.prompt`),
    isDynamic: false,
  }));
};

/**
 * AI 수집 시 생성된 맞춤 칩(suggestedPrompts)을 우선 반환하고,
 * 없으면 contentType 기반 정적 액션 칩으로 폴백합니다.
 */
export const getScrapChatChips = (scrap, t) => {
  const rawSuggested = Array.isArray(scrap?.suggestedPrompts) ? scrap.suggestedPrompts : [];
  const dynamic = [];
  const seen = new Set();

  for (const item of rawSuggested) {
    if (typeof item !== "string") continue;
    const clean = item.replace(/\s+/g, " ").trim().slice(0, 60);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    dynamic.push(clean);
    if (dynamic.length >= 3) break;
  }

  if (dynamic.length > 0) {
    return dynamic.map((label, idx) => ({
      key: `ai-${idx}-${label}`,
      id: "ai_suggested",
      label,
      prompt: label,
      isDynamic: true,
    }));
  }

  return getDomainChatChips(scrap?.contentType, t);
};
