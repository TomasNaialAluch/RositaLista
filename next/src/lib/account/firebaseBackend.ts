// Cuentas reales: Firebase Authentication + Firestore. Se carga solo si hay configuración.
import {
  FacebookAuthProvider,
  GoogleAuthProvider,
  connectAuthEmulator,
  createUserWithEmailAndPassword,
  getAuth,
  onIdTokenChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
} from "firebase/auth";
import { connectFirestoreEmulator, doc, getFirestore, onSnapshot, setDoc } from "firebase/firestore";
import { sharedApp } from "../firebaseApp";
import { AccountError, type AccountBackend } from "./backend";

/** Colección propia de la lista de precios, separada de otras apps del mismo proyecto. */
export const COLLECTION = "listaUsuarios";

export interface FirebaseConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  appId: string;
  /** Solo para desarrollo: usa los emuladores locales. */
  emulator?: boolean;
}

const MESSAGES: Record<string, string> = {
  "auth/email-already-in-use": "Ya hay una cuenta con esos datos. Probá ingresar.",
  "auth/account-exists-with-different-credential": "Ya tenés cuenta con ese correo. Entrá como la primera vez.",
  "auth/invalid-email": "Revisá el correo.",
  "auth/invalid-credential": "Los datos o la contraseña no coinciden.",
  "auth/wrong-password": "Los datos o la contraseña no coinciden.",
  "auth/user-not-found": "Los datos o la contraseña no coinciden.",
  "auth/weak-password": "La contraseña es muy corta.",
  "auth/too-many-requests": "Demasiados intentos. Esperá unos minutos.",
  "auth/operation-not-allowed": "Ese ingreso todavía no está habilitado.",
  "auth/unauthorized-domain": "Ese ingreso no está habilitado para esta dirección.",
  "auth/popup-closed-by-user": "Se cerró la ventana antes de terminar.",
  "auth/popup-blocked": "El navegador bloqueó la ventana. Probá de nuevo o usá tu WhatsApp.",
  "auth/network-request-failed": "No hay conexión. Probá de nuevo.",
};

async function friendly(action: () => Promise<unknown>): Promise<void> {
  try {
    await action();
  } catch (error) {
    const code = (error as { code?: string }).code ?? "";
    throw new AccountError(MESSAGES[code] ?? "No se pudo completar. Probá de nuevo.");
  }
}

export function createFirebaseBackend(config: FirebaseConfig): AccountBackend {
  const { emulator, ...options } = config;
  const app = sharedApp(options);
  const auth = getAuth(app);
  const db = getFirestore(app);
  if (emulator) {
    connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
    connectFirestoreEmulator(db, "127.0.0.1", 8080);
  }
  auth.languageCode = "es";

  return {
    kind: "firebase",
    onUser(callback) {
      // onIdTokenChanged también avisa cuando se refresca el perfil (el nombre, al crear la cuenta).
      return onIdTokenChanged(auth, (u) =>
        callback(u ? { uid: u.uid, name: u.displayName ?? "", email: u.email ?? "" } : null)
      );
    },
    signUp: (name, email, password) =>
      friendly(async () => {
        const { user } = await createUserWithEmailAndPassword(auth, email.trim(), password);
        await updateProfile(user, { displayName: name.trim() });
        await user.getIdToken(true);
      }),
    signIn: (email, password) => friendly(() => signInWithEmailAndPassword(auth, email.trim(), password)),
    // El botón de Google aparece solo cuando ese ingreso está habilitado en la consola.
    ...(process.env.NEXT_PUBLIC_GOOGLE === "1" && {
      signInWithGoogle: () => friendly(() => signInWithPopup(auth, new GoogleAuthProvider())),
    }),
    ...(process.env.NEXT_PUBLIC_FACEBOOK === "1" && {
      signInWithFacebook: () => friendly(() => signInWithPopup(auth, new FacebookAuthProvider())),
    }),
    resetPassword: (email) => friendly(() => sendPasswordResetEmail(auth, email.trim())),
    signOut: () => friendly(() => signOut(auth)),
    watchData(uid, callback, onError) {
      return onSnapshot(doc(db, COLLECTION, uid), (snap) => callback(snap.data() ?? null), onError);
    },
    saveData: (uid, data) => friendly(() => setDoc(doc(db, COLLECTION, uid), data)),
  };
}
