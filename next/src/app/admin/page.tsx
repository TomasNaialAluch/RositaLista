"use client";

import "./admin.css";
import { useEffect, useState } from "react";
import {
  type User,
  getAuth,
  onIdTokenChanged,
  signInWithEmailAndPassword,
  signOut,
} from "firebase/auth";
import productsData from "@/data/products.json";
import { sharedApp } from "@/lib/firebaseApp";
import { saveCatalog, watchCatalog } from "@/lib/catalog";
import type { Product, Products } from "@/lib/types";

// Firebase Auth necesita un correo; el admin entra con usuario y contraseña, no con su correo real.
const ADMIN_USER = "tomasaluch";
const ADMIN_EMAIL = "tomasaluch@admin.rosita-lista.local";

const BLANK_ITEM: Product = {
  name: "",
  cut: "",
  min: "",
  venta: {},
  opcionesPreparacion: [],
  indiceAsado: 0.5,
};

export default function AdminPage() {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [loginError, setLoginError] = useState("");
  const [products, setProducts] = useState<Products | null>(null);
  const [status, setStatus] = useState("");
  const [newCategoryKey, setNewCategoryKey] = useState("");
  const [newCategoryLabel, setNewCategoryLabel] = useState("");
  const [drafts, setDrafts] = useState<Record<string, Product>>({});

  useEffect(() => onIdTokenChanged(getAuth(sharedApp()), setUser), []);
  useEffect(() => {
    if (user?.email !== ADMIN_EMAIL) return;
    return watchCatalog(setProducts);
  }, [user]);

  if (user === undefined) return <main className="admin">Cargando…</main>;

  if (!user || user.email !== ADMIN_EMAIL) {
    return (
      <main className="admin admin-login">
        <h1>Precios — acceso admin</h1>
        {user && <p>Esa cuenta no es la del admin.</p>}
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setLoginError("");
            if (username.trim().toLowerCase() !== ADMIN_USER) {
              setLoginError("Usuario o contraseña incorrectos.");
              return;
            }
            try {
              await signInWithEmailAndPassword(getAuth(sharedApp()), ADMIN_EMAIL, password);
            } catch {
              setLoginError("Usuario o contraseña incorrectos.");
            }
          }}
        >
          <input placeholder="Usuario" value={username} onChange={(e) => setUsername(e.target.value)} />
          <input
            type="password"
            placeholder="Contraseña"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <button type="submit">Entrar</button>
          {loginError && <p className="admin-error">{loginError}</p>}
        </form>
      </main>
    );
  }

  const categories = products ?? (productsData.categories as unknown as Products);

  function withCategories(fn: (next: Products) => void) {
    setProducts((prev) => {
      const base = prev ?? (productsData.categories as unknown as Products);
      const next: Products = structuredClone(base);
      fn(next);
      return next;
    });
  }

  function updateItem(categoryKey: string, index: number, patch: Partial<Product>) {
    withCategories((next) => {
      next[categoryKey].items[index] = { ...next[categoryKey].items[index], ...patch };
    });
  }

  function updateVentaKilo(categoryKey: string, index: number, patch: { precioPorKg?: number; minKg?: number } | null) {
    withCategories((next) => {
      const item = next[categoryKey].items[index];
      if (patch === null) delete item.venta.kilo;
      else item.venta.kilo = { precioPorKg: 0, ...item.venta.kilo, ...patch };
    });
  }

  function updateVentaUnidad(
    categoryKey: string,
    index: number,
    patch: { precioPorKg?: number; pesoAproxKg?: number; nombre?: string } | null
  ) {
    withCategories((next) => {
      const item = next[categoryKey].items[index];
      if (patch === null) delete item.venta.unidad;
      else item.venta.unidad = { precioPorKg: 0, pesoAproxKg: 0, ...item.venta.unidad, ...patch };
    });
  }

  function removeItem(categoryKey: string, index: number) {
    if (!confirm("¿Borrar este corte del catálogo?")) return;
    withCategories((next) => {
      next[categoryKey].items.splice(index, 1);
    });
  }

  function addItem(categoryKey: string) {
    const draft = drafts[categoryKey];
    if (!draft || !draft.name.trim()) {
      setStatus("Poné un nombre para el corte nuevo.");
      return;
    }
    if (!draft.venta.kilo && !draft.venta.unidad) {
      setStatus("El corte nuevo necesita precio por kilo o por unidad.");
      return;
    }
    withCategories((next) => {
      next[categoryKey].items.push(draft);
    });
    setDrafts((prev) => ({ ...prev, [categoryKey]: structuredClone(BLANK_ITEM) }));
    setStatus("");
  }

  function draftFor(categoryKey: string): Product {
    return drafts[categoryKey] ?? structuredClone(BLANK_ITEM);
  }

  function updateDraft(categoryKey: string, patch: Partial<Product>) {
    setDrafts((prev) => ({ ...prev, [categoryKey]: { ...draftFor(categoryKey), ...patch } }));
  }

  function updateDraftVentaKilo(categoryKey: string, patch: { precioPorKg?: number; minKg?: number } | null) {
    const draft = draftFor(categoryKey);
    const venta = { ...draft.venta };
    if (patch === null) delete venta.kilo;
    else venta.kilo = { precioPorKg: 0, ...venta.kilo, ...patch };
    updateDraft(categoryKey, { venta });
  }

  function updateDraftVentaUnidad(
    categoryKey: string,
    patch: { precioPorKg?: number; pesoAproxKg?: number; nombre?: string } | null
  ) {
    const draft = draftFor(categoryKey);
    const venta = { ...draft.venta };
    if (patch === null) delete venta.unidad;
    else venta.unidad = { precioPorKg: 0, pesoAproxKg: 0, ...venta.unidad, ...patch };
    updateDraft(categoryKey, { venta });
  }

  function addCategory() {
    const key = newCategoryKey.trim();
    const label = newCategoryLabel.trim();
    if (!key || !label) {
      setStatus("Poné clave y nombre para la categoría nueva.");
      return;
    }
    if (categories[key]) {
      setStatus("Ya existe una categoría con esa clave.");
      return;
    }
    withCategories((next) => {
      next[key] = { label, items: [] };
    });
    setNewCategoryKey("");
    setNewCategoryLabel("");
    setStatus("");
  }

  async function guardar() {
    setStatus("Guardando…");
    try {
      await saveCatalog(categories);
      setStatus("Guardado. Ya está en el sitio.");
    } catch {
      setStatus("No se pudo guardar. Probá de nuevo.");
    }
  }

  async function importarDesdeArchivo() {
    setStatus("Importando…");
    try {
      await saveCatalog(productsData.categories as unknown as Products);
      setStatus("Catálogo importado desde el archivo del sitio.");
    } catch {
      setStatus("No se pudo importar. Probá de nuevo.");
    }
  }

  return (
    <main className="admin">
      <header className="admin-header">
        <h1>Precios y catálogo</h1>
        <div>
          <button onClick={guardar}>Guardar cambios</button>
          <button onClick={importarDesdeArchivo} title="Pisa la base con los precios del archivo del sitio">
            Importar desde archivo
          </button>
          <button onClick={() => signOut(getAuth(sharedApp()))}>Salir</button>
        </div>
      </header>
      {status && <p className="admin-status">{status}</p>}
      {!products && <p>Todavía no hay catálogo en la base: usa &quot;Importar desde archivo&quot; para empezar.</p>}

      <section className="admin-new-category">
        <h2>Nueva categoría</h2>
        <input placeholder="clave (ej: cordero)" value={newCategoryKey} onChange={(e) => setNewCategoryKey(e.target.value)} />
        <input placeholder="nombre (ej: Cordero)" value={newCategoryLabel} onChange={(e) => setNewCategoryLabel(e.target.value)} />
        <button onClick={addCategory}>Crear categoría</button>
      </section>

      {Object.entries(categories).map(([key, category]) => {
        const draft = draftFor(key);
        return (
          <section key={key} className="admin-category">
            <h2>{category.label}</h2>
            <table>
              <thead>
                <tr>
                  <th>Producto</th>
                  <th>Subcategoría (cut)</th>
                  <th>Mínimo (texto)</th>
                  <th>$/kg</th>
                  <th>Mín. kg</th>
                  <th>$/kg unidad</th>
                  <th>Peso aprox. (kg)</th>
                  <th>Nombre pieza</th>
                  <th>Preparaciones</th>
                  <th>Índice asado</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {category.items.map((item, i) => (
                  <tr key={item.name + i}>
                    <td>
                      <input value={item.name} onChange={(e) => updateItem(key, i, { name: e.target.value })} />
                    </td>
                    <td>
                      <input value={item.cut ?? ""} onChange={(e) => updateItem(key, i, { cut: e.target.value })} />
                    </td>
                    <td>
                      <input value={item.min ?? ""} onChange={(e) => updateItem(key, i, { min: e.target.value })} />
                    </td>
                    <td>
                      <label className="admin-check">
                        <input
                          type="checkbox"
                          checked={!!item.venta.kilo}
                          onChange={(e) => updateVentaKilo(key, i, e.target.checked ? {} : null)}
                        />
                        {item.venta.kilo && (
                          <input
                            type="number"
                            value={item.venta.kilo.precioPorKg}
                            onChange={(e) => updateVentaKilo(key, i, { precioPorKg: Number(e.target.value) })}
                          />
                        )}
                      </label>
                    </td>
                    <td>
                      {item.venta.kilo && (
                        <input
                          type="number"
                          value={item.venta.kilo.minKg ?? ""}
                          onChange={(e) => updateVentaKilo(key, i, { minKg: e.target.value === "" ? undefined : Number(e.target.value) })}
                        />
                      )}
                    </td>
                    <td>
                      <label className="admin-check">
                        <input
                          type="checkbox"
                          checked={!!item.venta.unidad}
                          onChange={(e) => updateVentaUnidad(key, i, e.target.checked ? { pesoAproxKg: 1 } : null)}
                        />
                        {item.venta.unidad && (
                          <input
                            type="number"
                            value={item.venta.unidad.precioPorKg}
                            onChange={(e) => updateVentaUnidad(key, i, { precioPorKg: Number(e.target.value) })}
                          />
                        )}
                      </label>
                    </td>
                    <td>
                      {item.venta.unidad && (
                        <input
                          type="number"
                          value={item.venta.unidad.pesoAproxKg}
                          onChange={(e) => updateVentaUnidad(key, i, { pesoAproxKg: Number(e.target.value) })}
                        />
                      )}
                    </td>
                    <td>
                      {item.venta.unidad && (
                        <input
                          value={item.venta.unidad.nombre ?? ""}
                          onChange={(e) => updateVentaUnidad(key, i, { nombre: e.target.value })}
                        />
                      )}
                    </td>
                    <td>
                      <input
                        value={(item.opcionesPreparacion ?? []).join(", ")}
                        onChange={(e) =>
                          updateItem(key, i, {
                            opcionesPreparacion: e.target.value
                              .split(",")
                              .map((s) => s.trim())
                              .filter(Boolean),
                          })
                        }
                      />
                    </td>
                    <td>
                      <input
                        type="number"
                        step="0.1"
                        value={item.indiceAsado ?? ""}
                        onChange={(e) => updateItem(key, i, { indiceAsado: Number(e.target.value) })}
                      />
                    </td>
                    <td>
                      <button onClick={() => removeItem(key, i)} title="Borrar corte">
                        ✕
                      </button>
                    </td>
                  </tr>
                ))}

                <tr className="admin-new-row">
                  <td>
                    <input placeholder="nombre nuevo" value={draft.name} onChange={(e) => updateDraft(key, { name: e.target.value })} />
                  </td>
                  <td>
                    <input placeholder="cut" value={draft.cut ?? ""} onChange={(e) => updateDraft(key, { cut: e.target.value })} />
                  </td>
                  <td>
                    <input placeholder="ej: 1 kg" value={draft.min ?? ""} onChange={(e) => updateDraft(key, { min: e.target.value })} />
                  </td>
                  <td>
                    <label className="admin-check">
                      <input
                        type="checkbox"
                        checked={!!draft.venta.kilo}
                        onChange={(e) => updateDraftVentaKilo(key, e.target.checked ? {} : null)}
                      />
                      {draft.venta.kilo && (
                        <input
                          type="number"
                          placeholder="$/kg"
                          value={draft.venta.kilo.precioPorKg || ""}
                          onChange={(e) => updateDraftVentaKilo(key, { precioPorKg: Number(e.target.value) })}
                        />
                      )}
                    </label>
                  </td>
                  <td>
                    {draft.venta.kilo && (
                      <input
                        type="number"
                        placeholder="mín kg"
                        value={draft.venta.kilo.minKg ?? ""}
                        onChange={(e) => updateDraftVentaKilo(key, { minKg: e.target.value === "" ? undefined : Number(e.target.value) })}
                      />
                    )}
                  </td>
                  <td>
                    <label className="admin-check">
                      <input
                        type="checkbox"
                        checked={!!draft.venta.unidad}
                        onChange={(e) => updateDraftVentaUnidad(key, e.target.checked ? { pesoAproxKg: 1 } : null)}
                      />
                      {draft.venta.unidad && (
                        <input
                          type="number"
                          placeholder="$/kg"
                          value={draft.venta.unidad.precioPorKg || ""}
                          onChange={(e) => updateDraftVentaUnidad(key, { precioPorKg: Number(e.target.value) })}
                        />
                      )}
                    </label>
                  </td>
                  <td>
                    {draft.venta.unidad && (
                      <input
                        type="number"
                        placeholder="peso kg"
                        value={draft.venta.unidad.pesoAproxKg || ""}
                        onChange={(e) => updateDraftVentaUnidad(key, { pesoAproxKg: Number(e.target.value) })}
                      />
                    )}
                  </td>
                  <td>
                    {draft.venta.unidad && (
                      <input
                        placeholder="ej: Ventana"
                        value={draft.venta.unidad.nombre ?? ""}
                        onChange={(e) => updateDraftVentaUnidad(key, { nombre: e.target.value })}
                      />
                    )}
                  </td>
                  <td>
                    <input
                      placeholder="separadas por coma"
                      value={(draft.opcionesPreparacion ?? []).join(", ")}
                      onChange={(e) =>
                        updateDraft(key, {
                          opcionesPreparacion: e.target.value
                            .split(",")
                            .map((s) => s.trim())
                            .filter(Boolean),
                        })
                      }
                    />
                  </td>
                  <td>
                    <input
                      type="number"
                      step="0.1"
                      placeholder="0.5"
                      value={draft.indiceAsado ?? ""}
                      onChange={(e) => updateDraft(key, { indiceAsado: Number(e.target.value) })}
                    />
                  </td>
                  <td>
                    <button onClick={() => addItem(key)}>+ Agregar</button>
                  </td>
                </tr>
              </tbody>
            </table>
          </section>
        );
      })}
    </main>
  );
}
