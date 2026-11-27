import { describe, expect, it } from "vitest";
import config from "@/data/config.json";
import data from "@/data/products.json";
import { changeQty, initCart } from "../cartStore";
import { applyOrderChanges, cartLines, mergeLines } from "../orderDraft";
import { parseOrder } from "../orderParser";
import type { Config, Products } from "../types";

const products = data.categories as unknown as Products;
const summary = () => cartLines().map((l) => `${l.item.name}|${l.qty}`);

describe("el chat y las tarjetas comparten el carrito", () => {
  it("lo del chat entra al carrito y no pisa lo agregado desde las tarjetas", () => {
    initCart(config as unknown as Config);
    const vacio = parseOrder("3 kilos de vacio", products, []).lines;
    applyOrderChanges([], vacio);
    expect(summary()).toEqual(["Vacío|3"]);

    // Mientras el chat prepara un cambio sobre lo que veía, se suma otra cosa desde las tarjetas.
    const seen = cartLines();
    const category = Object.keys(products).find((k) => products[k].items.some((i) => i.name === "Peceto"))!;
    changeQty(category, products[category].items.find((i) => i.name === "Peceto")!, "unidad", 1, "Para milanesa");
    applyOrderChanges(seen, mergeLines(seen, vacio));
    expect(summary()).toEqual(["Peceto|1", "Vacío|6"]);

    applyOrderChanges(cartLines(), []);
    expect(summary()).toEqual([]);
  });
});
