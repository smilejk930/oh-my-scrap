import { FirebaseAuthentication } from "@capacitor-firebase/authentication";
import { GoogleAuthProvider } from "firebase/auth";

/**
 * 휴대폰의 Google 계정 선택 창을 열고 Firebase JS SDK용 자격 증명을 반환합니다.
 * 취소하면 웹 팝업을 닫았을 때와 같은 오류 코드를 던집니다.
 */
export const getNativeGoogleCredential = async () => {
  try {
    const { credential } = await FirebaseAuthentication.signInWithGoogle({ skipNativeAuth: true });
    if (!credential?.idToken) throw new Error("Google sign-in returned no ID token");
    return GoogleAuthProvider.credential(credential.idToken);
  } catch (error) {
    if (error?.code === "SIGN_IN_CANCELED") {
      const cancelled = new Error("Google sign-in cancelled", { cause: error });
      cancelled.code = "auth/popup-closed-by-user";
      throw cancelled;
    }
    throw error;
  }
};

/** 다음 로그인에서 계정을 다시 고를 수 있게 저장된 선택을 지웁니다. 실패해도 로그아웃은 계속합니다. */
export const clearNativeGoogleSession = async () => {
  try {
    await FirebaseAuthentication.signOut();
  } catch (error) {
    console.warn("Failed to clear native Google session:", error);
  }
};
