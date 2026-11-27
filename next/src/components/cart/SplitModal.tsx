"use client";

import { useRef, useState } from "react";
import { applySplit, getTicket, getTicketOrder, kgOf, lineName, useCart } from "@/lib/cartStore";
import { useDialog } from "@/lib/useDialog";

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const num = (s: string) => parseFloat(s) || 0;

interface Props {
  sourceTicketId: string;
  lineKey: string;
  onClose: () => void;
}

/** "Dividir en varios pedidos": reparte en kilos una línea entre los tickets existentes y/o uno nuevo. */
export function SplitModal({ sourceTicketId, lineKey, onClose }: Props) {
  useCart();
  const entry = getTicket(sourceTicketId)?.lines[lineKey];
  const order = getTicketOrder();
  const totalKg = entry ? round2(kgOf(entry)) : 0;

  // Todo el kilaje arranca en el ticket de origen.
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(order.map((id) => [id, id === sourceTicketId ? String(totalKg) : "0"]))
  );
  const [showNew, setShowNew] = useState(false);
  const [newName, setNewName] = useState("");
  const [newKg, setNewKg] = useState("0");
  const panelRef = useRef<HTMLDivElement>(null);
  useDialog(panelRef, onClose);

  if (!entry) return null;

  const sum = round2(Object.values(values).reduce((s, v) => s + num(v), 0) + (showNew ? num(newKg) : 0));
  const ok = Math.abs(sum - totalKg) < 0.01;

  function confirm() {
    const allocations = order.map((id) => ({ targetId: id, kg: num(values[id]) }));
    const extra = showNew ? num(newKg) : 0;
    applySplit(sourceTicketId, lineKey, allocations, extra > 0 ? { name: newName.trim(), kg: extra } : null);
    onClose();
  }

  return (
    <div
      className="cart-split-overlay"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div ref={panelRef} tabIndex={-1} className="cart-split-modal" role="dialog" aria-modal="true">
        <p className="cart-split-title">Dividir &quot;{lineName(entry)}&quot;</p>
        <p className="cart-split-total">Total a repartir: {totalKg} kg</p>
        <div className="cart-split-rows">
          {order.map((id) => (
            <div key={id} className="cart-split-row">
              <span className="cart-split-row-name">{getTicket(id).name}</span>
              <input
                type="number"
                className="cart-split-input"
                min="0"
                step="0.1"
                value={values[id] ?? "0"}
                onChange={(e) => setValues((v) => ({ ...v, [id]: e.target.value }))}
              />
            </div>
          ))}
        </div>
        {!showNew ? (
          <button type="button" className="cart-split-add-new" onClick={() => setShowNew(true)}>
            + Repartir a un pedido nuevo
          </button>
        ) : (
          <div className="cart-split-new-row">
            <input
              type="text"
              className="cart-split-new-name"
              placeholder="Nombre del pedido nuevo"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
            />
            <input
              type="number"
              className="cart-split-input cart-split-new-kg"
              min="0"
              step="0.1"
              value={newKg}
              onChange={(e) => setNewKg(e.target.value)}
            />
          </div>
        )}
        <p className={"cart-split-progress" + (ok ? "" : " cart-split-progress--error")}>
          Repartido: {sum} / {totalKg} kg
        </p>
        <div className="cart-split-actions">
          <button type="button" className="cart-split-cancel" onClick={onClose}>
            Cancelar
          </button>
          <button type="button" className="cart-split-confirm" disabled={!ok} onClick={confirm}>
            Confirmar
          </button>
        </div>
      </div>
    </div>
  );
}
