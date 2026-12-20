import { initializeApp } from "firebase/app";
import {
  browserLocalPersistence,
  connectAuthEmulator,
  getAuth,
  GoogleAuthProvider,
  initializeAuth,
} from "firebase/auth";
import {
  connectFirestoreEmulator,
  getFirestore,
  initializeFirestore,
  memoryLocalCache,
  persistentLocalCache,
  persistentMultipleTabManager,
  persistentSingleTabManager,
  terminate,
} from "firebase/firestore";
import { prepareLocalCache, watchSessionEnd } from "../services/localUserData";
import { isNativePlatform } from "../utils/externalLink";

export const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

const app = initializeApp(firebaseConfig);
// iOS WebView에서는 IndexedDB 잠금으로 로그인 복원이 멈출 수 있어 앱에서는 localStorage를 씁니다.
export const auth = isNativePlatform()
  ? initializeAuth(app, { persistence: browserLocalPersistence })
  : getAuth(app);

// 자동 화면 점검(`npm run e2e`)용입니다. 프로덕션 빌드에서는 DEV가 false라 제거됩니다.
export const useEmulators =
  import.meta.env.DEV && import.meta.env.VITE_USE_FIREBASE_EMULATORS === "true";
if (useEmulators) {
  connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
}

export const googleProvider = new GoogleAuthProvider();

// 이전 사용자의 캐시를 지운 뒤에 Firestore를 엽니다. 지우지 못했으면 디스크에 남지 않는 메모리 캐시를 씁니다.
const canUsePersistentCache = await prepareLocalCache({
  name: `firestore/[DEFAULT]/${firebaseConfig.projectId}/main`,
  hasSignedInUser: async () => {
    await auth.authStateReady();
    return Boolean(auth.currentUser);
  },
});

const createFirestoreInstance = () => {
  if (!canUsePersistentCache) {
    return initializeFirestore(app, {
      localCache: memoryLocalCache(),
      experimentalAutoDetectLongPolling: true,
    });
  }
  try {
    return initializeFirestore(app, {
      localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
      experimentalAutoDetectLongPolling: true,
    });
  } catch {
    try {
      return initializeFirestore(app, {
        localCache: persistentLocalCache({
          tabManager: persistentSingleTabManager({ forceOwnership: false }),
        }),
        experimentalAutoDetectLongPolling: true,
      });
    } catch {
      try {
        return initializeFirestore(app, {
          localCache: memoryLocalCache(),
          experimentalAutoDetectLongPolling: true,
        });
      } catch {
        return getFirestore(app);
      }
    }
  }
};

export const db = createFirestoreInstance();
if (useEmulators) {
  connectFirestoreEmulator(db, "127.0.0.1", 8080);
}
watchSessionEnd(() => terminate(db));
