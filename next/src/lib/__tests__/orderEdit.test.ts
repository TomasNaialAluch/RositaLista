import { describe, expect, it } from "vitest";
import data from "@/data/products.json";
import { normalize } from "../search";
import { parseOrder } from "../orderParser";
import { askIfRepeated, removeFromOrder, replaceInOrder } from "../orderEdit";
import type { Products } from "../types";

const products = data.categories as unknown as Products;
const plain = (t: string) => normalize(t).replace(/[^a-z0-9 ]/g, "").replace(/\s+/g, " ").trim();
const draft = () => parseOrder("5 kilos de vacio y 2 de peceto para milanesa", products, []).lines;
const sum = (lines: { item: { name: string }; qty: number }[]) => lines.map((l) => `${l.item.name}|${l.qty}`);

describe("cambiar el pedido escribiendo", () => {
  it("reemplaza la cantidad en vez de sumarla", () => {
    const r = replaceInOrder("cambiame el vacío a 4 kilos", plain("cambiame el vacío a 4 kilos"), products, draft())!;
    expect(sum(r.next).filter((s) => s.startsWith("Vacío"))).toEqual(["Vacío|4"]);
    expect(r.next.length).toBe(draft().length);
  });
  it("cambia un corte por otro en vez de sumarlo", () => {
    const asado = () => parseOrder("8 kilos de asado del medio", products, []).lines;
    for (const t of ["quiero 4 kg de vacio en vez del asado", "en vez del asado quiero 4 kg de vacio", "cambiame el asado por 4 kg de vacio"]) {
      expect(sum(replaceInOrder(t, plain(t), products, asado())!.next), t).toEqual(["Vacío|4"]);
    }
  });
  it("al cambiar de corte sin decir cuánto usa los mismos kilos", () => {
    const t = "mejor vacio en lugar del asado";
    const r = replaceInOrder(t, plain(t), products, parseOrder("8 kilos de asado del medio", products, []).lines)!;
    expect(sum(r.next)).toEqual(["Vacío|8"]);
    expect(r.note).toBe("Saqué Asado del Medio.");
  });
  it("entiende 'que sean' y mantiene la preparación", () => {
    const t = "al final el peceto que sean 3";
    const r = replaceInOrder(t, plain(t), products, draft())!;
    const peceto = r.next.find((l) => l.item.name === "Peceto")!;
    expect(peceto.qty).toBe(3);
    expect(peceto.preparacion).toBe(draft().find((l) => l.item.name === "Peceto")!.preparacion);
  });
  it("no actúa sobre un corte que no está en el pedido ni sin verbo de cambio", () => {
    expect(replaceInOrder("cambiame la bola de lomo a 2 kilos", plain("cambiame la bola de lomo a 2 kilos"), products, draft())).toBeNull();
    expect(replaceInOrder("2 kilos de vacio", plain("2 kilos de vacio"), products, draft())).toBeNull();
    expect(replaceInOrder("cambiame el vacio por peceto", plain("cambiame el vacio por peceto"), products, draft())).toBeNull();
  });
  it("saca un corte entero o solo una parte", () => {
    const all = removeFromOrder("el vacio", products, draft())!;
    expect(sum(all.next).some((s) => s.startsWith("Vacío"))).toBe(false);
    expect(all.changed).toBe(true);
    const part = removeFromOrder("1 kilo de vacio", products, draft())!;
    expect(sum(part.next)).toContain("Vacío|4");
  });
  it("avisa si el corte no estaba", () => {
    expect(removeFromOrder("la bola de lomo", products, draft())!.changed).toBe(false);
    expect(removeFromOrder("hola", products, draft())).toBeNull();
  });
});

describe("corregir sin que se sume", () => {
  const carre = () => parseOrder("13 kilos de carre", products, []).lines;
  const fix = (t: string, d = carre()) => replaceInOrder(t, plain(t), products, d);

  it.each([
    "3 carre en total",
    "NONOO, no quiero 13kg de carre. 3 kg en total del pedido",
    "no quiero 13, quiero 3 kg",
    "no, son 3 kilos",
    "3 kg en total",
    "no perdon 3",
    "perdon, 3 kilos",
  ])("%s deja 3 kg", (t) => {
    expect(sum(fix(t)!.next)).toEqual(["Carré de Cerdo|3"]);
  });

  it("si solo dice lo que no quiere, pregunta y no suma", () => {
    const r = fix("no quiero 13kg de carre")!;
    expect(sum(r.next)).toEqual(["Carré de Cerdo|13"]);
    expect(r.note).toContain("Carré de Cerdo");
  });

  it("un pedido nuevo sigue sumando", () => {
    expect(fix("3 kg de carre")).toBeNull();
    expect(fix("no tenes ribs? quiero 2 kg de vacio")).toBeNull();
  });
});

describe("repetir un corte ya anotado", () => {
  const carre = () => parseOrder("7 kilos de carre", products, []).lines;
  const ask = (t: string) => askIfRepeated(t, plain(t), products, carre());

  it("pregunta si cambia o suma", () => {
    const [q] = ask("3 kg de carre quiero")!;
    expect(q.choices.map((c) => [c.line.qty, !!c.replace])).toEqual([[3, true], [3, false]]);
    expect(q.text).toContain("7 kg");
  });
  it("no pregunta si pide sumar o es otro corte", () => {
    expect(ask("sumame 3 kg de carre")).toBeNull();
    expect(ask("3 kg mas de carre")).toBeNull();
    expect(ask("2 kg de vacio")).toBeNull();
  });
});
