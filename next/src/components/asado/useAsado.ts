"use client";

import { useCallback, useEffect, useState } from "react";
import { fillMeat, startAsadoTicket } from "@/lib/asado";
import { changeQty, getTicket, getTicketEntries, setActiveTicketId, useCart } from "@/lib/cartStore";
import { openCart } from "@/lib/cartUi";
import { dock } from "@/lib/orbeStore";
import type { Choice, DraftLine } from "@/lib/orderParser";
import type { Products } from "@/lib/types";

const ORBE_TEXT_WELCOME = "Sumá la carne que quieras. Abajo vas viendo para cuántos alcanza.";
/** Para que al recargar la página no se pierda el paso en el que estaba. */
export const ASADO_STORAGE_KEY = "rosita-asado";

export type AsadoChip = "asado" | "todos";

interface Session {
  ticketId: string;
  personas: number;
}

/**
 * Armar el asado en tres pasos: cuántos comen, la carne (desde el catálogo) y los acompañamientos.
 */
export function useAsado(products: Products, goToCategory: (catKey: string) => void) {
  useCart();
  const [askingPeople, setAskingPeople] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [step, setStep] = useState<2 | 3>(2);
  const [picking, setPicking] = useState(false);
  const [chip, setChip] = useState<AsadoChip>("asado");

  const active = session !== null;

  // Se retoma después de recargar, si el ticket sigue en el carrito (que ya se restauró antes).
  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(ASADO_STORAGE_KEY) ?? "null") as Session | null;
      if (saved && getTicket(saved.ticketId)) setSession(saved);
    } catch {
      // Sin almacenamiento (o con basura guardada) simplemente no se retoma.
    }
  }, []);

  const remember = (next: Session | null) => {
    setSession(next);
    try {
      if (next) sessionStorage.setItem(ASADO_STORAGE_KEY, JSON.stringify(next));
      else sessionStorage.removeItem(ASADO_STORAGE_KEY);
    } catch {
      // Sin almacenamiento el paso dura lo que dure la página.
    }
  };

  // La clase en <body> deja lugar a la barra de abajo mientras dura el modo.
  useEffect(() => {
    if (!active) return;
    document.body.classList.add("ca-active");
    return () => document.body.classList.remove("ca-active");
  }, [active]);

  /** Apaga el modo. Lo que hay en el Ticket Asado queda tal cual. */
  const exit = useCallback(() => {
    remember(null);
    setStep(2);
    setPicking(false);
    dock();
  }, []);

  // Si borran el Ticket Asado desde el carrito, el modo ya no tiene sentido.
  const ticketGone = session !== null && !getTicket(session.ticketId);
  useEffect(() => {
    if (ticketGone) exit();
  }, [ticketGone, exit]);

  /** Paso 1 listo: arranca el asado, o cambia la cantidad de gente si ya estaba armando. */
  function start(personas: number) {
    setAskingPeople(false);
    const ticketId = session?.ticketId ?? startAsadoTicket();
    setActiveTicketId(ticketId);
    remember({ ticketId, personas });
    setStep(2);
    if (!session) {
      setChip("asado");
      dock(ORBE_TEXT_WELCOME);
      goToCategory(Object.keys(products)[0]);
    }
  }

  /** "Armámelo vos": la carne repartida entre los cortes que eligió reemplaza a la anotada. */
  function useCuts(lines: DraftLine[]) {
    if (!session) return;
    fillMeat(session.ticketId, lines);
    setPicking(false);
  }

  /** Saca una línea del asado desde la lista de la barra. */
  function remove(key: string) {
    if (!session) return;
    const entry = getTicketEntries(session.ticketId).find((e) => e.key === key);
    if (entry) changeQty(entry.category, entry.product, entry.mode, -entry.qty, entry.preparacion, session.ticketId);
  }

  const entryOf = (choice: Choice) =>
    session && getTicket(session.ticketId)
      ? getTicketEntries(session.ticketId).filter((e) => e.product.name === choice.line.item.name)
      : [];

  /** Pone o saca un acompañamiento del asado. */
  function toggleSide(choice: Choice) {
    if (!session) return;
    const had = entryOf(choice);
    const { catKey, item, mode, qty, preparacion } = choice.line;
    if (had.length) had.forEach((e) => changeQty(e.category, e.product, e.mode, -e.qty, e.preparacion, session.ticketId));
    else changeQty(catKey, item, mode, qty, preparacion, session.ticketId);
  }

  /** Ya está: queda el ticket del asado activo y se abre el pedido. */
  function finish() {
    if (session) setActiveTicketId(session.ticketId);
    exit();
    openCart();
  }

  return {
    active,
    session,
    step,
    chip,
    setChip,
    askingPeople,
    openPeople: () => setAskingPeople(true),
    closePeople: () => setAskingPeople(false),
    start,
    exit,
    picking,
    openPicker: () => setPicking(true),
    closePicker: () => setPicking(false),
    useCuts,
    remove,
    toSides: () => setStep(3),
    toMeat: () => setStep(2),
    isSideAdded: (choice: Choice) => entryOf(choice).length > 0,
    toggleSide,
    finish,
  };
}

export type Asado = ReturnType<typeof useAsado>;
