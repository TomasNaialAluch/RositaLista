"use client";

import { useEffect, useState } from "react";

const STYLES = [
  { id: "actual", label: "Actual" },
  { id: "mostrador", label: "1 · Mostrador" },
  { id: "moderna", label: "2 · Moderna" },
  { id: "etiqueta", label: "3 · Etiqueta" },
];

/**
 * Para comparar las propuestas de estética: aparece solo si la dirección trae ?estilo=…
 * (ej: ?estilo=moderna). Sin ese parámetro la página no cambia.
 */
export function StyleSwitcher() {
  const [style, setStyle] = useState<string | null>(null);

  useEffect(() => {
    const asked = new URLSearchParams(window.location.search).get("estilo");
    if (asked !== null) setStyle(STYLES.some((s) => s.id === asked) ? asked : "actual");
  }, []);

  useEffect(() => {
    if (!style) return;
    const root = document.documentElement;
    if (style === "actual") delete root.dataset.estilo;
    else root.dataset.estilo = style;
    const url = new URL(window.location.href);
    url.searchParams.set("estilo", style);
    window.history.replaceState(null, "", url);
    // Cambia el ancho de los textos: la barra de categorías vuelve a medir.
    window.dispatchEvent(new Event("resize"));
  }, [style]);

  if (!style) return null;
  return (
    <div className="estilo-selector" role="group" aria-label="Elegir estética">
      {STYLES.map((s) => (
        <button key={s.id} type="button" aria-pressed={style === s.id} onClick={() => setStyle(s.id)}>
          {s.label}
        </button>
      ))}
    </div>
  );
}
