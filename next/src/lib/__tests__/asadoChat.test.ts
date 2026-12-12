// La conversación que falló en el celular (2026-11-27), mensaje por mensaje.
import { describe, expect, it, vi } from "vitest";
import config from "@/data/config.json";
import data from "@/data/products.json";
import { planAsado, type AsadoState } from "../asadoChat";
import { removedLines } from "../orderDraft";
import { readTicketCommand } from "../ticketChat";
import type { Config, Products } from "../types";

const products = data.categories as unknown as Products;
const run = (messages: string[]) => {
  let state: AsadoState = {};
  return messages.map((m) => {
    const reply = planAsado(m, products, state);
    state = reply?.state ?? state;
    return reply?.proposal?.map((l) => `${l.item.name}|${l.mode}|${l.qty}`);
  });
};

describe("asado en el chat", () => {
  it("6 personas son 6 personas, aunque se pida vaca y cerdo", () => {
    const [first, mixed, again] = run([
      "Quiero ademas dividir el pedido, otro que se llame asado y ayúdame a armar el asado somos 6 personas",
      "Prefiero que haya carne de vaca y cerdo",
      "Pero ahi se me van los kilos es mucha carne como quedarie l asado",
    ]);
    expect(first).toEqual(["Asado del Medio|kilo|6"]);
    expect(mixed).toEqual(["Asado del Medio|kilo|3", "Pechito de Cerdo|kilo|3"]);
    expect(again).toEqual(mixed);
  });
  it("entiende el error de tipeo y recalcula sin hueso o con otro corte", () => {
    const [asked, boneless, changed, more] = run([
      "Ayuda con un asado para 6 personas, quiero algun corte de vaca y otro de cerso",
      "mejor sin hueso",
      "prefiero bondiola",
      "somos 10",
    ]);
    expect(asked).toEqual(["Asado del Medio|kilo|3", "Pechito de Cerdo|kilo|3"]);
    expect(boneless).toEqual(["Vacío|kilo|3", "Matambrito de Cerdo|unidad|2"]);
    expect(changed).toEqual(["Vacío|kilo|3", "Bondiola|unidad|1"]);
    expect(more![0]).toBe("Vacío|kilo|3");
  });
  it("pregunta cuántos son y no toma como asado un pedido común", () => {
    expect(run(["ayudame a armar un asado", "8"])[1]).toEqual(["Asado del Medio|kilo|4", "Vacío|kilo|3"]);
    for (const text of ["quiero asado", "2 kg de asado", "agregame una provoleta para el asado", "receta de asado"]) {
      expect(planAsado(text, products, {}), text).toBeNull();
    }
  });
});

describe("pedidos con nombre", () => {
  it("lee el nombre", () => {
    expect(readTicketCommand("Quiero dividir el pedido, otro que se llame asado y somos 6")).toEqual({ type: "abrir", name: "Asado" });
    expect(readTicketCommand("armame un pedido aparte llamado Marta")).toEqual({ type: "abrir", name: "Marta" });
    expect(readTicketCommand("volvé al pedido 1")).toEqual({ type: "volver", name: "1" });
    expect(readTicketCommand("quiero 3 kilos de vacio")).toBeNull();
  });
  it("abre uno nuevo sin tocar lo que ya estaba y permite volver", async () => {
    vi.resetModules();
    const store = await import("../cartStore");
    const chat = await import("../ticketChat");
    store.initCart(config as unknown as Config);
    const first = store.getActiveTicketId();
    const vacio = products.vacuno.items.find((i) => i.name === "Vacío")!;
    store.changeQty("vacuno", vacio, "kilo", 3);
    chat.applyTicketCommand({ type: "abrir", name: "Asado" });
    expect(store.getTicket(store.getActiveTicketId()).name).toBe("Asado");
    expect(store.getTicketEntries(first)).toHaveLength(1);
    chat.applyTicketCommand({ type: "volver", name: "1" });
    expect(store.getActiveTicketId()).toBe(first);
  });
});

describe("no borrar sin preguntar", () => {
  it("detecta lo que se saca o se achica", () => {
    const item = products.vacuno.items.find((i) => i.name === "Vacío")!;
    const line = { catKey: "vacuno", item, mode: "kilo" as const, qty: 4, preparacion: "Sin manipular" };
    expect(removedLines([line], []).map((l) => l.qty)).toEqual([4]);
    expect(removedLines([line], [{ ...line, qty: 3 }]).map((l) => l.qty)).toEqual([1]);
    expect(removedLines([line], [{ ...line, qty: 6 }])).toEqual([]);
  });
});
