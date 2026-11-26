import { describe, expect, it } from "vitest";
import { getMode, getSaleModes, money } from "../pricing";
import { DEFAULT_OPTION, getOptions, hasChoice } from "../preparation";
import type { Product } from "../types";

const vacio: Product = {
  name: "Vacío",
  venta: { unidad: { precioPorKg: 19300, pesoAproxKg: 5 }, kilo: { precioPorKg: 23000, minKg: 3 } },
};
const asado: Product = {
  name: "Asado del Medio",
  venta: { kilo: { precioPorKg: 19900 }, unidad: { precioPorKg: 18500, pesoAproxKg: 7, nombre: "Ventana" } },
  opcionesPreparacion: ["Cortado a banderita"],
};
const suprema: Product = { name: "Suprema", venta: { kilo: { precioPorKg: 10800 } } };

describe("getSaleModes", () => {
  it("devuelve kilo antes que unidad, sin importar el orden del JSON", () => {
    expect(getSaleModes(vacio).map((m) => m.key)).toEqual(["kilo", "unidad"]);
  });

  it("modo kilo: mínimo y detalle", () => {
    const kilo = getMode(vacio, "kilo")!;
    expect(kilo.minQty).toBe(3);
    expect(kilo.unitPrice).toBe(23000);
    expect(kilo.detail).toContain("mín. 3 kg");
  });

  it("modo kilo sin minKg arranca en 1 y no muestra mínimo", () => {
    const kilo = getMode(suprema, "kilo")!;
    expect(kilo.minQty).toBe(1);
    expect(kilo.detail).not.toContain("mín.");
  });

  it("modo unidad: precio de la pieza = precio por kg × peso aproximado", () => {
    const unidad = getMode(vacio, "unidad")!;
    expect(unidad.unitPrice).toBe(19300 * 5);
    expect(unidad.pesoAproxKg).toBe(5);
    expect(unidad.unitLabel).toBe("unidad");
  });

  it("usa el alias de la pieza entera cuando existe", () => {
    expect(getMode(asado, "unidad")!.aliasName).toBe("Ventana");
    expect(getMode(vacio, "unidad")!.aliasName).toBeNull();
  });

  it("un producto solo por kilo no tiene modo unidad", () => {
    expect(getMode(suprema, "unidad")).toBeNull();
  });

  it("un producto sin venta no tiene modos", () => {
    expect(getSaleModes({ name: "X", venta: {} })).toEqual([]);
  });
});

describe("money", () => {
  it("formatea en pesos argentinos sin decimales", () => {
    const text = money(19900).replace(/\s/g, " ");
    expect(text).toContain("19.900");
    expect(text).toContain("$");
    expect(text).not.toContain(",");
  });
});

describe("preparación", () => {
  it("el default siempre va primero", () => {
    expect(getOptions(asado)).toEqual([DEFAULT_OPTION, "Cortado a banderita"]);
  });
  it("hasChoice solo es true si hay algo más que el default", () => {
    expect(hasChoice(asado)).toBe(true);
    expect(hasChoice(suprema)).toBe(false);
  });
});
