// Mensaje y link de WhatsApp del pedido. Port de updateWhatsAppLink/buildShippingLine
// de js/components/cart/cart.js: mismo texto, pero ahora es una función pura sobre el store
// (se puede testear sin DOM).
import {
  OTRO_BARRIO,
  getConfig,
  getShipping,
  getShippingCost,
  getTicket,
  getTicketEntries,
  getTicketOrder,
  isBelowMinimum,
  lineName,
  precioPorKgOf,
  qtyLabel,
} from "./cartStore";
import { money } from "./pricing";

export interface Customer {
  name: string;
  address: string;
  bell: string;
  /** Número del cliente, para que Rosita lo contacte y coordine el envío. */
  telefono?: string;
}

/** Línea de envío del mensaje, o null si no corresponde / todavía no se eligió barrio. */
export function buildShippingLine(): string | null {
  if (!isBelowMinimum()) return null;
  const shipping = getShipping();
  if (!shipping.choice) return null;
  if (shipping.choice === OTRO_BARRIO) {
    return `Envío: a coordinar (barrio: ${shipping.otro.trim() || "no especificado"})`;
  }
  const cost = getShippingCost();
  return `Envío (${shipping.choice}): ${cost > 0 ? money(cost) : "Gratis"}`;
}

export function buildWhatsAppMessage(customer: Customer): string {
  const nonEmpty = getTicketOrder().filter((id) => getTicketEntries(id).length > 0);
  const multiTicket = nonEmpty.length > 1;

  const sections = nonEmpty.map((id) => {
    const lines = getTicketEntries(id).map(
      (e) => `• ${lineName(e)} — ${qtyLabel(e)} (${money(precioPorKgOf(e))}/kg)`
    );
    return multiTicket ? [`📦 ${getTicket(id).name}`, ...lines].join("\n") : lines.join("\n");
  });

  const shippingLine = buildShippingLine();
  const name = customer.name.trim();
  const address = customer.address.trim();
  const bell = customer.bell.trim();

  const parts = ["¡Hola Rosita! 👋 Quiero hacer este pedido:", "", sections.join("\n\n")];
  if (shippingLine) parts.push("", shippingLine);
  parts.push("", `Nombre: ${name || "-"}`, `Dirección: ${address || "-"}${bell ? ` (Timbre: ${bell})` : ""}`);
  const telefono = customer.telefono?.trim();
  if (telefono) parts.push(`WhatsApp: ${telefono}`);
  return parts.join("\n");
}

export function buildWhatsAppUrl(customer: Customer): string {
  return `https://wa.me/${getConfig().whatsappNumber}?text=${encodeURIComponent(buildWhatsAppMessage(customer))}`;
}
