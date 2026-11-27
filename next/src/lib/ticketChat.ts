// "Separame otro pedido que se llame asado": los pedidos con nombre del carrito, manejados desde el chat.
import { createTicket, getActiveTicketId, getTicket, getTicketEntries, getTicketOrder, renameTicket, setActiveTicketId } from "./cartStore";
import { normalize } from "./search";

export type TicketCommand =
  | { type: "abrir"; name?: string }
  | { type: "volver"; name: string };

const NAMED = /(?:que se llame|llamado|con el nombre(?: de)?|a nombre de)\s+([\p{L}\p{N}]+)/iu;
const OPEN = /\b(?:dividi\w*|separ\w*|otro|nuevo|abri\w*|crea\w*)\b.*\bpedido\b|\bpedido\b.*\b(?:aparte|separado|nuevo)\b|\bque se llame\b/;
const BACK = /\b(?:volve\w*|volva\w*|pasa\w*|cambia\w*|anda) (?:al|a el) pedido (?:de |del )?(.+)$/;

const plainOf = (text: string) => normalize(text).replace(/[^a-z0-9]+/g, " ").trim();
const capital = (name: string) => name.charAt(0).toUpperCase() + name.slice(1);

export function readTicketCommand(text: string): TicketCommand | null {
  const plain = plainOf(text);
  const back = plain.match(BACK)?.[1];
  if (back) return { type: "volver", name: back };
  if (!OPEN.test(plain)) return null;
  // Sin nombre pero hablando de un asado, el pedido se llama así.
  const name = text.match(NAMED)?.[1] ?? (/\basado\b/.test(plain) ? "Asado" : undefined);
  return { type: "abrir", name: name && capital(name) };
}

/** Deja activo el pedido pedido (lo crea si hace falta) y devuelve qué contarle al cliente. */
export function applyTicketCommand(command: TicketCommand): string {
  const found = getTicketOrder().find((id) => {
    const name = plainOf(getTicket(id).name);
    return command.name !== undefined && (name === plainOf(command.name) || name === `pedido ${plainOf(command.name)}`);
  });
  if (found) {
    setActiveTicketId(found);
    return `Listo, estás en el pedido “${getTicket(found).name}”. Lo que agregues va ahí.`;
  }
  if (command.type === "volver") return `No encontré un pedido llamado “${command.name}”.`;
  const current = getActiveTicketId();
  // Si el pedido actual está vacío y es el único, alcanza con ponerle el nombre.
  if (command.name && getTicketOrder().length === 1 && getTicketEntries(current).length === 0) {
    renameTicket(current, command.name);
    return `Le puse “${command.name}” a tu pedido.`;
  }
  const id = createTicket(command.name);
  setActiveTicketId(id);
  return `Armé un pedido aparte llamado “${getTicket(id).name}”. Lo que tenías no se toca; lo que agregues ahora va en este.`;
}
