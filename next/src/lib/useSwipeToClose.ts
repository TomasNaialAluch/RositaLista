"use client";

import { useEffect, useRef, type RefObject } from "react";

const DEFAULT_THRESHOLD = 100;
const CLOSE_ANIMATION_MS = 220;

/**
 * Gesto de "deslizar hacia abajo para cerrar" de un bottom-sheet. Arranca solo desde `handleRef`
 * (para no pisar el scroll del contenido). A diferencia de la versión estática, los listeners de
 * `window` se agregan solo mientras dura el arrastre y se sacan siempre (antes se acumulaban).
 */
export function useSwipeToClose(
  contentRef: RefObject<HTMLElement | null>,
  handleRef: RefObject<HTMLElement | null>,
  onClose: () => void,
  threshold = DEFAULT_THRESHOLD
) {
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    const handle = handleRef.current;
    const content = contentRef.current;
    if (!handle || !content) return;

    let startY: number | null = null;
    let dy = 0;
    let closeTimer: ReturnType<typeof setTimeout> | null = null;

    const onMove = (e: PointerEvent) => {
      if (startY === null) return;
      dy = Math.max(0, e.clientY - startY);
      content.style.transform = `translateY(${dy}px)`;
    };
    const stop = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
    function onUp() {
      if (startY === null) return;
      content!.classList.remove("cart-modal-content--dragging");
      if (dy > threshold) {
        content!.style.transform = "translateY(100%)";
        closeTimer = setTimeout(() => {
          content!.style.transform = "";
          onCloseRef.current();
        }, CLOSE_ANIMATION_MS);
      } else {
        content!.style.transform = "";
      }
      startY = null;
      dy = 0;
      stop();
    }
    const onDown = (e: PointerEvent) => {
      startY = e.clientY;
      content.classList.add("cart-modal-content--dragging");
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onUp);
    };

    handle.addEventListener("pointerdown", onDown);
    return () => {
      handle.removeEventListener("pointerdown", onDown);
      stop();
      if (closeTimer) clearTimeout(closeTimer);
    };
  }, [contentRef, handleRef, threshold]);
}
