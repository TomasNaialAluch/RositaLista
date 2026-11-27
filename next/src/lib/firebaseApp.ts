// La app de Firebase, compartida por las cuentas y el asistente. Incluye App Check, que prueba que el
// pedido viene de este sitio y es obligatorio para usar la IA.
import { getApp, getApps, initializeApp, type FirebaseApp } from "firebase/app";
import { ReCaptchaEnterpriseProvider, initializeAppCheck } from "firebase/app-check";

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
