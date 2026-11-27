"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Icons } from "@/lib/icons";
import type { Products } from "@/lib/types";

const PAGE_SIZE_MOBILE = 3;
const SWIPE_THRESHOLD = 30;
const DESKTOP_QUERY = "(min-width: 640px)";
const FADE_MS = 160;

function chunk<T>(arr: T[], size: number): T[][] {
  const pages: T[][] = [];
  for (let i = 0; i < arr.length; i += size) pages.push(arr.slice(i, i + size));
  return pages;
}

interface Props {
  categories: Products;
  lifted: boolean;
  onSelect: (catKey: string) => void;
}

/**
 * Barra de navegación flotante por categorías. En mobile no entran todas: se arma por "páginas"
 * de 3 (deslizar para pasar), y si el texto no entra en el ancho se muestran solo los íconos.
 * En desktop (>= 640px) se muestran todas juntas. Port de js/components/nav/nav.js.
 */
export function Nav({ categories, lifted, onSelect }: Props) {
  const entries = Object.entries(categories);
  const [pageSize, setPageSize] = useState(PAGE_SIZE_MOBILE);
  const pages = chunk(entries, pageSize);
  const [pageIndex, setPageIndex] = useState(0);
  const [activeCat, setActiveCat] = useState(entries[0]?.[0] ?? "");
  const [fading, setFading] = useState(false);

  const navRef = useRef<HTMLElement>(null);
  const startX = useRef<number | null>(null);
  const flip = useRef<{ startWidth: number } | null>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  // Cantidad por página según el ancho de pantalla (solo se puede saber en el cliente).
  useEffect(() => {
    const mq = window.matchMedia(DESKTOP_QUERY);
    const apply = () => setPageSize(mq.matches ? entries.length : PAGE_SIZE_MOBILE);
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entries.length]);

  // Si cambió la cantidad de páginas y quedamos fuera de rango, volvemos a la última.
  useEffect(() => {
    if (pageIndex > pages.length - 1) setPageIndex(Math.max(0, pages.length - 1));
  }, [pageIndex, pages.length]);

  useEffect(
    () => () => {
      timers.current.forEach(clearTimeout);
    },
    []
  );

  /**
   * Si con el texto puesto los botones no entran en el ancho disponible, se sacan los textos y
   * quedan solo íconos. El ancho disponible sale del viewport (menos los 16px de margen de cada
   * lado), nunca de la propia barra, que se ajusta al contenido (sería circular).
   */
  function applyIconsOnlyIfNeeded() {
    const nav = navRef.current;
    if (!nav) return;
    nav.classList.remove("rn-bar--icons-only");
    const available = document.documentElement.clientWidth - 32;
    if (nav.scrollWidth > available + 0.5) nav.classList.add("rn-bar--icons-only");
  }
  // En cada render (cambia la página, el ancho, el activo): se vuelve a medir.
  useLayoutEffect(applyIconsOnlyIfNeeded);
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const onResize = () => {
      clearTimeout(t);
      t = setTimeout(applyIconsOnlyIfNeeded, 120);
    };
    window.addEventListener("resize", onResize);
    return () => {
      clearTimeout(t);
      window.removeEventListener("resize", onResize);
    };
  }, []);

  // Animación FLIP del ancho al cambiar de página: de su ancho viejo al natural de la nueva.
  useLayoutEffect(() => {
    const nav = navRef.current;
    const pending = flip.current;
    if (!nav || !pending) return;
    flip.current = null;
    nav.style.width = "";
    const endWidth = nav.getBoundingClientRect().width;
    nav.style.width = `${pending.startWidth}px`;
    void nav.offsetWidth; // fuerza el reflow para que el navegador "vea" el ancho viejo antes de animar
    requestAnimationFrame(() => {
      nav.style.width = `${endWidth}px`;
      setFading(false);
    });
    const onDone = (e: TransitionEvent) => {
      if (e.propertyName !== "width") return;
      nav.style.width = "";
      nav.removeEventListener("transitionend", onDone);
    };
    nav.addEventListener("transitionend", onDone);
  }, [pageIndex]);

  function goToPage(index: number) {
    const nav = navRef.current;
    if (!nav || index === pageIndex || index < 0 || index >= pages.length) return;
    const startWidth = nav.getBoundingClientRect().width;
    nav.style.width = `${startWidth}px`;
    setFading(true);
    timers.current.push(
      setTimeout(() => {
        flip.current = { startWidth };
        setPageIndex(index);
      }, FADE_MS)
    );
  }

  const swipe =
    pages.length > 1
      ? {
          onPointerDown: (e: React.PointerEvent) => {
            startX.current = e.clientX;
          },
          onPointerUp: (e: React.PointerEvent) => {
            if (startX.current === null) return;
            const dx = e.clientX - startX.current;
            startX.current = null;
            if (dx <= -SWIPE_THRESHOLD) goToPage(pageIndex + 1);
            else if (dx >= SWIPE_THRESHOLD) goToPage(pageIndex - 1);
          },
          onPointerCancel: () => {
            startX.current = null;
          },
        }
      : {};

  return (
    <div className={"rn-wrap" + (lifted ? " rn-wrap--lifted" : "")} id="categoryNav" {...swipe}>
      <nav ref={navRef} className={"rn-bar" + (fading ? " rn-bar--fade" : "")} aria-label="Categorías">
        {(pages[pageIndex] ?? []).map(([catKey, cat]) => (
          <button
            key={catKey}
            type="button"
            className={"rn-btn" + (catKey === activeCat ? " rn-btn--active" : "")}
            aria-label={cat.label}
            title={cat.label}
            onClick={() => {
              setActiveCat(catKey);
              onSelect(catKey);
            }}
          >
            {/* SVG constante del código (lib/icons.ts). */}
            <span className="rn-icon" dangerouslySetInnerHTML={{ __html: Icons[catKey] || "" }} />
            <span className="rn-label">{cat.label}</span>
          </button>
        ))}
      </nav>
      {pages.length > 1 && (
        <div className="rn-dots">
          {pages.map((_, i) => (
            <span key={i} className={"rn-dot" + (i === pageIndex ? " rn-dot--active" : "")} />
          ))}
        </div>
      )}
    </div>
  );
}
