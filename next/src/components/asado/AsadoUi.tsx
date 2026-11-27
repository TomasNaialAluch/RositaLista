"use client";

import { useRef, useState, type ReactNode } from "react";
import { computeProgress } from "@/lib/asado";
import { useCart } from "@/lib/cartStore";
import { useOrbeElevated } from "@/lib/orbeStore";
import { useDialog } from "@/lib/useDialog";
import type { Asado, AsadoChip } from "./useAsado";

const ORBE_TEXT_PEOPLE =
  "Elegí cuántas personas van al asado — con eso te voy diciendo cuánta carne te falta a medida que sumás cortes.";

const GrillIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <ellipse cx="12" cy="6" rx="8" ry="2.3" />
    <path d="M5.2 6.3v1M8.6 6v1.4M12 6v1.4M15.4 6v1.4M18.8 6.3v1" />
    <path d="M4.5 7.6l-1 8.4" />
    <path d="M19.5 7.6l1 8.4" />
    <path d="M6.5 12.3h11" />
    <path d="M12 21c-1.6 0-2.8-1.1-2.8-2.6 0-1.1.6-1.8 1-2.6.1.7.5 1.1.9.9-.3-1.1.2-1.9 1-2.5.1 1.2.9 1.9 1.5 2.7.5.7.2 1.6-.4 1.9.6-.1 1-.7.9-1.4.5.6.7 1.3.7 2 0 1.5-1.2 2.6-2.8 2.6z" />
  </svg>
);

/** Botón de la toolbar. Se oculta mientras el modo está prendido. */
export function AsadoButton({ asado }: { asado: Asado }) {
  return (
    <button
      type="button"
      className={"ca-toggle-btn" + (asado.active ? " ca-toggle-btn--hidden" : "")}
      aria-label="Calcular asado"
      title="Calcular asado"
      onClick={asado.openPeople}
    >
      <GrillIcon />
    </button>
  );
}

const CHIPS: { key: AsadoChip; label: string }[] = [
  { key: "asado", label: "🔥 Cortes de asado" },
  { key: "todos", label: "Ver todos los cortes" },
];

/** Chips "Cortes de asado" / "Ver todos los cortes", solo durante el modo. */
export function AsadoChips({ asado }: { asado: Asado }) {
  if (!asado.active) return null;
  return (
    <div className="asado-filter">
      {CHIPS.map((c) => (
        <button
          key={c.key}
          type="button"
          className={"asado-filter-chip" + (asado.chip === c.key ? " asado-filter-chip--active" : "")}
          aria-pressed={asado.chip === c.key}
          onClick={() => asado.setChip(c.key)}
        >
          {c.label}
        </button>
      ))}
    </div>
  );
}

function Sheet({ onClose, orbeText, children }: { onClose: () => void; orbeText: string; children: ReactNode }) {
  useOrbeElevated(orbeText);
  const panelRef = useRef<HTMLDivElement>(null);
  useDialog(panelRef, onClose);
  return (
    <div
      className="ca-modal-overlay"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div ref={panelRef} tabIndex={-1} className="ca-modal" role="dialog" aria-modal="true">
        {children}
      </div>
    </div>
  );
}

function PeopleModal({ onConfirm, onClose }: { onConfirm: (n: number) => void; onClose: () => void }) {
  const [n, setN] = useState(8);
  return (
    <Sheet onClose={onClose} orbeText={ORBE_TEXT_PEOPLE}>
      <p className="ca-modal-title">¿Cuántos son en el asado?</p>
      <div className="ca-stepper">
        <button type="button" className="ca-step-btn ca-minus" aria-label="Restar" onClick={() => setN((v) => Math.max(1, v - 1))}>
          −
        </button>
        <span className="ca-qty">
          {n} {n === 1 ? "persona" : "personas"}
        </span>
        <button type="button" className="ca-step-btn ca-plus" aria-label="Sumar" onClick={() => setN((v) => v + 1)}>
          +
        </button>
      </div>
      <button type="button" className="ca-confirm-btn" onClick={() => onConfirm(n)}>
        Empezar
      </button>
    </Sheet>
  );
}

/** Contador flotante: cuánta carne falta y cuántas provoletas hay sobre las sugeridas. */
function Widget({ asado }: { asado: Asado }) {
  useCart();
  if (!asado.session) return null;
  const { kgFaltan, pct, provoletaQty, provoletaSugerida } = computeProgress(asado.session.ticketId, asado.session.personas);
  return (
    <div className="ca-widget">
      <button type="button" className="ca-widget-close" aria-label="Salir del modo asado" onClick={asado.exit}>
        &times;
      </button>
      <div className="ca-widget-rail">
        <div className="ca-widget-fill" style={{ height: `${pct}%` }} />
      </div>
      <p className="ca-widget-kg">{kgFaltan > 0 ? `${kgFaltan} kg` : "¡Listo!"}</p>
      <p className="ca-widget-label">de carne</p>
      <p className="ca-widget-provoleta">
        {provoletaSugerida > 0 ? `🧀 ${provoletaQty}/${provoletaSugerida} provoletas` : ""}
      </p>
      <button type="button" className="ca-widget-finish" onClick={asado.startFinishFlow}>
        Terminar pedido
      </button>
    </div>
  );
}

/** Contador y modales del modo (todo lo que flota sobre la página). */
export function AsadoOverlays({ asado }: { asado: Asado }) {
  const q = asado.question;
  return (
    <>
      <Widget asado={asado} />
      {asado.askingPeople && <PeopleModal onConfirm={asado.start} onClose={asado.closePeople} />}
      {q && (
        <Sheet onClose={asado.closeQuestion} orbeText={q.pregunta}>
          <p className="ca-modal-title">{q.pregunta}</p>
          <button type="button" className="ca-confirm-btn" onClick={() => asado.accept(q.key)}>
            Sí, agregar
          </button>
          <button type="button" className="ca-modal-cancel" onClick={asado.decline}>
            No, gracias
          </button>
        </Sheet>
      )}
    </>
  );
}
