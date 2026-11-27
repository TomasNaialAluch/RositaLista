"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { favoriteKey, toggleFavorite } from "@/lib/account/data";
import { updateData, useAccount, withAccount, getAccount } from "@/lib/account/store";
import { useCart } from "@/lib/cartStore";
import { DEFAULT_OPTION, hasChoice } from "@/lib/preparation";
import { useEstilo } from "@/lib/estilo";
import { getSaleModes, money, priceParts } from "@/lib/pricing";
import { activeCombos, addOrIncrement, decrementRespectingMin, increment, qtyText, type Combo } from "@/lib/purchase";
import type { Product, SaleMode } from "@/lib/types";
import { DetailModal, ModeModal, PrepModal, QuantityModal } from "./PurchaseModals";

export type ItemVariant = "grid" | "list";

/** Modo selección (usado por Calcular Asado para embutidos/achuras): reemplaza el flujo de compra por "Seleccionar". */
export interface SelectionController {
  isSelected: (item: Product) => boolean;
  toggle: (item: Product) => void;
}

type Flow =
  | null
  | { kind: "mode" }
  | { kind: "prep"; mode: SaleMode; after: "add" | "detail" }
  | { kind: "qty"; mode: SaleMode; preparacion: string };

interface Props {
  variant: ItemVariant;
  catKey: string;
  item: Product;
  selection?: SelectionController;
  /** Aplica la animación de entrada (cuando aparece por el buscador). */
  entering?: boolean;
}

/**
 * Producto del catálogo, en grilla (card) o lista (fila). Reemplaza a Cards.createProductCard y
 * ProductList.createProductRow del estático, que eran casi copias. La única diferencia entre
 * variantes es el prefijo de clases (rc-/rl-) y el wrapper.
 */
export function ProductItem({ variant, catKey, item, selection, entering }: Props) {
  useCart();
  const grid = variant === "grid";
  const p = grid ? "rc" : "rl";
  const root = grid ? "rc-card" : "rl-row";

  const modes = getSaleModes(item);
  // Diseño A: la tarjeta (rosa) muestra solo nombre y precio; al tocarla se abre la ficha con todo.
  const compact = useEstilo() === "a" && grid;
  const account = useAccount();
  const favKey = favoriteKey(catKey, item.name);
  const isFavorite = account.data.favorites.includes(favKey);
  const favorite = account.status !== "off" && (
    <button
      type="button"
      className="fav-btn"
      aria-pressed={isFavorite}
      aria-label={isFavorite ? `Quitar ${item.name} de favoritos` : `Guardar ${item.name} en favoritos`}
      onClick={(e) => {
        e.stopPropagation();
        withAccount("Ingresá o creá una cuenta para guardar tus favoritos.", () => {
          // Si recién entra y ya lo tenía guardado, no se lo saca.
          if (account.status !== "user" && getAccount().data.favorites.includes(favKey)) return;
          updateData((d) => toggleFavorite(d, favKey));
        });
      }}
    >
      {isFavorite ? "♥" : "♡"}
    </button>
  );
  const hasMultipleCombos = modes.length > 1 || hasChoice(item);

  const [flow, setFlow] = useState<Flow>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [pulsing, setPulsing] = useState(false);
  // La combinación "principal" es pegajosa: la que el usuario eligió en la card.
  const [primaryKey, setPrimaryKey] = useState<Pick<Combo, "modeKey" | "preparacion"> | null>(null);
  const pulseTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (pulseTimer.current && clearTimeout(pulseTimer.current)), []);

  function pulse() {
    setPulsing(true);
    if (pulseTimer.current) clearTimeout(pulseTimer.current);
    pulseTimer.current = setTimeout(() => setPulsing(false), 220);
  }

  const combos = activeCombos(catKey, item, modes);
  // Si hay una combinación principal elegida y sigue con cantidad, se mantiene; si no, la primera activa.
  const primary =
    (primaryKey && combos.find((c) => c.modeKey === primaryKey.modeKey && c.preparacion === primaryKey.preparacion)) ||
    combos[0] ||
    null;

  const className = [
    root,
    pulsing && `${root}--pulse`,
    hasMultipleCombos && primary && `${root}--tappable`,
    entering && `${root}--entering`,
    grid && account.status !== "off" && "rc-card--fav",
    selection && grid && selection.isSelected(item) && "rc-card--selected",
  ]
    .filter(Boolean)
    .join(" ");

  const metaParts = [item.cut, item.min ? `Mín: ${item.min}` : null].filter(Boolean);
  const mainMode = modes.find((m) => m.key === "kilo") || modes[0];
  const altMode = mainMode && modes.length > 1 ? modes.find((m) => m.key !== mainMode.key) : undefined;

  const info = compact ? (
    <>
      <p className="rc-name">
        <button type="button" aria-haspopup="dialog">
          {item.name}
        </button>
      </p>
      {mainMode ? (
        <p className="rc-price">
          {money(mainMode.precioPorKg)}
          <small> /kg</small>
        </p>
      ) : (
        <p className="rc-unavailable">Consultar precio</p>
      )}
    </>
  ) : (
    <>
      <p className={`${p}-name`}>{item.name}</p>
      {metaParts.length > 0 && <p className={`${p}-meta`}>{metaParts.join(" · ")}</p>}
      {modes.length === 0 ? (
        <p className={`${p}-unavailable`}>Consultar precio</p>
      ) : (
        <>
          <p className={`${p}-price`}>{priceParts(mainMode).headline}</p>
          {priceParts(mainMode).note && <p className={`${p}-price-alt`}>{priceParts(mainMode).note}</p>}
          {altMode && (
            <p className={`${p}-price-alt`}>
              {altMode.aliasName ? `${altMode.label} (${altMode.aliasName})` : altMode.label}: {altMode.detail}
            </p>
          )}
        </>
      )}
    </>
  );

  if (modes.length === 0) {
    return (
      <div className={className} data-item-name={item.name}>
        {grid ? info : <div className="rl-info">{info}</div>}
      </div>
    );
  }

  function addCombo(mode: SaleMode, preparacion: string) {
    setPrimaryKey({ modeKey: mode.key, preparacion });
    addOrIncrement(catKey, item, mode, preparacion);
    pulse();
    setFlow({ kind: "qty", mode, preparacion });
  }

  /** Si el producto tiene opciones de preparación pregunta cuál; si no, sigue directo con la default. */
  function withPrepStep(mode: SaleMode, after: "add" | "detail") {
    if (hasChoice(item)) setFlow({ kind: "prep", mode, after });
    else if (after === "add") addCombo(mode, DEFAULT_OPTION);
  }

  function onAddClick() {
    if (modes.length > 1) setFlow({ kind: "mode" });
    else withPrepStep(modes[0], "add");
  }

  let action: React.ReactNode;
  if (selection) {
    const selected = selection.isSelected(item);
    action = (
      <button
        type="button"
        className={`${p}-select-btn` + (selected ? ` ${p}-select-btn--selected` : "")}
        onClick={() => selection.toggle(item)}
      >
        {selected ? "✓ Seleccionado" : "Seleccionar"}
      </button>
    );
  } else if (compact) {
    const mode = primary && modes.find((m) => m.key === primary.modeKey);
    action = mode ? (
      <button type="button" className="rc-in-cart" onClick={() => setDetailOpen(true)}>
        ✓ {combos.length > 1 ? `${combos.length} en el pedido` : qtyText(mode, primary.qty)}
      </button>
    ) : (
      <button type="button" className="rc-add-btn rc-add-btn--round" aria-label={`Agregar ${item.name}`} onClick={onAddClick}>
        +
      </button>
    );
  } else if (!primary) {
    action = (
      <button type="button" className={`${p}-add-btn`} onClick={onAddClick}>
        + Agregar
      </button>
    );
  } else {
    const mode = modes.find((m) => m.key === primary.modeKey)!;
    action = (
      <div className={`${p}-stepper`}>
        <button
          type="button"
          className={`${p}-step-btn ${p}-minus`}
          aria-label="Restar"
          onClick={() => decrementRespectingMin(catKey, item, mode, primary.preparacion)}
        >
          −
        </button>
        <span className={`${p}-qty`}>{qtyText(mode, primary.qty)}</span>
        <button
          type="button"
          className={`${p}-step-btn ${p}-plus`}
          aria-label="Sumar"
          onClick={() => {
            increment(catKey, item, mode, primary.preparacion);
            pulse();
          }}
        >
          +
        </button>
      </div>
    );
  }

  function onRootClick(e: React.MouseEvent) {
    if (compact) {
      // Tocar la rosa (fuera de los botones de agregar) abre la ficha del producto.
      if (!(e.target as HTMLElement).closest(".rc-action, .fav-btn")) setDetailOpen(true);
      return;
    }
    if (selection || !hasMultipleCombos || !primary) return;
    if ((e.target as HTMLElement).closest(`.${p}-stepper, .${p}-add-btn, .fav-btn`)) return;
    setDetailOpen(true);
  }

  // Los modales van en un portal al <body>: no dependen del overflow/transform del catálogo.
  const renderOverlays = () =>
    createPortal(
    <>
      {flow?.kind === "mode" && (
        <ModeModal
          p={p}
          item={item}
          modes={modes}
          onCancel={() => setFlow(null)}
          onChoose={(mode) => {
            setFlow(null);
            withPrepStep(mode, "add");
          }}
        />
      )}
      {flow?.kind === "prep" && (
        <PrepModal
          p={p}
          item={item}
          onCancel={() => setFlow(null)}
          onChoose={(prep) => {
            const { mode, after } = flow;
            if (after === "add") addCombo(mode, prep);
            else {
              addOrIncrement(catKey, item, mode, prep);
              setFlow(null);
            }
          }}
        />
      )}
      {flow?.kind === "qty" && (
        <QuantityModal
          p={p}
          catKey={catKey}
          item={item}
          modes={modes}
          mode={flow.mode}
          preparacion={flow.preparacion}
          onClose={() => setFlow(null)}
        />
      )}
      {detailOpen && (
        <DetailModal
          p={p}
          catKey={catKey}
          item={item}
          modes={modes}
          hidden={flow?.kind === "prep" || flow?.kind === "mode"}
          intro={
            compact ? (
              <div className="rc-sheet-intro">
                {item.cut && <span>{item.cut}</span>}
                {favorite}
              </div>
            ) : undefined
          }
          onAskPrep={(mode) => withPrepStep(mode, "detail")}
          onClose={() => setDetailOpen(false)}
        />
      )}
    </>,
    document.body
  );

  return (
    <>
      <div className={className} data-item-name={item.name} onClick={onRootClick}>
        {grid ? (
          <>
            {!compact && favorite}
            {info}
            <div className="rc-action">{action}</div>
          </>
        ) : (
          <>
            <div className="rl-info">{info}</div>
            {favorite}
            <div className="rl-action">{action}</div>
          </>
        )}
      </div>
      {(flow || detailOpen) && renderOverlays()}
    </>
  );
}

