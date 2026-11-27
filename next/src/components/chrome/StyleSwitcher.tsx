"use client";

import { useEffect } from "react";
import { setEstilo, useEstilo } from "@/lib/estilo";

/**
 * Aplica el diseño al documento. Sin barra para elegir: el oficial ya viene puesto desde layout.tsx y
 * `?estilo=…` en la dirección permite ver los otros.
 */
export function StyleController() {
  const style = useEstilo();

  useEffect(() => {
    const asked = new URLSearchParams(window.location.search).get("estilo");
    if (asked !== null) setEstilo(asked);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    // E es el diseño A con otra tarjeta (la caja de rosas).
    if (style === "actual") delete root.dataset.estilo;
    else root.dataset.estilo = style === "e" ? "a" : style;
    if (style === "e") root.dataset.tarjeta = "caja";
    else delete root.dataset.tarjeta;
    // Cambia el ancho de los textos: la barra de categorías vuelve a medir.
    window.dispatchEvent(new Event("resize"));
  }, [style]);

  return null;
}

/** Portadas propias de los diseños B y D (el resto usa el encabezado de siempre). */
export function StyleHero() {
  const style = useEstilo();
  if (style === "b") {
    return (
      <div className="hero hero-b">
        <span className="hero-rose" aria-hidden="true" />
        <p className="hero-kicker">Carnicería de familia</p>
        <p className="hero-big">Rosita</p>
        <p className="hero-sub">4 generaciones · Pedí por WhatsApp</p>
      </div>
    );
  }
  if (style === "d") {
    return (
      <div className="hero hero-d">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/abuela-rosita-nueva.png" alt="Nuestra abuela Rosita" className="hero-photo" />
        <p className="hero-hand">Nuestra abuela, nuestra inspiración</p>
        <p className="hero-big">La casa de Rosita</p>
      </div>
    );
  }
  return null;
}
