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
  cliente: { nombre: string; direccion: string; timbre: string; telefono?: string };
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
  /** Cuándo se corrigió por última vez (si se editó después de emitirlo). */
  editadoEn?: number;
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
    // Si se factura por kilo un corte que la tienda vende por pieza (o al revés), el precio por kg sigue siendo el de la página.
    const venta = product ? (getMode(product, item.mode) ?? getMode(product, item.mode === "kilo" ? "unidad" : "kilo")) : null;
    const precio = venta?.precioPorKg ?? item.precioPorKg;
    const peso = (item.mode === "unidad" ? venta?.pesoAproxKg : null) ?? item.pesoAproxKg ?? 1;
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

/** Un renglón que no está en la lista de precios: se conserva tal cual lo escribió el cliente. */
function itemLibre(linea: string): PedidoItem | null {
  const cant = linea.match(/(\d+(?:[.,]\d+)?)\s*(?:kg|kgs|kilos?|k)\b/i);
  const nombre = linea
    .replace(cant?.[0] ?? "", " ")
    .replace(/^\s*\d+(?:[.,]\d+)?\s*/, "")
    .replace(/\b(de|del)\s*$/i, "")
    .replace(/^\s*(de|del)\s+/i, "")
    .replace(/[,;]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!/[a-záéíóúñ]/i.test(nombre)) return null;
  const qty = cant ? Number(cant[1].replace(",", ".")) : 1;
  return {
    catKey: "",
    name: nombre.charAt(0).toUpperCase() + nombre.slice(1),
    mode: "kilo",
    qty: qty > 0 ? qty : 1,
    preparacion: "Sin manipular",
    precioPorKg: 0,
    pesoAproxKg: null,
  };
}

/**
 * Convierte el texto que manda el cliente por WhatsApp (el que arma la tienda, o uno escrito a mano) en un
 * pedido. Los cortes se reconocen con el mismo intérprete del chat; lo que no se entiende se devuelve en `sinEntender`.
 */
export function pedidoDesdeTexto(text: string, products: Products, now: number): { pedido: PedidoRecibido; sinEntender: string[] } {
  const campo = (re: RegExp) => text.match(re)?.[1]?.trim().replace(/^-$/, "") ?? "";
  const direccionCruda = campo(/direcci[oó]n\s*:\s*(.+)/i);
  const telefono = campo(/whatsapp\s*:\s*(.+)/i);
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
  // Línea por línea: lo que está en la lista de precios se reconoce solo; lo que no, entra igual como producto
  // libre (con el nombre que escribió el cliente y sin precio), para poder facturarlo o cambiarle el nombre.
  const items: PedidoItem[] = [];
  const sinEntender: string[] = [];
  for (const linea of cuerpo.split("\n").map((l) => l.trim()).filter(Boolean)) {
    const parsed = parseOrder(linea, products);
    if (parsed.lines.length) {
      for (const l of parsed.lines) {
        const mode = getMode(l.item, l.mode)!;
        items.push({
          catKey: l.catKey,
          name: l.item.name,
          mode: l.mode,
          qty: l.qty,
          preparacion: l.preparacion,
          precioPorKg: mode.precioPorKg,
          pesoAproxKg: mode.pesoAproxKg,
        });
      }
      continue;
    }
    // El intérprete de la tienda rechaza lo que no cumple sus reglas de venta (mínimos, solo por pieza): acá se
    // factura lo que se pesó, así que se usa solo para reconocer el corte y los kilos se toman de lo escrito.
    const opciones = parsed.questions.flatMap((q) => q.choices.map((c) => c.line));
    const primero = opciones[0];
    if (primero && opciones.every((o) => o.item.name === primero.item.name && o.catKey === primero.catKey)) {
      const kg = linea.match(/(\d+(?:[.,]\d+)?)\s*(?:kg|kgs|kilos?|k)\b/i);
      const venta = primero.item.venta;
      const precio = (venta.kilo ?? venta.unidad)?.precioPorKg ?? 0;
      items.push(
        kg
          ? { catKey: primero.catKey, name: primero.item.name, mode: "kilo", qty: Number(kg[1].replace(",", ".")), preparacion: primero.preparacion, precioPorKg: precio, pesoAproxKg: null }
          : {
              catKey: primero.catKey,
              name: primero.item.name,
              mode: primero.mode,
              qty: primero.qty,
              preparacion: primero.preparacion,
              precioPorKg: getMode(primero.item, primero.mode)?.precioPorKg ?? precio,
              pesoAproxKg: getMode(primero.item, primero.mode)?.pesoAproxKg ?? null,
            },
      );
      continue;
    }
    const libre = itemLibre(linea);
    if (libre) {
      items.push(libre);
      sinEntender.push(libre.name);
    }
  }
  const pedido: PedidoRecibido = {
    id: newId(),
    createdAt: now,
    cliente: { nombre: campo(/nombre\s*:\s*(.+)/i), direccion, timbre, ...(telefono ? { telefono } : {}) },
    envio: envio ? { texto: envio[1] ? `Envío (${envio[1]})` : "Envío", costo: envioCosto } : null,
    items,
    total: items.reduce((s, i) => s + (i.mode === "unidad" ? i.qty * (i.pesoAproxKg ?? 1) : i.qty) * i.precioPorKg, 0) + envioCosto,
    estado: "nuevo",
    origen: "whatsapp",
  };
  return { pedido, sinEntender };
}

/** "Juan Perez 22-12-2026.png": nombre del cliente y fecha del comprobante (hora de Argentina). */
export function nombreArchivoComprobante(c: Pick<Comprobante, "cliente" | "fecha" | "numero">): string {
  const dia = new Intl.DateTimeFormat("es-AR", { timeZone: "America/Argentina/Buenos_Aires", day: "2-digit", month: "2-digit", year: "numeric" })
    .format(c.fecha)
    .replace(/\//g, "-");
  const nombre = c.cliente.nombre.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "").replace(/\s+/g, " ").trim().slice(0, 80) || "Comprobante";
  return `${nombre} ${dia}.png`;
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

/** Las líneas de un comprobante ya emitido, para volver a editarlas. El precio de la página se busca por nombre. */
export function lineasDesdeComprobante(c: Comprobante, products: Products): Linea[] {
  const porNombre = new Map<string, Product>();
  for (const cat of Object.values(products)) for (const i of cat.items) porNombre.set(i.name.toLowerCase(), i);
  return c.lineas.map((l) => {
    const item = porNombre.get(l.descripcion.trim().toLowerCase());
    const modo = item ? (getMode(item, "kilo") ?? getMode(item, "unidad")) : null;
    return {
      id: newId(),
      descripcion: l.descripcion,
      kg: String(l.kg).replace(".", ","),
      precioPorKg: l.precioPorKg,
      precioPagina: modo ? modo.precioPorKg : null,
    };
  });
}

/** El comprobante corregido: mismo número, misma fecha y mismo pedido; cambia lo demás y queda marcada la edición. */
export function comprobanteEditado(
  original: Comprobante,
  cliente: Comprobante["cliente"],
  lineas: Linea[],
  envio: Comprobante["envio"],
  nota: string,
  ahora: number,
): Comprobante {
  const nuevo = armarComprobante({ id: original.id, numero: original.numero, fecha: original.fecha, pedidoId: original.pedidoId }, cliente, lineas, envio, nota);
  return { ...nuevo, estado: original.estado, editadoEn: ahora };
}
