import { describe, expect, it } from "vitest";
import data from "@/data/products.json";
import { normalize } from "../search";
import { parseOrder } from "../orderParser";
import { removeFromOrder, replaceInOrder } from "../orderEdit";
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
