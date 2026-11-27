import { describe, expect, it } from "vitest";
import limits from "@/data/limitesChat.json";
import { countToday, isClosed, NO_USAGE, register, shouldNudge, usedToday, type Usage } from "../chatBudget";

const times = (n: number, progress: boolean, offTopic = false) =>
  Array.from({ length: n }).reduce<Usage>((u) => register(u, { progress, offTopic }), NO_USAGE);

describe("topes de la IA del chat", () => {
  it("avisa y después cierra si el pedido no avanza", () => {
    expect(shouldNudge(times(limits.avisoSinAvanzar, false))).toBe(true);
    expect(isClosed(times(limits.maximoSinAvanzar - 1, false), 0)).toBe(false);
    expect(isClosed(times(limits.maximoSinAvanzar, false), 0)).toBe(true);
  });
  it("avanzar el pedido reinicia la racha, pero no el total", () => {
    const moving = times(limits.maximoPorPedido - 1, true);
    expect(moving.stalled).toBe(0);
    expect(isClosed(moving, 0)).toBe(false);
    expect(isClosed(register(moving, { progress: true, offTopic: false }), 0)).toBe(true);
  });
  it("cierra por mensajes fuera de tema y por el tope del día", () => {
    expect(isClosed(times(limits.maximoFueraDeTema, true, true), 0)).toBe(true);
    expect(isClosed(NO_USAGE, limits.maximoPorDia)).toBe(true);
  });
  it("cuenta por día y aguanta un almacenamiento roto", () => {
    const data = new Map<string, string>();
    const store = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
    countToday("lunes", store);
    expect(countToday("lunes", store)).toBe(2);
    expect(usedToday("martes", store)).toBe(0);
    const broken = {
      getItem: () => {
        throw new Error("bloqueado");
      },
      setItem: () => {
        throw new Error("bloqueado");
      },
    };
    countToday("jueves", broken);
    expect(countToday("jueves", broken)).toBe(2);
  });
});
