import { describe, expect, it } from "vitest";
import asesor from "@/data/asesor.json";
import productsData from "@/data/products.json";
import { advise, asadoPortion, matchRecipes, readPeople, recipeAdvice, suggestExtras, type Memory } from "../advisor";
import type { DraftLine } from "../orderParser";
import { recipes } from "../recipes";
import { getMode } from "../pricing";
import { getOptions } from "../preparation";
import type { Products } from "../types";

const products = productsData.categories as unknown as Products;
const items = Object.values(products).flatMap((c) => c.items);
const ask = (text: string, memory: Memory = {}, draft: DraftLine[] = []) => advise(text, products, memory, draft);
const short = (lines?: DraftLine[]) => lines?.map((l) => `${l.item.name}|${l.mode}|${l.qty}`);

describe("asesor.json", () => {
  it("las recetas usan productos y preparaciones reales y son cortas", () => {
    expect(new Set(recipes.map((r) => r.id)).size).toBe(recipes.length);
    expect(new Set(recipes.map((r) => r.nombre)).size).toBe(recipes.length);
    for (const r of recipes) {
      const item = items.find((i) => i.name === r.producto);
      expect(item, r.producto).toBeDefined();
      if (r.preparacion) expect(getOptions(item!)).toContain(r.preparacion);
      expect(r.pasos.length).toBeLessThanOrEqual(3);
      for (const step of r.pasos) expect(step.length, step).toBeLessThanOrEqual(140);
      expect(recipeAdvice(products, r, 6).text.length).toBeLessThan(500);
    }
  });
  it("los extras y cortes de asado existen", () => {
    for (const name of [...asesor.porciones.asadoCortes, ...asesor.porciones.extrasAsado.map((e) => e.producto)]) {
      expect(items.some((i) => i.name === name), name).toBe(true);
    }
  });
  it("ninguna receta propone menos de lo que se puede vender", () => {
    for (const r of recipes) {
      for (const n of [1, 2, 4, 12]) {
        const line = recipeAdvice(products, r, n).proposal![0];
        expect(line.qty).toBeGreaterThanOrEqual(getMode(line.item, line.mode)!.minQty);
        expect(Number.isInteger(line.qty)).toBe(true);
      }
    }
  });
});

describe("guía de cocina", () => {
  const names = Object.values(productsData.categories).flatMap((c) => c.items.map((i) => i.name));
  it("nombra cortes del catálogo y ninguno va y se evita a la vez", () => {
    for (const p of asesor.guia.platos) {
      for (const name of [...p.cortes, ...p.evitar]) expect(names, `${p.plato}: ${name}`).toContain(name);
      expect(p.cortes.filter((c) => p.evitar.includes(c))).toEqual([]);
    }
  });
});

describe("recetas", () => {
  it("vacío a la parrilla para 2: propone el mínimo de 3 kg y lo explica", () => {
    const a = ask("pasame una receta de vacío a la parrilla para 2 personas")!;
    expect(short(a.proposal)).toEqual(["Vacío|kilo|3"]);
    expect(a.text).toContain("mínimo por kilo es 3 kg");
    expect(a.text).toContain("rinde para unas 5");
  });
  it("arroz con pollo: receta con la carne justa, pedida de distintas formas", () => {
    for (const text of ["quiero hacer un arroz con pollo", "arroz con pollo", "receta de arroz con pollo"]) {
      const a = ask(text)!;
      expect(a.text, text).toContain("arroz, cebolla");
      expect(short(a.proposal), text).toEqual(["Pata / Muslo|kilo|2"]);
    }
  });
  it("si hace falta menos que el mínimo lo avisa, y recalcula al decir cuántos son", () => {
    const first = ask("voy a hacer arroz con pollo")!;
    const second = ask("somos 2", first.memory)!;
    expect(short(second.proposal)).toEqual(["Pata / Muslo|kilo|1"]);
    expect(second.text).toContain("mínimo por kilo es 1 kg");
  });
  it("poco chorizo para un guiso se vende suelto", () => {
    expect(short(ask("receta de guiso de lentejas con chorizo para 4")!.proposal)).toEqual([
      "Chorizo Puro Cerdo|unidad|3",
    ]);
  });
  it("sin cantidad de personas calcula para 4 y lo pregunta", () => {
    const a = ask("como hago una bondiola al horno?")!;
    expect(short(a.proposal)).toEqual(["Bondiola|unidad|1"]);
    expect(a.text).toContain("Si son otra cantidad");
  });
  it("si hay varias, deja elegir y la elección trae esa receta", () => {
    const a = ask("receta de milanesas")!;
    expect(a.replies).toHaveLength(2);
    expect(a.proposal).toBeUndefined();
    expect(short(ask(a.replies![1], a.memory)!.proposal)![0]).toContain("Suprema");
  });
  it("receta pegada: toma solo nuestros cortes y respeta el mínimo", () => {
    const a = ask("Receta casera. Ingredientes: 1 kg de vacío, 2 cebollas, 1 morrón, sal y pimienta")!;
    expect(short(a.proposal)).toEqual(["Vacío|kilo|3"]);
    expect(a.text).not.toContain("cebolla");
  });
});

describe("consejos de cantidad", () => {
  it("asado para 12: se reparte en dos cortes, con más peso el que tiene hueso", () => {
    const a = ask("somos 12 para un asado")!;
    expect(short(a.proposal)).toEqual(["Asado del Medio|kilo|6", "Vacío|kilo|4"]);
    expect(a.text).toContain("1 kg de Asado del Medio y 550 g de Vacío");
  });
  it("asado para 8: dos cortes con margen y extras, sin agregar nada solo", () => {
    const a = ask("somos 8 para un asado, cuanta carne llevo?")!;
    expect(short(a.proposal)).toEqual(["Asado del Medio|kilo|4", "Vacío|kilo|3"]);
    expect(a.extras!.map((e) => `${e.line.item.name}|${e.line.qty}`)).toContain("Chorizo Puro Cerdo|8");
  });
  it("bases: con hueso 1 kg por persona, magros 550 g", () => {
    expect(asadoPortion("Cortes con hueso")).toBe(1);
    expect(asadoPortion("Cortes magros")).toBe(0.55);
    // La barrita de "Calcular asado" usa 1 kg para los mismos cortes con hueso.
    const bone = items.filter((i) => i.cut === "Cortes con hueso");
    expect(bone.map((i) => i.indiceAsado)).toEqual(bone.map(() => 1));
    expect(items.find((i) => i.name === "Vacío")!.indiceAsado).toBe(0.5);
    expect(short(ask("receta de asado a la parrilla para 5")!.proposal)).toEqual(["Asado del Medio|kilo|5"]);
  });
  it("asado para 3: un solo corte", () => {
    expect(short(ask("asado para 3 personas")!.proposal)).toEqual(["Asado del Medio|kilo|3"]);
  });
  it("pregunta lo que falta y recuerda lo respondido", () => {
    const first = ask("tengo una comida y no se cuanta carne llevar")!;
    expect(first.memory.waiting).toBe("people");
    const second = ask("6", first.memory)!;
    expect(second.memory).toMatchObject({ people: 6, waiting: "topic" });
    expect(short(ask("Asado", second.memory)!.proposal)).toEqual(["Asado del Medio|kilo|6"]);
    expect(ask("Milanesas", second.memory)!.replies).toHaveLength(2);
    expect(short(ask("Estofado", second.memory)!.proposal)).toEqual(["Paleta|kilo|2"]);
  });
  it("primero el asado y después las personas", () => {
    const first = ask("quiero hacer un asado")!;
    expect(first.memory.waiting).toBe("people");
    expect(short(ask("somos diez", first.memory)!.proposal)).toEqual(["Asado del Medio|kilo|5", "Vacío|kilo|3"]);
  });
  it("lee personas sin confundirlas con kilos", () => {
    expect(readPeople("somos 12")).toBe(12);
    expect(readPeople("para seis personas")).toBe(6);
    expect(readPeople("para 3 kg")).toBeUndefined();
  });
  it("los pedidos comunes no pasan por el asesor", () => {
    for (const text of ["3 kilos de vacío", "quiero asado", "una provoleta", "1 kilo vacio", "3 kg de vacío para el asado", "6 chorizos para el asado", "2 kg de asado", "hola"]) {
      expect(ask(text), text).toBeNull();
    }
  });
  it("sugiere solo lo que falta", () => {
    const draft = ask("somos 4 para un asado")!.extras!.slice(0, 1).map((e) => e.line);
    expect(suggestExtras(products, draft).some((e) => e.line.item === draft[0].item)).toBe(false);
    expect(ask("no sé qué más puedo agregar", {}, draft)!.extras!.length).toBeGreaterThan(0);
  });
  it("matchRecipes sin coincidencias", () => {
    expect(matchRecipes("salmon")).toEqual([]);
  });
});
