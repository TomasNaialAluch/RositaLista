"use client";

import { useMemo, useState } from "react";
import {
  type BulkSpec,
  BLANK_ITEM,
  applyBulk,
  invalidBulk,
  moveItem,
  previewBulk,
  slugCategoryKey,
} from "@/lib/catalogAdmin";
import type { Product, Products } from "@/lib/types";

type Patch = (fn: (next: Products) => void) => void;

/** Editor de cortes y precios: una tarjeta por corte, pensada para usar también desde el celular. */
export function CatalogEditor({ categories, patch }: { categories: Products; patch: Patch }) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [newCategory, setNewCategory] = useState("");
  const [error, setError] = useState("");
  // Cortes tildados para el ajuste masivo, como "categoria:posicion". Se vacía si cambia el orden o la cantidad.
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const q = query.trim().toLowerCase();

  const total = useMemo(() => Object.values(categories).reduce((n, c) => n + c.items.length, 0), [categories]);

  const toggle = (ids: string[], on: boolean) =>
    setSelected((prev) => {
      const next = new Set(prev);
      for (const id of ids) (on ? next.add(id) : next.delete(id));
      return next;
    });
  // Cualquier cambio de estructura corre las posiciones: mejor empezar la selección de nuevo.
  const structural: Patch = (fn) => {
    setSelected(new Set());
    patch(fn);
  };

  function addCategory() {
    const label = newCategory.trim();
    const key = slugCategoryKey(label);
    if (!key) return setError("Poné un nombre para la categoría.");
    if (categories[key]) return setError("Ya existe una categoría con ese nombre.");
    patch((next) => {
      next[key] = { label, items: [] };
    });
    setNewCategory("");
    setError("");
  }

  return (
    <div>
      <div className="admin-toolbar">
        <input
          type="search"
          placeholder={`Buscar entre ${total} cortes…`}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      {selected.size > 0 && (
        <BulkPanel
          categories={categories}
          selected={selected}
          onClear={() => setSelected(new Set())}
          onApply={(spec) => {
            patch((next) => {
              const changes = previewBulk(next, selected, spec);
              Object.assign(next, applyBulk(next, changes));
            });
            setSelected(new Set());
          }}
        />
      )}

      {Object.entries(categories).map(([key, category]) => {
        const visible = category.items
          .map((item, index) => ({ item, index }))
          .filter(({ item }) => !q || item.name.toLowerCase().includes(q) || (item.cut ?? "").toLowerCase().includes(q));
        if (q && visible.length === 0) return null;
        return (
          <section key={key} className="admin-category">
            <div className="admin-category-head">
              <input
                className="admin-category-name"
                aria-label="Nombre de la categoría"
                value={category.label}
                onChange={(e) =>
                  patch((next) => {
                    next[key].label = e.target.value;
                  })
                }
              />
              {visible.length > 0 && (
                <label className="admin-check admin-selectall">
                  <input
                    type="checkbox"
                    checked={visible.every(({ index }) => selected.has(`${key}:${index}`))}
                    onChange={(e) => toggle(visible.map(({ index }) => `${key}:${index}`), e.target.checked)}
                  />
                  Elegir {q ? "los visibles" : "todos"}
                </label>
              )}
              <span className="admin-count">{category.items.length} cortes</span>
              {category.items.length === 0 && (
                <button
                  className="admin-danger"
                  onClick={() => {
                    if (confirm(`¿Borrar la categoría ${category.label}?`))
                      structural((next) => {
                        delete next[key];
                      });
                  }}
                >
                  Borrar categoría
                </button>
              )}
            </div>

            {visible.map(({ item, index }) => {
              const id = `${key}:${index}`;
              return (
                <ItemCard
                  key={id}
                  item={item}
                  expanded={open === id}
                  checked={selected.has(id)}
                  onCheck={(on) => toggle([id], on)}
                  onToggle={() => setOpen(open === id ? null : id)}
                  canUp={index > 0 && !q}
                  canDown={index < category.items.length - 1 && !q}
                  onChange={(p) =>
                    patch((next) => {
                      next[key].items[index] = p;
                    })
                  }
                  onMove={(d) =>
                    structural((next) => {
                      next[key].items = moveItem(next[key].items, index, d);
                    })
                  }
                  onRemove={() => {
                    if (confirm(`¿Borrar ${item.name || "este corte"} del catálogo?`))
                      structural((next) => {
                        next[key].items.splice(index, 1);
                      });
                  }}
                />
              );
            })}

            {!q && (
              <button
                className="admin-add"
                onClick={() => {
                  structural((next) => {
                    next[key].items.push(structuredClone(BLANK_ITEM));
                  });
                  setOpen(`${key}:${category.items.length}`);
                }}
              >
                + Agregar corte a {category.label}
              </button>
            )}
          </section>
        );
      })}

      <section className="admin-new-category">
        <h2>Nueva categoría</h2>
        <input placeholder="ej: Cordero" value={newCategory} onChange={(e) => setNewCategory(e.target.value)} />
        <button onClick={addCategory}>Crear categoría</button>
        {error && <p className="admin-error">{error}</p>}
      </section>
    </div>
  );
}

function num(v: string): number {
  return v === "" ? 0 : Number(v);
}

function ItemCard(props: {
  item: Product;
  expanded: boolean;
  checked: boolean;
  onCheck: (on: boolean) => void;
  canUp: boolean;
  canDown: boolean;
  onToggle: () => void;
  onChange: (item: Product) => void;
  onMove: (delta: -1 | 1) => void;
  onRemove: () => void;
}) {
  const { item, expanded, onChange } = props;
  const { kilo, unidad } = item.venta;
  const set = (p: Partial<Product>) => onChange({ ...item, ...p });
  const setKilo = (k: typeof kilo | null) => {
    const venta = { ...item.venta };
    if (k === null) delete venta.kilo;
    else venta.kilo = k;
    set({ venta });
  };
  const setUnidad = (u: typeof unidad | null) => {
    const venta = { ...item.venta };
    if (u === null) delete venta.unidad;
    else venta.unidad = u;
    set({ venta });
  };

  return (
    <article className={`admin-item${expanded ? " is-open" : ""}`}>
      <header className="admin-item-head">
        <input
          type="checkbox"
          className="admin-pick"
          aria-label={`Elegir ${item.name || "corte nuevo"}`}
          checked={props.checked}
          onChange={(e) => props.onCheck(e.target.checked)}
        />
        <button className="admin-item-title" onClick={props.onToggle} aria-expanded={expanded}>
          <strong>{item.name || "Corte nuevo"}</strong>
          <span>
            {kilo ? `$${kilo.precioPorKg.toLocaleString("es-AR")}/kg` : ""}
            {kilo && unidad ? " · " : ""}
            {unidad ? `$${unidad.precioPorKg.toLocaleString("es-AR")}/kg ${unidad.nombre || "pieza"}` : ""}
          </span>
        </button>
        <div className="admin-item-actions">
          <button disabled={!props.canUp} onClick={() => props.onMove(-1)} aria-label="Subir">↑</button>
          <button disabled={!props.canDown} onClick={() => props.onMove(1)} aria-label="Bajar">↓</button>
        </div>
      </header>

      {expanded && (
        <div className="admin-item-body">
          <label>Nombre<input value={item.name} onChange={(e) => set({ name: e.target.value })} /></label>
          <label>Grupo (ej: Cortes magros)<input value={item.cut ?? ""} onChange={(e) => set({ cut: e.target.value })} /></label>
          <label>Texto de mínimo (ej: 1 kg)<input value={item.min ?? ""} onChange={(e) => set({ min: e.target.value })} /></label>

          <fieldset>
            <legend>
              <label className="admin-check">
                <input type="checkbox" checked={!!kilo} onChange={(e) => setKilo(e.target.checked ? { precioPorKg: 0 } : null)} />
                Se vende por kilo
              </label>
            </legend>
            {kilo && (
              <div className="admin-row">
                <label>$ por kg<input type="number" inputMode="numeric" value={kilo.precioPorKg || ""} onChange={(e) => setKilo({ ...kilo, precioPorKg: num(e.target.value) })} /></label>
                <label>Mínimo (kg)<input type="number" inputMode="decimal" value={kilo.minKg ?? ""} onChange={(e) => setKilo({ ...kilo, minKg: e.target.value === "" ? undefined : Number(e.target.value) })} /></label>
              </div>
            )}
          </fieldset>

          <fieldset>
            <legend>
              <label className="admin-check">
                <input type="checkbox" checked={!!unidad} onChange={(e) => setUnidad(e.target.checked ? { precioPorKg: 0, pesoAproxKg: 1 } : null)} />
                Se vende por pieza
              </label>
            </legend>
            {unidad && (
              <div className="admin-row">
                <label>$ por kg<input type="number" inputMode="numeric" value={unidad.precioPorKg || ""} onChange={(e) => setUnidad({ ...unidad, precioPorKg: num(e.target.value) })} /></label>
                <label>Peso aprox. (kg)<input type="number" inputMode="decimal" step="0.1" value={unidad.pesoAproxKg || ""} onChange={(e) => setUnidad({ ...unidad, pesoAproxKg: num(e.target.value) })} /></label>
                <label>Nombre de la pieza<input placeholder="ej: Ventana" value={unidad.nombre ?? ""} onChange={(e) => setUnidad({ ...unidad, nombre: e.target.value || undefined })} /></label>
              </div>
            )}
          </fieldset>

          <label>
            Preparaciones (separadas por coma)
            <input
              value={(item.opcionesPreparacion ?? []).join(", ")}
              onChange={(e) => set({ opcionesPreparacion: e.target.value.split(",").map((s) => s.trim()).filter(Boolean) })}
            />
          </label>
          <label>
            Índice para calcular asado (0 a 1)
            <input type="number" step="0.1" inputMode="decimal" value={item.indiceAsado ?? ""} onChange={(e) => set({ indiceAsado: e.target.value === "" ? undefined : Number(e.target.value) })} />
          </label>

          <button className="admin-danger" onClick={props.onRemove}>Borrar corte</button>
        </div>
      )}
    </article>
  );
}

const fmt = (n: number) => `$${n.toLocaleString("es-AR")}`;

/** Sube o baja el precio de los cortes elegidos por pesos o por porcentaje, mostrando antes cómo queda. */
function BulkPanel(props: {
  categories: Products;
  selected: Set<string>;
  onClear: () => void;
  onApply: (spec: BulkSpec) => void;
}) {
  const [dir, setDir] = useState<1 | -1>(1);
  const [unit, setUnit] = useState<BulkSpec["unit"]>("porcentaje");
  const [value, setValue] = useState("");
  const [target, setTarget] = useState<BulkSpec["target"]>("ambos");
  const [roundTo, setRoundTo] = useState(100);

  const n = Number(value.replace(",", "."));
  const ready = value.trim() !== "" && Number.isFinite(n) && n > 0;
  const spec: BulkSpec = { unit, amount: dir * (ready ? n : 0), target, roundTo };
  const changes = useMemo(
    () => (ready ? previewBulk(props.categories, props.selected, spec) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [props.categories, props.selected, ready, dir, unit, n, target, roundTo],
  );
  const invalid = invalidBulk(changes);

  return (
    <section className="admin-bulk" aria-label="Ajuste masivo de precios">
      <div className="admin-bulk-head">
        <strong>{props.selected.size} {props.selected.size === 1 ? "corte elegido" : "cortes elegidos"}</strong>
        <button onClick={props.onClear}>Quitar selección</button>
      </div>
      <div className="admin-row">
        <label>
          Acción
          <select value={dir} onChange={(e) => setDir(Number(e.target.value) as 1 | -1)}>
            <option value={1}>Subir</option>
            <option value={-1}>Bajar</option>
          </select>
        </label>
        <label>
          Cantidad
          <input type="number" inputMode="decimal" min="0" placeholder={unit === "porcentaje" ? "ej: 10" : "ej: 1500"} value={value} onChange={(e) => setValue(e.target.value)} />
        </label>
        <label>
          En
          <select value={unit} onChange={(e) => setUnit(e.target.value as BulkSpec["unit"])}>
            <option value="porcentaje">% (porcentaje)</option>
            <option value="pesos">$ (pesos por kg)</option>
          </select>
        </label>
      </div>
      <div className="admin-row">
        <label>
          Qué precio
          <select value={target} onChange={(e) => setTarget(e.target.value as BulkSpec["target"])}>
            <option value="ambos">Kilo y pieza</option>
            <option value="kilo">Solo por kilo</option>
            <option value="unidad">Solo por pieza</option>
          </select>
        </label>
        <label>
          Redondear a
          <select value={roundTo} onChange={(e) => setRoundTo(Number(e.target.value))}>
            <option value={0}>Sin redondeo</option>
            <option value={50}>$50</option>
            <option value={100}>$100</option>
            <option value={500}>$500</option>
          </select>
        </label>
      </div>

      {ready && (
        <div className="admin-bulk-preview">
          {changes.length === 0 ? (
            <p>Con ese ajuste no cambia ningún precio.</p>
          ) : (
            <>
              <p>Así quedarían {changes.length} {changes.length === 1 ? "precio" : "precios"} (todavía no se guardó nada):</p>
              <ul>
                {changes.map((c) => (
                  <li key={`${c.category}:${c.index}:${c.field}`} className={c.after > 0 ? "" : "admin-error"}>
                    {c.name} ({c.field === "kilo" ? "kilo" : "pieza"}): {fmt(c.before)} → <strong>{fmt(c.after)}</strong>
                  </li>
                ))}
              </ul>
            </>
          )}
          {invalid.length > 0 && <p className="admin-error">Hay precios que quedarían en cero o negativos. Bajá menos.</p>}
        </div>
      )}

      <button
        className="admin-save"
        disabled={!ready || changes.length === 0 || invalid.length > 0}
        onClick={() => props.onApply(spec)}
      >
        Aplicar a {props.selected.size} {props.selected.size === 1 ? "corte" : "cortes"}
      </button>
    </section>
  );
}
