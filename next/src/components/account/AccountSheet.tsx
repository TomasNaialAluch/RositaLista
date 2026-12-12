"use client";

import { useRef, useState } from "react";
import { AccountError } from "@/lib/account/backend";
import { contactLabel, loginEmail } from "@/lib/account/identifier";
import { removeRecipe, restoreItems, toggleFavorite, type SavedItem } from "@/lib/account/data";
import { closeAccount, getBackend, updateData, useAccount } from "@/lib/account/store";
import { changeQty, getAllEntries } from "@/lib/cartStore";
import { openCart } from "@/lib/cartUi";
import { money, getSaleModes, priceParts } from "@/lib/pricing";
import { DEFAULT_OPTION } from "@/lib/preparation";
import { amountText } from "@/lib/saleRules";
import type { Products } from "@/lib/types";
import { useDialog } from "@/lib/useDialog";

const MIN_PASSWORD = 8;

/** Entrar, crear cuenta o recuperar la contraseña. */
function AuthForm({ reason }: { reason?: string }) {
  const { kind, google, facebook } = useAccount();
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ name: "", email: "", password: "" });
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  // Sin "@" y con un dígito: está escribiendo un número de WhatsApp.
  const typingPhone = !form.email.includes("@") && /\d/.test(form.email);

  async function run(action: () => Promise<void>, done?: string) {
    setBusy(true);
    setMessage(null);
    try {
      await action();
      if (done) setMessage({ text: done, error: false });
    } catch (error) {
      const text = error instanceof AccountError ? error.message : "No se pudo completar. Probá de nuevo.";
      setMessage({ text, error: true });
    } finally {
      setBusy(false);
    }
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const backend = getBackend();
    if (!backend) return;
    const fail = (text: string) => setMessage({ text, error: true });
    if (creating && !form.name.trim()) return fail("Escribí tu nombre.");
    const email = loginEmail(form.email);
    if (!email) {
      return fail(form.email.includes("@") ? "Revisá el correo." : "Poné tu WhatsApp con código de área, sin 0 ni 15 (ej: 11 2345 6789), o tu correo.");
    }
    if (creating && form.password.length < MIN_PASSWORD) return fail(`La contraseña necesita al menos ${MIN_PASSWORD} caracteres.`);
    if (!form.password) return fail("Escribí tu contraseña.");
    run(() =>
      creating ? backend.signUp(form.name, email, form.password) : backend.signIn(email, form.password)
    );
  }

  const field = (key: keyof typeof form, label: string, type: string, autoComplete: string) => (
    <label className="cart-field">
      <span>{label}</span>
      <input
        className="cart-input"
        name={key}
        type={type}
        autoComplete={autoComplete}
        value={form[key]}
        onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))}
      />
    </label>
  );

  return (
    <>
      <h2>{creating ? "Crear cuenta" : "Ingresar"}</h2>
      <p className="account-note">
        {reason ?? "Con tu cuenta guardás favoritos, recetas y pedidos para repetir."} Para comprar no hace falta.
      </p>
      {google && (
        <button type="button" className="account-social" disabled={busy} onClick={() => run(() => getBackend()!.signInWithGoogle!())}>
          Seguir con Google
        </button>
      )}
      {facebook && (
        <button type="button" className="account-social" disabled={busy} onClick={() => run(() => getBackend()!.signInWithFacebook!())}>
          Seguir con Facebook
        </button>
      )}
      {(google || facebook) && <p className="account-or">o con tu WhatsApp o correo</p>}
      <form className="account-form" onSubmit={submit} noValidate>
        {creating && field("name", "Nombre", "text", "name")}
        {field("email", "WhatsApp o correo", "text", "username")}
        {field("password", "Contraseña", "password", creating ? "new-password" : "current-password")}
        {creating && typingPhone && (
          <p className="account-hint">Anotá la contraseña: a las cuentas con número no podemos mandarles un correo para cambiarla.</p>
        )}
        {message && (
          <p className={message.error ? "account-error" : "account-ok"} role="alert">
            {message.text}
          </p>
        )}
        <button type="submit" className="account-primary" disabled={busy}>
          {creating ? "Crear cuenta" : "Ingresar"}
        </button>
      </form>
      <button
        type="button"
        className="account-link"
        onClick={() => {
          setCreating(!creating);
          setMessage(null);
        }}
      >
        {creating ? "Ya tengo cuenta" : "No tengo cuenta: crear una"}
      </button>
      {!creating && getBackend()?.resetPassword && (
        <button
          type="button"
          className="account-link"
          disabled={busy}
          onClick={() => {
            if (typingPhone) return setMessage({ text: "Escribinos por WhatsApp y te ayudamos a entrar.", error: false });
            const email = loginEmail(form.email);
            if (!email) return setMessage({ text: "Escribí tu correo y tocá de nuevo.", error: true });
            run(() => getBackend()!.resetPassword!(email), "Si ese correo tiene cuenta, te llega un mensaje para cambiarla.");
          }}
        >
          Olvidé mi contraseña
        </button>
      )}
      <button type="button" className="account-link" onClick={closeAccount}>
        Seguir sin cuenta
      </button>
      {kind === "local" && <p className="account-demo">Modo de prueba: la cuenta se guarda solo en este navegador.</p>}
    </>
  );
}

type Tab = "favoritos" | "pedidos" | "recetas";
const TABS: { id: Tab; label: string }[] = [
  { id: "favoritos", label: "Favoritos" },
  { id: "pedidos", label: "Pedidos" },
  { id: "recetas", label: "Recetas" },
];

function Profile({ products }: { products: Products }) {
  const { user, data, ready, error, kind } = useAccount();
  const [tab, setTab] = useState<Tab>("favoritos");
  const [message, setMessage] = useState("");

  /** Suma al carrito con los precios de hoy y avisa lo que ya no está. */
  function addToCart(items: SavedItem[]) {
    const { lines, missing } = restoreItems(items, products);
    // El carrito no se vacía al enviar: se avisa para no duplicar un pedido sin querer.
    if (lines.length && getAllEntries().length && !window.confirm("Tu carrito ya tiene productos. ¿Sumar estos a lo que hay?")) return;
    lines.forEach((l) => changeQty(l.catKey, l.item, l.mode, l.qty, l.preparacion));
    if (!lines.length) return setMessage("Esos productos ya no están disponibles.");
    if (missing.length) window.alert(`Ya no están disponibles: ${missing.join(", ")}. Sumamos el resto.`);
    closeAccount();
    openCart();
  }

  const itemsText = (items: SavedItem[]) =>
    items.map((i) => `${amountText({ ...i, item: { name: i.name, venta: {} } })} de ${i.name}`).join(" · ");

  const favorites = data.favorites.flatMap((key) => {
    const [catKey, name] = key.split("|");
    const item = products[catKey]?.items.find((i) => i.name === name);
    return item ? [{ key, catKey, item }] : [];
  });

  return (
    <>
      <h2>Hola{user?.name ? `, ${user.name.split(" ")[0]}` : ""}</h2>
      <p className="account-note">{user && contactLabel(user.email)}</p>
      <div className="account-tabs" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            className="account-tab"
            onClick={() => {
              setTab(t.id);
              setMessage("");
            }}
          >
            {t.label}
          </button>
        ))}
      </div>
      {(error || message) && (
        <p className="account-error" role="alert">
          {error || message}
        </p>
      )}

      {!ready ? (
        !error && <p className="account-empty">Cargando…</p>
      ) : tab === "favoritos" ? (
        <ul className="account-list">
          {favorites.length === 0 && <li className="account-empty">Tocá el corazón de un corte para guardarlo acá.</li>}
          {favorites.map(({ key, catKey, item }) => {
            const mode = getSaleModes(item)[0];
            return (
              <li key={key} className="account-card">
                <p className="account-card-title">{item.name}</p>
                {mode && <p className="account-card-detail">{priceParts(mode).headline}</p>}
                <div className="account-actions">
                  {mode && (
                    <button
                      type="button"
                      className="account-action account-action--primary"
                      onClick={() =>
                        addToCart([{ catKey, name: item.name, mode: mode.key, qty: mode.minQty, preparacion: DEFAULT_OPTION }])
                      }
                    >
                      Agregar {mode.minQty} {mode.unitLabel}
                    </button>
                  )}
                  <button type="button" className="account-action" onClick={() => updateData((d) => toggleFavorite(d, key))}>
                    Quitar
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      ) : tab === "pedidos" ? (
        <ul className="account-list">
          {data.orders.length === 0 && <li className="account-empty">Los pedidos que envíes por WhatsApp quedan acá para repetirlos.</li>}
          {data.orders.map((order) => (
            <li key={order.id} className="account-card">
              <p className="account-card-title">
                {new Date(order.date).toLocaleDateString("es-AR", { day: "numeric", month: "long" })} · {money(order.total)}
              </p>
              <p className="account-card-detail">{itemsText(order.items)}</p>
              <div className="account-actions">
                <button type="button" className="account-action account-action--primary" onClick={() => addToCart(order.items)}>
                  Repetir pedido
                </button>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <ul className="account-list">
          {data.recipes.length === 0 && <li className="account-empty">Pedile una receta al chat y tocá “Guardar receta”.</li>}
          {data.recipes.map((recipe) => (
            <li key={recipe.id} className="account-card">
              <details>
                <summary className="account-card-title">{recipe.title}</summary>
                <p className="account-recipe">{recipe.text}</p>
              </details>
              <div className="account-actions">
                {recipe.items.length > 0 && (
                  <button type="button" className="account-action account-action--primary" onClick={() => addToCart(recipe.items)}>
                    Agregar la carne
                  </button>
                )}
                <button type="button" className="account-action" onClick={() => updateData((d) => removeRecipe(d, recipe.id))}>
                  Quitar
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <button type="button" className="account-link" onClick={() => getBackend()?.signOut()}>
        Cerrar sesión
      </button>
      {kind === "local" && <p className="account-demo">Modo de prueba: la cuenta se guarda solo en este navegador.</p>}
    </>
  );
}

/** Hoja de la cuenta. Va por encima del chat, porque también se abre desde ahí. */
export function AccountSheet({ products }: { products: Products }) {
  const { sheet, status } = useAccount();
  const panelRef = useRef<HTMLDivElement>(null);
  const open = !!sheet && status !== "off";
  useDialog(panelRef, closeAccount, open);
  if (!open) return null;
  return (
    <div
      className="account-overlay"
      onClick={(e) => {
        if (e.target === e.currentTarget) closeAccount();
      }}
    >
      <div ref={panelRef} tabIndex={-1} className="account-panel" role="dialog" aria-modal="true" aria-label="Tu cuenta">
        <button type="button" className="cart-close-btn" aria-label="Cerrar" onClick={closeAccount}>
          &times;
        </button>
        {status === "user" ? <Profile products={products} /> : <AuthForm reason={sheet.reason} />}
      </div>
    </div>
  );
}
