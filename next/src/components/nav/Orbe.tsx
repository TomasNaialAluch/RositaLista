"use client";

import { useEffect, useRef } from "react";
import { expandToBar, toggleVignette, useOrbe } from "@/lib/orbeStore";
import type { Products } from "@/lib/types";
import { Nav } from "./Nav";

// "Hoja" de cada modal de la app (no el overlay que la envuelve). Se usa para encontrar, al elevar,
// el modal realmente visible y posarse justo arriba de su borde superior (los modales son
// bottom-sheets de altura variable, no hay un `top` fijo que sirva).
const MODAL_SELECTOR = ".rc-modal, .ca-modal, .rl-modal, .cart-modal-content, .footer-about-modal";
const ELEVATE_MARGIN = 14; // separación entre el borde de abajo del Orbe y el borde de arriba del modal
const ELEVATE_MIN_TOP = 12; // no pegarse al borde superior de la ventana en modales muy altos

/** Busca el modal visible; si hay varios (detalle + preparación) el último en el DOM es el más reciente. */
function findVisibleModal(): HTMLElement | null {
  let found: HTMLElement | null = null;
  document.querySelectorAll<HTMLElement>(MODAL_SELECTOR).forEach((el) => {
    const style = getComputedStyle(el);
    if (style.visibility === "hidden" || style.display === "none") return;
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    found = el;
  });
  return found;
}

/**
 * Orbe: dueño del lugar fijo de la nav en la pantalla (docs/rediseno-orbe-guia.md). Según el
 * estado del orbeStore dibuja la barra completa de categorías (Nav) o el círculo animado, anclado
 * abajo o elevado sobre el modal abierto.
 */
export function Orbe({ categories, onSelectCategory }: { categories: Products; onSelectCategory: (k: string) => void }) {
  const { mode, position, message, vignetteOpen, lifted } = useOrbe();
  const wrapRef = useRef<HTMLDivElement>(null);
  const circleRef = useRef<HTMLButtonElement>(null);

  // Anclado y en modo círculo: al hacer scroll vuelve la barra completa.
  useEffect(() => {
    if (mode !== "circle" || position !== "anchored") return;
    const onScroll = () => expandToBar();
    window.addEventListener("scroll", onScroll, { passive: true, once: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [mode, position]);

  // Elevado: se posa arriba del modal visible y se re-mide si el modal cambia de alto o la ventana de tamaño.
  useEffect(() => {
    const wrap = wrapRef.current;
    if (mode !== "circle" || position !== "elevated" || !wrap) return;

    let observed: HTMLElement | null = null;
    let observer: ResizeObserver | null = null;
    let raf = 0;

    const measure = () => {
      const modal = findVisibleModal();
      if (modal !== observed) {
        observer?.disconnect();
        observed = modal;
        observer = modal ? new ResizeObserver(measure) : null;
        if (modal) observer?.observe(modal);
      }
      if (!modal) {
        wrap.style.removeProperty("--orbe-elevated-top");
        return;
      }
      const circleHeight = circleRef.current?.offsetHeight ?? 54;
      const top = Math.max(ELEVATE_MIN_TOP, modal.getBoundingClientRect().top - circleHeight - ELEVATE_MARGIN);
      wrap.style.setProperty("--orbe-elevated-top", `${top}px`);
    };

    // El modal se monta en el mismo commit que elevó el Orbe: se mide en el próximo frame.
    raf = requestAnimationFrame(measure);
    window.addEventListener("resize", measure);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", measure);
      observer?.disconnect();
      wrap.style.removeProperty("--orbe-elevated-top");
    };
  }, [mode, position, message]);

  if (mode === "bar") return <Nav categories={categories} lifted={lifted} onSelect={onSelectCategory} />;

  const elevated = position === "elevated";
  return (
    <div
      ref={wrapRef}
      id="categoryNav"
      className={"orbe-wrap" + (elevated ? " orbe-wrap--elevated" : "") + (lifted && !elevated ? " orbe-wrap--lifted" : "")}
    >
      <button
        ref={circleRef}
        type="button"
        className="orbe-circle orbe-circle--enter"
        aria-label="Asistente"
        aria-expanded={vignetteOpen}
        onClick={toggleVignette}
        onAnimationEnd={(e) => e.currentTarget.classList.remove("orbe-circle--enter")}
      >
        <span className="orbe-circle-swirl" aria-hidden="true" />
      </button>
      <div className={"orbe-vignette" + (vignetteOpen ? " orbe-vignette--visible" : "")}>{message}</div>
    </div>
  );
}
