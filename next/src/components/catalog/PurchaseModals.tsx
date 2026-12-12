"use client";

import { useRef, type ReactNode } from "react";
import { getLineQty, useCart } from "@/lib/cartStore";
import { getOptions, hasChoice, DEFAULT_OPTION } from "@/lib/preparation";
import { money } from "@/lib/pricing";
import { activeCombos, addOrIncrement, comboTotal, decrementRespectingMin, increment, qtyText } from "@/lib/purchase";
import { useOrbeElevated } from "@/lib/orbeStore";
import { useDialog } from "@/lib/useDialog";
import type { Product, SaleMode } from "@/lib/types";

// Textos del Orbe en cada paso (docs/rediseno-orbe-guia.md, "Qué dice la viñeta en cada paso").
const ORBE_TEXT_MODE = 'Elegí si querés que te lo corte a pedido ("Por Kilo") o llevarte la pieza entera ("Por Unidad").';
const ORBE_TEXT_PREP = "Elegí cómo querés que te lo entreguemos: tal cual viene, o cortado de la forma que prefieras.";
const ORBE_TEXT_QUANTITY = "Ajustá la cantidad con los botones, y confirmá cuando estés listo.";
const ORBE_TEXT_DETAIL =
  "Acá podés sumar el otro modo de compra o agregar otra preparación de este mismo producto — se puede mezclar todo lo que quieras.";

/** `p` es el prefijo de clases de la vista: "rc" (grilla) o "rl" (lista). */
interface Common {
  p: "rc" | "rl";
}

const modeLabel = (m: SaleMode) => (m.aliasName ? `${m.label} — ${m.aliasName}` : m.label);

function Overlay({
  p,
  onClose,
  hidden,
  children,
}: Common & { onClose: () => void; hidden?: boolean; children: ReactNode }) {
  const panelRef = useRef<HTMLDivElement>(null);
  useDialog(panelRef, onClose, !hidden);
  return (
    <div
      className={`${p}-modal-overlay`}
      style={hidden ? { visibility: "hidden" } : undefined}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div ref={panelRef} tabIndex={-1} className={`${p}-modal`} role="dialog" aria-modal="true">
        {children}
      </div>
    </div>
  );
}

function Stepper({
  p,
  mini,
  mode,
  qty,
  onMinus,
  onPlus,
  style,
}: Common & {
  mini?: boolean;
  mode: SaleMode;
  qty: number;
  onMinus: () => void;
  onPlus: () => void;
  style?: React.CSSProperties;
}) {
  return (
    <div className={`${p}-stepper` + (mini ? ` ${p}-stepper--mini` : "")} style={style}>
      <button type="button" className={`${p}-step-btn ${p}-minus`} aria-label="Restar" onClick={onMinus}>
        −
      </button>
      <span className={`${p}-qty`}>{qtyText(mode, qty)}</span>
      <button type="button" className={`${p}-step-btn ${p}-plus`} aria-label="Sumar" onClick={onPlus}>
        +
      </button>
    </div>
  );
}

/** Elegir el modo de venta (Por Kilo / Por Unidad) de un producto que tiene más de uno. */
export function ModeModal({
  p,
  item,
  modes,
  onChoose,
  onCancel,
}: Common & { item: Product; modes: SaleMode[]; onChoose: (m: SaleMode) => void; onCancel: () => void }) {
  useOrbeElevated(ORBE_TEXT_MODE);
  return (
    <Overlay p={p} onClose={onCancel}>
      <p className={`${p}-modal-title`}>¿Cómo querés comprar &quot;{item.name}&quot;?</p>
      {modes.map((mode) => (
        <button key={mode.key} type="button" className={`${p}-modal-option`} onClick={() => onChoose(mode)}>
          <span className={`${p}-modal-option-label`}>{modeLabel(mode)}</span>
          <span className={`${p}-modal-option-detail`}>{mode.detail}</span>
        </button>
      ))}
      <button type="button" className={`${p}-modal-cancel`} onClick={onCancel}>
        Cancelar
      </button>
    </Overlay>
  );
}

/** Elegir cómo recibir la mercadería (ej: "Cortado a 3 dedos"). Solo se abre si hasChoice(item). */
export function PrepModal({
  p,
  item,
  onChoose,
  onCancel,
}: Common & { item: Product; onChoose: (prep: string) => void; onCancel: () => void }) {
  useOrbeElevated(ORBE_TEXT_PREP);
  return (
    <Overlay p={p} onClose={onCancel}>
      <p className={`${p}-modal-title`}>¿Cómo querés el corte de &quot;{item.name}&quot;?</p>
      {getOptions(item).map((option) => (
        <button key={option} type="button" className={`${p}-modal-option`} onClick={() => onChoose(option)}>
          <span className={`${p}-modal-option-label`}>{option}</span>
        </button>
      ))}
      <button type="button" className={`${p}-modal-cancel`} onClick={onCancel}>
        Cancelar
      </button>
    </Overlay>
  );
}

/**
 * Último paso de "Agregar": ajustar la cantidad ya sumada (el mínimo de compra)
 * antes de volver al home.
 */
export function QuantityModal({
  p,
  catKey,
  item,
  modes,
  mode,
  preparacion,
  onPrep,
  onClose,
}: Common & {
  catKey: string;
  item: Product;
  modes: SaleMode[];
  mode: SaleMode;
  preparacion: string;
  onPrep: (preparacion: string) => void;
  onClose: () => void;
}) {
  useCart();
  useOrbeElevated(ORBE_TEXT_QUANTITY);
  const qty = getLineQty(catKey, item, mode.key, preparacion);

  const titleParts = [item.name];
  if (modes.length > 1) titleParts.push(modeLabel(mode));

  return (
    <Overlay p={p} onClose={onClose}>
      <p className={`${p}-modal-title`}>{titleParts.join(" · ")}</p>
      <p className={`${p}-modal-mode-detail`}>{mode.detail}</p>
      {hasChoice(item) && (
        <div className="prep-chips" role="group" aria-label="Cómo lo querés">
          {getOptions(item).map((option) => (
            <button
              key={option}
              type="button"
              className="prep-chip"
              aria-pressed={option === preparacion}
              onClick={() => onPrep(option)}
            >
              {option}
            </button>
          ))}
        </div>
      )}
      <Stepper
        p={p}
        mode={mode}
        qty={qty}
        style={{ marginTop: 14 }}
        onMinus={() => {
          if (decrementRespectingMin(catKey, item, mode, preparacion) === 0) onClose();
        }}
        onPlus={() => increment(catKey, item, mode, preparacion)}
      />
      <p className={`${p}-modal-item-total`}>
        <span>Subtotal</span>
        <span>{money(qty * mode.unitPrice)}</span>
      </p>
      <button type="button" className={`${p}-add-btn`} onClick={onClose}>
        Agregar al carrito
      </button>
    </Overlay>
  );
}

/**
 * Detalle de un producto ya agregado: por cada modo, sus preparaciones activas, y deja sumar
 * el otro modo u otra preparación dentro del mismo modo.
 * `hidden` oculta el modal mientras se pregunta una preparación encima (evita dos fondos oscuros).
 */
export function DetailModal({
  p,
  catKey,
  item,
  modes,
  hidden,
  onAskPrep,
  onClose,
  intro,
}: Common & {
  /** Datos del producto que van bajo el título (cuando la tarjeta no los muestra). */
  intro?: ReactNode;
  catKey: string;
  item: Product;
  modes: SaleMode[];
  hidden: boolean;
  /** Pide la preparación para sumar una combinación nueva de ese modo. */
  onAskPrep: (mode: SaleMode) => void;
  onClose: () => void;
}) {
  useCart();
  useOrbeElevated(ORBE_TEXT_DETAIL, !hidden);
  const mini = p === "rc"; // en la grilla los controles del modal son más chicos
  const combos = activeCombos(catKey, item, modes);
  const choice = hasChoice(item);

  const renderRow = (mode: SaleMode, prep: string, label: string) => {
    const qty = getLineQty(catKey, item, mode.key, prep);
    return (
      <div key={prep} className={`${p}-modal-mode-row`}>
        <div className={`${p}-modal-mode-info`}>
          <span className={`${p}-modal-mode-name`}>{label}</span>
          <span className={`${p}-modal-mode-detail`}>{mode.detail}</span>
        </div>
        <div className={`${p}-modal-mode-control`}>
          {qty === 0 ? (
            <button
              type="button"
              className={`${p}-add-btn` + (mini ? ` ${p}-add-btn--mini` : "")}
              onClick={() => addOrIncrement(catKey, item, mode, prep)}
            >
              + Agregar
            </button>
          ) : (
            <Stepper
              p={p}
              mini={mini}
              mode={mode}
              qty={qty}
              onMinus={() => decrementRespectingMin(catKey, item, mode, prep)}
              onPlus={() => increment(catKey, item, mode, prep)}
            />
          )}
        </div>
      </div>
    );
  };

  return (
    <Overlay p={p} onClose={onClose} hidden={hidden}>
      <p className={`${p}-modal-title`}>{item.name}</p>
      {intro}
      {modes.map((mode) => {
        const active = combos.filter((c) => c.modeKey === mode.key);
        return (
          <div key={mode.key}>
            {/* Sin preparaciones, cada renglón ya dice el modo; con preparaciones va como subtítulo. */}
            {choice && modes.length > 1 && <p className={`${p}-modal-mode-name`}>{modeLabel(mode)}</p>}
            {choice && active.length === 0 && <p className={`${p}-modal-mode-detail`}>{mode.detail}</p>}
            {!choice ? (
              renderRow(mode, DEFAULT_OPTION, mode.label)
            ) : (
              <>
                {active.map((c) => (
                  renderRow(mode, c.preparacion, c.preparacion)
                ))}
                <div className={`${p}-modal-mode-row`}>
                  <button
                    type="button"
                    className={`${p}-add-btn` + (mini ? ` ${p}-add-btn--mini` : "")}
                    onClick={() => onAskPrep(mode)}
                  >
                    {active.length ? "+ Agregar otra preparación" : "+ Agregar"}
                  </button>
                </div>
              </>
            )}
          </div>
        );
      })}
      {combos.length > 0 && (
        <p className={`${p}-modal-item-total`}>
          <span>Subtotal</span>
          <span>{money(comboTotal(combos, modes))}</span>
        </p>
      )}
      <button type="button" className={`${p}-modal-cancel`} onClick={onClose}>
        Listo
      </button>
    </Overlay>
  );
}
