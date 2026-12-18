import { describe, expect, it } from "vitest";
import products from "../../data/products.json";
import config from "../../data/config.json";
import { adminStatus } from "../adminAccess";
import {
  adjustPrice,
  applyBulk,
  invalidBulk,
  previewBulk,
  cleanCatalog,
  moveItem,
  slugCategoryKey,
  validateCatalog,
  validateConfig,
} from "../catalogAdmin";
import type { Config, Products } from "../types";

const catalog = products.categories as unknown as Products;

describe("catálogo admin", () => {
  it("el catálogo actual del sitio es válido", () => {
    expect(validateCatalog(catalog)).toEqual([]);
  });

  it("la config actual del sitio es válida", () => {
    expect(validateConfig(config as Config)).toEqual([]);
  });

  it("rechaza cortes sin nombre, sin precio o repetidos", () => {
    const bad: Products = {
      a: {
        label: "A",
        items: [
          { name: "", venta: { kilo: { precioPorKg: 10 } } },
          { name: "Vacío", venta: {} },
          { name: "Nalga", venta: { kilo: { precioPorKg: 0 } } },
          { name: "nalga", venta: { unidad: { precioPorKg: 5, pesoAproxKg: 0 } } },
        ],
      },
    };
    const errors = validateCatalog(bad);
    expect(errors.length).toBeGreaterThanOrEqual(5);
    expect(errors.join(" ")).toMatch(/sin nombre/);
    expect(errors.join(" ")).toMatch(/repetido/);
    expect(errors.join(" ")).toMatch(/peso de la pieza/);
  });

  it("valida el WhatsApp y los barrios", () => {
    const bad = { ...(config as Config), whatsappNumber: "11 6624", barrios: [{ nombre: "X", costoEnvio: -1 }] };
    expect(validateConfig(bad).length).toBe(2);
  });

  it("mueve cortes sin salirse de la lista", () => {
    expect(moveItem([1, 2, 3], 1, -1)).toEqual([2, 1, 3]);
    expect(moveItem([1, 2, 3], 0, -1)).toEqual([1, 2, 3]);
    expect(moveItem([1, 2, 3], 2, 1)).toEqual([1, 2, 3]);
  });

  it("arma la clave de categoría sin tildes ni espacios", () => {
    expect(slugCategoryKey("Cordero Patagónico")).toBe("cordero-patagonico");
  });

  it("al limpiar no quedan undefined ni textos vacíos", () => {
    const dirty: Products = {
      a: { label: " A ", items: [{ name: " Nalga ", cut: " ", min: "", venta: { kilo: { precioPorKg: 5, minKg: undefined } } }] },
    };
    const clean = cleanCatalog(dirty);
    expect(clean.a.label).toBe("A");
    expect(clean.a.items[0]).toEqual({ name: "Nalga", venta: { kilo: { precioPorKg: 5 } }, indiceAsado: undefined } as never);
    expect("cut" in clean.a.items[0]).toBe(false);
  });
});

describe("ajuste masivo de precios", () => {
  const cat: Products = {
    v: {
      label: "Vacuno",
      items: [
        { name: "Vacío", venta: { kilo: { precioPorKg: 23000 }, unidad: { precioPorKg: 19300, pesoAproxKg: 3 } } },
        { name: "Peceto", venta: { unidad: { precioPorKg: 21000, pesoAproxKg: 2 } } },
        { name: "Nalga", venta: { kilo: { precioPorKg: 21000 } } },
      ],
    },
  };
  const base = { target: "ambos" as const, roundTo: 100 };

  it("suma pesos exactos y porcentajes redondeados", () => {
    expect(adjustPrice(19900, { unit: "pesos", amount: 1000, roundTo: 0 })).toBe(20900);
    expect(adjustPrice(19900, { unit: "porcentaje", amount: 10, roundTo: 100 })).toBe(21900);
    expect(adjustPrice(19300, { unit: "porcentaje", amount: 7, roundTo: 100 })).toBe(20700);
    expect(adjustPrice(20000, { unit: "porcentaje", amount: -15, roundTo: 100 })).toBe(17000);
  });

  it("la vista previa solo toca lo elegido y respeta kilo/pieza", () => {
    const ch = previewBulk(cat, ["v:0", "v:1"], { ...base, unit: "pesos", amount: 500 });
    expect(ch.map((c) => `${c.name}:${c.field}:${c.after}`)).toEqual(["Vacío:kilo:23500", "Vacío:unidad:19800", "Peceto:unidad:21500"]);
    const soloKilo = previewBulk(cat, ["v:0", "v:1", "v:2"], { ...base, target: "kilo", unit: "pesos", amount: 500 });
    expect(soloKilo.map((c) => c.name)).toEqual(["Vacío", "Nalga"]);
  });

  it("aplica sobre una copia y no toca el original", () => {
    const ch = previewBulk(cat, ["v:2"], { ...base, unit: "porcentaje", amount: 10 });
    const next = applyBulk(cat, ch);
    expect(next.v.items[2].venta.kilo?.precioPorKg).toBe(23100);
    expect(cat.v.items[2].venta.kilo?.precioPorKg).toBe(21000);
  });

  it("marca los precios que quedarían en cero o negativos", () => {
    const ch = previewBulk(cat, ["v:2"], { ...base, unit: "pesos", amount: -30000 });
    expect(invalidBulk(ch)).toHaveLength(1);
  });
});

describe("acceso al panel", () => {
  const ok = "tomasaluch.ar@gmail.com";
  it("solo entra el admin con el correo verificado", () => {
    expect(adminStatus({ email: ok, emailVerified: true })).toBe("admin");
    expect(adminStatus({ email: " Tomasaluch.AR@gmail.com ", emailVerified: true })).toBe("admin");
    expect(adminStatus({ email: ok, emailVerified: false })).toBe("sin-verificar");
    expect(adminStatus({ email: "otro@gmail.com", emailVerified: true })).toBe("otra-cuenta");
    expect(adminStatus(null)).toBe("sin-sesion");
  });
});
