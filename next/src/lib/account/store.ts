// Estado de la cuenta en la página. Comprar nunca depende de esto: sin cuenta todo sigue andando.
import { useSyncExternalStore } from "react";
import type { AccountBackend, User } from "./backend";
import { emptyData, readData, type UserData } from "./data";

export interface AccountState {
  /** "off": no hay dónde guardar cuentas, así que la página no ofrece entrar. */
  status: "off" | "guest" | "user";
  kind: AccountBackend["kind"] | null;
  google: boolean;
  facebook?: boolean;
  user: User | null;
  data: UserData;
  /** Falso hasta que llegan los datos guardados: antes no se escribe, para no pisarlos. */
  ready: boolean;
  /** Hoja de cuenta abierta; `reason` explica por qué se pide entrar. */
  sheet: { reason?: string } | null;
  error: string | null;
}

const initial: AccountState = {
  status: "off",
  kind: null,
  google: false,
  user: null,
  data: emptyData(),
  ready: false,
  sheet: null,
  error: null,
};

let state = initial;
let backend: AccountBackend | null = null;
let stopData: (() => void) | null = null;
/** Lo que el cliente quiso hacer antes de entrar (guardar una receta, un favorito). */
let pending: (() => void) | null = null;
const listeners = new Set<() => void>();

function set(patch: Partial<AccountState>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

export const getAccount = () => state;
export const useAccount = (): AccountState =>
  useSyncExternalStore(subscribe, getAccount, () => initial);
export const getBackend = () => backend;

export function connectAccount(next: AccountBackend): () => void {
  backend = next;
  set({ status: "guest", kind: next.kind, google: !!next.signInWithGoogle, facebook: !!next.signInWithFacebook });
  const stopUser = next.onUser((user) => {
    const changed = user?.uid !== state.user?.uid;
    if (!changed) return set({ user, status: user ? "user" : "guest" });
    stopData?.();
    stopData = null;
    set({ user, status: user ? "user" : "guest", data: emptyData(), ready: false, error: null });
    if (!user) return;
    stopData = next.watchData(
      user.uid,
      (raw) => {
        set({ data: readData(raw), ready: true, error: null });
        const action = pending;
        pending = null;
        if (action) {
          set({ sheet: null });
          action();
        }
      },
      () => set({ error: "No pudimos leer tus datos. Probá de nuevo más tarde." })
    );
  });
  return () => {
    stopUser();
    stopData?.();
    stopData = null;
    pending = null;
    backend = null;
    state = initial;
  };
}

/** Aplica un cambio a los datos y lo guarda; si no se puede guardar, vuelve atrás y avisa. */
export async function updateData(change: (data: UserData) => UserData): Promise<void> {
  const { user, ready, data: before } = state;
  if (!backend || !user || !ready) return;
  const after = change(before);
  if (after === before) return;
  set({ data: after, error: null });
  try {
    await backend.saveData(user.uid, after);
  } catch {
    set({ data: before, error: "No se pudo guardar. Revisá la conexión y probá de nuevo." });
  }
}

/** Ejecuta la acción si hay sesión; si no, pide entrar y la ejecuta después. */
export function withAccount(reason: string, action: () => void) {
  if (state.status === "user" && state.ready) return action();
  pending = action;
  set({ sheet: { reason } });
}

export const openAccount = () => set({ sheet: {} });
export function closeAccount() {
  pending = null;
  set({ sheet: null });
}
