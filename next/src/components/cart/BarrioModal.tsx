"use client";

import { useEffect, useRef, useState } from "react";
import { OTRO_BARRIO, getConfig, getShipping, setShippingChoice, useCart } from "@/lib/cartStore";
import { useDialog } from "@/lib/useDialog";
import { useSwipeToClose } from "@/lib/useSwipeToClose";

interface Props {
  open: boolean;
  onClose: () => void;
  /** Se llama después de elegir (para que el padre enfoque el campo "¿Cuál?" si fue "Otro"). */
  onSelected: (value: string) => void;
}

/** Selector de barrio (bottom-sheet con búsqueda). El costo de envío NO se muestra acá, solo en el pedido. */
export function BarrioModal({ open, onClose, onSelected }: Props) {
  useCart();
  const [term, setTerm] = useState("");
  const contentRef = useRef<HTMLDivElement>(null);
  const handleRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  useSwipeToClose(contentRef, handleRef, onClose);
  useDialog(contentRef, onClose, open);

  useEffect(() => {
    if (open) {
      setTerm("");
      searchRef.current?.focus();
    }
  }, [open]);

  const t = term.trim().toLowerCase();
  const barrios = (getConfig().barrios || []).filter((b) => b.nombre.toLowerCase().includes(t));
  const otroMatches = "otro".includes(t);
  const choice = getShipping().choice;

  function select(value: string) {
    setShippingChoice(value);
    onClose();
    onSelected(value);
  }

  return (
    <div
      className={"cart-modal barrio-modal" + (open ? "" : " hidden")}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div ref={contentRef} tabIndex={-1} className="cart-modal-content barrio-modal-content" role="dialog" aria-modal="true">
        <div ref={handleRef} className="cart-modal-handle" aria-hidden="true" />
        <button type="button" className="cart-close-btn" aria-label="Cerrar" onClick={onClose}>
          &times;
        </button>
        <h2>¿De qué barrio sos?</h2>
        <input
          ref={searchRef}
          type="text"
          className="cart-input barrio-search-input"
          placeholder="Buscar barrio…"
          autoComplete="off"
          value={term}
          onChange={(e) => setTerm(e.target.value)}
        />
        <ul className="barrio-list">
          {barrios.map((b) => (
            <li key={b.nombre}>
              <button
                type="button"
                className={"barrio-option" + (choice === b.nombre ? " barrio-option--selected" : "")}
                onClick={() => select(b.nombre)}
              >
                {b.nombre}
              </button>
            </li>
          ))}
          {otroMatches && (
            <li>
              <button
                type="button"
                className={"barrio-option" + (choice === OTRO_BARRIO ? " barrio-option--selected" : "")}
                onClick={() => select(OTRO_BARRIO)}
              >
                Otro
              </button>
            </li>
          )}
          {barrios.length === 0 && !otroMatches && <li className="barrio-empty">No encontramos ese barrio</li>}
        </ul>
      </div>
    </div>
  );
}
