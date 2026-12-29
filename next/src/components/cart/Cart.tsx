"use client";

import { useEffect, useRef, useState } from "react";
import { addOrder, toSavedItem } from "@/lib/account/data";
import { updateData } from "@/lib/account/store";
import {
  OTRO_BARRIO,
  createTicket,
  deleteTicket,
  getActiveTicketId,
  getAllEntries,
  getConfig,
  getGrandTotal,
  getShipping,
  getShippingCost,
  getTicket,
  getTicketEntries,
  getTicketOrder,
  getTicketTotal,
  getTotalKg,
  isBelowMinimum,
  lineName,
  qtyLabel,
  renameTicket,
  setActiveTicketId,
  setShippingOtro,
  useCart,
} from "@/lib/cartStore";
import { closeCart, openCart, useCartOpen } from "@/lib/cartUi";
import { setLifted, useOrbeElevated } from "@/lib/orbeStore";
import { money } from "@/lib/pricing";
import { useDialog } from "@/lib/useDialog";
import { useSwipeToClose } from "@/lib/useSwipeToClose";
import { enviarPedidoRecibido } from "@/lib/facturadorDb";
import { buildWhatsAppUrl } from "@/lib/whatsapp";
import { numeroWhatsApp } from "@/lib/whatsappNumero";
import { BarrioModal } from "./BarrioModal";
import { SplitModal } from "./SplitModal";

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

// Texto del Orbe al abrir "Ver pedido" (docs/rediseno-orbe-guia.md).
const ORBE_TEXT_CART = "Repasá lo que agregaste, completá tus datos de entrega, y mandalo por WhatsApp cuando esté listo.";

const WhatsAppIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
    <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347z" />
    <path d="M12.001 2C6.478 2 2 6.477 2 12c0 1.876.516 3.632 1.412 5.13L2 22l4.995-1.379A9.947 9.947 0 0 0 12.001 22C17.524 22 22 17.523 22 12S17.524 2 12.001 2zm0 18.06a8.03 8.03 0 0 1-4.099-1.122l-.294-.175-3.04.84.821-2.965-.192-.304A8.03 8.03 0 0 1 3.94 12c0-4.444 3.617-8.06 8.061-8.06 4.444 0 8.06 3.616 8.06 8.06 0 4.444-3.616 8.06-8.06 8.06z" />
  </svg>
);

const EditIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M15.5 4.5l4 4L7 21H3v-4z" />
  </svg>
);

/** Barra flotante "N productos · $total · Ver pedido" + modal del pedido (tickets, envío, datos, WhatsApp). */
export function Cart() {
  useCart();
  const open = useCartOpen();
  useOrbeElevated(ORBE_TEXT_CART, open);

  const [editingTicketId, setEditingTicketId] = useState<string | null>(null);
  const [barrioOpen, setBarrioOpen] = useState(false);
  const [split, setSplit] = useState<{ sourceId: string; lineKey: string } | null>(null);
  const [customer, setCustomer] = useState({ name: "", address: "", bell: "", telefono: "" });
  const [errors, setErrors] = useState({ name: false, address: false, telefono: false, barrio: false, otro: false });
  const [enviado, setEnviado] = useState(false);

  const contentRef = useRef<HTMLDivElement>(null);
  const handleRef = useRef<HTMLDivElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const addressRef = useRef<HTMLInputElement>(null);
  const telefonoRef = useRef<HTMLInputElement>(null);
  const barrioBtnRef = useRef<HTMLButtonElement>(null);
  const otroRef = useRef<HTMLInputElement>(null);
  useSwipeToClose(contentRef, handleRef, closeCart);
  useDialog(contentRef, closeCart, open);

  const entries = getAllEntries();
  const visible = entries.length > 0;
  // La barra del carrito empuja hacia arriba a la nav/Orbe para no taparla.
  useEffect(() => {
    setLifted(visible);
    // Más margen abajo para que la barra del carrito y la nav no tapen los últimos productos.
    document.body.classList.toggle("has-cart-bar", visible);
  }, [visible]);

  const ticketOrder = getTicketOrder();
  const multi = ticketOrder.length > 1;
  const activeId = getActiveTicketId();
  const activeEntries = getTicketEntries(activeId);
  const below = isBelowMinimum();
  const shipping = getShipping();
  const falta = round2(getConfig().ventaMinimaKg - getTotalKg());

  const shippingCost = getShippingCost();
  const shippingLabel = shipping.choice === OTRO_BARRIO ? "Envío" : `Envío (${shipping.choice})`;
  const shippingAmount = shipping.choice === OTRO_BARRIO ? "A coordinar" : shippingCost > 0 ? money(shippingCost) : "Gratis";

  function onWhatsAppClick(e: React.MouseEvent) {
    // No deja abrir WhatsApp si falta nombre/dirección, o si falta elegir barrio cuando corresponde.
    const nameOk = customer.name.trim().length > 0;
    const addressOk = customer.address.trim().length > 0;
    const telefonoOk = numeroWhatsApp(customer.telefono) !== null;
    let barrioOk = true;
    let otroOk = true;
    if (below) {
      if (!shipping.choice) barrioOk = false;
      else if (shipping.choice === OTRO_BARRIO && !shipping.otro.trim()) otroOk = false;
    }
    setErrors({ name: !nameOk, address: !addressOk, telefono: !telefonoOk, barrio: !barrioOk, otro: !otroOk });
    if (!nameOk) nameRef.current?.focus();
    else if (!addressOk) addressRef.current?.focus();
    else if (!telefonoOk) telefonoRef.current?.focus();
    if (!nameOk || !addressOk || !telefonoOk || !barrioOk || !otroOk) {
      e.preventDefault();
      if (nameOk && addressOk && telefonoOk) (!barrioOk ? barrioBtnRef : otroRef).current?.focus();
      return;
    }
    // Con cuenta, el pedido queda en el historial para repetirlo.
    updateData((d) => addOrder(d, getAllEntries().map(toSavedItem), getGrandTotal(), Date.now()));
    // Copia para el panel admin (el facturador). Si falla, el cliente igual manda su WhatsApp.
    enviarPedidoRecibido(customer);
    setEnviado(true);
  }

  return (
    <>
      <div className={"cart-bar" + (visible ? " visible" : "")}>
        <div className="cart-bar-inner">
          <div className="cart-summary">
            <span>{entries.length}</span> {entries.length === 1 ? "producto" : "productos"} · <strong>{money(getGrandTotal())}</strong>
          </div>
          <button type="button" className="cart-btn-primary" onClick={openCart}>
            Ver pedido
          </button>
        </div>
      </div>

      <div
        className={"cart-modal" + (open ? "" : " hidden")}
        onClick={(e) => {
          if (e.target === e.currentTarget) closeCart();
        }}
      >
        <div ref={contentRef} tabIndex={-1} className="cart-modal-content" role="dialog" aria-modal="true" aria-label="Tu pedido">
          <div ref={handleRef} className="cart-modal-handle" aria-hidden="true" />
          <button type="button" className="cart-close-btn" aria-label="Cerrar" onClick={closeCart}>
            &times;
          </button>
          <h2>Tu pedido</h2>

          <div className="cart-tickets">
            {multi && (
              <div className="cart-tickets-list">
                {ticketOrder.map((id) => {
                  const isEditing = editingTicketId === id;
                  return (
                    <div
                      key={id}
                      className={"cart-ticket-chip" + (id === activeId ? " cart-ticket-chip--active" : "")}
                      onClick={() => setActiveTicketId(id)}
                    >
                      {isEditing ? (
                        <input
                          type="text"
                          className="cart-ticket-name-input"
                          defaultValue={getTicket(id).name}
                          autoFocus
                          onFocus={(e) => e.currentTarget.select()}
                          onClick={(e) => e.stopPropagation()}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") e.currentTarget.blur();
                            else if (e.key === "Escape") {
                              e.stopPropagation(); // cancela el renombrado sin cerrar el pedido
                              setEditingTicketId(null);
                            }
                          }}
                          onBlur={(e) => {
                            renameTicket(id, e.currentTarget.value.trim() || getTicket(id).name);
                            setEditingTicketId(null);
                          }}
                        />
                      ) : (
                        <span className="cart-ticket-name">{getTicket(id).name}</span>
                      )}
                      <span className="cart-ticket-subtotal">{money(getTicketTotal(id))}</span>
                      <button
                        type="button"
                        className="cart-ticket-edit"
                        aria-label="Renombrar pedido"
                        onClick={(e) => {
                          e.stopPropagation();
                          setEditingTicketId(id);
                        }}
                      >
                        <EditIcon />
                      </button>
                      <button
                        type="button"
                        className="cart-ticket-delete"
                        aria-label="Borrar pedido"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (window.confirm(`¿Borrar "${getTicket(id).name}"? Lo que tenía se suma al pedido anterior.`)) {
                            deleteTicket(id);
                          }
                        }}
                      >
                        &times;
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
            <button type="button" className="cart-new-ticket-btn" onClick={() => setActiveTicketId(createTicket())}>
              + Nuevo pedido
            </button>
          </div>

          {below && <p className="cart-min-warning">Te faltan {falta} kg para no pagar envío.</p>}

          <div className="cart-items">
            {activeEntries.length === 0 ? (
              <p className="cart-empty">
                Todavía no agregaste productos{multi ? ` a "${getTicket(activeId).name}"` : ""}.
              </p>
            ) : (
              activeEntries.map((e) => (
                <div key={e.key} className="cart-item-row">
                  <div>
                    <p className="cart-item-name">{lineName(e)}</p>
                    <p className="cart-item-sub">
                      {qtyLabel(e)} × {money(e.unitPrice)}
                    </p>
                  </div>
                  <div className="cart-item-right">
                    <strong>{money(e.qty * e.unitPrice)}</strong>
                    <button
                      type="button"
                      className="cart-item-split-btn"
                      onClick={() => setSplit({ sourceId: activeId, lineKey: e.key })}
                    >
                      Dividir
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          {multi && (
            <div className="cart-total-row">
              <span>Subtotal — {getTicket(activeId).name}</span>
              <strong>{money(getTicketTotal(activeId))}</strong>
            </div>
          )}

          {below && (
            <div className="cart-shipping">
              <label className="cart-field">
                <span>¿De qué barrio sos?</span>
                <button
                  ref={barrioBtnRef}
                  type="button"
                  className={"cart-input cart-barrio-btn" + (errors.barrio ? " cart-input--error" : "")}
                  onClick={() => setBarrioOpen(true)}
                >
                  <span>{shipping.choice === OTRO_BARRIO ? "Otro" : shipping.choice || "Elegí un barrio…"}</span>
                </button>
              </label>
              {shipping.choice === OTRO_BARRIO && (
                <label className="cart-field">
                  <span>¿Cuál?</span>
                  <input
                    ref={otroRef}
                    type="text"
                    className={"cart-input" + (errors.otro ? " cart-input--error" : "")}
                    placeholder="Tu barrio"
                    value={shipping.otro}
                    onChange={(e) => {
                      setShippingOtro(e.target.value);
                      setErrors((er) => ({ ...er, otro: false }));
                    }}
                  />
                </label>
              )}
            </div>
          )}

          {below && shipping.choice && (
            <div className="cart-total-row">
              <span>{shippingLabel}</span>
              <strong>{shippingAmount}</strong>
            </div>
          )}

          <div className="cart-grand-total-row">
            <span>
              Total a pagar <small className="cart-total-approx">(aprox.)</small>
            </span>
            <strong>{money(getGrandTotal())}</strong>
          </div>

          <p className="cart-disclaimer">
            ℹ️ Este total es <strong>aproximado</strong> — los precios y pesos pueden variar según el peso real de cada pieza.
          </p>

          <div className="cart-customer-fields">
            <label className={"cart-field" + (errors.name ? " cart-field--invalid" : "")}>
              <span>Nombre y apellido *</span>
              <input
                ref={nameRef}
                type="text"
                className={"cart-input" + (errors.name ? " cart-input--error" : "")}
                placeholder="Tu nombre"
                value={customer.name}
                onChange={(e) => {
                  setCustomer((c) => ({ ...c, name: e.target.value }));
                  setErrors((er) => ({ ...er, name: false }));
                }}
              />
              <span className="cart-field-error">Falta tu nombre</span>
            </label>
            <label className={"cart-field" + (errors.address ? " cart-field--invalid" : "")}>
              <span>Dirección de entrega *</span>
              <input
                ref={addressRef}
                type="text"
                className={"cart-input" + (errors.address ? " cart-input--error" : "")}
                placeholder="Calle, número, piso/depto"
                value={customer.address}
                onChange={(e) => {
                  setCustomer((c) => ({ ...c, address: e.target.value }));
                  setErrors((er) => ({ ...er, address: false }));
                }}
              />
              <span className="cart-field-error">Falta la dirección</span>
            </label>
            <label className={"cart-field cart-field--whatsapp" + (errors.telefono ? " cart-field--invalid" : "")}>
              <span>Tu WhatsApp (obligatorio) *</span>
              <input
                ref={telefonoRef}
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                className={"cart-input" + (errors.telefono ? " cart-input--error" : "")}
                placeholder="Ej: 11 5555-4444"
                value={customer.telefono}
                onChange={(e) => {
                  setCustomer((c) => ({ ...c, telefono: e.target.value }));
                  setErrors((er) => ({ ...er, telefono: false }));
                  setEnviado(false);
                }}
              />
              <span className="cart-field-error">
                {customer.telefono.trim() ? "Ese número no parece válido. Escribí código de área y número, ej: 11 5555-4444" : "Falta tu WhatsApp: sin él no podemos coordinar el envío"}
              </span>
            </label>
            <p className="cart-aviso-contacto">
              📲 <strong>Una persona de Rosita te va a escribir a este WhatsApp</strong> para confirmar el pedido y coordinar el envío. Sin tu número no podemos avisarte.
            </p>
            <label className="cart-field">
              <span>Timbre (si hace falta)</span>
              <input
                type="text"
                className="cart-input"
                placeholder="Ej: 3B, portero eléctrico..."
                value={customer.bell}
                onChange={(e) => setCustomer((c) => ({ ...c, bell: e.target.value }))}
              />
            </label>
          </div>

          {enviado && (
            <div className="cart-enviado" role="status">
              <strong>✅ Pedido listo. Último paso: en WhatsApp tocá “Enviar”</strong>
              <p>
                Una persona de Rosita te va a escribir al <strong>{customer.telefono.trim()}</strong> para coordinar el envío. Dejá el
                WhatsApp a mano.
              </p>
              <p>Si no se abrió WhatsApp, tocá de nuevo el botón verde. El pedido no llega hasta que lo envíes ahí.</p>
            </div>
          )}

          <a
            href={buildWhatsAppUrl(customer)}
            target="_blank"
            rel="noopener noreferrer"
            className="cart-btn-whatsapp"
            onClick={onWhatsAppClick}
          >
            <WhatsAppIcon />
            Enviar pedido por WhatsApp
          </a>
        </div>
      </div>

      <BarrioModal
        open={barrioOpen}
        onClose={() => setBarrioOpen(false)}
        onSelected={(value) => {
          setErrors((er) => ({ ...er, barrio: false }));
          if (value === OTRO_BARRIO) requestAnimationFrame(() => otroRef.current?.focus());
        }}
      />

      {split && <SplitModal sourceTicketId={split.sourceId} lineKey={split.lineKey} onClose={() => setSplit(null)} />}
    </>
  );
}
