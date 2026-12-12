"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { suggestExtras } from "@/lib/advisor";
import { computeProgress, MEAT_CATEGORIES, sobra } from "@/lib/asado";
import { getTicket, getTicketEntries, getTicketTotal, kgOf, qtyLabel, useCart, type LineEntry } from "@/lib/cartStore";
import { useOrbeElevated } from "@/lib/orbeStore";
import { getMode, money } from "@/lib/pricing";
import { amountText } from "@/lib/saleRules";
import type { Products } from "@/lib/types";
import { useDialog } from "@/lib/useDialog";
import { CutPicker } from "./CutPicker";
import type { Asado, AsadoChip } from "./useAsado";

const ORBE_TEXT_PEOPLE =
  "Decime cuántos comen y te voy diciendo para cuántos alcanza lo que sumes.";

/** Llama sobre una parrilla redonda: se reconoce como "asado" aun a tamaño chico. */
const GrillIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    <path fill="currentColor" stroke="none" d="M12.4 1.6c.4 2.3 3.9 3.700 3.9 6.700a4.300 4.300 0 0 1-8.600.200c0-1.600.8-2.700 1.7-3.500.1 1.100.6 1.800 1.3 2.100-.5-2.300.3-4.200 1.700-5.500z" />
    <path d="M3 13.5h18" />
    <path d="M5 13.5a7 5 0 0 0 14 0" />
    <path d="M8.500 18l-2 4.200M15.500 18l2 4.200" />
  </svg>
);

/** Botón de la toolbar. Se oculta mientras el modo está prendido. */
export function AsadoButton({ asado }: { asado: Asado }) {
  return (
    <button
      type="button"
      className={"ca-toggle-btn" + (asado.active ? " ca-toggle-btn--hidden" : "")}
      title="Calculá cuánta carne llevar"
      onClick={asado.openPeople}
    >
      <GrillIcon />
      <span>
        <span className="ca-toggle-extra">Armar </span>
        <span className="ca-toggle-word">asado</span>
      </span>
    </button>
  );
}

const CHIPS: { key: AsadoChip; label: string }[] = [
  { key: "asado", label: "🔥 Cortes para la parrilla" },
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

function PeopleModal({ initial, onConfirm, onClose }: { initial: number; onConfirm: (n: number) => void; onClose: () => void }) {
  const [n, setN] = useState(initial);
  return (
    <Sheet onClose={onClose} orbeText={ORBE_TEXT_PEOPLE}>
      <p className="ca-step-label">Paso 1 de 3</p>
      <p className="ca-modal-title">¿Cuántos comen?</p>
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
        Elegir la carne
      </button>
      <button type="button" className="ca-modal-cancel" onClick={onClose}>
        Cancelar
      </button>
    </Sheet>
  );
}

const kgText = (kg: number) => `${(Math.round(kg * 10) / 10).toLocaleString("es-AR")} kg`;
/** Lo que se vende por pieza dice también cuánto pesa: "2 unidades" solo no deja hacer la cuenta. */
const amountWithKg = (e: LineEntry) => (e.unitLabel === "kg" ? qtyLabel(e) : `${qtyLabel(e)} · ~${kgText(kgOf(e))}`);

const asadoTotal = (ticketId: string) => (getTicket(ticketId) ? getTicketTotal(ticketId) : 0);

/** Paso 2: barra fija abajo con lo que alcanza y cuánto va. No tapa los productos. */
function MeatBar({ asado }: { asado: Asado }) {
  useCart();
  const [open, setOpen] = useState(false);
  // La barra cambia de alto (avisos, lista abierta): los botones flotantes se acomodan arriba de ella.
  const barRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const bar = barRef.current;
    if (!bar) return;
    const observer = new ResizeObserver(() => document.body.style.setProperty("--ca-bar-h", `${bar.offsetHeight}px`));
    observer.observe(bar);
    return () => {
      observer.disconnect();
      document.body.style.removeProperty("--ca-bar-h");
    };
  }, []);
  if (!asado.session) return null;
  const { ticketId, personas } = asado.session;
  const { cubiertas, pct } = computeProgress(ticketId, personas);
  const total = asadoTotal(ticketId);
  const entries = getTicket(ticketId) ? getTicketEntries(ticketId) : [];
  const meatKg = entries.filter((e) => MEAT_CATEGORIES.includes(e.category)).reduce((s, e) => s + kgOf(e), 0);
  return (
    <section ref={barRef} className="ca-bar" aria-label="Armar el asado">
      <div className="ca-bar-inner">
        <div className="ca-bar-top">
          <span className="ca-step-label">Paso 2 de 3 · La carne</span>
          <button type="button" className="ca-bar-link" onClick={asado.exit}>
            Salir
          </button>
        </div>
        <p className="ca-bar-main" aria-live="polite">
          {cubiertas >= personas ? (
            <>
              ✓ La carne alcanza para <strong>los {personas}</strong>
            </>
          ) : (
            <>
              Alcanza para{" "}
              <strong>
                {cubiertas} de {personas}
              </strong>{" "}
              personas
            </>
          )}
          <span className="ca-bar-total">{money(total)}</span>
        </p>
        {meatKg > 0 && (
          <p className="ca-bar-kg">
            ~{kgText(meatKg)} de carne · {Math.round((meatKg / personas) * 100) * 10} g cada uno
          </p>
        )}
        {sobra(cubiertas, personas) && (
          <p className="ca-bar-excess">
            Alcanza para {cubiertas}: lo que sobre, a la heladera.{" "}
            <button type="button" onClick={asado.openPicker}>
              Ajustar cortes
            </button>
          </p>
        )}
        <div className="ca-bar-rail">
          <div className="ca-bar-fill" style={{ width: `${pct}%` }} />
        </div>
        {entries.length > 0 && (
          <>
            {/* Lo que va sumado se ve acá, sin tener que buscar las cards. */}
            <button type="button" className="ca-list-toggle" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
              <span className="ca-list-summary">
                {open ? "Lo que llevás" : entries.map((e) => `${qtyLabel(e)} ${e.product.name}`).join(" · ")}
              </span>
              <span className="ca-list-more">{open ? "Ocultar" : `Ver (${entries.length})`}</span>
            </button>
            {open && (
              <ul className="ca-list">
                {entries.map((e) => (
                  <li key={e.key}>
                    <span className="ca-side-name">
                      {e.product.name}
                      <small>{amountWithKg(e)}</small>
                    </span>
                    <strong>{money(e.qty * e.unitPrice)}</strong>
                    <button type="button" aria-label={`Quitar ${e.product.name}`} onClick={() => asado.remove(e.key)}>
                      &times;
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
        <div className="ca-bar-actions">
          <button type="button" className="ca-bar-btn" onClick={asado.openPeople}>
            Atrás
          </button>
          <button type="button" className="ca-bar-btn" onClick={asado.openPicker}>
            Armámelo vos
          </button>
          <button type="button" className="ca-bar-btn ca-bar-btn--primary" onClick={asado.toSides} disabled={total === 0}>
            Seguir
          </button>
        </div>
      </div>
    </section>
  );
}

/** Paso 3: todos los acompañamientos juntos, cada uno con su cantidad sugerida y opcional. */
function SidesSheet({ asado, products }: { asado: Asado; products: Products }) {
  useCart();
  if (!asado.session) return null;
  const { ticketId, personas } = asado.session;
  const total = asadoTotal(ticketId);
  return (
    <Sheet onClose={asado.toMeat} orbeText="Sumá lo que quieras para acompañar. Todo es opcional.">
      <p className="ca-step-label">Paso 3 de 3</p>
      <p className="ca-modal-title">Para acompañar</p>
      <ul className="ca-sides">
        {suggestExtras(products, [], personas).map((choice) => {
          const { item, mode, qty } = choice.line;
          const added = asado.isSideAdded(choice);
          return (
            <li key={item.name}>
              <button type="button" className="ca-side" aria-pressed={added} onClick={() => asado.toggleSide(choice)}>
                <span className="ca-side-name">
                  {item.name}
                  <small>
                    {amountText(choice.line)} · {money(qty * getMode(item, mode)!.unitPrice)}
                  </small>
                </span>
                <span className="ca-side-state">{added ? "✓ Sumado" : "Sumar"}</span>
              </button>
            </li>
          );
        })}
      </ul>
      <p className="ca-summary" aria-live="polite">
        Tu asado para {personas}: <strong>{money(total)}</strong>
        <small>{money(Math.round(total / personas / 100) * 100)} cada uno</small>
      </p>
      <button type="button" className="ca-confirm-btn" onClick={asado.finish}>
        Ver mi pedido
      </button>
      <button type="button" className="ca-modal-cancel" onClick={asado.toMeat}>
        Atrás
      </button>
    </Sheet>
  );
}

/** Barra y hojas del modo (todo lo que flota sobre la página). */
export function AsadoOverlays({ asado, products }: { asado: Asado; products: Products }) {
  return (
    <>
      {asado.active && asado.step === 2 && <MeatBar asado={asado} />}
      {asado.step === 3 && <SidesSheet asado={asado} products={products} />}
      {asado.picking && asado.session && (
        <Sheet onClose={asado.closePicker} orbeText="Marcá los cortes que te gustan y yo calculo las cantidades.">
          <CutPicker
            products={products}
            ticketId={asado.session.ticketId}
            personas={asado.session.personas}
            onConfirm={asado.useCuts}
          />
          <button type="button" className="ca-modal-cancel" onClick={asado.closePicker}>
            Cancelar
          </button>
        </Sheet>
      )}
      {asado.askingPeople && (
        <PeopleModal initial={asado.session?.personas ?? 8} onConfirm={asado.start} onClose={asado.closePeople} />
      )}
    </>
  );
}
