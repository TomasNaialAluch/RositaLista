// Pedidos recibidos y comprobantes en Firestore. Las reglas (firebase/firestore.rules) dejan que cualquiera
// CREE un pedido (lo hace la tienda al tocar "Enviar") y que solo el admin lea o toque lo demás.
import {
  collection,
  doc,
  getFirestore,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  setDoc,
  updateDoc,
} from "firebase/firestore";
import { getAllEntries, getGrandTotal, getShipping, getShippingCost, isBelowMinimum, OTRO_BARRIO, precioPorKgOf } from "./cartStore";
import { firebaseConfig, sharedApp } from "./firebaseApp";
import { MAX_PEDIDO_ITEMS, type Comprobante, type PedidoItem, type PedidoRecibido, newId, numeroComprobante } from "./facturador";

export const PEDIDOS = "rositaPedidos";
export const COMPROBANTES = "rositaComprobantes";
export const CONTADORES = "rositaContadores";
const CONTADOR_DOC = "comprobantes";

const hasFirebase = () => {
  const { apiKey, projectId } = firebaseConfig();
  return Boolean(apiKey && projectId);
};
/** Firestore no acepta `undefined`: se limpia antes de guardar. */
const clean = <T,>(v: T): T => JSON.parse(JSON.stringify(v));

// ---- Lado tienda: guarda una copia del pedido al enviarlo ----
let lastSent = { sig: "", at: 0 };

/**
 * Guarda el pedido para que el admin lo vea. Es de "mejor esfuerzo": si falla, el cliente igual manda su
 * WhatsApp. Tocar "Enviar" dos veces seguidas con lo mismo no lo duplica.
 */
export function enviarPedidoRecibido(customer: { name: string; address: string; bell: string; telefono?: string }, now = Date.now()): void {
  if (!hasFirebase()) return;
  const items: PedidoItem[] = getAllEntries()
    .slice(0, MAX_PEDIDO_ITEMS)
    .map((e) => ({
      catKey: e.category,
      name: e.product.name,
      mode: e.mode,
      qty: e.qty,
      preparacion: e.preparacion,
      precioPorKg: precioPorKgOf(e),
      pesoAproxKg: e.mode === "unidad" ? (e.product.venta.unidad?.pesoAproxKg ?? null) : null,
    }));
  if (!items.length) return;
  const shipping = getShipping();
  const envio = isBelowMinimum() && shipping.choice
    ? shipping.choice === OTRO_BARRIO
      ? { texto: `Envío (a coordinar: ${shipping.otro.trim() || "sin barrio"})`, costo: 0 }
      : { texto: `Envío (${shipping.choice})`, costo: getShippingCost() }
    : null;
  const pedido: Omit<PedidoRecibido, "id"> = {
    createdAt: now,
    cliente: {
      nombre: customer.name.trim(),
      direccion: customer.address.trim(),
      timbre: customer.bell.trim(),
      ...(customer.telefono?.trim() ? { telefono: customer.telefono.trim() } : {}),
    },
    envio,
    items,
    total: getGrandTotal(),
    estado: "nuevo",
    origen: "tienda",
  };
  const sig = JSON.stringify([pedido.cliente, items]);
  if (sig === lastSent.sig && now - lastSent.at < 10 * 60 * 1000) return;
  lastSent = { sig, at: now };
  void setDoc(doc(getFirestore(sharedApp()), PEDIDOS, newId()), clean(pedido)).catch(() => {
    lastSent = { sig: "", at: 0 };
  });
}

// ---- Lado admin ----
export function watchPedidos(onData: (p: PedidoRecibido[]) => void, onError?: (e: unknown) => void): () => void {
  if (!hasFirebase()) return () => {};
  const q = query(collection(getFirestore(sharedApp()), PEDIDOS), orderBy("createdAt", "desc"), limit(2000));
  return onSnapshot(q, (snap) => onData(snap.docs.map((d) => ({ ...(d.data() as Omit<PedidoRecibido, "id">), id: d.id }))), onError);
}

export async function guardarPedido(pedido: PedidoRecibido): Promise<void> {
  await setDoc(doc(getFirestore(sharedApp()), PEDIDOS, pedido.id), clean(pedido));
}

export async function cambiarEstadoPedido(id: string, estado: PedidoRecibido["estado"], comprobanteId?: string): Promise<void> {
  await updateDoc(doc(getFirestore(sharedApp()), PEDIDOS, id), clean({ estado, comprobanteId: comprobanteId ?? null }));
}

export function watchComprobantes(onData: (c: Comprobante[]) => void, onError?: (e: unknown) => void): () => void {
  if (!hasFirebase()) return () => {};
  const q = query(collection(getFirestore(sharedApp()), COMPROBANTES), orderBy("fecha", "desc"), limit(2000));
  return onSnapshot(q, (snap) => onData(snap.docs.map((d) => ({ ...(d.data() as Omit<Comprobante, "id">), id: d.id }))), onError);
}

/** Toma el próximo número (sin saltos ni repetidos) y guarda el comprobante en el mismo paso. */
export async function emitirComprobante(
  build: (base: { id: string; numero: string; fecha: number }) => Comprobante,
  pedidoId?: string,
): Promise<Comprobante> {
  const db = getFirestore(sharedApp());
  return runTransaction(db, async (tx) => {
    const counterRef = doc(db, CONTADORES, CONTADOR_DOC);
    const next = ((await tx.get(counterRef)).data()?.ultimo ?? 0) + 1;
    const id = newId();
    const comprobante = build({ id, numero: numeroComprobante(next), fecha: Date.now() });
    tx.set(counterRef, { ultimo: next });
    tx.set(doc(db, COMPROBANTES, id), clean(comprobante));
    if (pedidoId) tx.update(doc(db, PEDIDOS, pedidoId), { estado: "facturado", comprobanteId: id });
    return comprobante;
  });
}

/** Anula (no borra): el número queda en la lista y el pedido vuelve a estar pendiente. */
export async function anularComprobante(c: Comprobante): Promise<void> {
  const db = getFirestore(sharedApp());
  await runTransaction(db, async (tx) => {
    tx.update(doc(db, COMPROBANTES, c.id), { estado: "anulado" });
    if (c.pedidoId) tx.update(doc(db, PEDIDOS, c.pedidoId), { estado: "nuevo", comprobanteId: null });
  });
}

/** Agrega o corrige el WhatsApp del cliente en un comprobante ya emitido (no cambia nada más). */
export async function guardarTelefonoComprobante(id: string, telefono: string): Promise<void> {
  await updateDoc(doc(getFirestore(sharedApp()), COMPROBANTES, id), { "cliente.telefono": telefono.trim() });
}

/** Guarda las correcciones de un comprobante emitido (cliente, líneas, envío, nota y total). El número y la fecha no cambian. */
export async function guardarEdicionComprobante(c: Comprobante): Promise<void> {
  const { cliente, lineas, envio, total, nota, editadoEn } = c;
  await updateDoc(doc(getFirestore(sharedApp()), COMPROBANTES, c.id), clean({ cliente, lineas, envio, total, nota, editadoEn }));
}
