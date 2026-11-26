import { beforeEach, describe, expect, it, vi } from "vitest";
import config from "../../data/config.json";
import type { Config, Product } from "../types";

const pechito: Product = {
  name: "Pechito de Cerdo",
  venta: { kilo: { precioPorKg: 8000, minKg: 3 } },
};
const peceto: Product = {
  name: "Peceto",
  venta: { unidad: { precioPorKg: 21000, pesoAproxKg: 2 } },
  opcionesPreparacion: ["Para milanesa"],
};

async function setup() {
  vi.resetModules();
  const store = await import("../cartStore");
  store.initCart(config as unknown as Config);
  const purchase = await import("../purchase");
  const { getSaleModes } = await import("../pricing");
  return { store, purchase, getSaleModes };
}

let ctx: Awaited<ReturnType<typeof setup>>;
beforeEach(async () => {
  ctx = await setup();
});

describe("compra con mínimo", () => {
  it("la primera vez salta directo al mínimo (3 kg)", () => {
    const [mode] = ctx.getSaleModes(pechito);
    expect(ctx.purchase.addOrIncrement("cerdo", pechito, mode, "Sin manipular")).toBe(3);
  });

  it("después suma de a 1", () => {
    const [mode] = ctx.getSaleModes(pechito);
    ctx.purchase.addOrIncrement("cerdo", pechito, mode, "Sin manipular");
    expect(ctx.purchase.addOrIncrement("cerdo", pechito, mode, "Sin manipular")).toBe(4);
  });

  it("al restar estando en el mínimo baja directo a 0", () => {
    const [mode] = ctx.getSaleModes(pechito);
    ctx.purchase.addOrIncrement("cerdo", pechito, mode, "Sin manipular");
    expect(ctx.purchase.decrementRespectingMin("cerdo", pechito, mode, "Sin manipular")).toBe(0);
    expect(ctx.store.getAllEntries()).toEqual([]);
  });

  it("por encima del mínimo resta de a 1", () => {
    const [mode] = ctx.getSaleModes(pechito);
    ctx.purchase.addOrIncrement("cerdo", pechito, mode, "Sin manipular");
    ctx.purchase.increment("cerdo", pechito, mode, "Sin manipular");
    expect(ctx.purchase.decrementRespectingMin("cerdo", pechito, mode, "Sin manipular")).toBe(3);
  });
});

describe("combinaciones modo + preparación", () => {
  it("lista solo las combinaciones con cantidad y calcula el subtotal", () => {
    const modes = ctx.getSaleModes(peceto);
    const [mode] = modes;
    ctx.purchase.addOrIncrement("vacuno", peceto, mode, "Sin manipular");
    ctx.purchase.addOrIncrement("vacuno", peceto, mode, "Para milanesa");
    ctx.purchase.increment("vacuno", peceto, mode, "Para milanesa");

    const combos = ctx.purchase.activeCombos("vacuno", peceto, modes);
    expect(combos).toEqual([
      { modeKey: "unidad", preparacion: "Sin manipular", qty: 1 },
      { modeKey: "unidad", preparacion: "Para milanesa", qty: 2 },
    ]);
    expect(ctx.purchase.comboTotal(combos, modes)).toBe(3 * 42000);
  });

  it("qtyText usa singular/plural y kg", () => {
    const [unidad] = ctx.getSaleModes(peceto);
    const [kilo] = ctx.getSaleModes(pechito);
    expect(ctx.purchase.qtyText(unidad, 1)).toBe("1 unidad");
    expect(ctx.purchase.qtyText(unidad, 3)).toBe("3 unidades");
    expect(ctx.purchase.qtyText(kilo, 4)).toBe("4 kg");
  });
});
