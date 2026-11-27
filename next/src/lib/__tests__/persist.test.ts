import { describe, expect, it, vi } from "vitest";
import config from "../../data/config.json";
import productsData from "../../data/products.json";
import type { Config, Products } from "../types";

const products = productsData.categories as unknown as Products;
const vacio = products.vacuno.items.find((i) => i.name === "Vacío")!;

function memoryStorage() {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
    data,
  } as unknown as Storage & { data: Map<string, string> };
}

/** Simula una carga de página: store limpio + persistencia sobre el mismo almacenamiento. */
async function load(storage: Storage, list: Products = products) {
  vi.resetModules();
  const store = await import("../cartStore");
  store.initCart(config as unknown as Config);
  const persist = await import("../persist");
  persist.startPersisting(list, storage);
  return { store, persist };
}

describe("persistencia del pedido", () => {
  it("restaura tickets, líneas, ticket activo y envío después de recargar", async () => {
    const storage = memoryStorage();
    const a = await load(storage);
    a.store.changeQty("vacuno", vacio, "kilo", 4);
    const juan = a.store.createTicket("Juan");
    a.store.setActiveTicketId(juan);
    a.store.changeQty("vacuno", vacio, "unidad", 1);
    a.store.setShippingChoice("Belgrano");
    const total = a.store.getGrandTotal();

    const b = await load(storage);
    expect(b.store.getTicketOrder()).toHaveLength(2);
    expect(b.store.getTicket(b.store.getActiveTicketId()).name).toBe("Juan");
    expect(b.store.getShipping().choice).toBe("Belgrano");
    expect(b.store.getGrandTotal()).toBe(total);
    // Los ids nuevos no pisan a los restaurados.
    expect(b.store.getTicketOrder()).not.toContain(b.store.createTicket());
  });

  it("conserva el precio por kilo de una pieza repartida entre tickets", async () => {
    const storage = memoryStorage();
    const a = await load(storage);
    a.store.changeQty("vacuno", vacio, "unidad", 1);
    const source = a.store.getActiveTicketId();
    a.store.applySplit(source, a.store.getTicketEntries(source)[0].key, [{ targetId: source, kg: 5 }]);
    const total = a.store.getGrandSubtotal();

    const b = await load(storage);
    expect(b.store.getGrandSubtotal()).toBe(total);
  });

  it("si cambiaron los precios descarta el pedido guardado", async () => {
    const storage = memoryStorage();
    const a = await load(storage);
    a.store.changeQty("vacuno", vacio, "kilo", 4);

    const nuevos = structuredClone(products);
    nuevos.vacuno.items.find((i) => i.name === "Vacío")!.venta.kilo!.precioPorKg += 1000;
    const b = await load(storage, nuevos);
    expect(b.store.getAllEntries()).toEqual([]);
  });

  it("un dato corrupto no rompe la página", async () => {
    const storage = memoryStorage();
    storage.setItem("rosita:pedido:v1", "{no es json");
    const a = await load(storage);
    expect(a.store.getAllEntries()).toEqual([]);
  });

  it("un guardado con forma inválida se descarta", async () => {
    const storage = memoryStorage();
    const probe = await load(memoryStorage());
    storage.setItem(
      "rosita:pedido:v1",
      JSON.stringify({ prices: probe.persist.priceFingerprint(products), cart: { tickets: "x" } })
    );
    const a = await load(storage);
    expect(a.store.getTicketOrder()).toHaveLength(1);
  });
});
