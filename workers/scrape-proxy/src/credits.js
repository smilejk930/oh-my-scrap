/**
 * AI 크레딧 차감 규칙. 실제 값은 관리자 정책(`creditCosts`)이 우선하며, 여기 값은 기본값입니다.
 */

export const DEFAULT_CREDIT_COSTS = {
  summary: 1,
  ask: 1,
  organize: 1,
  insight: 3,
  videoShort: 5,
  videoLong: 10,
};

export const CREDIT_TASKS = Object.keys(DEFAULT_CREDIT_COSTS);
export const MAX_CREDIT_COST = 1000;

export const isVideoTask = (task) => task === "videoShort" || task === "videoLong";

const isValidCost = (value) => Number.isInteger(value) && value >= 1 && value <= MAX_CREDIT_COST;

/** 잘못된 값이 있는 첫 작업 이름을 반환합니다. 모두 올바르면 null입니다. */
export const findInvalidCreditCost = (costs) =>
  CREDIT_TASKS.find((task) => !isValidCost(costs?.[task])) || null;

export const mergeCreditCosts = (base, override) =>
  Object.fromEntries(
    CREDIT_TASKS.map((task) => [task, isValidCost(override?.[task]) ? override[task] : base[task]])
  );

export const TIER_LIMIT_KEYS = ["credits", "monthlyCredits", "videoMultimodal", "monthlyCostCents"];

/** 이번 달 실제 AI 비용이 상한의 이 비율에 이르면 저렴한 모델만 씁니다. */
const ECONOMY_COST_RATIO = 0.5;

const getTier = (policy, plan) => (plan === "pro" ? policy.pro : policy.free);

/** 사용자 한 명의 월 AI 비용이 정해 둔 상한을 넘지 않게 합니다. 환불된 실패도 비용에는 남습니다. */
export const getCostState = ({ policy, plan, costMicros }) => {
  const capMicros = getTier(policy, plan).monthlyCostCents * 10_000;
  return {
    isCapped: costMicros >= capMicros,
    isEconomy: costMicros >= capMicros * ECONOMY_COST_RATIO,
  };
};

/**
 * Free 사용자 전체의 이번 달 AI 비용이 상한에 닿았으면 정책에 표시합니다. 이 표시가 있으면 Free의 AI를 멈추고 Pro는 계속 허용합니다.
 * freeTotalCostMicros를 모르면(조회 실패 등) 0으로 보고 멈추지 않습니다. 사용자별 상한은 그대로 적용됩니다.
 */
export const applyFreeBudget = (policy, freeTotalCostMicros) =>
  (Number(freeTotalCostMicros) || 0) >= policy.freeTotalMonthlyCostCents * 10_000
    ? { ...policy, isFreePaused: true }
    : policy;

/**
 * remaining.credits는 오늘과 이번 달에 남은 크레딧 중 적은 쪽이며, 사용자 월 비용 상한이나 Free 전체 예산에 닿으면 0입니다.
 * aiPaused는 Free 전체 예산이 소진돼 이 사용자의 AI가 멈춘 상태입니다.
 * creditsResetAt은 그 값이 다시 늘어나는 시각입니다.
 */
export const buildQuotaSnapshot = ({ policy, plan, dayInfo, usage, costMicros = 0, proNotify = false }) => {
  const isPaidOnlyBlocked = policy.serviceMode === "paid_only" && plan !== "pro";
  const tier = getTier(policy, plan);
  const limits = isPaidOnlyBlocked
    ? { credits: 0, monthlyCredits: 0, videoMultimodal: 0 }
    : {
        credits: tier.credits,
        monthlyCredits: tier.monthlyCredits,
        videoMultimodal: tier.videoMultimodal,
      };
  const dailyLeft = Math.max(0, limits.credits - usage.credits);
  const aiPaused = policy.isFreePaused === true && plan !== "pro";
  const monthlyLeft =
    aiPaused || getCostState({ policy, plan, costMicros }).isCapped
      ? 0
      : Math.max(0, limits.monthlyCredits - usage.monthlyCredits);
  return {
    serviceMode: policy.serviceMode,
    plan,
    dayKey: dayInfo.dayKey,
    resetAt: dayInfo.resetAt,
    creditsResetAt: monthlyLeft < dailyLeft || monthlyLeft === 0 ? dayInfo.monthResetAt : dayInfo.resetAt,
    limits: { ...limits, rpm: policy.rpm },
    usage,
    remaining: {
      credits: Math.min(dailyLeft, monthlyLeft),
      monthlyCredits: monthlyLeft,
      videoMultimodal: Math.max(0, limits.videoMultimodal - usage.videoMultimodal),
    },
    creditCosts: policy.creditCosts,
    aiPaused,
    proNotify,
  };
};
