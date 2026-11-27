"use client";

import { useEffect, useRef, type RefObject } from "react";

const FOCUSABLE = 'button:not([disabled]), a[href], input:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Diálogos abiertos, el último es el de arriba: solo ese responde a Esc/Tab. */
const stack: symbol[] = [];

/**
 * Comportamiento accesible de un modal: lleva el foco adentro al abrir (al panel, no a un campo,
 * para no abrir el teclado en el celular), Esc cierra, Tab no se escapa y al cerrar el foco vuelve
 * a donde estaba. `ref` apunta al panel, que necesita tabIndex={-1}.
 */
export function useDialog(ref: RefObject<HTMLElement | null>, onClose: () => void, active = true) {
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    const panel = ref.current;
    if (!active || !panel) return;
    const id = Symbol();
    stack.push(id);
    const previous = document.activeElement as HTMLElement | null;
    if (!panel.contains(document.activeElement)) panel.focus({ preventScroll: true });

    function onKeyDown(e: KeyboardEvent) {
      if (stack[stack.length - 1] !== id) return;
      if (e.key === "Escape") {
        e.preventDefault();
        onCloseRef.current();
        return;
      }
      if (e.key !== "Tab") return;
      const items = Array.from(panel!.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.offsetParent !== null);
      if (items.length === 0) return e.preventDefault();
      const first = items[0];
      const last = items[items.length - 1];
      const current = document.activeElement;
      const outside = !panel!.contains(current) || current === panel;
      if (e.shiftKey && (current === first || outside)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (current === last || !panel!.contains(current))) {
        e.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      stack.splice(stack.indexOf(id), 1);
      if (previous?.isConnected) previous.focus({ preventScroll: true });
    };
  }, [ref, active]);
}
