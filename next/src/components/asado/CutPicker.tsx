"use client";

import { useState } from "react";
import asadoOrder from "@/data/asadoOrder.json";
import { MEAT_CATEGORIES, planWithCuts } from "@/lib/asado";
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
  const kg = plan.lines.reduce((s, l) => s + (l.mode === "kilo" ? l.qty : l.qty * getMode(l.item, l.mode)!.pesoAproxKg!), 0);
  const total = plan.lines.reduce((s, l) => s + l.qty * getMode(l.item, l.mode)!.unitPrice, 0);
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
              <span className="ca-side-state">{selected.includes(item.name) ? "✓" : "Elegir"}</span>
            </button>
          </li>
        ))}
        {items.length === 0 && <li className="ca-empty">No encontramos ese corte.</li>}
      </ul>
      <div className="ca-preview" aria-live="polite">
        {plan.lines.length === 0 ? (
          <p>Marcá uno o más cortes y te calculo cuánto de cada uno.</p>
        ) : (
          <>
            <p>{plan.lines.map((l) => `${amountText(l)} de ${l.item.name}`).join(" · ")}</p>
            <p>
              <strong>{money(total)}</strong> · ~{(Math.round(kg * 10) / 10).toLocaleString("es-AR")} kg · alcanza para {plan.cubiertas}
              {plan.cubiertas >= personas * 1.3 && ". Sobra por los mínimos: sacá algún corte para ajustar."}
            </p>
          </>
        )}
      </div>
      <button type="button" className="ca-confirm-btn" disabled={!plan.lines.length} onClick={() => onConfirm(plan.lines)}>
        Usar esta carne
      </button>
    </>
  );
}
