// Elige dónde se guardan las cuentas según cómo esté configurada la página.
import { connectAccount } from "./store";

/** Devuelve cómo desconectar. Sin configuración, en el sitio publicado no se ofrecen cuentas. */
export function setupAccounts(): () => void {
  // Next reemplaza estas variables al compilar: hay que nombrarlas una por una.
  const config = {
    apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY ?? "",
    authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN ?? "",
    projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? "",
    appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID ?? "",
    emulator: process.env.NEXT_PUBLIC_FIREBASE_EMULATOR === "1",
  };
  let stop: (() => void) | null = null;
  let cancelled = false;
  const start = async () => {
    if (config.apiKey && config.projectId) {
      // Se ofrecen recién cuando el ingreso está habilitado en la consola de Firebase.
      if (process.env.NEXT_PUBLIC_CUENTAS !== "firebase") return;
      const { createFirebaseBackend } = await import("./firebaseBackend");
      if (!cancelled) stop = connectAccount(createFirebaseBackend(config));
    } else if (process.env.NODE_ENV !== "production") {
      const { createLocalBackend } = await import("./localBackend");
      if (!cancelled) stop = connectAccount(createLocalBackend(window.localStorage));
    }
  };
  start().catch(() => {}); // sin cuentas, la compra sigue igual
  return () => {
    cancelled = true;
    stop?.();
  };
}
