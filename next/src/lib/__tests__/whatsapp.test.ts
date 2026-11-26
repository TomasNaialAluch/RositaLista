import { beforeEach, describe, expect, it, vi } from "vitest";
import config from "../../data/config.json";
import type { Config, Product } from "../types";

const vacio: Product = {
  name: "Vacío",
  venta: { unidad: { precioPorKg: 19300, pesoAproxKg: 5 }, kilo: { precioPorKg: 23000, minKg: 3 } },
};

async function setup() {
  vi.resetModules();
  const store = await import("../cartStore");
  store.initCart(config as unknown as Config);
  const wa = await import("../whatsapp");
  return { store, wa };
}

let ctx: Awaited<ReturnType<typeof setup>>;
beforeEach(async () => {
  ctx = await setup();
});

const cliente = { name: " Ana ", address: "Calle 123", bell: "3B" };

describe("mensaje de WhatsApp", () => {
  it("pedido simple, con datos del cliente y timbre", () => {
    ctx.store.changeQty("vacuno", vacio, "kilo", 15);
    expect(ctx.wa.buildWhatsAppMessage(cliente)).toBe(
      [
        "¡Hola Rosita! 👋 Quiero hacer este pedido:",
        "",
        "• Vacío (Por Kilo) — 15 kg ($ 23.000/kg)".replace("$ ", "$ "),
        "",
        "Nombre: Ana",
        "Dirección: Calle 123 (Timbre: 3B)",
      ].join("\n")
    );
  });

  it("sin datos del cliente usa guiones y no agrega timbre", () => {
    ctx.store.changeQty("vacuno", vacio, "kilo", 15);
    const msg = ctx.wa.buildWhatsAppMessage({ name: "", address: "", bell: "" });
    expect(msg).toContain("Nombre: -");
    expect(msg).toContain("Dirección: -");
    expect(msg).not.toContain("Timbre");
  });

  it("incluye la línea de envío cuando no llega al mínimo y hay barrio", () => {
    ctx.store.changeQty("vacuno", vacio, "kilo", 3);
    ctx.store.setShippingChoice("Belgrano");
    expect(ctx.wa.buildShippingLine()).toMatch(/^Envío \(Belgrano\): /);
    expect(ctx.wa.buildWhatsAppMessage(cliente)).toContain("Envío (Belgrano)");
  });

  it("'Otro' barrio queda a coordinar con el texto libre", () => {
    ctx.store.changeQty("vacuno", vacio, "kilo", 3);
    ctx.store.setShippingChoice(ctx.store.OTRO_BARRIO);
    expect(ctx.wa.buildShippingLine()).toBe("Envío: a coordinar (barrio: no especificado)");
    ctx.store.setShippingOtro(" Caballito ");
    expect(ctx.wa.buildShippingLine()).toBe("Envío: a coordinar (barrio: Caballito)");
  });

  it("sin línea de envío si llega al mínimo", () => {
    ctx.store.changeQty("vacuno", vacio, "kilo", 15);
    ctx.store.setShippingChoice("Belgrano");
    expect(ctx.wa.buildShippingLine()).toBeNull();
  });

  it("con varios tickets agrupa por pedido y salta los vacíos", () => {
    ctx.store.changeQty("vacuno", vacio, "kilo", 8);
    ctx.store.createTicket("Para Juan");
    ctx.store.createTicket("Vacío sin nada");
    const t2 = ctx.store.getTicketOrder()[1];
    ctx.store.setActiveTicketId(t2);
    ctx.store.changeQty("vacuno", vacio, "kilo", 4);

    const msg = ctx.wa.buildWhatsAppMessage(cliente);
    expect(msg).toContain("📦 Pedido 1");
    expect(msg).toContain("📦 Para Juan");
    expect(msg).not.toContain("Vacío sin nada");
  });

  it("la URL usa el número del config y codifica el texto", () => {
    ctx.store.changeQty("vacuno", vacio, "kilo", 15);
    const url = ctx.wa.buildWhatsAppUrl(cliente);
    expect(url.startsWith(`https://wa.me/${config.whatsappNumber}?text=`)).toBe(true);
    expect(decodeURIComponent(url.split("?text=")[1])).toContain("Nombre: Ana");
  });
});
