// Guarda el pedido en el navegador para que no se pierda al recargar (mejora sobre el estático).
import { exportState, importState, subscribeCart, type SavedCart } from "./cartStore";
import type { Products } from "./types";

export const STORAGE_KEY = "rosita:pedido:v1";

/**
 * Huella de la lista de precios: si cambian los precios o los productos, el pedido guardado se
 * descarta para no mandar importes viejos por WhatsApp.
 */
export function priceFingerprint(products: Products): string {
  const text = JSON.stringify(
    Object.entries(products).map(([k, c]) => [k, c.items.map((i) => [i.name, i.venta])])
  );
  let hash = 5381;
  for (let i = 0; i < text.length; i++) hash = ((hash << 5) + hash + text.charCodeAt(i)) | 0;
  return String(hash >>> 0);
}

/** Restaura el pedido guardado (si sirve) y empieza a guardar cada cambio. Devuelve cómo dejar de guardar. */
export function startPersisting(products: Products, storage?: Storage): () => void {
  let store: Storage;
  try {
    store = storage ?? window.localStorage;
  } catch {
    return () => {}; // almacenamiento bloqueado (modo privado, etc.): la página funciona igual
  }
  const prices = priceFingerprint(products);

  try {
    const raw = store.getItem(STORAGE_KEY);
    if (raw) {
      const saved = JSON.parse(raw) as { prices: string; cart: SavedCart };
      if (saved.prices !== prices || !importState(saved.cart, products)) store.removeItem(STORAGE_KEY);
    }
  } catch {
    // dato corrupto: se ignora y se pisa en el próximo cambio
  }

  return subscribeCart(() => {
    try {
      store.setItem(STORAGE_KEY, JSON.stringify({ prices, cart: exportState() }));
    } catch {
      // sin espacio o bloqueado: no es crítico
    }
  });
}
