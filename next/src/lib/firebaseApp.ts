// La app de Firebase, compartida por las cuentas y el asistente. Incluye App Check, que prueba que el
// pedido viene de este sitio y es obligatorio para usar la IA.
import { getApp, getApps, initializeApp, type FirebaseApp } from "firebase/app";
import { ReCaptchaEnterpriseProvider, initializeAppCheck } from "firebase/app-check";
import { connectAuthEmulator, getAuth } from "firebase/auth";
import { connectFirestoreEmulator, getFirestore } from "firebase/firestore";

/** Next reemplaza estas variables al compilar: hay que nombrarlas una por una. */
export function firebaseConfig() {
  return {
    apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY ?? "",
    authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN ?? "",
    projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? "",
    appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID ?? "",
  };
}

export type AppOptions = ReturnType<typeof firebaseConfig>;

export function sharedApp(options: AppOptions = firebaseConfig()): FirebaseApp {
  if (getApps().length) return getApp();
  const app = initializeApp(options);
  // Con NEXT_PUBLIC_FIREBASE_EMULATOR=1 todo (cuentas, catálogo y /admin) va a los emuladores locales.
  // Se conecta acá, apenas nace la app y antes de cualquier uso, para que ningún camino llegue al Firebase real.
  if (process.env.NEXT_PUBLIC_FIREBASE_EMULATOR === "1") {
    connectAuthEmulator(getAuth(app), "http://127.0.0.1:9099", { disableWarnings: true });
    connectFirestoreEmulator(getFirestore(app), "127.0.0.1", 8080);
    return app;
  }
  const siteKey = process.env.NEXT_PUBLIC_RECAPTCHA_SITE_KEY;
  if (typeof window !== "undefined" && siteKey) {
    // En desarrollo se usa un token de depuración (se registra en la consola; ver README).
    if (process.env.NODE_ENV !== "production") {
      (self as unknown as { FIREBASE_APPCHECK_DEBUG_TOKEN?: boolean }).FIREBASE_APPCHECK_DEBUG_TOKEN = true;
    }
    initializeAppCheck(app, { provider: new ReCaptchaEnterpriseProvider(siteKey), isTokenAutoRefreshEnabled: true });
  }
  return app;
}
