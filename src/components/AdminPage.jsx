import React, { useCallback, useEffect, useMemo, useState } from "react";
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
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useTranslation } from "../i18n/useTranslation";
import { getOrderedLanguageOptions } from "../i18n/translations";
import { formatResetTimeLocal } from "../services/gemini";
import {
  ADMIN_POLICY_BOUNDS,
  ADMIN_SERVICE_MODES,
  fetchAdminPolicy,
  fetchAdminUserDetail,
  fetchAdminUsers,
  resetAdminPolicy,
  resetAdminUserUsage,
  resetYoutubeCircuit,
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

const policyToDraft = (policy) => ({
  serviceMode: policy?.serviceMode || "free_open",
  freeAnalyze: String(policy?.free?.analyze ?? 20),
  freeAsk: String(policy?.free?.ask ?? 20),
  freeVideo: String(policy?.free?.videoMultimodal ?? 5),
  proAnalyze: String(policy?.pro?.analyze ?? 150),
  proAsk: String(policy?.pro?.ask ?? 150),
  proVideo: String(policy?.pro?.videoMultimodal ?? 30),
  rpm: String(policy?.rpm ?? 10),
  ipRpm: String(policy?.ipRpm ?? 30),
  ytWindowSeconds: String(Math.round((policy?.youtubeCircuit?.windowMs ?? 300000) / 1000)),
  ytMinSamples: String(policy?.youtubeCircuit?.minSamples ?? 5),
  ytBlockRatePercent: String(Math.round((policy?.youtubeCircuit?.blockRate ?? 0.6) * 100)),
  ytCooldownMinutes: String(Math.round((policy?.youtubeCircuit?.cooldownMs ?? 900000) / 60000)),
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

  const { dailyLimit, rpm: rpmBounds, ipRpm: ipRpmBounds, ytWindowSeconds, ytMinSamples, ytBlockRatePercent, ytCooldownMinutes } =
    ADMIN_POLICY_BOUNDS;

  const freeAnalyze = parseIntInRange(draft.freeAnalyze, dailyLimit.min, dailyLimit.max);
  if (freeAnalyze === null) errors.freeAnalyze = true;

  const freeAsk = parseIntInRange(draft.freeAsk, dailyLimit.min, dailyLimit.max);
  if (freeAsk === null) errors.freeAsk = true;

  const freeVideo = parseIntInRange(draft.freeVideo, dailyLimit.min, dailyLimit.max);
  if (freeVideo === null) errors.freeVideo = true;

  const proAnalyze = parseIntInRange(draft.proAnalyze, dailyLimit.min, dailyLimit.max);
  if (proAnalyze === null) errors.proAnalyze = true;

  const proAsk = parseIntInRange(draft.proAsk, dailyLimit.min, dailyLimit.max);
  if (proAsk === null) errors.proAsk = true;

  const proVideo = parseIntInRange(draft.proVideo, dailyLimit.min, dailyLimit.max);
  if (proVideo === null) errors.proVideo = true;

  const rpm = parseIntInRange(draft.rpm, rpmBounds.min, rpmBounds.max);
  if (rpm === null) errors.rpm = true;

  const ipRpm = parseIntInRange(draft.ipRpm, ipRpmBounds.min, ipRpmBounds.max);
  if (ipRpm === null) errors.ipRpm = true;

  const windowSec = parseIntInRange(draft.ytWindowSeconds, ytWindowSeconds.min, ytWindowSeconds.max);
  if (windowSec === null) errors.ytWindowSeconds = true;

  const minSamples = parseIntInRange(draft.ytMinSamples, ytMinSamples.min, ytMinSamples.max);
  if (minSamples === null) errors.ytMinSamples = true;

  const blockRatePct = parseIntInRange(
    draft.ytBlockRatePercent,
    ytBlockRatePercent.min,
    ytBlockRatePercent.max
  );
  if (blockRatePct === null) errors.ytBlockRatePercent = true;

  const cooldownMin = parseIntInRange(
    draft.ytCooldownMinutes,
    ytCooldownMinutes.min,
    ytCooldownMinutes.max
  );
  if (cooldownMin === null) errors.ytCooldownMinutes = true;

  const isValid = Object.keys(errors).length === 0;

  return {
    isValid,
    errors,
    payload: isValid
      ? {
          serviceMode,
          free: {
            analyze: freeAnalyze,
            ask: freeAsk,
            videoMultimodal: freeVideo,
          },
          pro: {
            analyze: proAnalyze,
            ask: proAsk,
            videoMultimodal: proVideo,
          },
          rpm,
          ipRpm,
          youtubeCircuit: {
            windowMs: windowSec * 1000,
            minSamples,
            blockRate: Math.round(blockRatePct) / 100,
            cooldownMs: cooldownMin * 60000,
          },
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
  const { user, profile, logout, refreshAiQuota } = useAuth();
  const { language, setLanguage, t } = useTranslation();

  const [activeTab, setActiveTab] = useState("policy");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [accessDenied, setAccessDenied] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [banner, setBanner] = useState(null);

  const [policyState, setPolicyState] = useState(null);
  const [savedDraft, setSavedDraft] = useState(() => policyToDraft(null));
  const [draft, setDraft] = useState(() => policyToDraft(null));
  const [savingPolicy, setSavingPolicy] = useState(false);
  const [resettingPolicy, setResettingPolicy] = useState(false);
  const [confirmingResetDefaults, setConfirmingResetDefaults] = useState(false);
  const [resettingCircuit, setResettingCircuit] = useState(false);

  const [usersList, setUsersList] = useState([]);
  const [totalUsers, setTotalUsers] = useState(0);
  const [proUsers, setProUsers] = useState(0);
  const [usersLoading, setUsersLoading] = useState(false);
  const [usersLoaded, setUsersLoaded] = useState(false);
  const [userSearchInput, setUserSearchInput] = useState("");
  const [appliedSearchQuery, setAppliedSearchQuery] = useState("");
  const [directUidInput, setDirectUidInput] = useState("");
  const [selectedUser, setSelectedUser] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [updatingPlan, setUpdatingPlan] = useState(false);
  const [resettingUsage, setResettingUsage] = useState(false);
  const [confirmingUsageReset, setConfirmingUsageReset] = useState(false);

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
    setBanner(null);
    try {
      const data = await fetchAdminPolicy();
      applyServerPolicyState(data);
      await loadDirectoryUsers(appliedSearchQuery);
      if (selectedUser?.uid) {
        const detail = await fetchAdminUserDetail(selectedUser.uid);
        setSelectedUser(detail);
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

  const handleResetCircuit = async () => {
    if (resettingCircuit) return;
    setResettingCircuit(true);
    setBanner(null);
    try {
      const res = await resetYoutubeCircuit();
      setPolicyState((prev) =>
        prev ? { ...prev, youtubeCircuit: res.youtubeCircuit } : prev
      );
      setBanner({ type: "success", text: t("admin.circuitResetSuccess") });
    } catch (err) {
      if (err?.status === 403) {
        setAccessDenied(true);
      } else {
        setBanner({ type: "error", text: err?.message || t("admin.saveError") });
      }
    } finally {
      setResettingCircuit(false);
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
  const ytCircuit = policyState?.youtubeCircuit || {
    isOpen: false,
    circuitOpenUntil: null,
    recentTotal: 0,
    recentFailures: 0,
  };
  const updatedTimeLabel = formatDateTimeLocal(policyState?.updatedAt, language);
  const circuitOpenUntilLabel = formatResetTimeLocal(ytCircuit.circuitOpenUntil, language);
  const selectedUserResetLabel = selectedUser?.quota?.resetAt
    ? formatResetTimeLocal(selectedUser.quota.resetAt, language) || "00:00 UTC"
    : "";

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
                onClick={() => logout()}
              >
                <LogOut size={14} style={{ marginRight: "6px", verticalAlign: "-2px" }} />
                <span>{t("auth.signOut")}</span>
              </button>
            </div>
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

            {activeTab === "policy" ? (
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
                        <label className="admin-field">
                          <span className="admin-field-label">{t("admin.limitAnalyze")}</span>
                          <input
                            type="number"
                            inputMode="numeric"
                            min={ADMIN_POLICY_BOUNDS.dailyLimit.min}
                            max={ADMIN_POLICY_BOUNDS.dailyLimit.max}
                            step={1}
                            value={draft.freeAnalyze}
                            onChange={(e) => handleFieldChange("freeAnalyze", e.target.value)}
                            className={validation.errors.freeAnalyze ? "is-invalid" : ""}
                          />
                          <span className="admin-field-default">
                            {t("admin.defaultValue", { value: defaultPolicy?.free?.analyze ?? 20 })}
                          </span>
                        </label>

                        <label className="admin-field">
                          <span className="admin-field-label">{t("admin.limitAsk")}</span>
                          <input
                            type="number"
                            inputMode="numeric"
                            min={ADMIN_POLICY_BOUNDS.dailyLimit.min}
                            max={ADMIN_POLICY_BOUNDS.dailyLimit.max}
                            step={1}
                            value={draft.freeAsk}
                            onChange={(e) => handleFieldChange("freeAsk", e.target.value)}
                            className={validation.errors.freeAsk ? "is-invalid" : ""}
                          />
                          <span className="admin-field-default">
                            {t("admin.defaultValue", { value: defaultPolicy?.free?.ask ?? 20 })}
                          </span>
                        </label>

                        <label className="admin-field">
                          <span className="admin-field-label">{t("admin.limitVideo")}</span>
                          <input
                            type="number"
                            inputMode="numeric"
                            min={ADMIN_POLICY_BOUNDS.dailyLimit.min}
                            max={ADMIN_POLICY_BOUNDS.dailyLimit.max}
                            step={1}
                            value={draft.freeVideo}
                            onChange={(e) => handleFieldChange("freeVideo", e.target.value)}
                            className={validation.errors.freeVideo ? "is-invalid" : ""}
                          />
                          <span className="admin-field-default">
                            {t("admin.defaultValue", {
                              value: defaultPolicy?.free?.videoMultimodal ?? 5,
                            })}
                          </span>
                        </label>
                      </div>
                    </div>

                    <div className="admin-tier-box is-pro">
                      <div className="admin-tier-header">
                        <span className="profile-plan-badge pro">{t("admin.proTierTitle")}</span>
                      </div>
                      <div className="admin-field-stack">
                        <label className="admin-field">
                          <span className="admin-field-label">{t("admin.limitAnalyze")}</span>
                          <input
                            type="number"
                            inputMode="numeric"
                            min={ADMIN_POLICY_BOUNDS.dailyLimit.min}
                            max={ADMIN_POLICY_BOUNDS.dailyLimit.max}
                            step={1}
                            value={draft.proAnalyze}
                            onChange={(e) => handleFieldChange("proAnalyze", e.target.value)}
                            className={validation.errors.proAnalyze ? "is-invalid" : ""}
                          />
                          <span className="admin-field-default">
                            {t("admin.defaultValue", { value: defaultPolicy?.pro?.analyze ?? 150 })}
                          </span>
                        </label>

                        <label className="admin-field">
                          <span className="admin-field-label">{t("admin.limitAsk")}</span>
                          <input
                            type="number"
                            inputMode="numeric"
                            min={ADMIN_POLICY_BOUNDS.dailyLimit.min}
                            max={ADMIN_POLICY_BOUNDS.dailyLimit.max}
                            step={1}
                            value={draft.proAsk}
                            onChange={(e) => handleFieldChange("proAsk", e.target.value)}
                            className={validation.errors.proAsk ? "is-invalid" : ""}
                          />
                          <span className="admin-field-default">
                            {t("admin.defaultValue", { value: defaultPolicy?.pro?.ask ?? 150 })}
                          </span>
                        </label>

                        <label className="admin-field">
                          <span className="admin-field-label">{t("admin.limitVideo")}</span>
                          <input
                            type="number"
                            inputMode="numeric"
                            min={ADMIN_POLICY_BOUNDS.dailyLimit.min}
                            max={ADMIN_POLICY_BOUNDS.dailyLimit.max}
                            step={1}
                            value={draft.proVideo}
                            onChange={(e) => handleFieldChange("proVideo", e.target.value)}
                            className={validation.errors.proVideo ? "is-invalid" : ""}
                          />
                          <span className="admin-field-default">
                            {t("admin.defaultValue", {
                              value: defaultPolicy?.pro?.videoMultimodal ?? 30,
                            })}
                          </span>
                        </label>
                      </div>
                    </div>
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

                {/* YouTube Circuit Breaker Card */}
                <section className="admin-card">
                  <div className="admin-card-head">
                    <h2>{t("admin.ytCircuitTitle")}</h2>
                    <p>{t("admin.ytCircuitDesc")}</p>
                  </div>

                  <div className={`admin-circuit-status ${ytCircuit.isOpen ? "is-open" : "is-closed"}`}>
                    <div className="admin-circuit-status-info">
                      <span className="admin-circuit-badge">
                        {ytCircuit.isOpen ? t("admin.circuitOpen") : t("admin.circuitClosed")}
                      </span>
                      <span className="admin-circuit-samples">
                        {t("admin.circuitSamples", {
                          failures: ytCircuit.recentFailures ?? 0,
                          total: ytCircuit.recentTotal ?? 0,
                        })}
                        {ytCircuit.isOpen && circuitOpenUntilLabel
                          ? ` · ${t("admin.circuitOpenUntil", { time: circuitOpenUntilLabel })}`
                          : ""}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="btn btn-secondary admin-circuit-reset-btn"
                      onClick={handleResetCircuit}
                      disabled={resettingCircuit}
                    >
                      {resettingCircuit ? (
                        <Loader2 size={13} className="animate-spin" />
                      ) : (
                        <RotateCcw size={13} />
                      )}
                      <span>{t("admin.circuitResetBtn")}</span>
                    </button>
                  </div>

                  <div className="admin-two-col-fields">
                    <label className="admin-field">
                      <span className="admin-field-label">{t("admin.ytWindowLabel")}</span>
                      <div className="admin-input-unit">
                        <input
                          type="number"
                          inputMode="numeric"
                          min={ADMIN_POLICY_BOUNDS.ytWindowSeconds.min}
                          max={ADMIN_POLICY_BOUNDS.ytWindowSeconds.max}
                          step={1}
                          value={draft.ytWindowSeconds}
                          onChange={(e) => handleFieldChange("ytWindowSeconds", e.target.value)}
                          className={validation.errors.ytWindowSeconds ? "is-invalid" : ""}
                        />
                        <span className="admin-unit-tag">{t("admin.secondsUnit")}</span>
                      </div>
                      <span className="admin-field-default">
                        {t("admin.defaultValue", {
                          value: `${Math.round((defaultPolicy?.youtubeCircuit?.windowMs ?? 300000) / 1000)}${t("admin.secondsUnit")}`,
                        })}
                      </span>
                    </label>

                    <label className="admin-field">
                      <span className="admin-field-label">{t("admin.ytMinSamplesLabel")}</span>
                      <input
                        type="number"
                        inputMode="numeric"
                        min={ADMIN_POLICY_BOUNDS.ytMinSamples.min}
                        max={ADMIN_POLICY_BOUNDS.ytMinSamples.max}
                        step={1}
                        value={draft.ytMinSamples}
                        onChange={(e) => handleFieldChange("ytMinSamples", e.target.value)}
                        className={validation.errors.ytMinSamples ? "is-invalid" : ""}
                      />
                      <span className="admin-field-default">
                        {t("admin.defaultValue", {
                          value: defaultPolicy?.youtubeCircuit?.minSamples ?? 5,
                        })}
                      </span>
                    </label>

                    <label className="admin-field">
                      <span className="admin-field-label">{t("admin.ytBlockRateLabel")}</span>
                      <div className="admin-input-unit">
                        <input
                          type="number"
                          inputMode="numeric"
                          min={ADMIN_POLICY_BOUNDS.ytBlockRatePercent.min}
                          max={ADMIN_POLICY_BOUNDS.ytBlockRatePercent.max}
                          step={1}
                          value={draft.ytBlockRatePercent}
                          onChange={(e) => handleFieldChange("ytBlockRatePercent", e.target.value)}
                          className={validation.errors.ytBlockRatePercent ? "is-invalid" : ""}
                        />
                        <span className="admin-unit-tag">{t("admin.percentUnit")}</span>
                      </div>
                      <span className="admin-field-default">
                        {t("admin.defaultValue", {
                          value: `${Math.round((defaultPolicy?.youtubeCircuit?.blockRate ?? 0.6) * 100)}%`,
                        })}
                      </span>
                    </label>

                    <label className="admin-field">
                      <span className="admin-field-label">{t("admin.ytCooldownLabel")}</span>
                      <div className="admin-input-unit">
                        <input
                          type="number"
                          inputMode="numeric"
                          min={ADMIN_POLICY_BOUNDS.ytCooldownMinutes.min}
                          max={ADMIN_POLICY_BOUNDS.ytCooldownMinutes.max}
                          step={1}
                          value={draft.ytCooldownMinutes}
                          onChange={(e) => handleFieldChange("ytCooldownMinutes", e.target.value)}
                          className={validation.errors.ytCooldownMinutes ? "is-invalid" : ""}
                        />
                        <span className="admin-unit-tag">{t("admin.minutesUnit")}</span>
                      </div>
                      <span className="admin-field-default">
                        {t("admin.defaultValue", {
                          value: `${Math.round((defaultPolicy?.youtubeCircuit?.cooldownMs ?? 900000) / 60000)}${t("admin.minutesUnit")}`,
                        })}
                      </span>
                    </label>
                  </div>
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
            ) : (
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
                                  <span className="profile-quota-label">
                                    {t("quota.analyzeLabel")}
                                  </span>
                                  <span className="profile-quota-value">
                                    {selectedUser.quota.usage?.analyze ?? 0}/
                                    {selectedUser.quota.limits?.analyze ?? 0}
                                  </span>
                                </div>
                                <div className="profile-quota-item">
                                  <span className="profile-quota-label">
                                    {t("quota.askLabel")}
                                  </span>
                                  <span className="profile-quota-value">
                                    {selectedUser.quota.usage?.ask ?? 0}/
                                    {selectedUser.quota.limits?.ask ?? 0}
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
            )}
          </>
        )}
      </main>
    </div>
  );
};

export default AdminPage;
