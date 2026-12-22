import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  RefreshCw,
  Loader2,
  Shield,
  ShieldAlert,
  CheckCircle,
  AlertCircle,
  AlertTriangle,
  SlidersHorizontal,
  Users,
  Search,
  RotateCcw,
  LogOut,
  X,
  Sparkles,
  Gauge,
  Brain,
  BarChart3,
  Activity,
  TrendingUp,
  Download,
  Database,
  Flag,
} from "lucide-react";
import AdminAiReports from "./AdminAiReports";
import { useAuth } from "../context/AuthContext";
import { useSignOut } from "../context/useSignOut";
import { useScrollTopOnChange } from "../utils/useScrollTopOnChange";
import { useTranslation } from "../i18n/useTranslation";
import { getOrderedLanguageOptions } from "../i18n/translations";
import { formatResetTimeLocal } from "../services/gemini";
import {
  buildMetricsCsv,
  buildMetricsJson,
  getMetricsExportFilename,
  triggerTextDownload,
} from "../utils/metricsExport";
import {
  ADMIN_CREDIT_TASKS,
  ADMIN_POLICY_BOUNDS,
  ADMIN_SERVICE_MODES,
  ADMIN_THINKING_LEVELS,
  fetchAdminMetrics,
  fetchAdminPolicy,
  fetchAdminUserDetail,
  fetchAdminUsers,
  parseBlockedDomainsText,
  resetAdminPolicy,
  resetAdminUserUsage,
  setAdminUserAppCheckExemption,
  updateAdminPolicy,
  updateAdminUserPlan,
} from "../services/admin";

const UID_INPUT_REGEX = /^[A-Za-z0-9_-]{1,128}$/;

const LOCALE_MAP = {
  en: "en-US",
  ko: "ko-KR",
  ja: "ja-JP",
  zh: "zh-CN",
};

const formatDateTimeLocal = (isoString, language = "en") => {
  if (!isoString) return "";
  try {
    const date = new Date(isoString);
    if (Number.isNaN(date.getTime())) return "";
    return new Intl.DateTimeFormat(LOCALE_MAP[language] || "en-US", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(date);
  } catch {
    return "";
  }
};

const TIER_FIELDS = [
  ["Credits", "credits", "admin.limitCredits"],
  ["Monthly", "monthlyCredits", "admin.limitMonthlyCredits"],
  ["Video", "videoMultimodal", "admin.limitVideo"],
  ["Cost", "monthlyCostCents", "admin.limitMonthlyCost"],
];

const FREE_BUDGET_WARN_RATIO = 0.8;

const tierToDraft = (tier, limits) =>
  Object.fromEntries(TIER_FIELDS.map(([suffix, key]) => [tier + suffix, String(limits?.[key] ?? "")]));

const policyToDraft = (policy) => ({
  serviceMode: policy?.serviceMode || "free_open",
  thinkingLevel: ADMIN_THINKING_LEVELS.includes(policy?.thinkingLevel)
    ? policy.thinkingLevel
    : "low",
  ...tierToDraft("free", policy?.free),
  ...tierToDraft("pro", policy?.pro),
  ...Object.fromEntries(
    ADMIN_CREDIT_TASKS.map((task) => [`cost_${task}`, String(policy?.creditCosts?.[task] ?? "")])
  ),
  freeBudget: String(policy?.freeTotalMonthlyCostCents ?? ""),
  rpm: String(policy?.rpm ?? 10),
  ipRpm: String(policy?.ipRpm ?? 30),
  blockedDomainsText: Array.isArray(policy?.blockedDomains)
    ? policy.blockedDomains.join("\n")
    : "",
});

const parseIntInRange = (rawValue, min, max) => {
  const trimmed = String(rawValue ?? "").trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const parsed = Number(trimmed);
  if (!Number.isSafeInteger(parsed) || parsed < min || parsed > max) return null;
  return parsed;
};

const validateDraft = (draft) => {
  const errors = {};
  const serviceMode = ADMIN_SERVICE_MODES.includes(draft.serviceMode)
    ? draft.serviceMode
    : null;
  if (!serviceMode) errors.serviceMode = true;

  const thinkingLevel = ADMIN_THINKING_LEVELS.includes(draft.thinkingLevel)
    ? draft.thinkingLevel
    : null;
  if (!thinkingLevel) errors.thinkingLevel = true;

  const { dailyLimit, rpm: rpmBounds, ipRpm: ipRpmBounds } = ADMIN_POLICY_BOUNDS;

  const parseTier = (tier) =>
    Object.fromEntries(
      TIER_FIELDS.map(([suffix, key]) => {
        const value = parseIntInRange(draft[tier + suffix], dailyLimit.min, dailyLimit.max);
        if (value === null) errors[tier + suffix] = true;
        return [key, value];
      })
    );
  const free = parseTier("free");
  const pro = parseTier("pro");

  const { creditCost, freeBudget } = ADMIN_POLICY_BOUNDS;
  const freeTotalMonthlyCostCents = parseIntInRange(draft.freeBudget, freeBudget.min, freeBudget.max);
  if (freeTotalMonthlyCostCents === null) errors.freeBudget = true;

  const creditCosts = {};
  for (const task of ADMIN_CREDIT_TASKS) {
    creditCosts[task] = parseIntInRange(draft[`cost_${task}`], creditCost.min, creditCost.max);
    if (creditCosts[task] === null) errors[`cost_${task}`] = true;
  }

  const rpm = parseIntInRange(draft.rpm, rpmBounds.min, rpmBounds.max);
  if (rpm === null) errors.rpm = true;

  const ipRpm = parseIntInRange(draft.ipRpm, ipRpmBounds.min, ipRpmBounds.max);
  if (ipRpm === null) errors.ipRpm = true;

  const domainParse = parseBlockedDomainsText(draft.blockedDomainsText);
  if (domainParse.invalidEntries.length > 0 || domainParse.tooMany) {
    errors.blockedDomains = true;
  }

  const isValid = Object.keys(errors).length === 0;

  return {
    isValid,
    errors,
    domainParse,
    payload: isValid
      ? {
          serviceMode,
          thinkingLevel,
          free,
          pro,
          freeTotalMonthlyCostCents,
          creditCosts,
          rpm,
          ipRpm,
          blockedDomains: domainParse.domains,
        }
      : null,
  };
};

const getServiceModeLabel = (mode, t) => {
  switch (mode) {
    case "freemium":
      return t("admin.modeFreemium");
    case "paid_only":
      return t("admin.modePaidOnly");
    default:
      return t("admin.modeFreeOpen");
  }
};

const AdminPage = ({ onBack }) => {
  const { user, profile, refreshAiQuota } = useAuth();
  const signOutSafely = useSignOut();
  const { language, setLanguage, t } = useTranslation();

  const [activeTab, setActiveTab] = useState("policy");
  useScrollTopOnChange(activeTab);
  const [reportsRefreshKey, setReportsRefreshKey] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [accessDenied, setAccessDenied] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [banner, setBanner] = useState(null);
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState("");

  const [policyState, setPolicyState] = useState(null);
  const [savedDraft, setSavedDraft] = useState(() => policyToDraft(null));
  const [draft, setDraft] = useState(() => policyToDraft(null));
  const [savingPolicy, setSavingPolicy] = useState(false);
  const [resettingPolicy, setResettingPolicy] = useState(false);
  const [confirmingResetDefaults, setConfirmingResetDefaults] = useState(false);

  const [usersList, setUsersList] = useState([]);
  const [totalUsers, setTotalUsers] = useState(0);
  const [proUsers, setProUsers] = useState(0);
  const [proNotifyUsers, setProNotifyUsers] = useState(0);
  const [usersLoading, setUsersLoading] = useState(false);
  const [usersLoaded, setUsersLoaded] = useState(false);
  const [userSearchInput, setUserSearchInput] = useState("");
  const [appliedSearchQuery, setAppliedSearchQuery] = useState("");
  const [directUidInput, setDirectUidInput] = useState("");
  const [selectedUser, setSelectedUser] = useState(null);
  const [updatingExemption, setUpdatingExemption] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [updatingPlan, setUpdatingPlan] = useState(false);
  const [resettingUsage, setResettingUsage] = useState(false);
  const [confirmingUsageReset, setConfirmingUsageReset] = useState(false);

  const [metricsDays, setMetricsDays] = useState(14);
  const [metricsData, setMetricsData] = useState(null);
  const [metricsLoading, setMetricsLoading] = useState(false);
  const [metricsLoaded, setMetricsLoaded] = useState(false);
  const [metricsError, setMetricsError] = useState("");
  const [cohortPeriod, setCohortPeriod] = useState("week");
  const [cohortSegment, setCohortSegment] = useState("any");
  const metricsReqIdRef = useRef(0);

  const applyServerPolicyState = useCallback((data) => {
    setPolicyState(data);
    const nextDraft = policyToDraft(data?.effectivePolicy);
    setSavedDraft(nextDraft);
    setDraft(nextDraft);
    setConfirmingResetDefaults(false);
  }, []);

  const loadDirectoryUsers = useCallback(async (queryText = "") => {
    setUsersLoading(true);
    try {
      const data = await fetchAdminUsers(queryText, 50);
      setUsersList(Array.isArray(data?.users) ? data.users : []);
      setTotalUsers(Number(data?.totalUsers) || 0);
      setProUsers(Number(data?.proUsers) || 0);
      setProNotifyUsers(Number(data?.proNotifyUsers) || 0);
      setAppliedSearchQuery(queryText);
      setUsersLoaded(true);
    } catch (err) {
      if (err?.status === 403) {
        setAccessDenied(true);
      } else {
        setBanner({ type: "error", text: err?.message || t("admin.userLookupError") });
      }
    } finally {
      setUsersLoading(false);
    }
  }, [t]);

  const loadMetrics = useCallback(async (days = 14) => {
    const reqId = ++metricsReqIdRef.current;
    setMetricsLoading(true);
    setMetricsError("");
    try {
      const data = await fetchAdminMetrics(days);
      if (reqId !== metricsReqIdRef.current) return;
      setMetricsData(data);
      setMetricsLoaded(true);
    } catch (err) {
      if (reqId !== metricsReqIdRef.current) return;
      if (err?.status === 403) {
        setAccessDenied(true);
      } else {
        setMetricsError(err?.message || t("admin.metricsLoadError"));
      }
    } finally {
      if (reqId === metricsReqIdRef.current) {
        setMetricsLoading(false);
      }
    }
  }, [t]);

  useEffect(() => {
    let cancelled = false;
    const init = async () => {
      try {
        const data = await fetchAdminPolicy();
        if (cancelled) return;
        applyServerPolicyState(data);
        setAccessDenied(false);
        setLoadError("");
        setLoading(false);

        try {
          const usersData = await fetchAdminUsers("", 50);
          if (!cancelled && usersData) {
            setUsersList(Array.isArray(usersData.users) ? usersData.users : []);
            setTotalUsers(Number(usersData.totalUsers) || 0);
            setProUsers(Number(usersData.proUsers) || 0);
            setProNotifyUsers(Number(usersData?.proNotifyUsers) || 0);
            setUsersLoaded(true);
          }
        } catch {
          // ignore background preload failure; users tab can retry
        }
      } catch (err) {
        if (cancelled) return;
        if (err?.status === 403) {
          setAccessDenied(true);
        } else {
          setLoadError(err?.message || "LOAD_FAILED");
        }
        setLoading(false);
      }
    };
    init();
    return () => {
      cancelled = true;
    };
  }, [applyServerPolicyState]);

  const handleRetryLoad = async () => {
    setLoading(true);
    setLoadError("");
    setAccessDenied(false);
    setBanner(null);
    try {
      const data = await fetchAdminPolicy();
      applyServerPolicyState(data);
      setLoading(false);
      await loadDirectoryUsers("");
    } catch (err) {
      if (err?.status === 403) {
        setAccessDenied(true);
      } else {
        setLoadError(err?.message || "LOAD_FAILED");
      }
      setLoading(false);
    }
  };

  const handleRefreshAll = async () => {
    if (refreshing || loading) return;
    setRefreshing(true);
    setReportsRefreshKey((prev) => prev + 1);
    setBanner(null);
    try {
      const data = await fetchAdminPolicy();
      applyServerPolicyState(data);
      await loadDirectoryUsers(appliedSearchQuery);
      if (selectedUser?.uid) {
        const detail = await fetchAdminUserDetail(selectedUser.uid);
        setSelectedUser(detail);
      }
      if (activeTab === "metrics" || metricsLoaded) {
        await loadMetrics(metricsDays);
      }
    } catch (err) {
      if (err?.status === 403) {
        setAccessDenied(true);
      } else {
        setBanner({ type: "error", text: err?.message || t("admin.loadError") });
      }
    } finally {
      setRefreshing(false);
    }
  };

  const validation = useMemo(() => validateDraft(draft), [draft]);
  const isDirty = useMemo(
    () => JSON.stringify(draft) !== JSON.stringify(savedDraft),
    [draft, savedDraft]
  );

  const handleFieldChange = (fieldKey, value) => {
    setDraft((prev) => ({ ...prev, [fieldKey]: value }));
    setConfirmingResetDefaults(false);
    if (banner?.type === "error") setBanner(null);
  };

  const handleSavePolicy = async (e) => {
    e.preventDefault();
    if (savingPolicy || resettingPolicy) return;
    if (!validation.isValid || !validation.payload) {
      setBanner({ type: "error", text: t("admin.validationError") });
      return;
    }

    setSavingPolicy(true);
    setBanner(null);
    setConfirmingResetDefaults(false);
    try {
      const updated = await updateAdminPolicy(validation.payload);
      applyServerPolicyState(updated);
      setBanner({ type: "success", text: t("admin.savedSuccess") });
      await refreshAiQuota();
    } catch (err) {
      if (err?.status === 403) {
        setAccessDenied(true);
      } else {
        setBanner({ type: "error", text: err?.message || t("admin.saveError") });
      }
    } finally {
      setSavingPolicy(false);
    }
  };

  const handleResetDefaults = async () => {
    if (resettingPolicy || savingPolicy) return;
    setResettingPolicy(true);
    setBanner(null);
    try {
      const updated = await resetAdminPolicy();
      applyServerPolicyState(updated);
      setBanner({ type: "success", text: t("admin.resetSuccess") });
      await refreshAiQuota();
    } catch (err) {
      if (err?.status === 403) {
        setAccessDenied(true);
      } else {
        setBanner({ type: "error", text: err?.message || t("admin.resetError") });
      }
    } finally {
      setResettingPolicy(false);
      setConfirmingResetDefaults(false);
    }
  };

  const handleSelectUser = async (item) => {
    if (!item?.uid) return;
    setSelectedUser({
      uid: item.uid,
      email: item.email || "",
      plan: item.plan || "free",
      lastSeenAt: item.lastSeenAt || null,
      updatedAt: item.updatedAt || null,
      quota: null,
    });
    setConfirmingUsageReset(false);
    setDetailLoading(true);
    setBanner(null);
    try {
      const detail = await fetchAdminUserDetail(item.uid);
      setSelectedUser(detail);
    } catch (err) {
      if (err?.status === 403) {
        setAccessDenied(true);
      } else {
        setBanner({ type: "error", text: err?.message || t("admin.userLookupError") });
      }
    } finally {
      setDetailLoading(false);
    }
  };

  const handleSearchUsers = async (e) => {
    e.preventDefault();
    await loadDirectoryUsers(userSearchInput.trim());
  };

  const handleLookupDirectUid = async (e) => {
    e.preventDefault();
    const uid = directUidInput.trim();
    if (!UID_INPUT_REGEX.test(uid)) {
      setBanner({ type: "error", text: t("admin.userLookupError") });
      return;
    }
    setDetailLoading(true);
    setConfirmingUsageReset(false);
    setBanner(null);
    try {
      const detail = await fetchAdminUserDetail(uid);
      setSelectedUser(detail);
    } catch (err) {
      if (err?.status === 403) {
        setAccessDenied(true);
      } else {
        setBanner({ type: "error", text: err?.message || t("admin.userLookupError") });
      }
    } finally {
      setDetailLoading(false);
    }
  };

  const handleChangeUserPlan = async (nextPlan) => {
    if (!selectedUser?.uid || updatingPlan || selectedUser.plan === nextPlan) return;
    setUpdatingPlan(true);
    setBanner(null);
    try {
      const res = await updateAdminUserPlan(
        selectedUser.uid,
        nextPlan,
        selectedUser.email || ""
      );
      setSelectedUser((prev) =>
        prev && prev.uid === selectedUser.uid
          ? {
              ...prev,
              email: res.email ?? prev.email,
              plan: res.plan,
              updatedAt: res.updatedAt || prev.updatedAt,
              quota: res.quota || prev.quota,
            }
          : prev
      );
      await loadDirectoryUsers(appliedSearchQuery);
      if (selectedUser.uid === user?.uid) {
        await refreshAiQuota();
      }
      setBanner({
        type: "success",
        text: t("admin.planUpdatedSuccess", {
          target: selectedUser.email || selectedUser.uid,
          plan: nextPlan === "pro" ? t("quota.planPro") : t("quota.planFree"),
        }),
      });
    } catch (err) {
      if (err?.status === 403) {
        setAccessDenied(true);
      } else {
        setBanner({ type: "error", text: err?.message || t("admin.planUpdateError") });
      }
    } finally {
      setUpdatingPlan(false);
    }
  };

  const handleToggleAppCheckExemption = async () => {
    if (!selectedUser?.uid || updatingExemption) return;
    const { uid, email } = selectedUser;
    setUpdatingExemption(true);
    setBanner(null);
    try {
      const { appCheck } = await setAdminUserAppCheckExemption(uid, !selectedUser.appCheck?.exemptUntil);
      setSelectedUser((prev) => (prev?.uid === uid ? { ...prev, appCheck } : prev));
      setBanner({ type: "success", text: t("admin.userAppCheckUpdated", { target: email || uid }) });
    } catch (err) {
      if (err?.status === 403) {
        setAccessDenied(true);
      } else {
        setBanner({ type: "error", text: t("admin.userAppCheckError") });
      }
    } finally {
      setUpdatingExemption(false);
    }
  };

  const handleResetUserUsage = async () => {
    if (!selectedUser?.uid || resettingUsage) return;
    setResettingUsage(true);
    setBanner(null);
    try {
      const res = await resetAdminUserUsage(selectedUser.uid);
      setSelectedUser((prev) =>
        prev && prev.uid === selectedUser.uid
          ? { ...prev, quota: res.quota || prev.quota }
          : prev
      );
      if (selectedUser.uid === user?.uid) {
        await refreshAiQuota();
      }
      setBanner({
        type: "success",
        text: t("admin.usageResetSuccess", {
          target: selectedUser.email || selectedUser.uid,
        }),
      });
    } catch (err) {
      if (err?.status === 403) {
        setAccessDenied(true);
      } else {
        setBanner({ type: "error", text: err?.message || t("admin.usageResetError") });
      }
    } finally {
      setResettingUsage(false);
      setConfirmingUsageReset(false);
    }
  };

  const defaultPolicy = policyState?.defaultPolicy || null;
  const effectivePolicy = policyState?.effectivePolicy || null;
  const freeTotalCostCents = (policyState?.freeTotalCostMicros || 0) / 10000;
  const freeBudgetCents = effectivePolicy?.freeTotalMonthlyCostCents ?? 0;
  const updatedTimeLabel = formatDateTimeLocal(policyState?.updatedAt, language);
  const selectedUserResetLabel = selectedUser?.quota?.resetAt
    ? formatResetTimeLocal(selectedUser.quota.resetAt, language) || "22:00 UTC"
    : "";

  const handleMetricsDaysChange = (nextDays) => {
    if (nextDays === metricsDays && metricsLoaded) return;
    setMetricsDays(nextDays);
    void loadMetrics(nextDays);
  };

  const formatMetricSubKeyLabel = (subKey) => {
    if (subKey === "custom") return t("admin.metricsSubKeyCustom");
    if (subKey === "ai_suggested") return t("admin.metricsSubKeyAiSuggested");
    return subKey;
  };

  const handleExportMetrics = (format) => {
    if (!metricsData || metricsLoading) return;
    if (format === "csv") {
      const csvText = buildMetricsCsv(metricsData, { cohortPeriod, cohortSegment });
      triggerTextDownload(
        csvText,
        getMetricsExportFilename(metricsData, "csv"),
        "text/csv;charset=utf-8"
      );
      return;
    }
    const jsonText = buildMetricsJson(metricsData);
    triggerTextDownload(
      jsonText,
      getMetricsExportFilename(metricsData, "json"),
      "application/json;charset=utf-8"
    );
  };

  const getCohortTierClass = (ratePct) => {
    const n = Number(ratePct) || 0;
    if (n > 60) return "is-tier-4";
    if (n > 40) return "is-tier-3";
    if (n > 20) return "is-tier-2";
    if (n > 0) return "is-tier-1";
    return "is-tier-0";
  };

  const renderAlertMessage = (alert) => {
    if (alert.code === "SALT_FALLBACK") return t("admin.metricsAlertSaltFallback");
    if (alert.code === "HIGH_ERROR_RATE") {
      return t("admin.metricsAlertHighErrorRate", {
        rate: metricsData?.health?.recentErrorRatePct ?? alert.value ?? 0,
        errors: metricsData?.health?.recentAiErrorCalls ?? 0,
        attempts: metricsData?.health?.recentAiAttemptCalls ?? 0,
      });
    }
    if (alert.code === "NO_RECENT_EVENTS") return t("admin.metricsAlertNoRecentEvents");
    return alert.code;
  };

  const handleSignOut = async () => {
    setSigningOut(true);
    setSignOutError("");
    try {
      await signOutSafely();
    } catch (error) {
      console.error("Failed to sign out:", error);
      setSignOutError(t("auth.signOutError"));
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <div className="admin-page-shell">
      <header className="admin-topbar">
        <div className="admin-topbar-inner">
          <div className="legal-page-brand-group">
            <button type="button" className="legal-back-btn" onClick={onBack}>
              <ArrowLeft size={15} />
              <span>{t("admin.backToApp")}</span>
            </button>
            <div className="brand-lockup" aria-hidden="true">
              <img src="/icon-oh-my-scrap.png" alt="" className="brand-logo-mark" />
              <span className="legal-brand-name">Oh My Scrap</span>
            </div>
            <span className="admin-badge">
              <Shield size={11} aria-hidden="true" />
              <span>{t("admin.badge")}</span>
            </span>
          </div>

          <div className="admin-topbar-controls">
            {profile?.email && (
              <span className="admin-email-chip" title={profile.email}>
                {profile.email}
              </span>
            )}
            {!loading && !accessDenied && !loadError && (
              <button
                type="button"
                className="legal-back-btn"
                onClick={handleRefreshAll}
                disabled={refreshing}
              >
                <RefreshCw size={14} className={refreshing ? "animate-spin" : ""} />
                <span>{t("admin.refresh")}</span>
              </button>
            )}
            <div className="language-toggle" role="group" aria-label={t("tools.languageTitle")}>
              {getOrderedLanguageOptions(language).map((opt) => (
                <button
                  key={opt.code}
                  type="button"
                  className={`lang-btn ${language === opt.code ? "active" : ""}`}
                  aria-pressed={language === opt.code}
                  onClick={() => setLanguage(opt.code)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </header>

      <main className="admin-main">
        {loading ? (
          <div className="admin-state-card">
            <Loader2 size={24} className="animate-spin" style={{ color: "var(--accent-color)" }} />
            <p>{t("admin.loading")}</p>
          </div>
        ) : accessDenied ? (
          <div className="admin-state-card admin-denied-card">
            <div className="admin-denied-icon">
              <ShieldAlert size={24} />
            </div>
            <h1>{t("admin.accessDeniedTitle")}</h1>
            <p>{t("admin.accessDeniedDesc")}</p>
            <p className="admin-state-hint">{t("admin.accessDeniedHint")}</p>
            {profile?.email && (
              <span className="admin-mono-pill">
                {t("admin.signedInAs", { email: profile.email })}
              </span>
            )}
            <div className="admin-state-actions">
              <button type="button" className="btn" onClick={onBack}>
                {t("admin.backToApp")}
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={handleSignOut}
                disabled={signingOut}
              >
                <LogOut size={14} style={{ marginRight: "6px", verticalAlign: "-2px" }} />
                <span>{t("auth.signOut")}</span>
              </button>
            </div>
            {signOutError && (
              <div className="admin-banner is-error" role="alert">
                <span className="admin-banner-text">{signOutError}</span>
              </div>
            )}
          </div>
        ) : loadError ? (
          <div className="admin-state-card">
            <AlertCircle size={24} style={{ color: "var(--negative)" }} />
            <p>{t("admin.loadError")}</p>
            {loadError !== "LOAD_FAILED" && (
              <span className="admin-mono-pill">{loadError}</span>
            )}
            <div className="admin-state-actions">
              <button type="button" className="btn" onClick={handleRetryLoad}>
                {t("admin.retry")}
              </button>
              <button type="button" className="btn btn-secondary" onClick={onBack}>
                {t("admin.backToApp")}
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="admin-header-block">
              <div className="admin-header-copy">
                <h1>{t("admin.pageTitle")}</h1>
                <p>{t("admin.pageSubtitle")}</p>
              </div>
              <div className="admin-header-meta">
                <span
                  className={`admin-source-pill ${policyState?.hasOverride ? "is-override" : ""}`}
                >
                  {policyState?.hasOverride
                    ? t("admin.sourceOverride")
                    : t("admin.sourceDefault")}
                </span>
                {updatedTimeLabel && (
                  <span className="admin-updated-meta">
                    {t("admin.lastUpdated", { time: updatedTimeLabel })}
                    {policyState?.updatedBy ? ` · ${policyState.updatedBy}` : ""}
                  </span>
                )}
              </div>
            </div>

            <div className="admin-tabs-row" role="tablist" aria-label={t("admin.pageTitle")}>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "policy"}
                className={`admin-tab-btn ${activeTab === "policy" ? "active" : ""}`}
                onClick={() => setActiveTab("policy")}
              >
                <SlidersHorizontal size={14} aria-hidden="true" />
                <span>{t("admin.tabPolicy")}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "users"}
                className={`admin-tab-btn ${activeTab === "users" ? "active" : ""}`}
                onClick={() => {
                  setActiveTab("users");
                  if (!usersLoaded && !usersLoading) {
                    loadDirectoryUsers(appliedSearchQuery);
                  }
                }}
              >
                <Users size={14} aria-hidden="true" />
                <span>{t("admin.tabUsers")}</span>
                <span className="admin-tab-count">{totalUsers}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "metrics"}
                className={`admin-tab-btn ${activeTab === "metrics" ? "active" : ""}`}
                onClick={() => {
                  setActiveTab("metrics");
                  if (!metricsLoaded && !metricsLoading) {
                    void loadMetrics(metricsDays);
                  }
                }}
              >
                <BarChart3 size={14} aria-hidden="true" />
                <span>{t("admin.tabMetrics")}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "reports"}
                className={`admin-tab-btn ${activeTab === "reports" ? "active" : ""}`}
                onClick={() => setActiveTab("reports")}
              >
                <Flag size={14} aria-hidden="true" />
                <span>{t("admin.tabReports")}</span>
              </button>
            </div>

            {banner && (
              <div
                className={`admin-banner ${banner.type === "error" ? "is-error" : "is-success"}`}
                role={banner.type === "error" ? "alert" : "status"}
              >
                {banner.type === "error" ? (
                  <AlertCircle size={15} style={{ flexShrink: 0 }} />
                ) : (
                  <CheckCircle size={15} style={{ flexShrink: 0 }} />
                )}
                <span className="admin-banner-text">{banner.text}</span>
                <button
                  type="button"
                  className="admin-banner-close"
                  onClick={() => setBanner(null)}
                  aria-label={t("common.close")}
                >
                  <X size={14} />
                </button>
              </div>
            )}

            {activeTab === "reports" ? (
              <AdminAiReports key={reportsRefreshKey} />
            ) : activeTab === "policy" ? (
              <form className="admin-policy-form" onSubmit={handleSavePolicy} noValidate>
                {/* Service Mode Card */}
                <section className="admin-card">
                  <div className="admin-card-head">
                    <h2>{t("admin.serviceModeTitle")}</h2>
                    <p>{t("admin.serviceModeDesc")}</p>
                  </div>

                  <div
                    className="admin-mode-grid"
                    role="radiogroup"
                    aria-label={t("admin.serviceModeTitle")}
                  >
                    {[
                      {
                        id: "free_open",
                        title: t("admin.modeFreeOpen"),
                        desc: t("admin.modeFreeOpenDesc"),
                      },
                      {
                        id: "freemium",
                        title: t("admin.modeFreemium"),
                        desc: t("admin.modeFreemiumDesc"),
                      },
                      {
                        id: "paid_only",
                        title: t("admin.modePaidOnly"),
                        desc: t("admin.modePaidOnlyDesc"),
                      },
                    ].map((modeOption) => {
                      const isSelected = draft.serviceMode === modeOption.id;
                      const isDefaultMode = defaultPolicy?.serviceMode === modeOption.id;
                      return (
                        <button
                          key={modeOption.id}
                          type="button"
                          role="radio"
                          aria-checked={isSelected}
                          className={`admin-mode-card ${isSelected ? "is-selected" : ""}`}
                          onClick={() => handleFieldChange("serviceMode", modeOption.id)}
                        >
                          <div className="admin-mode-card-top">
                            <span className="admin-mode-title">{modeOption.title}</span>
                            {isDefaultMode && (
                              <span className="admin-mode-default-badge">
                                {t("admin.defaultValue", { value: modeOption.id })}
                              </span>
                            )}
                          </div>
                          <p className="admin-mode-desc">{modeOption.desc}</p>
                        </button>
                      );
                    })}
                  </div>

                  {draft.serviceMode === "paid_only" && (
                    <div className="admin-inline-warning" role="note">
                      <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: "1px" }} />
                      <span>{t("admin.paidOnlyWarning")}</span>
                    </div>
                  )}
                </section>

                {/* AI Thinking Level Card */}
                <section className="admin-card">
                  <div className="admin-card-head">
                    <h2>
                      <Brain size={16} aria-hidden="true" style={{ marginRight: "7px", verticalAlign: "-2px" }} />
                      {t("admin.thinkingLevelTitle")}
                    </h2>
                    <p>{t("admin.thinkingLevelDesc")}</p>
                  </div>

                  <div
                    className="admin-thinking-grid"
                    role="radiogroup"
                    aria-label={t("admin.thinkingLevelTitle")}
                  >
                    {[
                      {
                        id: "minimal",
                        title: t("admin.thinkingMinimal"),
                        desc: t("admin.thinkingMinimalDesc"),
                      },
                      {
                        id: "low",
                        title: t("admin.thinkingLow"),
                        desc: t("admin.thinkingLowDesc"),
                      },
                      {
                        id: "medium",
                        title: t("admin.thinkingMedium"),
                        desc: t("admin.thinkingMediumDesc"),
                      },
                      {
                        id: "high",
                        title: t("admin.thinkingHigh"),
                        desc: t("admin.thinkingHighDesc"),
                      },
                      {
                        id: "xhigh",
                        title: t("admin.thinkingXhigh"),
                        desc: t("admin.thinkingXhighDesc"),
                      },
                    ].map((levelOption) => {
                      const isSelected = draft.thinkingLevel === levelOption.id;
                      const isDefaultLevel = (defaultPolicy?.thinkingLevel || "low") === levelOption.id;
                      return (
                        <button
                          key={levelOption.id}
                          type="button"
                          role="radio"
                          aria-checked={isSelected}
                          className={`admin-mode-card ${isSelected ? "is-selected" : ""}`}
                          onClick={() => handleFieldChange("thinkingLevel", levelOption.id)}
                        >
                          <div className="admin-mode-card-top">
                            <span className="admin-mode-title">{levelOption.title}</span>
                            {isDefaultLevel && (
                              <span className="admin-mode-default-badge">
                                {t("admin.defaultValue", { value: levelOption.id })}
                              </span>
                            )}
                          </div>
                          <p className="admin-mode-desc">{levelOption.desc}</p>
                        </button>
                      );
                    })}
                  </div>

                  <p className="admin-field-default">{t("admin.thinkingModelNote")}</p>

                  {(draft.thinkingLevel === "high" || draft.thinkingLevel === "xhigh") && (
                    <div className="admin-inline-warning" role="note">
                      <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: "1px" }} />
                      <span>{t("admin.thinkingHighWarning")}</span>
                    </div>
                  )}
                </section>

                {/* Daily Limits Card */}
                <section className="admin-card">
                  <div className="admin-card-head">
                    <h2>{t("admin.dailyLimitsTitle")}</h2>
                    <p>{t("admin.dailyLimitsDesc")}</p>
                  </div>

                  <div className="admin-tier-grid">
                    <div className="admin-tier-box">
                      <div className="admin-tier-header">
                        <span className="profile-plan-badge">{t("admin.freeTierTitle")}</span>
                      </div>
                      <div className="admin-field-stack">
                        {TIER_FIELDS.map(([suffix, key, labelKey]) => {
                          const field = `free${suffix}`;
                          return (
                            <label key={key} className="admin-field">
                              <span className="admin-field-label">{t(labelKey)}</span>
                              <input
                                type="number"
                                inputMode="numeric"
                                min={ADMIN_POLICY_BOUNDS.dailyLimit.min}
                                max={ADMIN_POLICY_BOUNDS.dailyLimit.max}
                                step={1}
                                value={draft[field]}
                                onChange={(e) => handleFieldChange(field, e.target.value)}
                                className={validation.errors[field] ? "is-invalid" : ""}
                              />
                              <span className="admin-field-default">
                                {t("admin.defaultValue", { value: defaultPolicy?.free?.[key] ?? "" })}
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    </div>

                    <div className="admin-tier-box is-pro">
                      <div className="admin-tier-header">
                        <span className="profile-plan-badge pro">{t("admin.proTierTitle")}</span>
                      </div>
                      <div className="admin-field-stack">
                        {TIER_FIELDS.map(([suffix, key, labelKey]) => {
                          const field = `pro${suffix}`;
                          return (
                            <label key={key} className="admin-field">
                              <span className="admin-field-label">{t(labelKey)}</span>
                              <input
                                type="number"
                                inputMode="numeric"
                                min={ADMIN_POLICY_BOUNDS.dailyLimit.min}
                                max={ADMIN_POLICY_BOUNDS.dailyLimit.max}
                                step={1}
                                value={draft[field]}
                                onChange={(e) => handleFieldChange(field, e.target.value)}
                                className={validation.errors[field] ? "is-invalid" : ""}
                              />
                              <span className="admin-field-default">
                                {t("admin.defaultValue", { value: defaultPolicy?.pro?.[key] ?? "" })}
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </section>

                {/* Monthly AI Budget Card for All Free Users */}
                <section className="admin-card">
                  <div className="admin-card-head">
                    <h2>{t("admin.freeBudgetTitle")}</h2>
                    <p>{t("admin.freeBudgetDesc")}</p>
                  </div>
                  <label className="admin-field">
                    <span className="admin-field-label">{t("admin.freeBudgetLabel")}</span>
                    <input
                      type="number"
                      inputMode="numeric"
                      min={ADMIN_POLICY_BOUNDS.freeBudget.min}
                      max={ADMIN_POLICY_BOUNDS.freeBudget.max}
                      step={1}
                      value={draft.freeBudget}
                      onChange={(e) => handleFieldChange("freeBudget", e.target.value)}
                      className={validation.errors.freeBudget ? "is-invalid" : ""}
                    />
                    <span className="admin-field-default">
                      {t("admin.defaultValue", { value: defaultPolicy?.freeTotalMonthlyCostCents ?? "" })}
                    </span>
                  </label>
                  <p className="admin-free-budget">
                    {t("admin.freeBudgetUsed", {
                      used: (freeTotalCostCents / 100).toFixed(2),
                      limit: (freeBudgetCents / 100).toFixed(2),
                    })}
                  </p>
                  {freeTotalCostCents >= freeBudgetCents * FREE_BUDGET_WARN_RATIO && (
                    <div className="admin-inline-warning" role="status">
                      <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: "1px" }} />
                      <span>
                        {t(
                          effectivePolicy?.isFreePaused
                            ? "admin.freeBudgetPaused"
                            : "admin.freeBudgetNear"
                        )}
                      </span>
                    </div>
                  )}
                </section>

                {/* Credit Costs Card */}
                <section className="admin-card">
                  <div className="admin-card-head">
                    <h2>{t("admin.creditCostsTitle")}</h2>
                    <p>{t("admin.creditCostsDesc")}</p>
                  </div>
                  <div className="admin-two-col-fields">
                    {ADMIN_CREDIT_TASKS.map((task) => {
                      const field = `cost_${task}`;
                      return (
                        <label key={task} className="admin-field">
                          <span className="admin-field-label">{t(`admin.creditCost_${task}`)}</span>
                          <input
                            type="number"
                            inputMode="numeric"
                            min={ADMIN_POLICY_BOUNDS.creditCost.min}
                            max={ADMIN_POLICY_BOUNDS.creditCost.max}
                            step={1}
                            value={draft[field]}
                            onChange={(e) => handleFieldChange(field, e.target.value)}
                            className={validation.errors[field] ? "is-invalid" : ""}
                          />
                          <span className="admin-field-default">
                            {t("admin.defaultValue", { value: defaultPolicy?.creditCosts?.[task] ?? "" })}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </section>

                {/* Rate Limits Card */}
                <section className="admin-card">
                  <div className="admin-card-head">
                    <h2>
                      <Gauge size={16} aria-hidden="true" style={{ marginRight: "7px", verticalAlign: "-2px" }} />
                      {t("admin.rateLimitsTitle")}
                    </h2>
                    <p>{t("admin.rateLimitsDesc")}</p>
                  </div>

                  <div className="admin-two-col-fields">
                    <label className="admin-field">
                      <span className="admin-field-label">{t("admin.userRpmLabel")}</span>
                      <div className="admin-input-unit">
                        <input
                          type="number"
                          inputMode="numeric"
                          min={ADMIN_POLICY_BOUNDS.rpm.min}
                          max={ADMIN_POLICY_BOUNDS.rpm.max}
                          step={1}
                          value={draft.rpm}
                          onChange={(e) => handleFieldChange("rpm", e.target.value)}
                          className={validation.errors.rpm ? "is-invalid" : ""}
                        />
                        <span className="admin-unit-tag">{t("admin.perMinuteUnit")}</span>
                      </div>
                      <span className="admin-field-default">
                        {t("admin.defaultValue", { value: defaultPolicy?.rpm ?? 10 })}
                      </span>
                    </label>

                    <label className="admin-field">
                      <span className="admin-field-label">{t("admin.ipRpmLabel")}</span>
                      <div className="admin-input-unit">
                        <input
                          type="number"
                          inputMode="numeric"
                          min={ADMIN_POLICY_BOUNDS.ipRpm.min}
                          max={ADMIN_POLICY_BOUNDS.ipRpm.max}
                          step={1}
                          value={draft.ipRpm}
                          onChange={(e) => handleFieldChange("ipRpm", e.target.value)}
                          className={validation.errors.ipRpm ? "is-invalid" : ""}
                        />
                        <span className="admin-unit-tag">{t("admin.perMinuteUnit")}</span>
                      </div>
                      <span className="admin-field-default">
                        {t("admin.defaultValue", { value: defaultPolicy?.ipRpm ?? 30 })}
                      </span>
                    </label>
                  </div>
                </section>

                {/* Domain Opt-Out List Card */}
                <section className="admin-card">
                  <div className="admin-card-head">
                    <div className="admin-domain-header-row">
                      <h2>{t("admin.blockedDomainsTitle")}</h2>
                      <span className="admin-domain-count-pill">
                        {t("admin.blockedDomainsCount", {
                          count: validation.domainParse.domains.length,
                          max: ADMIN_POLICY_BOUNDS.blockedDomainsMax,
                        })}
                      </span>
                    </div>
                    <p>{t("admin.blockedDomainsDesc")}</p>
                  </div>

                  <label className="admin-field">
                    <span className="admin-field-label">{t("admin.blockedDomainsLabel")}</span>
                    <textarea
                      rows={5}
                      value={draft.blockedDomainsText}
                      onChange={(e) => handleFieldChange("blockedDomainsText", e.target.value)}
                      placeholder={t("admin.blockedDomainsPlaceholder")}
                      className={`admin-domain-textarea ${validation.errors.blockedDomains ? "is-invalid" : ""}`}
                      spellCheck={false}
                    />
                    {validation.domainParse.tooMany && (
                      <span className="admin-domain-error">
                        {t("admin.blockedDomainsTooMany", {
                          max: ADMIN_POLICY_BOUNDS.blockedDomainsMax,
                        })}
                      </span>
                    )}
                    {validation.domainParse.invalidEntries.length > 0 && (
                      <span className="admin-domain-error">
                        {t("admin.blockedDomainsInvalid", {
                          entries: validation.domainParse.invalidEntries.slice(0, 3).join(", "),
                        })}
                      </span>
                    )}
                    <span className="admin-field-default">
                      {t("admin.defaultValue", {
                        value: Array.isArray(defaultPolicy?.blockedDomains)
                          ? defaultPolicy.blockedDomains.length
                          : 0,
                      })}
                    </span>
                  </label>
                </section>

                {/* Action Footer Bar */}
                <div className="admin-action-bar">
                  <div className="admin-action-bar-left">
                    {policyState?.hasOverride && !confirmingResetDefaults && (
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() => setConfirmingResetDefaults(true)}
                        disabled={savingPolicy || resettingPolicy}
                      >
                        {t("admin.resetDefaults")}
                      </button>
                    )}
                    {confirmingResetDefaults && (
                      <div className="admin-confirm-inline">
                        <span className="admin-confirm-text">{t("admin.resetDefaultsConfirm")}</span>
                        <button
                          type="button"
                          className="admin-danger-action-btn"
                          onClick={handleResetDefaults}
                          disabled={resettingPolicy}
                        >
                          {resettingPolicy ? (
                            <Loader2 size={13} className="animate-spin" />
                          ) : null}
                          <span>{t("admin.confirmAction")}</span>
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          onClick={() => setConfirmingResetDefaults(false)}
                          disabled={resettingPolicy}
                        >
                          {t("common.cancel")}
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="admin-action-bar-right">
                    {isDirty && (
                      <span className="admin-unsaved-tag">{t("admin.unsavedChanges")}</span>
                    )}
                    {isDirty && (
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() => {
                          setDraft(savedDraft);
                          setBanner(null);
                          setConfirmingResetDefaults(false);
                        }}
                        disabled={savingPolicy || resettingPolicy}
                      >
                        {t("admin.discardChanges")}
                      </button>
                    )}
                    <button
                      type="submit"
                      className="btn admin-save-btn"
                      disabled={!isDirty || !validation.isValid || savingPolicy || resettingPolicy}
                    >
                      {savingPolicy ? (
                        <>
                          <Loader2 size={14} className="animate-spin" />
                          <span>{t("common.saving")}</span>
                        </>
                      ) : (
                        <span>{t("admin.saveApply")}</span>
                      )}
                    </button>
                  </div>
                </div>
              </form>
            ) : activeTab === "users" ? (
              <div className="admin-users-section">
                {/* Summary Strip */}
                <div className="admin-metrics-strip">
                  <div className="admin-metric-card">
                    <span className="admin-metric-label">{t("admin.totalUsersLabel")}</span>
                    <span className="admin-metric-value">{totalUsers}</span>
                  </div>
                  <div className="admin-metric-card">
                    <span className="admin-metric-label">{t("admin.proUsersLabel")}</span>
                    <span className="admin-metric-value">{proUsers}</span>
                  </div>
                  <div className="admin-metric-card">
                    <span className="admin-metric-label">{t("admin.proNotifyUsersLabel")}</span>
                    <span className="admin-metric-value">{proNotifyUsers}</span>
                  </div>
                  <div className="admin-metric-card">
                    <span className="admin-metric-label">{t("admin.activeModeLabel")}</span>
                    <span className="admin-metric-mode">
                      {getServiceModeLabel(effectivePolicy?.serviceMode, t)}
                    </span>
                  </div>
                </div>

                {/* Search + Direct UID Lookup */}
                <div className="admin-users-controls">
                  <form className="admin-inline-search" onSubmit={handleSearchUsers}>
                    <div className="admin-search-input-wrap">
                      <Search size={14} className="admin-search-icon" aria-hidden="true" />
                      <input
                        type="text"
                        value={userSearchInput}
                        onChange={(e) => setUserSearchInput(e.target.value)}
                        placeholder={t("admin.userSearchPlaceholder")}
                        aria-label={t("admin.userSearchPlaceholder")}
                      />
                    </div>
                    <button type="submit" className="btn btn-secondary" disabled={usersLoading}>
                      {t("admin.userSearchBtn")}
                    </button>
                  </form>

                  <form className="admin-inline-search" onSubmit={handleLookupDirectUid}>
                    <input
                      type="text"
                      value={directUidInput}
                      onChange={(e) => setDirectUidInput(e.target.value)}
                      placeholder={t("admin.directUidPlaceholder")}
                      aria-label={t("admin.directUidPlaceholder")}
                    />
                    <button
                      type="submit"
                      className="btn btn-secondary"
                      disabled={!directUidInput.trim() || detailLoading}
                    >
                      {t("admin.inspectUidBtn")}
                    </button>
                  </form>
                </div>

                {/* Directory + Inspector Grid */}
                <div className="admin-users-grid">
                  <section className="admin-card admin-users-list-card">
                    <div className="admin-card-head">
                      <h2>{t("admin.usersTitle")}</h2>
                      <p>{t("admin.usersDesc")}</p>
                    </div>

                    {usersLoading ? (
                      <div className="admin-list-placeholder">
                        <Loader2 size={18} className="animate-spin" />
                      </div>
                    ) : usersList.length === 0 ? (
                      <div className="admin-list-placeholder">
                        <p>{t("admin.usersEmpty")}</p>
                      </div>
                    ) : (
                      <div className="admin-user-rows">
                        {usersList.map((item) => {
                          const isSelected = selectedUser?.uid === item.uid;
                          const isSelf = item.uid === user?.uid;
                          const seenLabel = formatDateTimeLocal(item.lastSeenAt, language);
                          return (
                            <button
                              key={item.uid}
                              type="button"
                              className={`admin-user-row ${isSelected ? "is-selected" : ""}`}
                              onClick={() => handleSelectUser(item)}
                            >
                              <div className="admin-user-row-main">
                                <div className="admin-user-row-title">
                                  <span className="admin-user-email">
                                    {item.email || t("admin.noEmail")}
                                  </span>
                                  {isSelf && (
                                    <span className="admin-self-badge">
                                      {t("admin.currentUserBadge")}
                                    </span>
                                  )}
                                  {item.proNotify && (
                                    <span className="admin-self-badge">
                                      {t("admin.proNotifyBadge")}
                                    </span>
                                  )}
                                </div>
                                <span className="admin-user-uid">{item.uid}</span>
                              </div>
                              <div className="admin-user-row-meta">
                                <span
                                  className={`profile-plan-badge ${
                                    item.plan === "pro" ? "pro" : ""
                                  }`}
                                >
                                  {item.plan === "pro"
                                    ? t("quota.planPro")
                                    : t("quota.planFree")}
                                </span>
                                <span className="admin-user-seen">
                                  {seenLabel
                                    ? t("admin.lastSeen", { time: seenLabel })
                                    : t("admin.neverSeen")}
                                </span>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </section>

                  <section className="admin-card admin-inspector-card">
                    <div className="admin-card-head">
                      <h2>{t("admin.inspectTitle")}</h2>
                    </div>

                    {!selectedUser ? (
                      <div className="admin-list-placeholder">
                        <Sparkles size={18} style={{ color: "var(--accent-color)" }} />
                        <p>{t("admin.selectUserHint")}</p>
                      </div>
                    ) : (
                      <div className="admin-inspector-body">
                        <div className="admin-inspector-identity">
                          <div className="admin-user-row-title">
                            <strong className="admin-inspector-email">
                              {selectedUser.email || t("admin.noEmail")}
                            </strong>
                            {selectedUser.uid === user?.uid && (
                              <span className="admin-self-badge">
                                {t("admin.currentUserBadge")}
                              </span>
                            )}
                          </div>
                          <code className="admin-inspector-uid">{selectedUser.uid}</code>
                          <span className="admin-user-seen">
                            {selectedUser.lastSeenAt
                              ? t("admin.lastSeen", {
                                  time: formatDateTimeLocal(selectedUser.lastSeenAt, language),
                                })
                              : t("admin.neverSeen")}
                          </span>
                        </div>

                        <div className="admin-inspector-block">
                          <span className="admin-field-label">{t("admin.userPlanLabel")}</span>
                          <div className="admin-plan-toggle">
                            {["free", "pro"].map((planOption) => {
                              const active = selectedUser.plan === planOption;
                              return (
                                <button
                                  key={planOption}
                                  type="button"
                                  className={`admin-plan-option ${active ? "is-active" : ""}`}
                                  onClick={() => handleChangeUserPlan(planOption)}
                                  disabled={updatingPlan || detailLoading}
                                >
                                  {planOption === "pro"
                                    ? t("quota.planPro")
                                    : t("quota.planFree")}
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        <div className="admin-inspector-block">
                          <span className="admin-field-label">{t("admin.todayUsageLabel")}</span>
                          {detailLoading && !selectedUser.quota ? (
                            <div className="admin-list-placeholder">
                              <Loader2 size={16} className="animate-spin" />
                            </div>
                          ) : selectedUser.quota ? (
                            <>
                              <div className="profile-quota-grid">
                                <div className="profile-quota-item">
                                  <span className="profile-quota-label">{t("quota.creditsLabel")}</span>
                                  <span className="profile-quota-value">
                                    {selectedUser.quota.usage?.credits ?? 0}/
                                    {selectedUser.quota.limits?.credits ?? 0}
                                  </span>
                                </div>
                                <div className="profile-quota-item">
                                  <span className="profile-quota-label">{t("quota.monthlyCreditsLabel")}</span>
                                  <span className="profile-quota-value">
                                    {selectedUser.quota.usage?.monthlyCredits ?? 0}/{selectedUser.quota.limits?.monthlyCredits ?? 0}
                                  </span>
                                </div>
                                <div className="profile-quota-item">
                                  <span className="profile-quota-label">
                                    {t("quota.videoLabel")}
                                  </span>
                                  <span className="profile-quota-value">
                                    {selectedUser.quota.usage?.videoMultimodal ?? 0}/
                                    {selectedUser.quota.limits?.videoMultimodal ?? 0}
                                  </span>
                                </div>
                              </div>
                              {selectedUserResetLabel && (
                                <p className="profile-quota-reset">
                                  {t("quota.resetsAt", { time: selectedUserResetLabel })}
                                </p>
                              )}
                            </>
                          ) : null}
                        </div>

                        {selectedUser.appCheck && (
                          <div className="admin-inspector-block">
                            <span className="admin-field-label">{t("admin.userAppCheckTitle")}</span>
                            {selectedUser.appCheck.lastFailure ? (
                              <div className="admin-app-check-failure">
                                <strong>
                                  {selectedUser.appCheck.lastFailure.supportCode} ·{" "}
                                  {t(`admin.userAppCheckReason_${selectedUser.appCheck.lastFailure.reason}`)}
                                </strong>
                                <span className="admin-field-default">
                                  {t(
                                    selectedUser.appCheck.lastFailure.appBuild
                                      ? "admin.userAppCheckMetaBuild"
                                      : "admin.userAppCheckMeta",
                                    {
                                      client: t(`admin.metricsAppCheck_${selectedUser.appCheck.lastFailure.client}`),
                                      build: selectedUser.appCheck.lastFailure.appBuild,
                                      time: formatDateTimeLocal(selectedUser.appCheck.lastFailure.at, language),
                                    }
                                  )}
                                </span>
                              </div>
                            ) : (
                              <span className="admin-field-default">{t("admin.userAppCheckNone")}</span>
                            )}
                            {selectedUser.appCheck.exemptUntil && (
                              <span className="admin-field-default">
                                {t("admin.userAppCheckAllowedUntil", {
                                  time: formatDateTimeLocal(selectedUser.appCheck.exemptUntil, language),
                                })}
                              </span>
                            )}
                            <button
                              type="button"
                              className="btn btn-secondary admin-app-check-btn"
                              onClick={handleToggleAppCheckExemption}
                              disabled={updatingExemption || detailLoading}
                            >
                              {selectedUser.appCheck.exemptUntil
                                ? t("admin.userAppCheckRevoke")
                                : t("admin.userAppCheckAllow")}
                            </button>
                          </div>
                        )}

                        <div className="admin-inspector-actions">
                          {!confirmingUsageReset ? (
                            <button
                              type="button"
                              className="btn btn-secondary"
                              onClick={() => setConfirmingUsageReset(true)}
                              disabled={resettingUsage || detailLoading}
                            >
                              <RotateCcw size={13} style={{ marginRight: "6px", verticalAlign: "-2px" }} />
                              <span>{t("admin.resetUsageBtn")}</span>
                            </button>
                          ) : (
                            <div className="admin-confirm-inline">
                              <span className="admin-confirm-text">
                                {t("admin.resetUsageConfirm")}
                              </span>
                              <button
                                type="button"
                                className="admin-danger-action-btn"
                                onClick={handleResetUserUsage}
                                disabled={resettingUsage}
                              >
                                {resettingUsage ? (
                                  <Loader2 size={13} className="animate-spin" />
                                ) : null}
                                <span>{t("admin.confirmAction")}</span>
                              </button>
                              <button
                                type="button"
                                className="btn btn-secondary"
                                onClick={() => setConfirmingUsageReset(false)}
                                disabled={resettingUsage}
                              >
                                {t("common.cancel")}
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </section>
                </div>
              </div>
            ) : (
              <div className="admin-metrics-section">
                <div className="admin-metrics-toolbar">
                  <div className="admin-metrics-toolbar-left">
                    <div className="admin-metrics-period-group" role="group" aria-label={t("admin.metricsPeriodLabel")}>
                      {[7, 14, 30, 90, 365, "all"].map((d) => (
                        <button
                          key={d}
                          type="button"
                          className={`admin-metrics-period-btn ${metricsDays === d ? "is-active" : ""}`}
                          onClick={() => handleMetricsDaysChange(d)}
                        >
                          {d === "all" ? t("admin.metricsDaysAll") : t(`admin.metricsDays${d}`)}
                        </button>
                      ))}
                    </div>

                    {metricsData && (
                      <span className="admin-updated-meta">
                        {metricsData.sinceDayKey} ~ {metricsData.untilDayKey} (UTC)
                      </span>
                    )}
                  </div>

                  <div className="admin-metrics-toolbar-actions" role="group" aria-label={t("admin.metricsExportAria")}>
                    <button
                      type="button"
                      className="admin-metrics-export-btn"
                      onClick={() => handleExportMetrics("csv")}
                      disabled={metricsLoading || !metricsData}
                    >
                      <Download size={13} aria-hidden="true" />
                      <span>{t("admin.metricsExportCsv")}</span>
                    </button>
                    <button
                      type="button"
                      className="admin-metrics-export-btn"
                      onClick={() => handleExportMetrics("json")}
                      disabled={metricsLoading || !metricsData}
                    >
                      <Download size={13} aria-hidden="true" />
                      <span>{t("admin.metricsExportJson")}</span>
                    </button>
                  </div>
                </div>

                {metricsError && (
                  <div className="admin-banner is-error" role="alert">
                    <AlertCircle size={15} style={{ flexShrink: 0 }} />
                    <span className="admin-banner-text">{metricsError}</span>
                    <button
                      type="button"
                      className="admin-metrics-retry-btn"
                      onClick={() => loadMetrics(metricsDays)}
                    >
                      {t("admin.metricsRetry")}
                    </button>
                  </div>
                )}

                {metricsLoading && !metricsData ? (
                  <div className="admin-state-card">
                    <Loader2 size={22} className="animate-spin" style={{ color: "var(--accent-color)" }} />
                    <p>{t("admin.metricsLoading")}</p>
                  </div>
                ) : metricsData ? (
                  <>
                    {/* Health Alerts Banner (3 approved alerts only) */}
                    {(metricsData.health?.alerts || []).length > 0 && (
                      <div className="admin-metrics-alerts">
                        {metricsData.health.alerts.map((alert) => (
                          <div
                            key={alert.code}
                            className={`admin-banner ${alert.severity === "error" ? "is-error" : "is-warn"}`}
                            role={alert.severity === "error" ? "alert" : "status"}
                          >
                            {alert.severity === "error" ? (
                              <AlertCircle size={15} style={{ flexShrink: 0 }} />
                            ) : (
                              <AlertTriangle size={15} style={{ flexShrink: 0 }} />
                            )}
                            <span className="admin-banner-text">{renderAlertMessage(alert)}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* KPI Summary 4 Cards */}
                    <div className="admin-metrics-kpi-grid">
                      <div className="admin-metric-card">
                        <span className="admin-metric-label">{t("admin.metricsTotalAiCalls")}</span>
                        <span className="admin-metric-value">
                          {(metricsData.overview?.totalAiCalls ?? 0).toLocaleString()}
                        </span>
                        <span className="admin-metric-subtext">
                          {t("admin.metricsKpiErrorRateSub", {
                            rate: metricsData.overview?.errorRatePct ?? 0,
                            errors: (metricsData.overview?.aiErrorCalls ?? 0).toLocaleString(),
                            attempts: (metricsData.overview?.aiAttemptCalls ?? 0).toLocaleString(),
                          })}
                        </span>
                      </div>
                      <div className="admin-metric-card">
                        <span className="admin-metric-label">{t("admin.metricsActiveUsers")}</span>
                        <span className="admin-metric-value">
                          {(metricsData.overview?.activeUsers ?? 0).toLocaleString()}
                        </span>
                        {metricsData.perUserWindowLimited && (
                          <span className="admin-metric-subtext">{t("admin.metricsWindow90dNote")}</span>
                        )}
                      </div>
                      <div className="admin-metric-card">
                        <span className="admin-metric-label">{t("admin.metricsSynthRepeat14d")}</span>
                        <span className="admin-metric-value">
                          {metricsData.overview?.synthesizeRepeatRate14d ?? 0}%
                        </span>
                        <span className="admin-metric-subtext">
                          {t("admin.metricsUsersCount", {
                            count: metricsData.overview?.synthesizeUsers14d ?? 0,
                          })}
                        </span>
                      </div>
                      <div className="admin-metric-card">
                        <span className="admin-metric-label">{t("admin.metricsQuotaExceeded")}</span>
                        <span className="admin-metric-value">
                          {(metricsData.overview?.quotaExceededCount ?? 0).toLocaleString()}
                        </span>
                        <span className="admin-metric-subtext">
                          {t("admin.metricsQuotaByType", {
                            credits: metricsData.quotaExceededByType?.credits ?? 0,
                            monthly: metricsData.quotaExceededByType?.monthly_credits ?? 0,
                            cost: metricsData.quotaExceededByType?.monthly_cost ?? 0,
                            freeBudget: metricsData.quotaExceededByType?.free_budget ?? 0,
                            video: metricsData.quotaExceededByType?.video_multimodal ?? 0,
                          })}
                        </span>
                      </div>
                      <div className="admin-metric-card">
                        <span className="admin-metric-label">{t("admin.metricsProInterest")}</span>
                        <span className="admin-metric-value">
                          {metricsData.proInterest?.ratePct == null
                            ? "—"
                            : `${metricsData.proInterest.ratePct}%`}
                        </span>
                        <span className="admin-metric-subtext">
                          {t("admin.metricsProInterestSub", {
                            requested: metricsData.proInterest?.requestedUsers ?? 0,
                            reached: metricsData.proInterest?.reachedUsers ?? 0,
                          })}
                        </span>
                      </div>
                    </div>

                    {/* Charts Grid: Daily/Weekly AI & Error Trend + WAU/MAU */}
                    <div className="admin-metrics-charts-grid">
                      <section className="admin-card">
                        <div className="admin-card-head">
                          <h2>
                            {metricsData.seriesGranularity === "week"
                              ? t("admin.metricsTrendTitleWeekly")
                              : t("admin.metricsTrendTitleDaily")}
                          </h2>
                          <p>
                            {metricsData.seriesGranularity === "week"
                              ? t("admin.metricsTrendDescWeekly")
                              : t("admin.metricsTrendDescDaily")}
                          </p>
                        </div>

                        {(() => {
                          const series = metricsData.dailySeries || [];
                          if (series.length === 0) {
                            return <p className="admin-field-default">{t("admin.metricsEmpty")}</p>;
                          }
                          const isDaily = metricsData.seriesGranularity !== "week";
                          const width = 560;
                          const height = 190;
                          const padL = 36;
                          const padR = 36;
                          const padT = 14;
                          const padB = 28;
                          const plotW = width - padL - padR;
                          const plotH = height - padT - padB;
                          const maxCalls = Math.max(
                            1,
                            ...series.map((d) =>
                              Math.max(Number(d.totalAiCalls) || 0, Number(d.errorCalls) || 0)
                            )
                          );
                          const maxActive = isDaily
                            ? Math.max(1, ...series.map((d) => Number(d.activeUsers) || 0))
                            : 1;
                          const stepX = plotW / series.length;
                          const barW = Math.max(3, Math.min(18, stepX * 0.56));
                          const errW = Math.max(2, barW * 0.36);
                          const linePoints = isDaily
                            ? series
                                .map((d, idx) => {
                                  const cx = padL + (idx + 0.5) * stepX;
                                  const cy =
                                    padT + plotH - ((Number(d.activeUsers) || 0) / maxActive) * plotH;
                                  return `${cx.toFixed(1)},${cy.toFixed(1)}`;
                                })
                                .join(" ")
                            : "";
                          const labelIndices =
                            series.length === 1
                              ? [0]
                              : series.length === 2
                                ? [0, 1]
                                : [0, Math.floor((series.length - 1) / 2), series.length - 1];

                          return (
                            <>
                              <div className="admin-metrics-svg-wrap">
                                <svg
                                  viewBox={`0 0 ${width} ${height}`}
                                  className="admin-metrics-svg"
                                  role="img"
                                  aria-label={
                                    isDaily
                                      ? t("admin.metricsTrendTitleDaily")
                                      : t("admin.metricsTrendTitleWeekly")
                                  }
                                >
                                  {[0, 0.5, 1].map((ratio) => {
                                    const y = padT + plotH * (1 - ratio);
                                    return (
                                      <line
                                        key={ratio}
                                        x1={padL}
                                        y1={y}
                                        x2={width - padR}
                                        y2={y}
                                        stroke="var(--hairline-soft)"
                                        strokeWidth="1"
                                      />
                                    );
                                  })}
                                  <text x={padL - 5} y={padT + 9} textAnchor="end" fontSize="10" fill="var(--text-subtle)">
                                    {maxCalls}
                                  </text>
                                  <text x={padL - 5} y={padT + plotH} textAnchor="end" fontSize="10" fill="var(--text-subtle)">
                                    0
                                  </text>
                                  {isDaily && (
                                    <text x={width - padR + 5} y={padT + 9} textAnchor="start" fontSize="10" fill="var(--warning-color)">
                                      {maxActive}
                                    </text>
                                  )}

                                  {series.map((d, idx) => {
                                    const aiVal = Number(d.totalAiCalls) || 0;
                                    const errVal = Number(d.errorCalls) || 0;
                                    const aiH = (aiVal / maxCalls) * plotH;
                                    const errH = errVal > 0 ? Math.max(2, (errVal / maxCalls) * plotH) : 0;
                                    const cx = padL + (idx + 0.5) * stepX;
                                    return (
                                      <g key={d.dayKey}>
                                        <title>
                                          {`${d.dayKey} · ${t("admin.metricsLegendAiCalls")}: ${aiVal}, ${t("admin.metricsLegendErrors")}: ${errVal}${isDaily ? `, ${t("admin.metricsLegendActiveUsers")}: ${d.activeUsers ?? 0}` : ""}`}
                                        </title>
                                        <rect
                                          x={cx - barW / 2}
                                          y={padT + plotH - aiH}
                                          width={barW}
                                          height={aiH}
                                          rx="2"
                                          fill="var(--accent-color)"
                                          opacity="0.82"
                                        />
                                        {errH > 0 && (
                                          <rect
                                            x={cx + barW / 2 - errW}
                                            y={padT + plotH - errH}
                                            width={errW}
                                            height={errH}
                                            rx="1.5"
                                            fill="var(--negative)"
                                          />
                                        )}
                                      </g>
                                    );
                                  })}

                                  {isDaily && linePoints && (
                                    <polyline
                                      points={linePoints}
                                      fill="none"
                                      stroke="var(--warning-color)"
                                      strokeWidth="2"
                                      strokeLinecap="round"
                                      strokeLinejoin="round"
                                    />
                                  )}

                                  {isDaily &&
                                    series.map((d, idx) => {
                                      const cx = padL + (idx + 0.5) * stepX;
                                      const cy =
                                        padT + plotH - ((Number(d.activeUsers) || 0) / maxActive) * plotH;
                                      return (
                                        <circle
                                          key={`u-${d.dayKey}`}
                                          cx={cx}
                                          cy={cy}
                                          r="2.6"
                                          fill="var(--surface)"
                                          stroke="var(--warning-color)"
                                          strokeWidth="1.6"
                                        />
                                      );
                                    })}

                                  {labelIndices.map((idx) => {
                                    const cx = padL + (idx + 0.5) * stepX;
                                    return (
                                      <text
                                        key={`lbl-${series[idx].dayKey}`}
                                        x={cx}
                                        y={height - 7}
                                        textAnchor="middle"
                                        fontSize="10"
                                        fill="var(--text-subtle)"
                                      >
                                        {series[idx].dayKey.slice(5)}
                                      </text>
                                    );
                                  })}
                                </svg>
                              </div>
                              <div className="admin-metrics-chart-legend">
                                <span className="admin-metrics-legend-item">
                                  <span className="admin-metrics-legend-swatch" style={{ background: "var(--accent-color)" }} />
                                  <span>{t("admin.metricsLegendAiCalls")}</span>
                                </span>
                                <span className="admin-metrics-legend-item">
                                  <span className="admin-metrics-legend-swatch" style={{ background: "var(--negative)" }} />
                                  <span>{t("admin.metricsLegendErrors")}</span>
                                </span>
                                {isDaily && (
                                  <span className="admin-metrics-legend-item">
                                    <span className="admin-metrics-legend-swatch" style={{ background: "var(--warning-color)" }} />
                                    <span>{t("admin.metricsLegendActiveUsers")}</span>
                                  </span>
                                )}
                              </div>
                            </>
                          );
                        })()}
                      </section>

                      <section className="admin-card">
                        <div className="admin-card-head">
                          <h2>
                            {cohortPeriod === "month"
                              ? t("admin.metricsActiveSeriesTitleMonth")
                              : t("admin.metricsActiveSeriesTitleWeek")}
                          </h2>
                          <p>{t("admin.metricsActiveSeriesDesc")}</p>
                        </div>

                        {(() => {
                          const activeSeries =
                            cohortPeriod === "month"
                              ? metricsData.cohorts?.periodActiveSeries?.monthly || []
                              : metricsData.cohorts?.periodActiveSeries?.weekly || [];
                          if (activeSeries.length === 0) {
                            return <p className="admin-field-default">{t("admin.metricsEmpty")}</p>;
                          }
                          const activeKey = cohortSegment === "core" ? "coreActive" : "anyActive";
                          const width = 560;
                          const height = 190;
                          const padL = 36;
                          const padR = 16;
                          const padT = 14;
                          const padB = 28;
                          const plotW = width - padL - padR;
                          const plotH = height - padT - padB;
                          const maxActive = Math.max(
                            1,
                            ...activeSeries.map((p) => Number(p[activeKey]) || 0)
                          );
                          const stepX = plotW / activeSeries.length;
                          const barW = Math.max(6, Math.min(26, stepX * 0.62));
                          const labelIndices =
                            activeSeries.length === 1
                              ? [0]
                              : activeSeries.length === 2
                                ? [0, 1]
                                : [0, Math.floor((activeSeries.length - 1) / 2), activeSeries.length - 1];

                          return (
                            <>
                              <div className="admin-metrics-svg-wrap">
                                <svg
                                  viewBox={`0 0 ${width} ${height}`}
                                  className="admin-metrics-svg"
                                  role="img"
                                  aria-label={
                                    cohortPeriod === "month"
                                      ? t("admin.metricsActiveSeriesTitleMonth")
                                      : t("admin.metricsActiveSeriesTitleWeek")
                                  }
                                >
                                  {[0, 0.5, 1].map((ratio) => {
                                    const y = padT + plotH * (1 - ratio);
                                    return (
                                      <line
                                        key={ratio}
                                        x1={padL}
                                        y1={y}
                                        x2={width - padR}
                                        y2={y}
                                        stroke="var(--hairline-soft)"
                                        strokeWidth="1"
                                      />
                                    );
                                  })}
                                  <text x={padL - 5} y={padT + 9} textAnchor="end" fontSize="10" fill="var(--text-subtle)">
                                    {maxActive}
                                  </text>
                                  <text x={padL - 5} y={padT + plotH} textAnchor="end" fontSize="10" fill="var(--text-subtle)">
                                    0
                                  </text>

                                  {activeSeries.map((p, idx) => {
                                    const val = Number(p[activeKey]) || 0;
                                    const barH = (val / maxActive) * plotH;
                                    const cx = padL + (idx + 0.5) * stepX;
                                    return (
                                      <g key={p.periodKey}>
                                        <title>
                                          {`${p.periodKey}: ${val}${p.isIncomplete ? " (*)" : ""}`}
                                        </title>
                                        <rect
                                          x={cx - barW / 2}
                                          y={padT + plotH - barH}
                                          width={barW}
                                          height={barH}
                                          rx="2"
                                          fill="var(--accent-color)"
                                          fillOpacity={p.isIncomplete ? 0.44 : 0.85}
                                          stroke={p.isIncomplete ? "var(--accent-color)" : "none"}
                                          strokeWidth={p.isIncomplete ? "1.5" : "0"}
                                          strokeDasharray={p.isIncomplete ? "3 2" : undefined}
                                        />
                                      </g>
                                    );
                                  })}

                                  {labelIndices.map((idx) => {
                                    const cx = padL + (idx + 0.5) * stepX;
                                    const rawKey = activeSeries[idx].periodKey;
                                    const shortKey =
                                      cohortPeriod === "month" ? rawKey.slice(2) : rawKey.slice(5);
                                    return (
                                      <text
                                        key={`p-${rawKey}`}
                                        x={cx}
                                        y={height - 7}
                                        textAnchor="middle"
                                        fontSize="10"
                                        fill="var(--text-subtle)"
                                      >
                                        {shortKey}
                                      </text>
                                    );
                                  })}
                                </svg>
                              </div>
                              <div className="admin-metrics-chart-legend">
                                <span className="admin-metrics-legend-item">
                                  <span className="admin-metrics-legend-swatch" style={{ background: "var(--accent-color)" }} />
                                  <span>
                                    {cohortSegment === "core"
                                      ? t("admin.metricsSegmentCore")
                                      : t("admin.metricsSegmentAny")}
                                  </span>
                                </span>
                                <span className="admin-metrics-legend-item">
                                  <span>{t("admin.metricsCohortIncompleteNote")}</span>
                                </span>
                              </div>
                            </>
                          );
                        })()}
                      </section>
                    </div>

                    {/* Weekly & Monthly Cohort Retention Matrix */}
                    <section className="admin-card">
                      <div className="admin-card-head">
                        <div className="admin-domain-header-row">
                          <h2>{t("admin.metricsCohortTitle")}</h2>
                          <div className="admin-metrics-cohort-controls">
                            <div className="admin-metrics-period-group" role="group" aria-label={t("admin.metricsCohortTitle")}>
                              <button
                                type="button"
                                className={`admin-metrics-period-btn ${cohortPeriod === "week" ? "is-active" : ""}`}
                                onClick={() => setCohortPeriod("week")}
                              >
                                {t("admin.metricsPeriodWeek")}
                              </button>
                              <button
                                type="button"
                                className={`admin-metrics-period-btn ${cohortPeriod === "month" ? "is-active" : ""}`}
                                onClick={() => setCohortPeriod("month")}
                              >
                                {t("admin.metricsPeriodMonth")}
                              </button>
                            </div>
                            <div className="admin-metrics-period-group" role="group" aria-label={t("admin.metricsCohortTitle")}>
                              <button
                                type="button"
                                className={`admin-metrics-period-btn ${cohortSegment === "any" ? "is-active" : ""}`}
                                onClick={() => setCohortSegment("any")}
                              >
                                {t("admin.metricsSegmentAny")}
                              </button>
                              <button
                                type="button"
                                className={`admin-metrics-period-btn ${cohortSegment === "core" ? "is-active" : ""}`}
                                onClick={() => setCohortSegment("core")}
                              >
                                {t("admin.metricsSegmentCore")}
                              </button>
                            </div>
                          </div>
                        </div>
                        <p>{t("admin.metricsCohortDesc")}</p>
                      </div>

                      {cohortPeriod === "week" && (() => {
                        const weekSummary = metricsData.cohorts?.summary?.[cohortSegment] || {};
                        const formatAvg = (v) =>
                          v === null || v === undefined ? "—" : `${v}%`;
                        return (
                          <div className="admin-metrics-summary-chips">
                            <span className="admin-metrics-summary-chip">
                              <span>{t("admin.metricsCohortSummaryW1")}</span>
                              <strong>{formatAvg(weekSummary.w1Avg)}</strong>
                            </span>
                            <span className="admin-metrics-summary-chip">
                              <span>{t("admin.metricsCohortSummaryW4")}</span>
                              <strong>{formatAvg(weekSummary.w4Avg)}</strong>
                            </span>
                            <span className="admin-metrics-summary-chip">
                              <span>{t("admin.metricsCohortSummaryW12")}</span>
                              <strong>{formatAvg(weekSummary.w12Avg)}</strong>
                            </span>
                          </div>
                        );
                      })()}

                      {(() => {
                        const cohortRows =
                          cohortPeriod === "month"
                            ? metricsData.cohorts?.monthly?.[cohortSegment] || []
                            : metricsData.cohorts?.weekly?.[cohortSegment] || [];
                        if (cohortRows.length === 0) {
                          return <p className="admin-field-default">{t("admin.metricsCohortEmpty")}</p>;
                        }
                        const maxOffset = cohortPeriod === "month" ? 11 : 12;
                        const prefix = cohortPeriod === "month" ? "M" : "W";
                        const offsets = [];
                        for (let i = 0; i <= maxOffset; i += 1) {
                          offsets.push(i);
                        }

                        return (
                          <>
                            <div className="admin-metrics-table-wrap">
                              <table className="admin-metrics-cohort-table">
                                <thead>
                                  <tr>
                                    <th className="is-sticky-col">{t("admin.metricsColCohort")}</th>
                                    <th>{t("admin.metricsColCohortSize")}</th>
                                    {offsets.map((offset) => (
                                      <th key={offset}>{`${prefix}${offset}`}</th>
                                    ))}
                                  </tr>
                                </thead>
                                <tbody>
                                  {cohortRows.map((row) => {
                                    const cellMap = new Map();
                                    for (const cell of row.cells || []) {
                                      cellMap.set(cell.offset, cell);
                                    }
                                    return (
                                      <tr key={row.cohortKey}>
                                        <td className="is-sticky-col">
                                          {row.cohortKey}
                                          {row.isIncomplete ? " *" : ""}
                                        </td>
                                        <td className="is-cohort-size">
                                          {row.cohortSize.toLocaleString()}
                                        </td>
                                        {offsets.map((offset) => {
                                          const cell = cellMap.get(offset);
                                          if (!cell) {
                                            return (
                                              <td key={offset} className="is-empty-cell">
                                                —
                                              </td>
                                            );
                                          }
                                          const tierClass = getCohortTierClass(cell.ratePct);
                                          return (
                                            <td
                                              key={offset}
                                              className={`is-heat-cell ${tierClass} ${
                                                cell.isIncomplete ? "is-incomplete" : ""
                                              }`}
                                              title={`${row.cohortKey} · ${prefix}${offset} (${cell.periodStart}~${cell.periodEnd}): ${cell.activeUsers}/${row.cohortSize} (${cell.ratePct}%)`}
                                            >
                                              {`${cell.ratePct}%`}
                                            </td>
                                          );
                                        })}
                                      </tr>
                                    );
                                  })}
                                </tbody>
                              </table>
                            </div>
                            <p className="admin-field-default" style={{ marginTop: "8px" }}>
                              {t("admin.metricsCohortIncompleteNote")}
                            </p>
                          </>
                        );
                      })()}
                    </section>

                    {/* 1-A -> 1-B Synthesize Distribution & Gate Card */}
                    <section className="admin-card">
                      <div className="admin-card-head">
                        <div className="admin-domain-header-row">
                          <h2>
                            <Activity size={16} aria-hidden="true" style={{ marginRight: "7px", verticalAlign: "-2px" }} />
                            {t("admin.metricsSynthDistTitle")}
                          </h2>
                          <span
                            className={`admin-metrics-gate-pill ${
                              metricsData.synthesizeDistribution?.shouldConsiderPlanB ? "is-ready" : ""
                            }`}
                          >
                            {metricsData.synthesizeDistribution?.shouldConsiderPlanB
                              ? t("admin.metricsPlanBReady")
                              : t("admin.metricsPlanAMonitoring")}
                          </span>
                        </div>
                        <p>{t("admin.metricsSynthDistDesc")}</p>
                      </div>

                      {(() => {
                        const dist = metricsData.synthesizeDistribution || {};
                        const totalDays = Math.max(1, Number(dist.totalUserDays) || 0);
                        const buckets = [
                          { key: "1", label: t("admin.metricsDist1"), count: dist.d1 || 0 },
                          { key: "2_4", label: t("admin.metricsDist2_4"), count: dist.d2_4 || 0 },
                          { key: "5_9", label: t("admin.metricsDist5_9"), count: dist.d5_9 || 0 },
                          { key: "10_plus", label: t("admin.metricsDist10Plus"), count: dist.d10_plus || 0 },
                        ];
                        return (
                          <>
                            <div className="admin-metrics-dist-list">
                              {buckets.map((bucket) => {
                                const pct =
                                  dist.totalUserDays > 0
                                    ? Math.round((bucket.count / totalDays) * 1000) / 10
                                    : 0;
                                return (
                                  <div key={bucket.key} className="admin-metrics-dist-row">
                                    <span className="admin-metrics-dist-label">{bucket.label}</span>
                                    <div className="admin-metrics-dist-track">
                                      <div
                                        className="admin-metrics-dist-fill"
                                        style={{ width: `${Math.min(100, pct)}%` }}
                                      />
                                    </div>
                                    <span className="admin-metrics-dist-val">
                                      {bucket.count} ({pct}%)
                                    </span>
                                  </div>
                                );
                              })}
                            </div>
                            <p className="admin-field-default">
                              {t("admin.metricsSynthGateStats", {
                                powerShare: dist.powerUserSharePct ?? 0,
                                quotaShare: dist.quotaExceededUserSharePct ?? 0,
                              })}
                            </p>
                            {metricsData.perUserWindowLimited && (
                              <p className="admin-metrics-window-note">{t("admin.metricsWindow90dNote")}</p>
                            )}
                          </>
                        );
                      })()}
                    </section>

                    {/* Signup -> First Save Conversion */}
                    <section className="admin-card">
                      <div className="admin-card-head">
                        <h2>
                          {t("admin.metricsActivationTitle", {
                            count: (metricsData.activation?.signups ?? 0).toLocaleString(),
                          })}
                        </h2>
                        <p>{t("admin.metricsActivationDesc")}</p>
                      </div>
                      {(() => {
                        const { signups = 0, firstSaves = {} } = metricsData.activation || {};
                        if (!signups) {
                          return <p className="admin-field-default">{t("admin.metricsActivationEmpty")}</p>;
                        }
                        const { d0 = 0, d1_6: d1to6 = 0, d7_plus: d7plus = 0 } = firstSaves;
                        const rows = [
                          { key: "d0", count: d0 },
                          { key: "d1_6", count: d1to6 },
                          { key: "d7_plus", count: d7plus },
                          { key: "none", count: Math.max(0, signups - d0 - d1to6 - d7plus) },
                        ];
                        return (
                          <div className="admin-metrics-dist-list">
                            {rows.map(({ key, count }) => {
                              const pct = Math.round((count / signups) * 1000) / 10;
                              return (
                                <div key={key} className="admin-metrics-dist-row">
                                  <span className="admin-metrics-dist-label">
                                    {t(`admin.metricsFirstSave_${key}`)}
                                  </span>
                                  <div className="admin-metrics-dist-track">
                                    <div
                                      className="admin-metrics-dist-fill"
                                      style={{ width: `${Math.min(100, pct)}%` }}
                                    />
                                  </div>
                                  <span className="admin-metrics-dist-val">
                                    {count} ({pct}%)
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        );
                      })()}
                    </section>

                    {/* AI Token Usage per Task */}
                    <section className="admin-card">
                      <div className="admin-card-head">
                        <h2>{t("admin.metricsUsageTitle")}</h2>
                        <p>{t("admin.metricsUsageDesc")}</p>
                      </div>
                      {(metricsData.aiUsage || []).length === 0 ? (
                        <p className="admin-field-default">{t("admin.metricsUsageEmpty")}</p>
                      ) : (
                        <div className="admin-metrics-table-wrap">
                          <table className="admin-metrics-table">
                            <thead>
                              <tr>
                                <th>{t("admin.metricsUsageColTask")}</th>
                                <th>{t("admin.metricsUsageColCompleted")}</th>
                                <th>{t("admin.metricsUsageColTimeouts")}</th>
                                <th>{t("admin.metricsUsageColInput")}</th>
                                <th>{t("admin.metricsUsageColOutput")}</th>
                                <th>{t("admin.metricsUsageColCost")}</th>
                              </tr>
                            </thead>
                            <tbody>
                              {metricsData.aiUsage.map((row) => {
                                const perCompleted = (tokens) =>
                                  row.completed > 0
                                    ? Math.round(tokens / row.completed).toLocaleString()
                                    : "—";
                                return (
                                  <tr key={`${row.task}-${row.model}`}>
                                    <td>
                                      <div className="admin-metrics-feature-name">
                                        <span>{t(`admin.metricsUsageTask_${row.task}`)}</span>
                                        <code>{row.model}</code>
                                      </div>
                                    </td>
                                    <td className="is-mono">
                                      {row.completed.toLocaleString()} / {row.calls.toLocaleString()}
                                    </td>
                                    <td className="is-mono">{row.timeouts.toLocaleString()}</td>
                                    <td className="is-mono">{perCompleted(row.inputTokens)}</td>
                                    <td className="is-mono">{perCompleted(row.outputTokens)}</td>
                                    <td className="is-mono">
                                      {row.completed > 0 && row.costUsd != null
                                        ? `$${(row.costUsd / row.completed).toFixed(4)}`
                                        : "—"}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </section>

                    {/* Account Deletions (anonymous totals) */}
                    <section className="admin-card">
                      <div className="admin-card-head">
                        <h2>
                          {t("admin.metricsDeletionsTitle", {
                            count: (metricsData.accountDeletions?.total ?? 0).toLocaleString(),
                          })}
                        </h2>
                        <p>{t("admin.metricsDeletionsDesc")}</p>
                      </div>
                      {(() => {
                        const { total = 0, byTenure = {}, byPlan = {}, byReason = {} } =
                          metricsData.accountDeletions || {};
                        if (!total) {
                          return <p className="admin-field-default">{t("admin.metricsDeletionsEmpty")}</p>;
                        }
                        const answered = Object.values(byReason).reduce((sum, n) => sum + n, 0);
                        const rows = [
                          ...Object.entries(byTenure).map(([key, count]) => ({
                            key: `tenure-${key}`,
                            label: t(`admin.metricsTenure_${key}`),
                            count,
                          })),
                          ...Object.entries(byPlan).map(([key, count]) => ({
                            key: `plan-${key}`,
                            label: key === "pro" ? t("quota.planPro") : t("quota.planFree"),
                            count,
                          })),
                          ...Object.entries(byReason).map(([key, count]) => ({
                            key: `reason-${key}`,
                            label: t(`account.deleteReason_${key}`),
                            count,
                          })),
                          {
                            key: "reason-none",
                            label: t("account.deleteReason_none"),
                            count: Math.max(0, total - answered),
                          },
                        ].filter((row) => row.count > 0);
                        return (
                          <div className="admin-metrics-dist-list">
                            {rows.map((row) => {
                              const pct = Math.round((row.count / total) * 1000) / 10;
                              return (
                                <div key={row.key} className="admin-metrics-dist-row">
                                  <span className="admin-metrics-dist-label">{row.label}</span>
                                  <div className="admin-metrics-dist-track">
                                    <div
                                      className="admin-metrics-dist-fill"
                                      style={{ width: `${Math.min(100, pct)}%` }}
                                    />
                                  </div>
                                  <span className="admin-metrics-dist-val">
                                    {row.count} ({pct}%)
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        );
                      })()}
                    </section>

                    {/* App Check (anonymous totals) */}
                    <section className="admin-card">
                      <div className="admin-card-head">
                        <h2>{t("admin.metricsAppCheckTitle")}</h2>
                        <p>{t("admin.metricsAppCheckDesc")}</p>
                      </div>
                      {(() => {
                        const rows = Object.entries(metricsData.appCheck || {}).flatMap(
                          ([client, results]) => {
                            const total = Object.values(results).reduce((sum, n) => sum + n, 0);
                            return Object.entries(results)
                              .filter(([, count]) => count > 0)
                              .map(([result, count]) => ({
                                key: `${client}-${result}`,
                                label: `${t(`admin.metricsAppCheck_${client}`)} · ${t(`admin.metricsAppCheck_${result}`)}`,
                                count,
                                pct: Math.round((count / total) * 1000) / 10,
                              }));
                          }
                        );
                        if (rows.length === 0) {
                          return <p className="admin-field-default">{t("admin.metricsAppCheckEmpty")}</p>;
                        }
                        return (
                          <div className="admin-metrics-dist-list">
                            {rows.map((row) => (
                              <div key={row.key} className="admin-metrics-dist-row">
                                <span className="admin-metrics-dist-label">{row.label}</span>
                                <div className="admin-metrics-dist-track">
                                  <div className="admin-metrics-dist-fill" style={{ width: `${row.pct}%` }} />
                                </div>
                                <span className="admin-metrics-dist-val">
                                  {row.count.toLocaleString()} ({row.pct}%)
                                </span>
                              </div>
                            ))}
                          </div>
                        );
                      })()}
                    </section>

                    {/* Client Errors (kind and code location only) */}
                    <section className="admin-card">
                      <div className="admin-card-head">
                        <h2>{t("admin.metricsErrorsTitle")}</h2>
                        <p>{t("admin.metricsErrorsDesc")}</p>
                      </div>
                      {metricsData.clientErrors?.length > 0 ? (
                        <ul className="admin-metrics-error-list">
                          {metricsData.clientErrors.map(({ subKey, count }) => (
                            <li key={subKey}>
                              <code>{subKey}</code>
                              <span>{count.toLocaleString()}</span>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="admin-field-default">{t("admin.metricsErrorsEmpty")}</p>
                      )}
                    </section>

                    {/* Phase Conversion Funnels */}
                    <section className="admin-card">
                      <div className="admin-card-head">
                        <h2>
                          <TrendingUp size={16} aria-hidden="true" style={{ marginRight: "7px", verticalAlign: "-2px" }} />
                          {t("admin.metricsFunnelsTitle")}
                        </h2>
                        <p>{t("admin.metricsFunnelsDesc")}</p>
                      </div>

                      <div className="admin-metrics-funnel-grid">
                        {[
                          {
                            label: t("admin.metricsFunnelNoteSave"),
                            val: metricsData.funnels?.phase1NoteSaveRate,
                          },
                          {
                            label: t("admin.metricsFunnelSpaceAccept"),
                            val: metricsData.funnels?.phase2SpaceAcceptRate,
                          },
                          {
                            label: t("admin.metricsFunnelArtifactSave"),
                            val: metricsData.funnels?.phase3ArtifactSaveRate,
                          },
                          {
                            label: t("admin.metricsFunnelArtifactReopen"),
                            val: metricsData.funnels?.phase3ArtifactReopenRate,
                          },
                          {
                            label: t("admin.metricsFunnelPublicClone"),
                            val: metricsData.funnels?.phase4CloneRate,
                          },
                        ].map((funnel, idx) => (
                          <div key={idx} className="admin-metrics-funnel-item">
                            <span className="admin-metric-label">{funnel.label}</span>
                            <span className="admin-metrics-funnel-val">
                              {funnel.val === null || funnel.val === undefined ? "—" : `${funnel.val}%`}
                            </span>
                          </div>
                        ))}
                      </div>
                    </section>

                    {/* Feature Usage & Repeat Rate Table */}
                    <section className="admin-card">
                      <div className="admin-card-head">
                        <h2>{t("admin.metricsFeaturesTitle")}</h2>
                        <p>{t("admin.metricsFeaturesDesc")}</p>
                      </div>

                      <div className="admin-metrics-table-wrap">
                        <table className="admin-metrics-table">
                          <thead>
                            <tr>
                              <th>{t("admin.metricsColFeature")}</th>
                              <th>{t("admin.metricsColCalls")}</th>
                              <th>{t("admin.metricsColErrorRate")}</th>
                              <th>{t("admin.metricsColUsers")}</th>
                              <th>{t("admin.metricsColRepeat")}</th>
                              <th>{t("admin.metricsColSameDay")}</th>
                              <th>{t("admin.metricsColLatency")}</th>
                            </tr>
                          </thead>
                          <tbody>
                            {(metricsData.features || []).map((row) => (
                              <tr key={row.eventName}>
                                <td>
                                  <div className="admin-metrics-feature-name">
                                    <span>{t(`admin.metricsEvent.${row.eventName}`)}</span>
                                    <code>{row.eventName}</code>
                                  </div>
                                </td>
                                <td className="is-mono">{row.totalCalls.toLocaleString()}</td>
                                <td
                                  className={`is-mono ${(row.errorRatePct ?? 0) > 5 ? "is-error-rate" : ""}`}
                                >
                                  {row.errorRatePct ?? 0}%
                                </td>
                                <td className="is-mono">{row.uniqueUsers.toLocaleString()}</td>
                                <td className="is-mono">{row.repeatRate}%</td>
                                <td className="is-mono">{row.sameDayMultiRate}%</td>
                                <td className="is-mono">
                                  {row.avgLatencyMs > 0 ? `${row.avgLatencyMs}ms` : "—"}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      {metricsData.perUserWindowLimited && (
                        <p className="admin-metrics-window-note">{t("admin.metricsWindow90dNote")}</p>
                      )}
                    </section>

                    {/* Top SubKeys: Scrap Chat Chips & Synthesize Presets */}
                    <div className="admin-metrics-subkey-grid">
                      <section className="admin-card">
                        <div className="admin-card-head">
                          <h2>{t("admin.metricsTopChipsTitle")}</h2>
                        </div>
                        {(metricsData.topSubKeys?.scrapChatChips || []).length === 0 ? (
                          <p className="admin-field-default">{t("admin.metricsEmpty")}</p>
                        ) : (
                          <ul className="admin-metrics-rank-list">
                            {metricsData.topSubKeys.scrapChatChips.map((item) => (
                              <li key={item.subKey} className="admin-metrics-rank-row">
                                <span className="admin-metrics-rank-key">
                                  {formatMetricSubKeyLabel(item.subKey)}
                                </span>
                                <span className="admin-metrics-rank-count">{item.count}</span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </section>

                      <section className="admin-card">
                        <div className="admin-card-head">
                          <h2>{t("admin.metricsTopPresetsTitle")}</h2>
                        </div>
                        {(metricsData.topSubKeys?.synthesizePresets || []).length === 0 ? (
                          <p className="admin-field-default">{t("admin.metricsEmpty")}</p>
                        ) : (
                          <ul className="admin-metrics-rank-list">
                            {metricsData.topSubKeys.synthesizePresets.map((item) => (
                              <li key={item.subKey} className="admin-metrics-rank-row">
                                <span className="admin-metrics-rank-key">{item.subKey}</span>
                                <span className="admin-metrics-rank-count">{item.count}</span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </section>
                    </div>

                    {/* Storage & Retention Proof Footer */}
                    <section className="admin-card">
                      <div className="admin-card-head">
                        <div className="admin-domain-header-row">
                          <h2>
                            <Database size={16} aria-hidden="true" style={{ marginRight: "7px", verticalAlign: "-2px" }} />
                            {t("admin.metricsStorageTitle")}
                          </h2>
                          {metricsData.health?.adminExcluded && (
                            <span className="admin-metrics-gate-pill is-ready">
                              {t("admin.metricsAdminExcludedBadge")}
                            </span>
                          )}
                        </div>
                        <p>{t("admin.metricsStorageDesc")}</p>
                      </div>

                      <div className="admin-metrics-table-wrap">
                        <table className="admin-metrics-table">
                          <thead>
                            <tr>
                              <th>{t("admin.metricsColTable")}</th>
                              <th>{t("admin.metricsColRows")}</th>
                              <th>{t("admin.metricsColOldest")}</th>
                              <th>{t("admin.metricsColRetention")}</th>
                            </tr>
                          </thead>
                          <tbody>
                            {(metricsData.storageStats || []).map((stat) => {
                              let oldestDisplay = stat.oldestKey || "—";
                              if (stat.table === "metric_cohort_retention") {
                                oldestDisplay = `${t("admin.metricsOldestWeekPrefix")}: ${stat.oldestKey || "—"} · ${t("admin.metricsOldestMonthPrefix")}: ${stat.oldestMonthKey || "—"}`;
                              } else if (stat.table === "metric_user_cohort") {
                                oldestDisplay = `${stat.oldestKey || "—"} (${t("admin.metricsOldestCohortPrefix")}: ${stat.oldestCohortDay || "—"})`;
                              }
                              return (
                                <tr key={stat.table}>
                                  <td className="is-mono">
                                    <code>{stat.table}</code>
                                  </td>
                                  <td className="is-mono">{(stat.rowCount ?? 0).toLocaleString()}</td>
                                  <td className="is-mono">{oldestDisplay}</td>
                                  <td>{t(`admin.metricsRetention.${stat.retentionPolicy}`)}</td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>

                      <p className="admin-metrics-storage-footer">
                        {metricsData.health?.lastEventAt
                          ? t("admin.metricsLastEventAt", {
                              time:
                                formatDateTimeLocal(metricsData.health.lastEventAt, language) ||
                                metricsData.health.lastEventAt,
                            })
                          : t("admin.metricsLastEventNone")}
                      </p>
                    </section>
                  </>
                ) : null}
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
};

export default AdminPage;
