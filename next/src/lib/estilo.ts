// Diseño elegido para comparar propuestas (?estilo=a|b|c|d). "actual" o nada = la página de siempre.
import { useSyncExternalStore } from "react";

export const ESTILOS = [
  { id: "actual", label: "Actual", nombre: "" },
  { id: "a", label: "A", nombre: "Florería" },
  { id: "b", label: "B", nombre: "Póster" },
  { id: "c", label: "C", nombre: "App" },
  { id: "d", label: "D", nombre: "La abuela" },
  { id: "e", label: "E", nombre: "La caja" },
] as const;
export type Estilo = (typeof ESTILOS)[number]["id"];

/** null: no se está comparando (no se muestra el selector). */
let current: Estilo | null = null;
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

export const useEstilo = (): Estilo | null =>
  useSyncExternalStore(
    subscribe,
    () => current,
    () => null
  );

export function setEstilo(next: string) {
  current = ESTILOS.find((e) => e.id === next)?.id ?? "actual";
  listeners.forEach((l) => l());
}
