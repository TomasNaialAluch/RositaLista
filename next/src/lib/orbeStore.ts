// Estado del Orbe (ver docs/rediseno-orbe-guia.md). En el estático, Orbe era un
// singleton con elevate()/dock() que cada modal llamaba a mano. Acá es un
// store: los modales usan useOrbeElevated(texto) y el componente <Orbe/> (paso
// de nav/orbe) solo lee este estado — no hay selectores de DOM ni listeners
// colgados.
import { useEffect, useSyncExternalStore } from "react";

export interface OrbeState {
  /** 'bar': barra completa de categorías. 'circle': solo el círculo. */
  mode: "bar" | "circle";
  /** Solo importa en modo 'circle'. */
  position: "anchored" | "elevated";
  message: string;
  vignetteOpen: boolean;
  /** Se levanta para no tapar la barra del carrito. */
  lifted: boolean;
}

export const DEFAULT_MESSAGE = "Tocame cuando quieras que te explique qué está pasando acá.";

let state: OrbeState = {
  mode: "bar",
  position: "anchored",
  message: DEFAULT_MESSAGE,
  vignetteOpen: false,
  lifted: false,
};
const listeners = new Set<() => void>();
function set(patch: Partial<OrbeState>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

export const useOrbe = (): OrbeState =>
  useSyncExternalStore(
    subscribe,
    () => state,
    () => state
  );

/** Eleva el Orbe sobre el modal recién abierto, con el texto de ese paso. */
export function elevate(text?: string) {
  set({ mode: "circle", position: "elevated", vignetteOpen: false, message: text || state.message });
}
/** Vuelve a anclar el Orbe (círculo solo), después de cerrar un modal. */
export function dock(text?: string) {
  set({ mode: "circle", position: "anchored", vignetteOpen: false, message: text || state.message });
}
/** Vuelve a la barra completa (se dispara por scroll). */
export function expandToBar() {
  set({ mode: "bar", position: "anchored", vignetteOpen: false });
}
export function setLifted(lifted: boolean) {
  if (state.lifted !== lifted) set({ lifted });
}
export function toggleVignette() {
  set({ vignetteOpen: !state.vignetteOpen });
}

/**
 * Mientras el componente que lo llama está montado, el Orbe queda elevado con
 * ese texto; al desmontarse se ancla de nuevo. Reemplaza al par
 * Orbe.elevate()/Orbe.dock() que cada modal llamaba a mano.
 */
export function useOrbeElevated(text: string, active = true) {
  useEffect(() => {
    if (!active) return;
    elevate(text);
    return () => dock();
  }, [text, active]);
}
