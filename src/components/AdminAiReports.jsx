import React, { useEffect, useState } from "react";
import { Check, ExternalLink, Loader2 } from "lucide-react";
import { useTranslation } from "../i18n/useTranslation";
import { openSafeUrl } from "../services/scraper";
import { firebaseConfig } from "../firebase/firebase";
import { getPublicOrigin } from "../utils/externalLink";
import { fetchAdminAiReports, resolveAdminAiReport } from "../services/admin";

// 남의 공유를 지우는 권한은 앱에 없으므로 콘솔에서 문서를 삭제해 링크를 닫습니다.
const getShareConsoleUrl = (shareId) =>
  `https://console.firebase.google.com/project/${firebaseConfig.projectId}/firestore/databases/-default-/data/~2FsharedSpaces~2F${shareId}`;

/** 관리자 콘솔의 AI 결과·공유 공간 신고 목록. 처리 완료를 누르면 목록과 서버에서 삭제됩니다. */
const AdminAiReports = () => {
  const { t, language } = useTranslation();
  const [data, setData] = useState(null);
  const [busyId, setBusyId] = useState("");
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    let active = true;
    fetchAdminAiReports()
      .then((next) => active && setData(next))
      .catch(() => active && setHasError(true));
    return () => {
      active = false;
    };
  }, []);

  const handleResolve = async (id) => {
    setBusyId(id);
    setHasError(false);
    try {
      setData(await resolveAdminAiReport(id));
    } catch {
      setHasError(true);
    } finally {
      setBusyId("");
    }
  };

  return (
    <section className="admin-card">
      <div className="admin-card-head">
        <h2>{t("admin.reportsTitle", { count: data?.total ?? 0 })}</h2>
        <p>{t("admin.reportsDesc")}</p>
      </div>

      {hasError && (
        <p className="admin-report-error" role="alert">
          {t("admin.reportsError")}
        </p>
      )}

      {!data && !hasError ? (
        <div className="admin-list-placeholder">
          <Loader2 size={18} className="animate-spin" />
        </div>
      ) : data?.reports.length === 0 ? (
        <div className="admin-list-placeholder">
          <p>{t("admin.reportsEmpty")}</p>
        </div>
      ) : (
        data?.reports.map((report) => (
          <article key={report.id} className="admin-report">
            <div className="admin-report-head">
              <strong>{t(`report.reason_${report.reason}`)}</strong>
              <span>{t(`admin.reportSurface_${report.surface}`)}</span>
              <time>{new Date(report.createdAt).toLocaleString(language)}</time>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => void handleResolve(report.id)}
                disabled={Boolean(busyId)}
              >
                {busyId === report.id ? (
                  <Loader2 size={13} className="animate-spin" aria-hidden="true" />
                ) : (
                  <Check size={13} aria-hidden="true" />
                )}
                <span>{t("admin.reportsResolve")}</span>
              </button>
            </div>
            {report.note && <p className="admin-report-note">{report.note}</p>}
            <p className="admin-report-content">{report.content}</p>
            {report.shareId && (
              <div className="admin-report-links">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => openSafeUrl(`${getPublicOrigin()}/s/${report.shareId}`)}
                >
                  <ExternalLink size={13} aria-hidden="true" />
                  <span>{t("admin.reportsOpenShare")}</span>
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => openSafeUrl(getShareConsoleUrl(report.shareId))}
                >
                  <ExternalLink size={13} aria-hidden="true" />
                  <span>{t("admin.reportsOpenConsole")}</span>
                </button>
              </div>
            )}
          </article>
        ))
      )}
    </section>
  );
};

export default AdminAiReports;
