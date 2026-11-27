// Cuánto se usa la IA del chat: es para armar el pedido, no para charlar. Los topes están en
// data/limitesChat.json. Son un freno en la página; el cupo del plan gratis sigue siendo el tope final.
import limits from "@/data/limitesChat.json";

export const MESSAGES = limits.mensajes;
export const DAY_KEY = "rosita:ia:v1";

/** Consultas del pedido que se está armando. */
export interface Usage {
  turns: number;
  /** Seguidas sin que cambie el pedido. */
  stalled: number;
  offTopic: number;
}
export const NO_USAGE: Usage = { turns: 0, stalled: 0, offTopic: 0 };

export function register(usage: Usage, turn: { progress: boolean; offTopic: boolean }): Usage {
  return {
    turns: usage.turns + 1,
    stalled: turn.progress ? 0 : usage.stalled + 1,
    offTopic: usage.offTopic + (turn.offTopic ? 1 : 0),
  };
}

/** true = no se consulta más a la IA. `today` son las consultas del día en este navegador. */
export function isClosed(usage: Usage, today: number): boolean {
  return (
    usage.turns >= limits.maximoPorPedido ||
    usage.stalled >= limits.maximoSinAvanzar ||
    usage.offTopic >= limits.maximoFueraDeTema ||
    today >= limits.maximoPorDia
  );
}

/** El aviso se da una sola vez por racha, antes de cerrar. */
export const shouldNudge = (usage: Usage) => usage.stalled === limits.avisoSinAvanzar;

type Store = Pick<Storage, "getItem" | "setItem">;
// Si el navegador no deja guardar, la cuenta del día se lleva en memoria.
let memory = { day: "", count: 0 };

function read(store: Store | undefined, day: string): number {
  let saved = 0;
  try {
    const raw = JSON.parse(store?.getItem(DAY_KEY) ?? "null") as { day?: unknown; count?: unknown } | null;
    if (raw?.day === day && typeof raw.count === "number") saved = raw.count;
  } catch {
    // dato corrupto o almacenamiento bloqueado
  }
  return Math.max(saved, memory.day === day ? memory.count : 0);
}

function browserStore(): Store | undefined {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

export function usedToday(day = new Date().toDateString(), store = browserStore()): number {
  return read(store, day);
}

export function countToday(day = new Date().toDateString(), store = browserStore()): number {
  const count = read(store, day) + 1;
  memory = { day, count };
  try {
    store?.setItem(DAY_KEY, JSON.stringify(memory));
  } catch {
    // queda en memoria
  }
  return count;
}
