import { describe, expect, it } from "vitest";
import { filterCategory, normalize } from "../search";
import type { Category } from "../types";

const cat: Category = {
  label: "Vacuno",
  items: [
    { name: "Vacío", cut: "Cortes magros", venta: {} },
    { name: "Peceto", cut: "Para milanesa", venta: {} },
    { name: "Nalga", cut: "Para milanesa", venta: {} },
  ],
};

describe("búsqueda", () => {
  it("ignora acentos y mayúsculas", () => {
    expect(normalize("  VACÍO ")).toBe("vacio");
    expect(filterCategory(cat, "vacio").items.map((i) => i.name)).toEqual(["Vacío"]);
  });

  it("busca también en el tipo de corte", () => {
    expect(filterCategory(cat, "milanesa").items.map((i) => i.name)).toEqual(["Peceto", "Nalga"]);
  });

  it("sin texto devuelve todo y sin coincidencias devuelve vacío", () => {
    expect(filterCategory(cat, "").items).toHaveLength(3);
    expect(filterCategory(cat, "zzz").items).toHaveLength(0);
  });
});
