"use client";

import { useCallback, useEffect, useState } from "react";
import {
  CHORIZO_DEFAULT_NAME,
  PROVOLETA_NAME,
  isExtraSelected,
  missingExtras,
  startAsadoTicket,
  toggleExtra,
  type ExtraKey,
} from "@/lib/asado";
import { changeQty, createTicket, getTicket, setActiveTicketId, useCart } from "@/lib/cartStore";
import { openCart } from "@/lib/cartUi";
import { dock } from "@/lib/orbeStore";
import type { Products } from "@/lib/types";
import type { SelectionController } from "../catalog/ProductItem";

const ORBE_TEXT_WELCOME =
  "Te voy guiando: fijate el contador de la derecha para ver cuánta carne te falta, y sumá los cortes que quieras desde el catálogo.";

export type AsadoChip = "asado" | "todos";

interface Session {
  ticketId: string;
  personas: number;
}

type Missing = ReturnType<typeof missingExtras>;

/**
 * Ciclo de vida del modo Asado (docs/calcularAsado-guia.md). Reúne el estado que en el estático
 * estaba repartido entre calcularAsado.js, app.js, AsadoFilter y el modo selección de Cards.
 */
export function useAsado(products: Products, goToCategory: (catKey: string) => void) {
  useCart();
  const [askingPeople, setAskingPeople] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [chip, setChip] = useState<AsadoChip>("asado");
  const [selectionCat, setSelectionCat] = useState<"embutidos" | "achuras" | null>(null);
  const [question, setQuestion] = useState<{ missing: Missing; index: number } | null>(null);

  const active = session !== null;

  // La clase en <body> deja lugar al contador flotante mientras dura el modo.
  useEffect(() => {
    if (!active) return;
    document.body.classList.add("ca-active");
    return () => document.body.classList.remove("ca-active");
  }, [active]);

  /** Apaga el modo. Lo que hay en el Ticket Asado queda tal cual. */
  const exit = useCallback(() => {
    setSession(null);
    setSelectionCat(null);
    setQuestion(null);
    dock();
  }, []);

  // Si borran el Ticket Asado desde el carrito, el modo ya no tiene sentido.
  const ticketGone = session !== null && !getTicket(session.ticketId);
  useEffect(() => {
    if (ticketGone) exit();
  }, [ticketGone, exit]);

  function start(personas: number) {
    setAskingPeople(false);
    setSession({ ticketId: startAsadoTicket(), personas });
    setChip("asado");
    dock(ORBE_TEXT_WELCOME);
  }

  /** No falta nada (o dijo que no a todo): cierra el modo y abre un ticket nuevo "para la casa". */
  function finish() {
    exit();
    setActiveTicketId(createTicket());
    openCart();
  }

  /** Botón "Terminar pedido": pregunta una por una las categorías que faltan. */
  function startFinishFlow() {
    if (!session) return;
    setSelectionCat(null);
    const missing = missingExtras(session.ticketId, products);
    if (missing.length === 0) finish();
    else setQuestion({ missing, index: 0 });
  }

  /** "Sí" a un extra: la cadena se corta ahí; puede volver a tocar "Terminar pedido" después. */
  function accept(key: ExtraKey) {
    if (!session) return;
    const { ticketId, personas } = session;
    const find = (name: string) => products[key]?.items.find((i) => i.name === name);
    setQuestion(null);

    if (key === "embutidos") {
      const chorizo = find(CHORIZO_DEFAULT_NAME);
      if (chorizo) changeQty(key, chorizo, "unidad", personas, undefined, ticketId);
      setSelectionCat(key);
      dock(
        `Ya sumamos ${personas} ${chorizo ? "chorizos" : "unidades"}, 1 por persona. Elegí qué otros embutidos querés agregar — cada uno se suma también a razón de 1 por persona.`
      );
    } else if (key === "achuras") {
      // Mondongo/Hígado quedan fuera de "Cortes de asado": se fuerza "Ver todos" para poder elegirlos.
      setChip("todos");
      setSelectionCat(key);
      dock("Elegí qué achuras querés agregar — cada una se suma a razón de lo que come una persona en promedio.");
    } else {
      const provoleta = find(PROVOLETA_NAME);
      const sugerida = Math.ceil(personas / 2);
      if (provoleta) changeQty(key, provoleta, "unidad", sugerida, undefined, ticketId);
      dock(
        `Ya sumamos ${sugerida} ${sugerida === 1 ? "provoleta" : "provoletas"} — 1 cada 2 personas. Podés ajustar la cantidad tocando la card.`
      );
    }
    goToCategory(key);
  }

  function decline() {
    if (!question) return;
    const index = question.index + 1;
    if (index >= question.missing.length) finish();
    else setQuestion({ ...question, index });
  }

  /** Controlador del modo selección para una categoría (solo se usa en vista grilla). */
  function selectionFor(catKey: string): SelectionController | undefined {
    if (!session || selectionCat !== catKey) return undefined;
    const { ticketId, personas } = session;
    const kind = selectionCat;
    return {
      isSelected: (item) => isExtraSelected(kind, ticketId, item),
      toggle: (item) => toggleExtra(kind, ticketId, item, personas),
    };
  }

  return {
    active,
    session,
    chip,
    setChip,
    askingPeople,
    openPeople: () => !active && setAskingPeople(true),
    closePeople: () => {
      setAskingPeople(false);
    },
    start,
    exit,
    startFinishFlow,
    question: question ? question.missing[question.index] : null,
    accept,
    decline,
    closeQuestion: () => setQuestion(null),
    selectionFor,
  };
}

export type Asado = ReturnType<typeof useAsado>;
