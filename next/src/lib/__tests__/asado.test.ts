import { beforeEach, describe, expect, it, vi } from "vitest";
import asadoOrder from "../../data/asadoOrder.json";
import config from "../../data/config.json";
import productsData from "../../data/products.json";
import type { Config, Products } from "../types";

const products = productsData.categories as unknown as Products;
const find = (cat: string, name: string) => products[cat].items.find((i) => i.name === name)!;

async function setup() {
  vi.resetModules();
  const store = await import("../cartStore");
  store.initCart(config as unknown as Config);
  const asado = await import("../asado");
  return { store, asado };
}

let ctx: Awaited<ReturnType<typeof setup>>;
beforeEach(async () => {
  ctx = await setup();
});

describe("orden y filtro", () => {
  it("pone cerdo antes que pollo y no toca el resto", () => {
    expect(ctx.asado.reorderForAsado(Object.keys(products))).toEqual([
      "vacuno", "cerdo", "pollo", "embutidos", "achuras", "provoleta",
    ]);
  });

  it("todos los nombres de asadoOrder.json existen en products.json", () => {
    for (const [cat, names] of Object.entries(asadoOrder)) {
      const filtered = ctx.asado.applyAsadoOrder(products[cat], names);
      expect(filtered.items.map((i) => i.name)).toEqual(names);
    }
  });

  it("sin orden definido la categoría queda igual", () => {
    expect(ctx.asado.applyAsadoOrder(products.pollo, undefined)).toBe(products.pollo);
  });
});

describe("Ticket Asado", () => {
  it("reusa el ticket activo si está vacío", () => {
    const before = ctx.store.getActiveTicketId();
    expect(ctx.asado.startAsadoTicket()).toBe(before);
    expect(ctx.store.getTicket(before).name).toBe("Ticket Asado");
  });

  it("si el activo tiene cosas crea uno nuevo y lo activa", () => {
    const before = ctx.store.getActiveTicketId();
    ctx.store.changeQty("vacuno", find("vacuno", "Vacío"), "kilo", 3);
    const id = ctx.asado.startAsadoTicket();
    expect(id).not.toBe(before);
    expect(ctx.store.getActiveTicketId()).toBe(id);
  });
});

describe("progreso", () => {
  it("sin nada faltan 0,5 kg por persona", () => {
    const id = ctx.asado.startAsadoTicket();
    expect(ctx.asado.computeProgress(id, 8)).toMatchObject({ kgFaltan: 4, pct: 0, provoletaSugerida: 4 });
  });

  it("cada corte cubre según su índice", () => {
    const id = ctx.asado.startAsadoTicket();
    // Vacío índice 0,5: 4 kg cubren 8 personas.
    ctx.store.changeQty("vacuno", find("vacuno", "Vacío"), "kilo", 4);
    expect(ctx.asado.computeProgress(id, 8)).toMatchObject({ kgFaltan: 0, pct: 100 });
  });

  it("la provoleta se cuenta aparte y no suma carne", () => {
    const id = ctx.asado.startAsadoTicket();
    ctx.store.changeQty("provoleta", find("provoleta", "Provoleta"), "unidad", 2);
    expect(ctx.asado.computeProgress(id, 4)).toMatchObject({ kgFaltan: 2, provoletaQty: 2 });
  });

  it("si se borró el ticket devuelve ceros en vez de romper", () => {
    expect(ctx.asado.computeProgress("no-existe", 8).pct).toBe(0);
  });
});

describe("extras", () => {
  it("embutidos: 1 unidad por persona, y volver a tocar lo saca", () => {
    const id = ctx.asado.startAsadoTicket();
    const chorizo = find("embutidos", "Chorizo Puro Cerdo");
    ctx.asado.toggleExtra("embutidos", id, chorizo, 6);
    expect(ctx.asado.ticketQty(id, chorizo, "unidad")).toBe(6);
    expect(ctx.asado.isExtraSelected("embutidos", id, chorizo)).toBe(true);
    ctx.asado.toggleExtra("embutidos", id, chorizo, 6);
    expect(ctx.asado.isExtraSelected("embutidos", id, chorizo)).toBe(false);
  });

  it("achuras por kilo: índice × personas; pieza entera: 1", () => {
    const id = ctx.asado.startAsadoTicket();
    ctx.asado.toggleExtra("achuras", id, find("achuras", "Molleja"), 8);
    ctx.asado.toggleExtra("achuras", id, find("achuras", "Mondongo"), 8);
    expect(ctx.asado.ticketQty(id, find("achuras", "Molleja"), "kilo")).toBe(2);
    expect(ctx.asado.ticketQty(id, find("achuras", "Mondongo"), "unidad")).toBe(1);
  });

  it("opera sobre el Ticket Asado aunque haya otro ticket activo", () => {
    const id = ctx.asado.startAsadoTicket();
    const other = ctx.store.createTicket("Casa");
    ctx.store.setActiveTicketId(other);
    ctx.asado.toggleExtra("embutidos", id, find("embutidos", "Chorizo Puro Cerdo"), 3);
    expect(ctx.store.getTicketEntries(other)).toEqual([]);
    expect(ctx.store.getTicketEntries(id)).toHaveLength(1);
  });

  it("la cadena final solo pregunta por lo que falta", () => {
    const id = ctx.asado.startAsadoTicket();
    ctx.asado.toggleExtra("embutidos", id, find("embutidos", "Chorizo Puro Cerdo"), 3);
    expect(ctx.asado.missingExtras(id, products).map((m) => m.key)).toEqual(["provoleta", "achuras"]);
  });
});
