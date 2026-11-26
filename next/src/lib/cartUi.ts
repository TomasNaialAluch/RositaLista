// Estado de UI del carrito (modal abierto/cerrado). Vive aparte del pedido (cartStore) porque
// otros componentes (ej: Calcular Asado) necesitan abrir el modal desde afuera — en el estático
// era Cart.openModal().
import { useSyncExternalStore } from "react";

let open = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

export const useCartOpen = (): boolean =>
  useSyncExternalStore(
    subscribe,
    () => open,
    () => false
  );

export function openCart() {
  if (!open) {
    open = true;
    emit();
  }
}
export function closeCart() {
  if (open) {
    open = false;
    emit();
  }
}
