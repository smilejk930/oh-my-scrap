import { initializeApp } from "firebase/app";
import { getAuth, GoogleAuthProvider } from "firebase/auth";
import {
  getFirestore,
  initializeFirestore,
  memoryLocalCache,
  persistentLocalCache,
  persistentMultipleTabManager,
  persistentSingleTabManager,
  terminate,
} from "firebase/firestore";
import { prepareLocalCache, watchSessionEnd } from "../services/localUserData";

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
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
watchSessionEnd(() => terminate(db));
