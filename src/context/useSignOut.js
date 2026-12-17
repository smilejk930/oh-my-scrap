import { useCallback } from "react";
import { useTranslation } from "../i18n/useTranslation";
import { useAuth } from "./AuthContext";
import { useFeedback } from "./FeedbackContext";

/**
 * 로그아웃을 실행합니다. 서버에 저장되지 않은 변경이 있으면 버릴지 물어보고, 취소하면 false를 반환합니다.
 */
export const useSignOut = () => {
  const { logout } = useAuth();
  const { confirm } = useFeedback();
  const { t } = useTranslation();

  return useCallback(
    () =>
      logout({
        confirmDiscard: () =>
          confirm({
            title: t("auth.unsyncedTitle"),
            message: t("auth.unsyncedMessage"),
            confirmLabel: t("auth.unsyncedSignOutBtn"),
            cancelLabel: t("auth.unsyncedStayBtn"),
            tone: "danger",
          }),
      }),
    [logout, confirm, t]
  );
};
