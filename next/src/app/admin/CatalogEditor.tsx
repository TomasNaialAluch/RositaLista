"use client";

import { useMemo, useState } from "react";
import { BLANK_ITEM, moveItem, slugCategoryKey } from "@/lib/catalogAdmin";
import type { Product, Products } from "@/lib/types";

type Patch = (fn: (next: Products) => void) => void;

/** Editor de cortes y precios: una tarjeta por corte, pensada para usar también desde el celular. */
export function CatalogEditor({ categories, patch }: { categories: Products; patch: Patch }) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [newCategory, setNewCategory] = useState("");
  const [error, setError] = useState("");
  const q = query.trim().toLowerCase();

  const total = useMemo(() => Object.values(categories).reduce((n, c) => n + c.items.length, 0), [categories]);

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
              <span className="admin-count">{category.items.length} cortes</span>
              {category.items.length === 0 && (
                <button
                  className="admin-danger"
                  onClick={() => {
                    if (confirm(`¿Borrar la categoría ${category.label}?`))
                      patch((next) => {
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
                  onToggle={() => setOpen(open === id ? null : id)}
                  canUp={index > 0 && !q}
                  canDown={index < category.items.length - 1 && !q}
                  onChange={(p) =>
                    patch((next) => {
                      next[key].items[index] = p;
                    })
                  }
                  onMove={(d) =>
                    patch((next) => {
                      next[key].items = moveItem(next[key].items, index, d);
                    })
                  }
                  onRemove={() => {
                    if (confirm(`¿Borrar ${item.name || "este corte"} del catálogo?`))
                      patch((next) => {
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
                  patch((next) => {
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
