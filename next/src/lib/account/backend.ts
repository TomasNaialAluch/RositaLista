// Contrato entre la página y quien guarda las cuentas (Firebase, o el modo de prueba local).
import type { UserData } from "./data";

export interface User {
  uid: string;
  name: string;
  email: string;
}

export interface AccountBackend {
  /** "local" = modo de prueba: la cuenta existe solo en este navegador. */
  kind: "firebase" | "local";
  onUser(callback: (user: User | null) => void): () => void;
  signUp(name: string, email: string, password: string): Promise<void>;
  signIn(email: string, password: string): Promise<void>;
  signInWithGoogle?(): Promise<void>;
  signInWithFacebook?(): Promise<void>;
  resetPassword?(email: string): Promise<void>;
  signOut(): Promise<void>;
  /** Avisa los datos de la cuenta al empezar y cada vez que cambian. */
  watchData(uid: string, callback: (raw: unknown) => void, onError: () => void): () => void;
  saveData(uid: string, data: UserData): Promise<void>;
}

/** Error con un texto que se le puede mostrar al cliente. */
export class AccountError extends Error {}
