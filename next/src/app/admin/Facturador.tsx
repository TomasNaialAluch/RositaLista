"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { comprobanteComoPng } from "@/lib/comprobanteImagen";
import {
  type Comprobante,
  type Linea,
  type PedidoRecibido,
  TANDA,
  armarComprobante,
  comprobanteEditado,
  lineasDesdeComprobante,
  filtrarComprobantes,
  filtrarPedidos,
  importe,
  lineaDesdeProducto,
  lineaLibre,
  lineasDesdePedido,
  nombreArchivoComprobante,
  parseKg,
  pedidoDesdeTexto,
  totales,
  validarComprobante,
} from "@/lib/facturador";
import {
  anularComprobante,
  cambiarEstadoPedido,
  emitirComprobante,
  guardarEdicionComprobante,
  guardarPedido,
  guardarTelefonoComprobante,
  watchComprobantes,
  watchPedidos,
} from "@/lib/facturadorDb";
import { money } from "@/lib/pricing";
import { enlaceWhatsApp, numeroWhatsApp } from "@/lib/whatsappNumero";
import type { Products } from "@/lib/types";

type Vista = "pedidos" | "nuevo" | "comprobantes";
const fechaHora = (t: number) =>
  new Date(t).toLocaleString("es-AR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const fecha = (t: number) => new Date(t).toLocaleDateString("es-AR");
const kgText = (n: number) => `${n.toLocaleString("es-AR", { maximumFractionDigits: 3 })} kg`;

/** Facturador interno: pedidos recibidos -> kilos reales -> comprobante, o un comprobante nuevo desde cero. */
export function Facturador({ catalog }: { catalog: Products }) {
  const [vista, setVista] = useState<Vista>("pedidos");
  const [pedidos, setPedidos] = useState<PedidoRecibido[] | null>(null);
  const [comprobantes, setComprobantes] = useState<Comprobante[] | null>(null);
  const [error, setError] = useState("");
  const [editando, setEditando] = useState<{ pedido: PedidoRecibido | null } | null>(null);
  const [viendo, setViendo] = useState<Comprobante | null>(null);
  const [corrigiendo, setCorrigiendo] = useState<Comprobante | null>(null);

  useEffect(() => {
    const fail = () => setError("No se pudieron leer los datos. Revisá la conexión y que las reglas de Firestore estén publicadas.");
    const a = watchPedidos(setPedidos, fail);
    const b = watchComprobantes(setComprobantes, fail);
    return () => {
      a();
      b();
    };
  }, []);

  // El comprobante que se está mirando se mantiene al día (por ejemplo, cuando se anula).
  const viendoVivo = viendo ? (comprobantes?.find((c) => c.id === viendo.id) ?? viendo) : null;

  if (corrigiendo)
    return (
      <ComprobanteEditor
        key={`editar-${corrigiendo.id}`}
        pedido={null}
        comprobante={corrigiendo}
        catalog={catalog}
        onCancel={() => setCorrigiendo(null)}
        onEmitido={(c) => {
          setCorrigiendo(null);
          setViendo(c);
        }}
      />
    );
  if (viendoVivo) return <ComprobanteVista c={viendoVivo} onClose={() => setViendo(null)} onEditar={() => setCorrigiendo(viendoVivo)} />;
  if (editando)
    return (
      <ComprobanteEditor
        key={editando.pedido?.id ?? "nuevo"}
        pedido={editando.pedido}
        catalog={catalog}
        onCancel={() => setEditando(null)}
        onEmitido={(c) => {
          setEditando(null);
          setVista("comprobantes");
          setViendo(c);
        }}
      />
    );

  const pendientes = (pedidos ?? []).filter((p) => p.estado === "nuevo").length;

  return (
    <section className="fac">
      <nav className="admin-tabs fac-tabs" role="tablist" aria-label="Facturador">
        <button role="tab" aria-selected={vista === "pedidos"} onClick={() => setVista("pedidos")}>
          Pedidos{pendientes ? ` (${pendientes})` : ""}
        </button>
        <button role="tab" aria-selected={vista === "comprobantes"} onClick={() => setVista("comprobantes")}>Comprobantes</button>
        <button role="tab" aria-selected={vista === "nuevo"} onClick={() => setVista("nuevo")}>Nuevo</button>
      </nav>
      {error && <p className="admin-error">{error}</p>}

      {vista === "pedidos" && (
        <Pedidos pedidos={pedidos} onAbrir={(p) => setEditando({ pedido: p })} onError={setError} catalog={catalog} />
      )}
      {vista === "comprobantes" && <Comprobantes lista={comprobantes} onVer={setViendo} />}
      {vista === "nuevo" && (
        <div className="fac-empty">
          <p>Armá un comprobante desde cero: elegís los cortes de la lista de precios y cargás los kilos.</p>
          <button className="admin-save" onClick={() => setEditando({ pedido: null })}>Crear comprobante nuevo</button>
        </div>
      )}
    </section>
  );
}

function Pedidos({
  pedidos,
  onAbrir,
  onError,
  catalog,
}: {
  pedidos: PedidoRecibido[] | null;
  onAbrir: (p: PedidoRecibido) => void;
  onError: (m: string) => void;
  catalog: Products;
}) {
  const [filtro, setFiltro] = useState<"pendientes" | "todos">("pendientes");
  const [pegado, setPegado] = useState("");
  const [aviso, setAviso] = useState("");
  const [buscar, setBuscar] = useState("");
  const [cuantos, setCuantos] = useState(TANDA);
  const filtrados = filtrarPedidos((pedidos ?? []).filter((p) => filtro === "todos" || p.estado === "nuevo"), buscar);
  const lista = filtrados.slice(0, cuantos);

  async function importar() {
    const { pedido, sinEntender } = pedidoDesdeTexto(pegado, catalog, Date.now());
    if (!pedido.items.length) {
      setAviso("No encontré ningún corte en ese texto. Revisá que sea el mensaje del pedido.");
      return;
    }
    try {
      await guardarPedido(pedido);
      setPegado("");
      setAviso(sinEntender.length ? `Quedó guardado. No entendí: ${sinEntender.join(" · ")}. Agregalo a mano al facturar.` : "Pedido guardado.");
      onAbrir(pedido);
    } catch {
      onError("No se pudo guardar el pedido pegado.");
    }
  }

  async function estado(p: PedidoRecibido, e: PedidoRecibido["estado"]) {
    try {
      await cambiarEstadoPedido(p.id, e);
    } catch {
      onError("No se pudo cambiar el estado del pedido.");
    }
  }

  return (
    <>
      <div className="fac-filtros">
        <button aria-pressed={filtro === "pendientes"} onClick={() => { setFiltro("pendientes"); setCuantos(TANDA); }}>Por facturar</button>
        <button aria-pressed={filtro === "todos"} onClick={() => { setFiltro("todos"); setCuantos(TANDA); }}>Todos</button>
      </div>
      <input
        type="search"
        className="fac-buscar"
        aria-label="Buscar pedidos"
        placeholder="Buscar: cliente, corte o fecha"
        value={buscar}
        onChange={(e) => { setBuscar(e.target.value); setCuantos(TANDA); }}
      />
      {pedidos === null && <p>Cargando pedidos…</p>}
      {pedidos && !lista.length && <p className="fac-vacio">No hay pedidos {filtro === "pendientes" ? "por facturar" : "todavía"}.</p>}
      {lista.map((p) => (
        <article key={p.id} className={`fac-card fac-${p.estado}`}>
          <header>
            <strong>{p.cliente.nombre || "Sin nombre"}</strong>
            <span className="fac-chip">{p.estado === "nuevo" ? "Por facturar" : p.estado === "facturado" ? "Facturado" : "Descartado"}</span>
          </header>
          <p className="fac-meta">
            {fechaHora(p.createdAt)} · {p.origen === "whatsapp" ? "pegado de WhatsApp" : "desde la tienda"}
            {p.cliente.direccion ? ` · ${p.cliente.direccion}` : ""}
            {p.cliente.telefono ? ` · WhatsApp ${p.cliente.telefono}` : ""}
          </p>
          <ul>
            {p.items.map((i, n) => (
              <li key={n}>
                {i.name}
                {i.preparacion !== "Sin manipular" ? ` · ${i.preparacion}` : ""} — {i.mode === "unidad" ? `${i.qty} u.` : `${i.qty} kg`}
              </li>
            ))}
          </ul>
          <p className="fac-meta">Total estimado {money(p.total)} (con los kilos pedidos)</p>
          <div className="fac-actions">
            {p.estado !== "facturado" && <button className="admin-save" onClick={() => onAbrir(p)}>Cargar kilos y facturar</button>}
            {p.estado === "nuevo" && <button onClick={() => estado(p, "descartado")}>Descartar</button>}
            {p.estado === "descartado" && <button onClick={() => estado(p, "nuevo")}>Recuperar</button>}
          </div>
        </article>
      ))}
      {pedidos && filtrados.length > 0 && (
        <p className="fac-meta fac-contador">
          Mostrando {lista.length} de {filtrados.length}
          {buscar.trim() || filtro === "pendientes" ? ` (de ${pedidos.length} en total)` : ""}
        </p>
      )}
      {filtrados.length > lista.length && (
        <button className="admin-add" onClick={() => setCuantos((n) => n + TANDA)}>Ver {Math.min(TANDA, filtrados.length - lista.length)} más</button>
      )}
      <details className="admin-tools">
        <summary>Pegar un pedido de WhatsApp</summary>
        <label>
          Mensaje del pedido
          <textarea rows={6} value={pegado} onChange={(e) => setPegado(e.target.value)} placeholder={"• Vacío — 2 kg\n• Chorizo — 1 kg\nNombre: Ana\nDirección: Calle 123"} />
        </label>
        <button onClick={importar} disabled={!pegado.trim()}>Guardar y abrir</button>
        {aviso && <p className="fac-meta">{aviso}</p>}
      </details>
    </>
  );
}

function Comprobantes({ lista, onVer }: { lista: Comprobante[] | null; onVer: (c: Comprobante) => void }) {
  const [buscar, setBuscar] = useState("");
  const [cuantos, setCuantos] = useState(TANDA);
  if (lista === null) return <p>Cargando comprobantes…</p>;
  if (!lista.length) return <p className="fac-vacio">Todavía no hay comprobantes.</p>;
  const filtrados = filtrarComprobantes(lista, buscar);
  const visibles = filtrados.slice(0, cuantos);
  return (
    <>
      <input
        type="search"
        className="fac-buscar"
        aria-label="Buscar comprobantes"
        placeholder="Buscar: cliente, número o fecha"
        value={buscar}
        onChange={(e) => { setBuscar(e.target.value); setCuantos(TANDA); }}
      />
      {!filtrados.length && <p className="fac-vacio">No hay comprobantes que coincidan con “{buscar}”.</p>}
      <ul className="fac-lista">
        {visibles.map((c) => (
          <li key={c.id}>
            <button onClick={() => onVer(c)} className={c.estado === "anulado" ? "fac-anulado" : ""}>
              <span><strong>{c.numero}</strong> · {fecha(c.fecha)}</span>
              <span>{c.cliente.nombre}</span>
              <span>{c.estado === "anulado" ? "Anulado" : money(c.total)}</span>
            </button>
          </li>
        ))}
      </ul>
      {filtrados.length > 0 && <p className="fac-meta fac-contador">Mostrando {visibles.length} de {filtrados.length}{buscar.trim() ? ` (de ${lista.length} en total)` : ""}</p>}
      {filtrados.length > visibles.length && (
        <button className="admin-add" onClick={() => setCuantos((n) => n + TANDA)}>Ver {Math.min(TANDA, filtrados.length - visibles.length)} más</button>
      )}
    </>
  );
}

function ComprobanteEditor({
  pedido,
  comprobante,
  catalog,
  onCancel,
  onEmitido,
}: {
  pedido: PedidoRecibido | null;
  /** Si viene, se corrige este comprobante ya emitido en vez de crear uno nuevo. */
  comprobante?: Comprobante;
  catalog: Products;
  onCancel: () => void;
  onEmitido: (c: Comprobante) => void;
}) {
  const [cliente, setCliente] = useState(
    comprobante
      ? { ...comprobante.cliente }
      : {
          nombre: pedido?.cliente.nombre ?? "",
          documento: "",
          direccion: pedido ? `${pedido.cliente.direccion}${pedido.cliente.timbre ? ` (Timbre: ${pedido.cliente.timbre})` : ""}` : "",
          telefono: pedido?.cliente.telefono ?? "",
        },
  );
  const [lineas, setLineas] = useState<Linea[]>(() =>
    comprobante ? lineasDesdeComprobante(comprobante, catalog) : pedido ? lineasDesdePedido(pedido, catalog) : [],
  );
  const [envioTexto, setEnvioTexto] = useState(comprobante ? (comprobante.envio?.texto ?? "") : (pedido?.envio?.texto ?? ""));
  const [envioCosto, setEnvioCosto] = useState(String(comprobante ? (comprobante.envio?.costo ?? 0) : (pedido?.envio?.costo ?? 0)));
  const [nota, setNota] = useState(comprobante?.nota ?? "");
  const [busca, setBusca] = useState("");
  const [errores, setErrores] = useState<string[]>([]);
  const [guardando, setGuardando] = useState(false);

  const costoEnvio = Number(envioCosto) || 0;
  const { subtotal, total } = totales(lineas, costoEnvio);

  const cortes = useMemo(
    () => Object.entries(catalog).flatMap(([catKey, cat]) => cat.items.map((item) => ({ catKey, item, label: cat.label }))),
    [catalog],
  );
  const sinTildes = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const q = sinTildes(busca.trim());
  const sugeridos = q ? cortes.filter((c) => sinTildes(c.item.name).includes(q)).slice(0, 8) : [];

  // Al agregar un producto, el cursor va solo al campo de kilos (con lo que tenga seleccionado), para escribir sin usar el mouse.
  const enfocar = useRef<{ id: string; campo: "kg" | "desc" } | null>(null);
  useEffect(() => {
    const f = enfocar.current;
    if (!f) return;
    enfocar.current = null;
    const el = document.querySelector<HTMLInputElement>(`[data-${f.campo}="${f.id}"]`);
    el?.focus();
    el?.select();
  }, [lineas]);
  const agregar = (l: Linea, campo: "kg" | "desc" = "kg") => {
    enfocar.current = { id: l.id, campo };
    setLineas((ls) => [...ls, l]);
  };

  const setLinea = (id: string, patch: Partial<Linea>) => setLineas((ls) => ls.map((l) => (l.id === id ? { ...l, ...patch } : l)));

  async function emitir() {
    const errs = validarComprobante(cliente, lineas, costoEnvio);
    setErrores(errs);
    if (errs.length) return;
    setGuardando(true);
    try {
      const envio = envioTexto.trim() || costoEnvio ? { texto: envioTexto.trim() || "Envío", costo: costoEnvio } : null;
      if (comprobante) {
        const c = comprobanteEditado(comprobante, cliente, lineas, envio, nota, Date.now());
        await guardarEdicionComprobante(c);
        onEmitido(c);
        return;
      }
      const c = await emitirComprobante((base) => armarComprobante({ ...base, pedidoId: pedido?.id }, cliente, lineas, envio, nota), pedido?.id);
      onEmitido(c);
    } catch {
      setErrores(["No se pudo guardar el comprobante. Revisá la conexión y probá de nuevo."]);
    } finally {
      setGuardando(false);
    }
  }

  return (
    <section className="fac fac-editor">
      <header className="admin-header">
        <h2>{comprobante ? `Corregir comprobante ${comprobante.numero}` : pedido ? "Cargar kilos y facturar" : "Comprobante nuevo"}</h2>
        <button onClick={onCancel}>Volver</button>
      </header>

      <fieldset>
        <legend>Cliente</legend>
        <label>Nombre<input value={cliente.nombre} onChange={(e) => setCliente({ ...cliente, nombre: e.target.value })} /></label>
        <div className="admin-row">
          <label>CUIT / DNI (opcional)<input inputMode="numeric" value={cliente.documento} onChange={(e) => setCliente({ ...cliente, documento: e.target.value })} /></label>
          <label>WhatsApp del cliente (opcional)<input inputMode="tel" placeholder="11 5555-4444" value={cliente.telefono} onChange={(e) => setCliente({ ...cliente, telefono: e.target.value })} /></label>
        </div>
        <label>Dirección<input value={cliente.direccion} onChange={(e) => setCliente({ ...cliente, direccion: e.target.value })} /></label>
      </fieldset>

      <fieldset>
        <legend>Productos</legend>
        {!lineas.length && <p className="fac-vacio">Buscá un corte abajo para agregarlo.</p>}
        {lineas.map((l) => {
          const editado = l.precioPagina !== null && l.precioPagina !== l.precioPorKg;
          return (
            <div key={l.id} className="fac-linea">
              <label className="fac-desc">
                Producto
                <input data-desc={l.id} value={l.descripcion} onChange={(e) => setLinea(l.id, { descripcion: e.target.value })} />
                {l.pedido && <small>Pidió: {l.pedido}</small>}
              </label>
              <label>
                Kg reales
                <input data-kg={l.id} inputMode="decimal" value={l.kg} onChange={(e) => setLinea(l.id, { kg: e.target.value })} placeholder="0,0" />
              </label>
              <label>
                Precio por kg
                <input
                  inputMode="numeric"
                  value={l.precioPorKg || ""}
                  onChange={(e) => setLinea(l.id, { precioPorKg: Math.max(0, Number(e.target.value.replace(/\D/g, "")) || 0) })}
                />
                {editado && (
                  <small>
                    Editado (página: {money(l.precioPagina!)}){" "}
                    <button type="button" className="fac-link" onClick={() => setLinea(l.id, { precioPorKg: l.precioPagina! })}>volver</button>
                  </small>
                )}
              </label>
              <div className="fac-importe">
                <span>{money(importe(parseKg(l.kg), l.precioPorKg))}</span>
                <button type="button" className="admin-danger" onClick={() => setLineas((ls) => ls.filter((x) => x.id !== l.id))} aria-label={`Quitar ${l.descripcion || "línea"}`}>Quitar</button>
              </div>
            </div>
          );
        })}
        <label>
          Agregar un corte de la lista de precios
          <input
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            onKeyDown={(e) => {
              // Enter agrega el primer resultado (o un producto libre si no hay), sin tocar el mouse.
              if (e.key !== "Enter" || !q) return;
              e.preventDefault();
              const primero = sugeridos[0];
              const nueva = primero ? lineaDesdeProducto(primero.item, primero.catKey, catalog) : { ...lineaLibre(), descripcion: busca.trim() };
              if (nueva) agregar(nueva);
              setBusca("");
            }}
            placeholder="Buscar: vacío, chorizo… (Enter agrega el primero)"
          />
        </label>
        {q && !sugeridos.length && (
          <button
            type="button"
            className="admin-add"
            onClick={() => {
              agregar({ ...lineaLibre(), descripcion: busca.trim() });
              setBusca("");
            }}
          >
            No está en la lista: agregar “{busca.trim()}” como producto libre
          </button>
        )}
        {sugeridos.length > 0 && (
          <ul className="fac-sugeridos">
            {sugeridos.map(({ catKey, item, label }) => (
              <li key={`${catKey}|${item.name}`}>
                <button
                  type="button"
                  onClick={() => {
                    const nueva = lineaDesdeProducto(item, catKey, catalog);
                    if (nueva) agregar(nueva);
                    setBusca("");
                  }}
                >
                  {item.name} <small>{label}</small>
                </button>
              </li>
            ))}
          </ul>
        )}
        <button type="button" className="admin-add" onClick={() => agregar(lineaLibre(), "desc")}>+ Agregar línea libre</button>
      </fieldset>

      <fieldset>
        <legend>Envío y nota</legend>
        <div className="admin-row">
          <label>Concepto del envío<input value={envioTexto} onChange={(e) => setEnvioTexto(e.target.value)} placeholder="Envío (barrio)" /></label>
          <label>Costo<input inputMode="numeric" value={envioCosto} onChange={(e) => setEnvioCosto(e.target.value.replace(/\D/g, ""))} /></label>
        </div>
        <label>Nota (opcional)<input value={nota} onChange={(e) => setNota(e.target.value)} /></label>
      </fieldset>

      <p className="fac-total">Subtotal {money(subtotal)} · <strong>Total {money(total)}</strong></p>
      {errores.length > 0 && (
        <ul className="admin-error">{errores.map((e) => <li key={e}>{e}</li>)}</ul>
      )}
      <div className="fac-actions">
        <button className="admin-save" onClick={emitir} disabled={guardando}>{guardando ? "Guardando…" : comprobante ? "Guardar correcciones" : "Generar comprobante"}</button>
        <button onClick={onCancel}>Cancelar</button>
      </div>
    </section>
  );
}

function ComprobanteVista({ c, onClose, onEditar }: { c: Comprobante; onClose: () => void; onEditar: () => void }) {
  const [error, setError] = useState("");
  const [generando, setGenerando] = useState(false);
  /** Arma la imagen vertical; si se pide compartir y el navegador puede, abre el menú de compartir (de ahí a WhatsApp), si no la descarga. */
  async function imagen(compartir: boolean) {
    setError("");
    setGenerando(true);
    try {
      const blob = await comprobanteComoPng(c);
      const file = new File([blob], nombreArchivoComprobante(c), { type: "image/png" });
      if (compartir && navigator.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file] });
          return;
        } catch (e) {
          if ((e as Error).name === "AbortError") return;
        }
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = file.name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch {
      setError("No se pudo armar la imagen. Probá de nuevo.");
    } finally {
      setGenerando(false);
    }
  }
  const wa = numeroWhatsApp(c.cliente.telefono);
  const [telefono, setTelefono] = useState("");
  const [aviso, setAviso] = useState("");

  /**
   * Manda la imagen al WhatsApp del cliente. wa.me abre el chat pero no puede adjuntar la imagen:
   * en la compu se copia al portapapeles y se abre el chat para pegarla (Ctrl+V); en el celular se abre el menú de compartir.
   */
  async function enviarWhatsApp() {
    if (!wa) return;
    setError("");
    setAviso("");
    const celular = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    const saludo = `Hola ${c.cliente.nombre.split(" ")[0]}, te paso el comprobante ${c.numero} de Rosita. Total: ${money(c.total)}.`;
    if (celular) return imagen(true);
    // El chat se abre ya, dentro del toque, para que el navegador no lo bloquee.
    window.open(enlaceWhatsApp(wa, saludo), "_blank", "noopener");
    try {
      await navigator.clipboard.write([new ClipboardItem({ "image/png": comprobanteComoPng(c) })]);
      setAviso("Imagen copiada. En el chat de WhatsApp, pegala con Ctrl+V y enviá.");
    } catch {
      setAviso("No pude copiar la imagen: descargala con “Descargar imagen” y adjuntala en el chat.");
    }
  }

  return (
    <section className="fac">
      <div className="fac-noprint fac-actions">
        <button onClick={onClose}>Volver</button>
        {wa && c.estado === "emitido" && (
          <button className="admin-save fac-wa" onClick={enviarWhatsApp} disabled={generando}>Enviar por WhatsApp</button>
        )}
        <button className="admin-save" onClick={() => window.print()}>Imprimir</button>
        <button onClick={() => imagen(false)} disabled={generando}>{generando ? "Armando…" : "Descargar imagen"}</button>
        <button onClick={() => imagen(true)} disabled={generando}>Compartir imagen</button>
        {c.estado === "emitido" && <button onClick={onEditar}>Editar</button>}
        {c.estado === "emitido" && (
          <button
            className="admin-danger"
            onClick={async () => {
              if (!confirm(`¿Anular el comprobante ${c.numero}? El número queda registrado y el pedido vuelve a estar por facturar.`)) return;
              try {
                await anularComprobante(c);
              } catch {
                setError("No se pudo anular. Probá de nuevo.");
              }
            }}
          >
            Anular
          </button>
        )}
      </div>
      {error && <p className="admin-error">{error}</p>}
      {aviso && <p className="fac-noprint fac-meta">{aviso}</p>}
      {!wa && c.estado === "emitido" && (
        <div className="fac-noprint fac-wanum">
          <label>
            {c.cliente.telefono ? "Ese número no parece de WhatsApp, corregilo" : "WhatsApp del cliente, para enviarle el comprobante"}
            <input inputMode="tel" value={telefono} onChange={(e) => setTelefono(e.target.value)} placeholder="11 5555-4444" />
          </label>
          <button
            disabled={!numeroWhatsApp(telefono)}
            onClick={async () => {
              try {
                await guardarTelefonoComprobante(c.id, telefono);
              } catch {
                setError("No se pudo guardar el número.");
              }
            }}
          >
            Guardar número
          </button>
        </div>
      )}
      <article className="fac-print">
        <h2>Rosita · Carnicería Premium</h2>
        <p className="fac-meta">Comprobante interno N° {c.numero} · {fecha(c.fecha)} {c.estado === "anulado" && <strong className="admin-error">ANULADO</strong>}{c.editadoEn && <span className="fac-noprint"> · corregido el {fecha(c.editadoEn)}</span>}</p>
        <p>
          <strong>{c.cliente.nombre}</strong>
          {c.cliente.documento && <> · {c.cliente.documento}</>}
          {c.cliente.direccion && <><br />{c.cliente.direccion}</>}
          {c.cliente.telefono && <><br />Tel. {c.cliente.telefono}</>}
        </p>
        <table>
          <thead><tr><th>Producto</th><th>Kg</th><th>Precio/kg</th><th>Importe</th></tr></thead>
          <tbody>
            {c.lineas.map((l, i) => (
              <tr key={i}><td>{l.descripcion}</td><td>{kgText(l.kg)}</td><td>{money(l.precioPorKg)}</td><td>{money(l.importe)}</td></tr>
            ))}
            {c.envio && <tr><td colSpan={3}>{c.envio.texto || "Envío"}</td><td>{c.envio.costo ? money(c.envio.costo) : "Gratis"}</td></tr>}
          </tbody>
          <tfoot><tr><td colSpan={3}>Total</td><td>{money(c.total)}</td></tr></tfoot>
        </table>
        {c.nota && <p>{c.nota}</p>}
        <p className="fac-meta">Documento interno, sin validez fiscal.</p>
      </article>
    </section>
  );
}
