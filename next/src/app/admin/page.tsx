"use client";

import "./admin.css";
import { useEffect, useRef, useState } from "react";
import {
  GoogleAuthProvider,
  type User,
  getAuth,
  onIdTokenChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
} from "firebase/auth";
import productsData from "@/data/products.json";
import configData from "@/data/config.json";
import { adminStatus } from "@/lib/adminAccess";
import { sharedApp } from "@/lib/firebaseApp";
import { saveCatalog, saveConfig, watchCatalog, watchConfig } from "@/lib/catalog";
import { cleanCatalog, validateCatalog, validateConfig } from "@/lib/catalogAdmin";
import type { Config, Products } from "@/lib/types";
import { CatalogEditor } from "./CatalogEditor";
import { ConfigEditor } from "./ConfigEditor";
import { Facturador } from "./Facturador";


const FILE_CATALOG = productsData.categories as unknown as Products;
const FILE_CONFIG = configData as Config;
const snapshot = (v: unknown) => JSON.stringify(v);

export default function AdminPage() {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loginError, setLoginError] = useState("");

  const [tab, setTab] = useState<"cortes" | "tienda" | "facturador">("cortes");
  const [catalog, setCatalog] = useState<Products | null>(null);
  const [config, setConfig] = useState<Config | null>(null);
  // Lo último que se sabe que está en la base: sirve para saber si hay cambios sin guardar.
  const saved = useRef<{ catalog: string; config: string }>({ catalog: "", config: "" });
  const [status, setStatus] = useState<{ text: string; ok: boolean; errors?: string[] }>({ text: "", ok: true });
  const [saving, setSaving] = useState(false);

  useEffect(() => onIdTokenChanged(getAuth(sharedApp()), setUser), []);

  const access = adminStatus(user);
  const isAdmin = access === "admin";

  // Se carga una sola vez desde la base: si siguiera pisando, se perderían los cambios a medio editar.
  useEffect(() => {
    if (!isAdmin) return;
    let gotCatalog = false;
    let gotConfig = false;
    const stopCatalog = watchCatalog((c) => {
      if (gotCatalog) return;
      gotCatalog = true;
      saved.current.catalog = snapshot(c);
      setCatalog(structuredClone(c));
    });
    const stopConfig = watchConfig((c) => {
      if (gotConfig) return;
      gotConfig = true;
      saved.current.config = snapshot(c);
      setConfig(structuredClone(c));
    });
    // Si la base todavía está vacía, se parte del archivo del sitio (queda como cambio sin guardar).
    const fallback = setTimeout(() => {
      if (!gotCatalog) setCatalog(structuredClone(FILE_CATALOG));
      if (!gotConfig) setConfig(structuredClone(FILE_CONFIG));
    }, 2500);
    return () => {
      stopCatalog();
      stopConfig();
      clearTimeout(fallback);
    };
  }, [isAdmin]);

  const catalogDirty = catalog !== null && snapshot(catalog) !== saved.current.catalog;
  const configDirty = config !== null && snapshot(config) !== saved.current.config;
  const dirty = catalogDirty || configDirty;

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  if (user === undefined) return <main className="admin">Cargando…</main>;

  if (!isAdmin) {
    return (
      <main className="admin admin-login">
        <h1>Rosita — acceso admin</h1>
        {access === "otra-cuenta" && <p>Esa cuenta no es la del admin.</p>}
        {access === "sin-verificar" && (
          <p>Falta verificar el correo de esa cuenta. Entrá con Google, o usá “Olvidé mi contraseña” y abrí el link del mail.</p>
        )}
        <button
          type="button"
          className="admin-google"
          onClick={async () => {
            setLoginError("");
            try {
              await signInWithPopup(getAuth(sharedApp()), new GoogleAuthProvider());
            } catch (err) {
              const code = (err as { code?: string }).code;
              if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") return;
              setLoginError(
                code === "auth/popup-blocked"
                  ? "El navegador bloqueó la ventana de Google. Permitila y probá de nuevo."
                  : "No se pudo entrar con Google. Probá de nuevo.",
              );
            }
          }}
        >
          Ingresar con Google
        </button>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setLoginError("");
            try {
              await signInWithEmailAndPassword(getAuth(sharedApp()), email.trim(), password);
            } catch {
              setLoginError("Correo o contraseña incorrectos.");
            }
          }}
        >
          <input type="email" placeholder="Correo" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} />
          <input type="password" placeholder="Contraseña" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          <button type="submit">Entrar</button>
          <button
            type="button"
            onClick={async () => {
              setLoginError("");
              if (!email.trim()) return setLoginError("Escribí tu correo arriba y volvé a tocar acá.");
              try {
                await sendPasswordResetEmail(getAuth(sharedApp()), email.trim());
              } catch {
                /* se responde igual para no revelar qué correos existen */
              }
              setLoginError("Si ese correo es el del admin, te llegó un mail para cambiar la contraseña.");
            }}
          >
            Olvidé mi contraseña
          </button>
          {loginError && <p className="admin-error">{loginError}</p>}
        </form>
      </main>
    );
  }

  if (!catalog || !config) return <main className="admin">Cargando catálogo…</main>;

  async function guardar() {
    if (!catalog || !config) return;
    const clean = cleanCatalog(catalog);
    const errors = [...(catalogDirty ? validateCatalog(clean) : []), ...(configDirty ? validateConfig(config) : [])];
    if (errors.length) {
      setStatus({ text: "Hay cosas para corregir antes de guardar:", ok: false, errors });
      return;
    }
    setSaving(true);
    try {
      if (catalogDirty) await saveCatalog(clean);
      if (configDirty) await saveConfig(config);
      saved.current = { catalog: snapshot(catalog), config: snapshot(config) };
      setStatus({ text: "Guardado. Los cambios ya se ven en el sitio.", ok: true });
    } catch {
      setStatus({ text: "No se pudo guardar. Revisá la conexión y probá de nuevo.", ok: false });
    } finally {
      setSaving(false);
    }
  }

  function descargarRespaldo() {
    const blob = new Blob([JSON.stringify({ categories: catalog, config }, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `rosita-respaldo-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  function restaurarDesdeArchivo() {
    if (!confirm("Esto reemplaza lo que estás editando por los precios del archivo del sitio (no se guarda hasta que toques Guardar). ¿Seguir?")) return;
    setCatalog(structuredClone(FILE_CATALOG));
    setConfig(structuredClone(FILE_CONFIG));
  }

  return (
    <main className="admin">
      <header className="admin-header">
        <h1>Rosita · Panel</h1>
        <button onClick={() => signOut(getAuth(sharedApp()))}>Salir</button>
      </header>

      <nav className="admin-tabs" role="tablist">
        <button role="tab" aria-selected={tab === "cortes"} onClick={() => setTab("cortes")}>Cortes y precios</button>
        <button role="tab" aria-selected={tab === "tienda"} onClick={() => setTab("tienda")}>Envíos y tienda</button>
        <button role="tab" aria-selected={tab === "facturador"} onClick={() => setTab("facturador")}>Facturador</button>
      </nav>

      {tab === "cortes" ? (
        <CatalogEditor
          categories={catalog}
          patch={(fn) =>
            setCatalog((prev) => {
              const next = structuredClone(prev ?? FILE_CATALOG);
              fn(next);
              return next;
            })
          }
        />
      ) : tab === "tienda" ? (
        <ConfigEditor config={config} onChange={setConfig} />
      ) : (
        // Los precios de partida son los que se están viendo (guardados o a medio editar).
        <Facturador catalog={catalog} />
      )}

      <details className="admin-tools">
        <summary>Respaldo y restauración</summary>
        <button onClick={descargarRespaldo}>Descargar respaldo (.json)</button>
        <button onClick={restaurarDesdeArchivo}>Volver a los precios del archivo</button>
      </details>

      <footer className="admin-savebar" hidden={tab === "facturador"}>
        <div>
          {status.text && <strong className={status.ok ? "admin-status" : "admin-error"}>{status.text}</strong>}
          {status.errors && (
            <ul>
              {status.errors.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          )}
          {!status.text && dirty && <span>Hay cambios sin guardar.</span>}
        </div>
        <button className="admin-save" onClick={guardar} disabled={!dirty || saving}>
          {saving ? "Guardando…" : "Guardar cambios"}
        </button>
      </footer>
    </main>
  );
}
