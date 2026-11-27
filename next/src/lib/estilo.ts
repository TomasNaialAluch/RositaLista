// Diseño de la página. El oficial es "e" (La caja); las otras propuestas se ven con ?estilo=a|b|c|d|actual.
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

export const OFICIAL: Estilo = "e";
let current: Estilo = OFICIAL;
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

export const useEstilo = (): Estilo =>
  useSyncExternalStore(
    subscribe,
    () => current,
    () => OFICIAL
  );

export function setEstilo(next: string) {
  current = ESTILOS.find((e) => e.id === next)?.id ?? OFICIAL;
  listeners.forEach((l) => l());
}
