import { describe, expect, it } from "vitest";
import productsData from "@/data/products.json";
import { draftTotals, mergeLines } from "../orderDraft";
import { parseOrder } from "../orderParser";
import type { Products } from "../types";

const products = productsData.categories as unknown as Products;
const parse = (t: string) => parseOrder(t, products);
const short = (t: string) => parse(t).lines.map((l) => `${l.item.name}|${l.mode}|${l.qty}|${l.preparacion}`);
const S = "Sin manipular";

describe("parseOrder: pedidos claros", () => {
  it("varios productos en una frase", () => {
    expect(short("Hola, quiero 3 kilos de vacío, 2 pecetos para milanesa y una provoleta")).toEqual([
      `Vacío|kilo|3|${S}`,
      "Peceto|unidad|2|Para milanesa",
      `Provoleta|unidad|1|${S}`,
    ]);
  });
  it("cantidad después del producto y sin separadores", () => {
    expect(short("nalga 2kg milanesa")).toEqual(["Nalga|kilo|2|Milanesa"]);
    expect(short("2 kg de suprema 3 kg de molleja")).toEqual([`Suprema|kilo|2|${S}`, `Molleja|kilo|3|${S}`]);
    expect(short("vacio, 4 kilos")).toEqual([`Vacío|kilo|4|${S}`]);
  });
  it("números en palabras, 'y medio' y docenas", () => {
    expect(short("dos kilos de picada")).toEqual([`Picada Especial|kilo|2|${S}`]);
    expect(short("media docena de chorizos premium")).toEqual([`Chorizo Puro Cerdo Premium|unidad|6|${S}`]);
    expect(short("dos provoletas")).toEqual([`Provoleta|unidad|2|${S}`]);
  });
  it("'un vacío' es la pieza y 'ventana' es el asado entero", () => {
    expect(short("un vacío")).toEqual([`Vacío|unidad|1|${S}`]);
    expect(short("una ventana")).toEqual([`Asado del Medio|unidad|1|${S}`]);
  });
  it("preparaciones con números no se confunden con la cantidad", () => {
    expect(short("4 kg de asado cortado a 3 dedos")).toEqual(["Asado del Medio|kilo|4|Cortado a 3 dedos"]);
  });
  it("'picada' después de un roastbeef es la preparación", () => {
    expect(short("2 kg de roastbeef picada")).toEqual(["Roastbeef|kilo|2|Picada"]);
  });
  it("distingue nombres parecidos", () => {
    expect(short("1 kg de bola de lomo")).toEqual([`Bola de Lomo|kilo|1|${S}`]);
    expect(short("un lomo")).toEqual([`Lomo Premium|unidad|1|${S}`]);
    expect(short("2 kg de bife de chorizo")).toEqual([`Bife de Chorizo|kilo|2|${S}`]);
    expect(short("2 kg de churrasquito de pollo")).toEqual([`Churrasquito de Pollo|kilo|2|${S}`]);
    expect(short("2 kg de pata y muslo")).toEqual([`Pata / Muslo|kilo|2|${S}`]);
  });
});

describe("parseOrder: reglas de venta", () => {
  const plainSpaces = (s: string) => s.replace(/[^\S\n]/g, " ");
  it("1 kilo de vacío: no se anota, explica el mínimo y cómo cambia el precio", () => {
    for (const text of ["quiero 1 kilo vacio", "un kilo de vacío", "1 de vacío"]) {
      const r = parse(text);
      expect(r.lines, text).toEqual([]);
      const explanation = plainSpaces(r.questions[0].text);
      expect(explanation).toContain("mínimo es 3 kg a $ 23.000 / kg: $ 69.000");
      expect(explanation).toContain("~5 kg a $ 19.300 / kg: unos $ 96.500");
      expect(explanation).toContain("$ 3.700 menos");
      expect(r.questions[0].choices.map((c) => [c.line.mode, c.line.qty])).toEqual([["kilo", 3], ["unidad", 1]]);
    }
  });
  it("menos del mínimo de 1 kg o de una pieza también se explica", () => {
    expect(parse("medio kilo de molleja").questions[0].text).toContain("mínimo es 1 kg");
    expect(parse("700 gramos de molleja").lines).toEqual([]);
    const peceto = parse("1 kg de peceto para milanesa");
    expect(peceto.lines).toEqual([]);
    expect(peceto.questions[0].text).toContain("solo por pieza");
    expect(peceto.questions[0].choices[0].line).toMatchObject({ mode: "unidad", qty: 1, preparacion: "Para milanesa" });
  });
  it("sumar a lo ya anotado no rompe el mínimo", () => {
    const draft = parse("3 kg de vacío").lines;
    expect(parseOrder("sumale 1 kilo de vacío", products, draft).lines[0].qty).toBe(1);
  });
  it("las fracciones por encima del mínimo suben al entero y se avisa", () => {
    const r = parse("un kilo y medio de molleja");
    expect(r.lines[0].qty).toBe(2);
    expect(r.notes[0]).toContain("enteras");
  });
  it("kilos de un corte que va por pieza", () => {
    const r = parse("4 kg de peceto");
    expect(r.lines[0]).toMatchObject({ mode: "unidad", qty: 2 });
    expect(r.notes[0]).toContain("por pieza");
  });
});

describe("parseOrder: lo que hay que preguntar", () => {
  it("nombre ambiguo", () => {
    const r = parse("6 chorizos");
    expect(r.lines).toEqual([]);
    expect(r.questions[0].choices).toHaveLength(3);
    expect(r.questions[0].choices[0].line).toMatchObject({ mode: "unidad", qty: 6 });
  });
  it("cifra sin unidad en un corte que va por kilo o por pieza", () => {
    const r = parse("2 de vacio");
    expect(r.lines).toEqual([]);
    expect(r.questions[0].choices.map((c) => c.line.mode)).toEqual(["kilo", "unidad"]);
  });
  it("sin cantidad", () => {
    const r = parse("quiero molleja");
    expect(r.lines).toEqual([]);
    expect(r.questions[0].choices.length).toBeGreaterThan(0);
  });
  it("lo que no está en la lista se informa; los saludos se ignoran", () => {
    expect(parse("2 kg de salmón").unknown).toHaveLength(1);
    expect(parse("hola buenas, quiero hacer un pedido")).toEqual({ lines: [], questions: [], notes: [], unknown: [] });
  });
});

describe("borrador", () => {
  it("acumula la misma combinación y calcula el total", () => {
    const draft = mergeLines(parse("2 kg de molleja").lines, parse("1 kg de molleja").lines);
    expect(draft).toHaveLength(1);
    expect(draftTotals(draft)).toEqual({ total: 81000, kg: 3 });
  });
});
