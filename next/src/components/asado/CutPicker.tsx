"use client";

import { useState } from "react";
import asadoOrder from "@/data/asadoOrder.json";
import { MEAT_CATEGORIES, planWithCuts, sacables, sobra } from "@/lib/asado";
import { getTicket, getTicketEntries } from "@/lib/cartStore";
import { getMode, getSaleModes, money, priceParts } from "@/lib/pricing";
import { amountText } from "@/lib/saleRules";
import { normalize } from "@/lib/search";
import type { DraftLine } from "@/lib/orderParser";
import type { Product, Products } from "@/lib/types";

const PARRILLA = new Set<string>([...Object.values(asadoOrder as Record<string, string[]>).flat(), "Pata / Muslo"]);
const FILTERS = [
  { key: "parrilla", label: "Para la parrilla" },
  { key: "vacuno", label: "Vacuno" },
  { key: "cerdo", label: "Cerdo" },
  { key: "pollo", label: "Pollo" },
];

/** El mismo mínimo que muestra la card: los kilos si se vende por kilo, si no el de la pieza. */
function minimumText(item: Product) {
  const kilo = getMode(item, "kilo");
  const text = kilo && kilo.minQty > 1 ? `${kilo.minQty} kg` : item.min;
  return text ? `Mín. ${text}` : null;
}

/** "Armámelo vos": el cliente marca los cortes y la página reparte las cantidades según los mínimos. */
export function CutPicker({
  products,
  ticketId,
  personas,
  onConfirm,
}: {
  products: Products;
  ticketId: string;
  personas: number;
  onConfirm: (lines: DraftLine[]) => void;
}) {
  // Arranca con la carne que ya estaba anotada, para ajustar sobre eso.
  const [selected, setSelected] = useState<string[]>(() =>
    getTicket(ticketId)
      ? [...new Set(getTicketEntries(ticketId).filter((e) => MEAT_CATEGORIES.includes(e.category)).map((e) => e.product.name))]
      : []
  );
  const [filter, setFilter] = useState("parrilla");
  const [query, setQuery] = useState("");

  const search = normalize(query);
  // Al buscar se mira en toda la carne, no solo en el filtro elegido.
  const items = MEAT_CATEGORIES.flatMap((cat) => (products[cat]?.items ?? []).map((item) => ({ cat, item })))
    .filter(({ item }) => getSaleModes(item).length > 0)
    .filter(({ cat, item }) =>
      search ? normalize(item.name).includes(search) : filter === "parrilla" ? PARRILLA.has(item.name) : cat === filter
    );

  const plan = planWithCuts(products, selected, personas);
  const excess = plan.lines.length > 0 && sobra(plan.cubiertas, personas);
  const removable = excess ? sacables(products, selected, personas) : [];
  const kg = (Math.round(plan.kg * 10) / 10).toLocaleString("es-AR");
  const amountOf = new Map(plan.lines.map((l) => [l.item.name, amountText(l)]));
  const toggle = (name: string) =>
    setSelected((now) => (now.includes(name) ? now.filter((n) => n !== name) : [...now, name]));

  return (
    <>
      <p className="ca-step-label">Armámelo vos · {personas} personas</p>
      <p className="ca-modal-title">¿Qué cortes querés?</p>
      <input
        type="search"
        className="ca-search"
        placeholder="Buscar corte…"
        aria-label="Buscar corte"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <div className="ca-filters" role="group" aria-label="Filtrar cortes">
        {FILTERS.map((f) => (
          <button
            key={f.key}
            type="button"
            className="prep-chip"
            aria-pressed={!search && filter === f.key}
            onClick={() => {
              setFilter(f.key);
              setQuery("");
            }}
          >
            {f.label}
          </button>
        ))}
      </div>
      <ul className="ca-sides ca-cuts">
        {items.map(({ item }) => (
          <li key={item.name}>
            <button type="button" className="ca-side" aria-pressed={selected.includes(item.name)} onClick={() => toggle(item.name)}>
              <span className="ca-side-name">
                {item.name}
                <small>
                  {[item.cut, priceParts(getSaleModes(item)[0]).headline, minimumText(item)].filter(Boolean).join(" · ")}
                </small>
              </span>
              <span className="ca-side-state">{amountOf.has(item.name) ? `✓ ${amountOf.get(item.name)}` : "Elegir"}</span>
            </button>
          </li>
        ))}
        {items.length === 0 && <li className="ca-empty">No encontramos ese corte.</li>}
      </ul>
      <div className="ca-preview" aria-live="polite">
        {plan.lines.length === 0 ? (
          <p>Marcá uno o más cortes y te calculo cuánto de cada uno.</p>
        ) : (
          <p>
            <strong>{money(plan.total)}</strong> · ~{kg} kg
            {!excess && ` · alcanza para ${plan.cubiertas}`}
          </p>
        )}
      </div>
      {excess && (
        <div className="ca-excess" role="status">
          <p className="ca-excess-title">
            Te va a sobrar: alcanza para {plan.cubiertas} y son {personas}
          </p>
          <p>
            {selected.length === 1
              ? `${selected[0]} tiene una compra mínima, y con eso ya sobra.`
              : "Cada corte tiene una compra mínima o va entero, y al sumar varios se junta de más."}{" "}
            Lo que sobre va a la heladera.
          </p>
          {removable.length > 0 && (
            <>
              <p>Para ajustar, sacá uno:</p>
              <div className="ca-excess-options">
                {removable.slice(0, 2).map((o) => (
                  <button key={o.name} type="button" className="prep-chip" onClick={() => toggle(o.name)}>
                    Sacar {o.name} (ahorrás {money(o.ahorro)})
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      )}
      <button type="button" className="ca-confirm-btn" disabled={!plan.lines.length} onClick={() => onConfirm(plan.lines)}>
        {excess ? "Llevar todo igual" : "Usar esta carne"}
      </button>
    </>
  );
}
