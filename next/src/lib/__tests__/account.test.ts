import { afterEach, describe, expect, it } from "vitest";
import productsData from "@/data/products.json";
import {
  MAX_ORDERS,
  addOrder,
  addRecipe,
  emptyData,
  readData,
  removeRecipe,
  restoreItems,
  toggleFavorite,
  type SavedItem,
} from "../account/data";
import { createLocalBackend } from "../account/localBackend";
import { closeAccount, connectAccount, getAccount, updateData, withAccount } from "../account/store";
import type { Products } from "../types";

const products = productsData.categories as unknown as Products;
const vacio: SavedItem = { catKey: "vacuno", name: "Vacío", mode: "kilo", qty: 3, preparacion: "Sin manipular" };

function memoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => void map.set(k, v),
    removeItem: (k) => void map.delete(k),
    clear: () => map.clear(),
    key: (i) => [...map.keys()][i] ?? null,
    get length() {
      return map.size;
    },
  };
}

describe("datos de la cuenta", () => {
  it("favorito: se agrega y se saca", () => {
    const once = toggleFavorite(emptyData(), "vacuno|Vacío");
    expect(once.favorites).toEqual(["vacuno|Vacío"]);
    expect(toggleFavorite(once, "vacuno|Vacío").favorites).toEqual([]);
  });
  it("pedidos: el más nuevo primero, sin duplicar por doble toque y con tope", () => {
    let data = addOrder(emptyData(), [vacio], 69000, 1_000_000);
    expect(addOrder(data, [vacio], 69000, 1_000_500)).toBe(data);
    expect(addOrder(data, [], 0, 2_000_000)).toBe(data);
    for (let i = 1; i <= MAX_ORDERS + 5; i++) data = addOrder(data, [{ ...vacio, qty: i + 3 }], 1, 1_000_000 + i);
    expect(data.orders).toHaveLength(MAX_ORDERS);
    expect(data.orders[0].items[0].qty).toBe(MAX_ORDERS + 8);
  });
  it("recetas: guardar dos veces no duplica", () => {
    const recipe = { id: "a", title: "A", text: "x", items: [vacio] };
    const data = addRecipe(addRecipe(emptyData(), recipe), recipe);
    expect(data.recipes).toHaveLength(1);
    expect(removeRecipe(data, "a").recipes).toEqual([]);
  });
  it("repetir: usa los productos de hoy y avisa lo que ya no está", () => {
    const r = restoreItems(
      [vacio, { ...vacio, name: "Salmón" }, { ...vacio, preparacion: "Ahumado" }, { ...vacio, qty: 0 }],
      products
    );
    expect(r.lines.map((l) => [l.item.name, l.qty, l.preparacion])).toEqual([
      ["Vacío", 3, "Sin manipular"],
      ["Vacío", 3, "Sin manipular"],
    ]);
    expect(r.missing).toEqual(["Salmón", "Vacío"]);
  });
  it("lo guardado roto no rompe la página", () => {
    expect(readData(null)).toEqual(emptyData());
    expect(readData({ favorites: "x", orders: [null, {}], recipes: [{ title: 1 }] })).toEqual(emptyData());
  });
});

describe("cuentas (modo de prueba)", () => {
  let disconnect: (() => void) | undefined;
  afterEach(() => disconnect?.());
  const tick = () => new Promise((r) => setTimeout(r, 20));
  const secret = ["clave", "de", "prueba"].join("-");

  it("crear, salir, volver a entrar y conservar lo guardado", async () => {
    const storage = memoryStorage();
    const backend = createLocalBackend(storage);
    disconnect = connectAccount(backend);
    expect(getAccount().status).toBe("guest");

    await backend.signUp("Ana Prueba", "Ana@Ejemplo.test", secret);
    expect(getAccount()).toMatchObject({ status: "user", ready: true });
    await updateData((d) => toggleFavorite(d, "vacuno|Vacío"));
    await backend.signOut();
    expect(getAccount().data).toEqual(emptyData());

    await backend.signIn("ana@ejemplo.test", secret);
    expect(getAccount().data.favorites).toEqual(["vacuno|Vacío"]);
    expect(JSON.stringify(storage.getItem("rosita:cuentas:usuarios"))).not.toContain(secret);
  });

  it("rechaza contraseña equivocada y correo repetido", async () => {
    const backend = createLocalBackend(memoryStorage());
    await backend.signUp("Ana", "ana@ejemplo.test", secret);
    await expect(backend.signUp("Otra", "ana@ejemplo.test", secret)).rejects.toThrow("Ya hay una cuenta");
    await expect(backend.signIn("ana@ejemplo.test", `${secret}x`)).rejects.toThrow("no coinciden");
  });

  it("sin sesión pide entrar y después hace lo pendiente; si cierra, se descarta", async () => {
    const backend = createLocalBackend(memoryStorage());
    disconnect = connectAccount(backend);
    let done = 0;
    withAccount("motivo", () => done++);
    expect(getAccount().sheet).toEqual({ reason: "motivo" });
    await backend.signUp("Ana", "ana@ejemplo.test", secret);
    await tick();
    expect(done).toBe(1);
    expect(getAccount().sheet).toBeNull();

    await backend.signOut();
    withAccount("motivo", () => done++);
    closeAccount();
    await backend.signIn("ana@ejemplo.test", secret);
    expect(done).toBe(1);
  });

  it("si no se puede guardar, vuelve atrás y avisa", async () => {
    const backend = createLocalBackend(memoryStorage());
    backend.saveData = async () => {
      throw new Error("sin conexión");
    };
    disconnect = connectAccount(backend);
    await backend.signUp("Ana", "ana@ejemplo.test", secret);
    await updateData((d) => toggleFavorite(d, "vacuno|Vacío"));
    expect(getAccount().data.favorites).toEqual([]);
    expect(getAccount().error).toContain("No se pudo guardar");
  });
});
