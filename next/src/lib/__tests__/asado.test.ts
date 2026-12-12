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

describe("reparto entre los cortes elegidos", () => {
  const short = (names: string[], personas: number) => {
    const plan = ctx.asado.planWithCuts(products, names, personas);
    return { lines: plan.lines.map((l) => `${l.item.name}|${l.qty}`), cubiertas: plan.cubiertas };
  };

  it("reparte la gente en partes iguales y respeta el mínimo de venta", () => {
    expect(short(["Asado del Medio", "Vacío"], 8)).toEqual({ lines: ["Asado del Medio|4", "Vacío|3"], cubiertas: 10 });
  });

  it("un solo corte cubre justo a todos", () => {
    expect(short(["Asado del Medio"], 8)).toEqual({ lines: ["Asado del Medio|8"], cubiertas: 8 });
  });

  it("cuando sobra, ofrece sacar solo cortes que ahorran y siguen alcanzando", () => {
    const names = ["Colita de Cuadril", "Lomo Premium", "Matambre"];
    const opciones = ctx.asado.sacables(products, names, 8);
    expect(opciones[0].name).toBe("Lomo Premium");
    for (const o of opciones) {
      expect(o.ahorro).toBeGreaterThan(0);
      expect(o.cubiertas).toBeGreaterThanOrEqual(8);
    }
  });

  it("con un solo corte no hay qué sacar", () => {
    expect(ctx.asado.sacables(products, ["Vacío"], 2)).toEqual([]);
  });

  it("sin cortes elegidos no propone nada", () => {
    expect(short([], 8)).toEqual({ lines: [], cubiertas: 0 });
  });
});

describe("armado de la carne", () => {
  it("reemplaza la carne y deja los acompañamientos", () => {
    const id = ctx.asado.startAsadoTicket();
    ctx.store.changeQty("vacuno", find("vacuno", "Vacío"), "kilo", 9);
    ctx.store.changeQty("provoleta", find("provoleta", "Provoleta"), "unidad", 4);
    ctx.asado.fillMeat(id, [
      { catKey: "vacuno", item: find("vacuno", "Asado del Medio"), mode: "kilo", qty: 4, preparacion: "Sin manipular" },
    ]);
    expect(ctx.store.getTicketEntries(id).map((e) => `${e.product.name}|${e.qty}`)).toEqual(["Asado del Medio|4", "Provoleta|4"]);
    expect(ctx.asado.computeProgress(id, 8).cubiertas).toBe(4);
  });

  it("volver a armar el asado no duplica el ticket", () => {
    const id = ctx.asado.startAsadoTicket();
    ctx.store.changeQty("vacuno", find("vacuno", "Vacío"), "kilo", 3);
    expect(ctx.asado.startAsadoTicket()).toBe(id);
  });
});
