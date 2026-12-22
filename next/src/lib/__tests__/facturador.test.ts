import { describe, expect, it } from "vitest";
import products from "../../data/products.json";
import {
  armarComprobante,
  importe,
  lineaDesdeProducto,
  lineasDesdePedido,
  numeroComprobante,
  parseKg,
  pedidoDesdeTexto,
  totales,
  validarComprobante,
  type PedidoRecibido,
} from "../facturador";
import type { Products } from "../types";

const catalog = products.categories as unknown as Products;
const [catKey, cat] = Object.entries(catalog)[0];
const kiloItem = Object.values(catalog).flatMap((c) => c.items).find((i) => i.venta.kilo)!;
const kiloCat = Object.entries(catalog).find(([, c]) => c.items.includes(kiloItem))![0];

const pedido = (items: PedidoRecibido["items"]): PedidoRecibido => ({
  id: "p1", createdAt: 1, cliente: { nombre: "Ana", direccion: "Calle 1", timbre: "" }, envio: null, items, total: 0, estado: "nuevo",
});

describe("facturador", () => {
  it("lee kilos con coma o punto", () => {
    expect(parseKg("1,5")).toBe(1.5);
    expect(parseKg("2.25")).toBe(2.25);
    expect(parseKg("")).toBe(0);
    expect(parseKg("-1")).toBe(0);
    expect(parseKg("abc")).toBe(0);
  });

  it("numera con ceros", () => {
    expect(numeroComprobante(12)).toBe("0001-00000012");
  });

  it("el pedido por kilo parte de lo pedido y del precio de la página de hoy", () => {
    const [l] = lineasDesdePedido(
      pedido([{ catKey: kiloCat, name: kiloItem.name, mode: "kilo", qty: 2, preparacion: "Sin manipular", precioPorKg: 1, pesoAproxKg: null }]),
      catalog,
    );
    expect(l.kg).toBe("2");
    expect(l.precioPorKg).toBe(kiloItem.venta.kilo!.precioPorKg);
    expect(l.precioPagina).toBe(l.precioPorKg);
  });

  it("lo pedido por unidad parte del peso aproximado de la pieza", () => {
    const u = Object.entries(catalog).flatMap(([k, c]) => c.items.map((i) => [k, i] as const)).find(([, i]) => i.venta.unidad)!;
    const [l] = lineasDesdePedido(
      pedido([{ catKey: u[0], name: u[1].name, mode: "unidad", qty: 2, preparacion: "Sin manipular", precioPorKg: 1, pesoAproxKg: 1 }]),
      catalog,
    );
    expect(parseKg(l.kg)).toBeCloseTo(2 * u[1].venta.unidad!.pesoAproxKg, 3);
  });

  it("si el corte ya no está, usa el precio que vio el cliente", () => {
    const [l] = lineasDesdePedido(
      pedido([{ catKey: "x", name: "Corte viejo", mode: "kilo", qty: 1, preparacion: "Sin manipular", precioPorKg: 9000, pesoAproxKg: null }]),
      catalog,
    );
    expect(l.precioPorKg).toBe(9000);
    expect(l.precioPagina).toBeNull();
  });

  it("calcula importes y total con envío", () => {
    const l = lineaDesdeProducto(kiloItem, kiloCat, catalog)!;
    l.kg = "1,5";
    expect(importe(1.5, 1000)).toBe(1500);
    const { subtotal, total } = totales([l], 500);
    expect(subtotal).toBe(importe(1.5, l.precioPorKg));
    expect(total).toBe(subtotal + 500);
  });

  it("no deja emitir sin cliente, sin kilos o sin precio", () => {
    const l = lineaDesdeProducto(kiloItem, kiloCat, catalog)!;
    expect(validarComprobante({ nombre: "" }, [l], 0).join(" ")).toMatch(/nombre del cliente/);
    expect(validarComprobante({ nombre: "A" }, [l], 0).join(" ")).toMatch(/kilos/);
    expect(validarComprobante({ nombre: "A" }, [{ ...l, kg: "1", precioPorKg: 0 }], 0).join(" ")).toMatch(/precio/);
    expect(validarComprobante({ nombre: "A" }, [{ ...l, kg: "1" }], 0)).toEqual([]);
    expect(validarComprobante({ nombre: "A" }, [], 0).join(" ")).toMatch(/al menos un producto/);
  });

  it("arma el comprobante con el precio editado", () => {
    const l = { ...lineaDesdeProducto(kiloItem, kiloCat, catalog)!, kg: "2", precioPorKg: 1000 };
    const c = armarComprobante({ id: "c", numero: "0001-00000001", fecha: 1 }, { nombre: " Ana ", documento: "", direccion: "", telefono: "" }, [l], { texto: "Envío", costo: 300 }, "");
    expect(c.cliente.nombre).toBe("Ana");
    expect(c.lineas[0]).toMatchObject({ kg: 2, precioPorKg: 1000, importe: 2000 });
    expect(c.total).toBe(2300);
    expect(c.estado).toBe("emitido");
  });

  it("interpreta el mensaje de WhatsApp de la tienda", () => {
    const nombre = kiloItem.name;
    const texto = `¡Hola Rosita! 👋 Quiero hacer este pedido:\n\n• ${nombre} — 2 kg (${"$ 1.000"}/kg)\n\nNombre: Ana\nDirección: Calle 123 (Timbre: 4B)`;
    const { pedido: p } = pedidoDesdeTexto(texto, catalog, 5);
    expect(p.cliente).toEqual({ nombre: "Ana", direccion: "Calle 123", timbre: "4B" });
    expect(p.items.length).toBeGreaterThan(0);
    expect(p.items[0].name).toBe(nombre);
    expect(p.origen).toBe("whatsapp");
    expect(cat.items.length).toBeGreaterThan(0);
    expect(catKey).toBeTruthy();
  });
});
