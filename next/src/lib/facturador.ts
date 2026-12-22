// Facturador de Rosita (panel admin): pedidos recibidos -> kilos reales -> comprobante. Funciones puras,
// sin red. El comprobante es interno (no es una factura de ARCA/AFIP).
import { parseOrder } from "./orderParser";
import { getMode } from "./pricing";
import type { ModeKey, Product, Products } from "./types";

export const MAX_PEDIDO_ITEMS = 60;

/** Un renglón tal como lo pidió el cliente (lo que se guarda al tocar "Enviar por WhatsApp"). */
export interface PedidoItem {
  catKey: string;
  name: string;
  mode: ModeKey;
  qty: number;
  preparacion: string;
  /** Precio por kilo que vio el cliente. */
  precioPorKg: number;
  /** Solo si se pidió por unidad. */
  pesoAproxKg: number | null;
}

export interface PedidoRecibido {
  id: string;
  createdAt: number;
  cliente: { nombre: string; direccion: string; timbre: string };
  envio: { texto: string; costo: number } | null;
  items: PedidoItem[];
  total: number;
  estado: "nuevo" | "facturado" | "descartado";
  comprobanteId?: string;
  /** "tienda" = lo guardó la página al enviar; "whatsapp" = lo pegó el admin. */
  origen?: "tienda" | "whatsapp";
}

export interface Linea {
  id: string;
  descripcion: string;
  /** Kilos reales. Texto, para poder escribir "1,5" sin que el campo lo pise. */
  kg: string;
  precioPorKg: number;
  /** Precio de la página para este corte (null si es una línea libre): sirve para avisar que se editó. */
  precioPagina: number | null;
  /** Lo que pidió el cliente, para tener la referencia al pesar. */
  pedido?: string;
}

export interface Comprobante {
  id: string;
  numero: string;
  fecha: number;
  cliente: { nombre: string; documento: string; direccion: string; telefono: string };
  lineas: { descripcion: string; kg: number; precioPorKg: number; importe: number }[];
  envio: { texto: string; costo: number } | null;
  total: number;
  nota: string;
  estado: "emitido" | "anulado";
  pedidoId?: string;
}

let seq = 0;
export const newId = () => `${Date.now().toString(36)}${(seq++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** Acepta "1,5" y "1.5". Devuelve 0 si no es un número válido. */
export function parseKg(text: string): number {
  const n = Number(text.trim().replace(",", "."));
  return Number.isFinite(n) && n > 0 ? Math.round(n * 1000) / 1000 : 0;
}

export const importe = (kg: number, precioPorKg: number) => Math.round(kg * precioPorKg);

export function numeroComprobante(n: number): string {
  return `0001-${String(n).padStart(8, "0")}`;
}

const findProduct = (products: Products, catKey: string, name: string): Product | undefined =>
  products[catKey]?.items.find((i) => i.name === name);

const descripcionDe = (item: PedidoItem) =>
  item.preparacion && item.preparacion !== "Sin manipular" ? `${item.name} · ${item.preparacion}` : item.name;

function pedidoTexto(item: PedidoItem): string {
  if (item.mode === "unidad") return `${item.qty} ${item.qty === 1 ? "unidad" : "unidades"}`;
  return `${item.qty} kg`;
}

/**
 * Las líneas para pesar. Los kilos arrancan en lo pedido (por unidad: el peso aproximado de la pieza) y se
 * corrigen con lo que dio la balanza. El precio es el de la página de hoy; si el corte ya no está, el que vio el cliente.
 */
export function lineasDesdePedido(pedido: PedidoRecibido, products: Products): Linea[] {
  return pedido.items.map((item) => {
    const product = findProduct(products, item.catKey, item.name);
    const venta = product ? getMode(product, item.mode) : null;
    const precio = venta?.precioPorKg ?? item.precioPorKg;
    const peso = venta?.pesoAproxKg ?? item.pesoAproxKg ?? 1;
    const kg = item.mode === "unidad" ? item.qty * peso : item.qty;
    return {
      id: newId(),
      descripcion: descripcionDe(item),
      kg: String(Math.round(kg * 1000) / 1000).replace(".", ","),
      precioPorKg: precio,
      precioPagina: venta ? venta.precioPorKg : null,
      pedido: pedidoTexto(item),
    };
  });
}

/** Una línea nueva con el precio por kilo de la página. */
export function lineaDesdeProducto(product: Product, catKey: string, products: Products): Linea | null {
  const mode = getMode(product, "kilo") ?? getMode(product, "unidad");
  if (!mode || !products[catKey]) return null;
  return { id: newId(), descripcion: product.name, kg: "", precioPorKg: mode.precioPorKg, precioPagina: mode.precioPorKg };
}

export const lineaLibre = (): Linea => ({ id: newId(), descripcion: "", kg: "", precioPorKg: 0, precioPagina: null });

export function totales(lineas: Linea[], envioCosto: number) {
  const subtotal = lineas.reduce((s, l) => s + importe(parseKg(l.kg), l.precioPorKg), 0);
  return { subtotal, total: subtotal + Math.max(0, envioCosto || 0) };
}

/** Lo que hay que corregir antes de emitir. */
export function validarComprobante(cliente: { nombre: string }, lineas: Linea[], envioCosto: number): string[] {
  const errors: string[] = [];
  if (!cliente.nombre.trim()) errors.push("Falta el nombre del cliente.");
  const usadas = lineas.filter((l) => l.descripcion.trim() || l.kg.trim());
  if (!usadas.length) errors.push("Agregá al menos un producto.");
  usadas.forEach((l, i) => {
    const n = i + 1;
    if (!l.descripcion.trim()) errors.push(`Línea ${n}: falta el producto.`);
    if (!parseKg(l.kg)) errors.push(`Línea ${n} (${l.descripcion || "sin nombre"}): falta cargar los kilos.`);
    if (!(l.precioPorKg > 0)) errors.push(`Línea ${n} (${l.descripcion || "sin nombre"}): falta el precio por kilo.`);
  });
  if (!(envioCosto >= 0)) errors.push("El envío no puede ser negativo.");
  return errors;
}

export function armarComprobante(
  base: { id: string; numero: string; fecha: number; pedidoId?: string },
  cliente: Comprobante["cliente"],
  lineas: Linea[],
  envio: Comprobante["envio"],
  nota: string,
): Comprobante {
  const usadas = lineas.filter((l) => l.descripcion.trim());
  const out = usadas.map((l) => {
    const kg = parseKg(l.kg);
    return { descripcion: l.descripcion.trim(), kg, precioPorKg: l.precioPorKg, importe: importe(kg, l.precioPorKg) };
  });
  const costo = Math.max(0, envio?.costo ?? 0);
  return {
    ...base,
    cliente: {
      nombre: cliente.nombre.trim(),
      documento: cliente.documento.trim(),
      direccion: cliente.direccion.trim(),
      telefono: cliente.telefono.trim(),
    },
    lineas: out,
    envio: envio && (envio.texto.trim() || costo) ? { texto: envio.texto.trim(), costo } : null,
    total: out.reduce((s, l) => s + l.importe, 0) + costo,
    nota: nota.trim(),
    estado: "emitido",
  };
}

/**
 * Convierte el texto que manda el cliente por WhatsApp (el que arma la tienda, o uno escrito a mano) en un
 * pedido. Los cortes se reconocen con el mismo intérprete del chat; lo que no se entiende se devuelve en `sinEntender`.
 */
export function pedidoDesdeTexto(text: string, products: Products, now: number): { pedido: PedidoRecibido; sinEntender: string[] } {
  const campo = (re: RegExp) => text.match(re)?.[1]?.trim().replace(/^-$/, "") ?? "";
  const direccionCruda = campo(/direcci[oó]n\s*:\s*(.+)/i);
  const timbre = direccionCruda.match(/\(timbre:\s*([^)]*)\)/i)?.[1]?.trim() ?? "";
  const direccion = direccionCruda.replace(/\(timbre:[^)]*\)/i, "").trim();
  const envio = text.match(/env[ií]o\s*(?:\(([^)]*)\))?\s*:\s*(.+)/i);
  const envioCosto = envio ? Number((envio[2].match(/\$?\s*([\d.]+)/)?.[1] ?? "0").replace(/\./g, "")) || 0 : 0;

  // Solo se interpretan las líneas de productos: las de datos del cliente se sacan antes.
  const cuerpo = text
    .split("\n")
    .filter((l) => !/^\s*(nombre|direcci[oó]n|env[ií]o)\s*[:(]/i.test(l) && !/hola rosita/i.test(l))
    .map((l) => l.replace(/^[\s•\-*]+/, "").replace(/\([^)]*\/\s*kg\)/gi, "").replace(/\s[—-]\s/, ", "))
    .join("\n");
  const parsed = parseOrder(cuerpo, products);
  const items: PedidoItem[] = parsed.lines.map((l) => {
    const mode = getMode(l.item, l.mode)!;
    return {
      catKey: l.catKey,
      name: l.item.name,
      mode: l.mode,
      qty: l.qty,
      preparacion: l.preparacion,
      precioPorKg: mode.precioPorKg,
      pesoAproxKg: mode.pesoAproxKg,
    };
  });
  const pedido: PedidoRecibido = {
    id: newId(),
    createdAt: now,
    cliente: { nombre: campo(/nombre\s*:\s*(.+)/i), direccion, timbre },
    envio: envio ? { texto: envio[1] ? `Envío (${envio[1]})` : "Envío", costo: envioCosto } : null,
    items,
    total: items.reduce((s, i) => s + (i.mode === "unidad" ? i.qty * (i.pesoAproxKg ?? 1) : i.qty) * i.precioPorKg, 0) + envioCosto,
    estado: "nuevo",
    origen: "whatsapp",
  };
  return { pedido, sinEntender: [...parsed.unknown, ...parsed.questions.map((q) => q.text)] };
}

export const TANDA = 15;

const sinTildes = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Filtra por lo que escribió el admin: nombre, número, total o fecha (22/12/2026, 22-12 o solo 22/12). Vacío = todos. */
export function filtrarComprobantes(lista: Comprobante[], texto: string): Comprobante[] {
  const q = sinTildes(texto.trim()).replace(/-/g, "/");
  if (!q) return lista;
  return lista.filter((c) => {
    const dia = new Date(c.fecha).toLocaleDateString("es-AR", { timeZone: "America/Argentina/Buenos_Aires" });
    const pegado = sinTildes(`${c.numero} ${c.cliente.nombre} ${c.cliente.documento} ${c.cliente.telefono} ${dia} ${c.total} ${c.estado === "anulado" ? "anulado" : ""}`).replace(/-/g, "/");
    return q.split(/\s+/).every((palabra) => pegado.includes(palabra));
  });
}

/** Lo mismo para los pedidos recibidos (por cliente, dirección o fecha). */
export function filtrarPedidos(lista: PedidoRecibido[], texto: string): PedidoRecibido[] {
  const q = sinTildes(texto.trim()).replace(/-/g, "/");
  if (!q) return lista;
  return lista.filter((p) => {
    const dia = new Date(p.createdAt).toLocaleDateString("es-AR", { timeZone: "America/Argentina/Buenos_Aires" });
    const pegado = sinTildes(`${p.cliente.nombre} ${p.cliente.direccion} ${dia} ${p.items.map((i) => i.name).join(" ")}`).replace(/-/g, "/");
    return q.split(/\s+/).every((palabra) => pegado.includes(palabra));
  });
}
