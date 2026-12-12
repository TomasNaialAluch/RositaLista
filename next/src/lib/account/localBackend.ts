// Modo de prueba para desarrollar sin Firebase: cuentas y datos viven en este navegador.
// No es un login real (no sirve entre dispositivos) y no se usa en el sitio publicado.
import { AccountError, type AccountBackend, type User } from "./backend";

const USERS = "rosita:cuentas:usuarios";
const SESSION = "rosita:cuentas:sesion";
const DATA = (uid: string) => `rosita:cuentas:datos:${uid}`;

type Stored = User & { hash: string };

async function digest(text: string): Promise<string> {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, "0")).join("");
}

export function createLocalBackend(storage: Storage): AccountBackend {
  const read = <T>(key: string, fallback: T): T => {
    try {
      return JSON.parse(storage.getItem(key) ?? "null") ?? fallback;
    } catch {
      return fallback;
    }
  };
  const listeners = new Set<(user: User | null) => void>();
  const current = (): User | null => {
    const found = read<Stored[]>(USERS, []).find((u) => u.uid === read<string>(SESSION, ""));
    return found ? { uid: found.uid, name: found.name, email: found.email } : null;
  };
  const emit = () => listeners.forEach((l) => l(current()));
  const clean = (email: string) => email.trim().toLowerCase();

  // Google y Facebook de mentira, para poder ver y probar los botones sin configurar nada.
  const testSocial = async (provider: string) => {
    const uid = `local-${provider}`;
    const users = read<Stored[]>(USERS, []);
    if (!users.some((u) => u.uid === uid)) {
      users.push({ uid, name: "Cliente", email: `cliente@${provider}.prueba`, hash: "" });
      storage.setItem(USERS, JSON.stringify(users));
    }
    storage.setItem(SESSION, JSON.stringify(uid));
    emit();
  };

  return {
    kind: "local",
    signInWithGoogle: () => testSocial("google"),
    signInWithFacebook: () => testSocial("facebook"),
    onUser(callback) {
      listeners.add(callback);
      callback(current());
      return () => void listeners.delete(callback);
    },
    async signUp(name, email, password) {
      const users = read<Stored[]>(USERS, []);
      if (users.some((u) => u.email === clean(email))) throw new AccountError("Ya hay una cuenta con esos datos. Probá ingresar.");
      const uid = `local-${Date.now().toString(36)}-${users.length}`;
      users.push({ uid, name: name.trim(), email: clean(email), hash: await digest(`${uid}:${password}`) });
      storage.setItem(USERS, JSON.stringify(users));
      storage.setItem(SESSION, JSON.stringify(uid));
      emit();
    },
    async signIn(email, password) {
      const user = read<Stored[]>(USERS, []).find((u) => u.email === clean(email));
      if (!user || user.hash !== (await digest(`${user.uid}:${password}`))) {
        throw new AccountError("Los datos o la contraseña no coinciden.");
      }
      storage.setItem(SESSION, JSON.stringify(user.uid));
      emit();
    },
    async signOut() {
      storage.removeItem(SESSION);
      emit();
    },
    watchData(uid, callback) {
      callback(read<unknown>(DATA(uid), null));
      return () => {};
    },
    async saveData(uid, data) {
      storage.setItem(DATA(uid), JSON.stringify(data));
    },
  };
}
