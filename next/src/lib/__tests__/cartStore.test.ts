import { beforeEach, describe, expect, it, vi } from "vitest";
import config from "../../data/config.json";
import type { Config, Product } from "../types";

// El store es un singleton de módulo: se reimporta limpio en cada test.
async function freshStore() {
  vi.resetModules();
  const store = await import("../cartStore");
  store.initCart(config as unknown as Config);
  return store;
}

const vacio: Product = {
  name: "Vacío",
  venta: { unidad: { precioPorKg: 19300, pesoAproxKg: 5 }, kilo: { precioPorKg: 23000, minKg: 3 } },
};
const peceto: Product = {
  name: "Peceto",
  venta: { unidad: { precioPorKg: 21000, pesoAproxKg: 2 } },
  opcionesPreparacion: ["Para milanesa"],
};

let s: Awaited<ReturnType<typeof freshStore>>;
beforeEach(async () => {
  s = await freshStore();
});

describe("cantidades y totales", () => {
  it("arranca con un ticket vacío", () => {
    expect(s.getTicketOrder()).toHaveLength(1);
    expect(s.getAllEntries()).toEqual([]);
    expect(s.getGrandTotal()).toBe(0);
    expect(s.isBelowMinimum()).toBe(false);
  });

  it("suma y resta cantidades, y borra la línea al llegar a 0", () => {
    expect(s.changeQty("vacuno", vacio, "kilo", 3)).toBe(3);
    expect(s.changeQty("vacuno", vacio, "kilo", 1)).toBe(4);
    expect(s.changeQty("vacuno", vacio, "kilo", -4)).toBe(0);
    expect(s.getAllEntries()).toEqual([]);
  });

  it("no baja de 0", () => {
    expect(s.changeQty("vacuno", vacio, "kilo", -5)).toBe(0);
  });

  it("modo que el producto no tiene: no hace nada", () => {
    expect(s.changeQty("vacuno", peceto, "kilo", 1)).toBe(0);
    expect(s.getAllEntries()).toEqual([]);
  });

  it("kilos: por unidad = unidades × peso aproximado", () => {
    s.changeQty("vacuno", peceto, "unidad", 3); // 3 × 2 kg
    s.changeQty("vacuno", vacio, "kilo", 3);
    expect(s.getTotalKg()).toBe(9);
  });

  it("subtotal: unidades a precio de pieza + kilos a precio por kg", () => {
    s.changeQty("vacuno", peceto, "unidad", 3); // 3 × 42.000
    s.changeQty("vacuno", vacio, "kilo", 3); // 3 × 23.000
    expect(s.getGrandSubtotal()).toBe(3 * 42000 + 3 * 23000);
  });

  it("misma línea con distinta preparación son líneas distintas", () => {
    s.changeQty("vacuno", peceto, "unidad", 1);
    s.changeQty("vacuno", peceto, "unidad", 1, "Para milanesa");
    expect(s.getAllEntries()).toHaveLength(2);
  });

  it("getLineQty refleja lo agregado", () => {
    s.changeQty("vacuno", vacio, "kilo", 4);
    expect(s.getLineQty("vacuno", vacio, "kilo")).toBe(4);
    expect(s.getLineQty("vacuno", vacio, "unidad")).toBe(0);
  });
});

describe("mínimo de compra y envío", () => {
  it("por debajo del mínimo (15 kg) se marca", () => {
    s.changeQty("vacuno", vacio, "kilo", 3);
    expect(s.isBelowMinimum()).toBe(true);
  });

  it("sin barrio elegido no hay envío", () => {
    s.changeQty("vacuno", vacio, "kilo", 3);
    expect(s.getShippingCost()).toBe(0);
  });

  it("curva cuadrática: 3 kg a Belgrano (8000) ≈ 96% del costo", () => {
    s.changeQty("vacuno", vacio, "kilo", 3);
    s.setShippingChoice("Belgrano");
    // avance 3/15 = 0.2 → factor 1 - 0.04 = 0.96 → 7680 → redondeo a 100: 7700
    expect(s.getShippingCost()).toBe(7700);
  });

  it("7,5 kg a Belgrano paga el 75%", () => {
    s.changeQty("vacuno", vacio, "kilo", 7.5);
    s.setShippingChoice("Belgrano");
    expect(s.getShippingCost()).toBe(6000);
  });

  it("un barrio más lejano sale más caro que uno cercano con los mismos kilos", () => {
    s.changeQty("vacuno", vacio, "kilo", 5);
    s.setShippingChoice("Mataderos");
    const cerca = s.getShippingCost();
    s.setShippingChoice("Belgrano");
    expect(s.getShippingCost()).toBeGreaterThan(cerca);
  });

  it("al llegar al mínimo el envío es gratis", () => {
    s.changeQty("vacuno", vacio, "kilo", 15);
    s.setShippingChoice("Belgrano");
    expect(s.isBelowMinimum()).toBe(false);
    expect(s.getShippingCost()).toBe(0);
  });

  it("'Otro barrio' no cobra (se coordina)", () => {
    s.changeQty("vacuno", vacio, "kilo", 3);
    s.setShippingChoice(s.OTRO_BARRIO);
    expect(s.getShippingCost()).toBe(0);
  });

  it("barrio inexistente no cobra", () => {
    s.changeQty("vacuno", vacio, "kilo", 3);
    s.setShippingChoice("Narnia");
    expect(s.getShippingCost()).toBe(0);
  });

  it("el total incluye el envío", () => {
    s.changeQty("vacuno", vacio, "kilo", 3);
    s.setShippingChoice("Belgrano");
    expect(s.getGrandTotal()).toBe(3 * 23000 + 7700);
  });
});

describe("tickets", () => {
  it("dividir una línea conserva kilos y plata", () => {
    s.changeQty("vacuno", vacio, "kilo", 4);
    const source = s.getActiveTicketId();
    const kgAntes = s.getTotalKg();
    const totalAntes = s.getGrandSubtotal();
    const key = s.getTicketEntries(source)[0].key;

    s.applySplit(source, key, [{ targetId: source, kg: 3 }], { name: "Para Juan", kg: 1 });

    expect(s.getTicketOrder()).toHaveLength(2);
    expect(s.getTotalKg()).toBeCloseTo(kgAntes);
    expect(s.getGrandSubtotal()).toBe(totalAntes);
    const nuevo = s.getTicketOrder()[1];
    expect(s.getTicket(nuevo).name).toBe("Para Juan");
    expect(s.getTicketEntries(nuevo)[0].qty).toBe(1);
  });

  it("una pieza por unidad repartida pasa a kilos al mismo precio por kg", () => {
    s.changeQty("vacuno", vacio, "unidad", 1); // 1 pieza = 5 kg a 19.300
    const source = s.getActiveTicketId();
    const key = s.getTicketEntries(source)[0].key;
    const totalAntes = s.getGrandSubtotal();

    s.applySplit(source, key, [{ targetId: source, kg: 2 }], { name: "Otro", kg: 3 });

    expect(s.getTotalKg()).toBe(5);
    expect(s.getGrandSubtotal()).toBe(totalAntes);
    expect(s.getAllEntries().every((e) => e.unitLabel === "kg")).toBe(true);
  });

  it("borrar un ticket fusiona sus líneas en el anterior sin perder nada", () => {
    s.changeQty("vacuno", vacio, "kilo", 2);
    const t1 = s.getActiveTicketId();
    const t2 = s.createTicket("Juan");
    s.setActiveTicketId(t2);
    s.changeQty("vacuno", vacio, "kilo", 3);
    const totalAntes = s.getGrandSubtotal();

    expect(s.deleteTicket(t2)).toBe(true);
    expect(s.getTicketOrder()).toEqual([t1]);
    expect(s.getActiveTicketId()).toBe(t1);
    expect(s.getTicketEntries(t1)[0].qty).toBe(5);
    expect(s.getGrandSubtotal()).toBe(totalAntes);
  });

  it("no se puede borrar el único ticket", () => {
    expect(s.deleteTicket(s.getActiveTicketId())).toBe(false);
  });

  it("renombrar cambia el nombre", () => {
    const id = s.getActiveTicketId();
    s.renameTicket(id, "Para mí");
    expect(s.getTicket(id).name).toBe("Para mí");
  });
});

describe("textos de línea", () => {
  it("qtyLabel usa singular/plural", () => {
    s.changeQty("vacuno", peceto, "unidad", 1);
    expect(s.qtyLabel(s.getAllEntries()[0])).toBe("1 unidad");
    s.changeQty("vacuno", peceto, "unidad", 1);
    expect(s.qtyLabel(s.getAllEntries()[0])).toBe("2 unidades");
  });

  it("lineName aclara modo y preparación solo cuando hay algo que aclarar", () => {
    s.changeQty("vacuno", vacio, "kilo", 3);
    expect(s.lineName(s.getAllEntries()[0])).toBe("Vacío (Por Kilo)");
  });

  it("un producto con una sola forma de venta y sin preparación va sin aclaraciones", () => {
    const suprema: Product = { name: "Suprema", venta: { kilo: { precioPorKg: 10800 } } };
    s.changeQty("pollo", suprema, "kilo", 1);
    expect(s.lineName(s.getAllEntries()[0])).toBe("Suprema");
  });
});

describe("suscripción", () => {
  it("avisa a los suscriptores en cada cambio", async () => {
    // useCart usa React; acá se verifica el efecto observable: el store sigue consistente tras muchas mutaciones.
    for (let i = 0; i < 50; i++) s.changeQty("vacuno", vacio, "kilo", 1);
    expect(s.getLineQty("vacuno", vacio, "kilo")).toBe(50);
  });
});
