"use client";

import type { Config } from "@/lib/types";

/** Datos de la tienda: WhatsApp, mínimo de venta y costo de envío por barrio. */
export function ConfigEditor({ config, onChange }: { config: Config; onChange: (c: Config) => void }) {
  return (
    <div className="admin-config">
      <section className="admin-category">
        <h2>Pedidos</h2>
        <label>
          WhatsApp que recibe los pedidos (con código de país, solo números)
          <input inputMode="numeric" value={config.whatsappNumber} onChange={(e) => onChange({ ...config, whatsappNumber: e.target.value.trim() })} />
        </label>
        <label>
          Compra mínima (kg)
          <input type="number" inputMode="decimal" value={config.ventaMinimaKg} onChange={(e) => onChange({ ...config, ventaMinimaKg: Number(e.target.value) })} />
        </label>
      </section>

      <section className="admin-category">
        <h2>Envío por barrio</h2>
        {config.barrios.map((b, i) => (
          <div key={i} className="admin-row admin-barrio">
            <label>
              Barrio
              <input
                value={b.nombre}
                onChange={(e) => onChange({ ...config, barrios: config.barrios.map((x, j) => (j === i ? { ...x, nombre: e.target.value } : x)) })}
              />
            </label>
            <label>
              Costo ($)
              <input
                type="number"
                inputMode="numeric"
                value={b.costoEnvio}
                onChange={(e) => onChange({ ...config, barrios: config.barrios.map((x, j) => (j === i ? { ...x, costoEnvio: Number(e.target.value) } : x)) })}
              />
            </label>
            <button className="admin-danger" aria-label={`Quitar ${b.nombre}`} onClick={() => onChange({ ...config, barrios: config.barrios.filter((_, j) => j !== i) })}>✕</button>
          </div>
        ))}
        <button className="admin-add" onClick={() => onChange({ ...config, barrios: [...config.barrios, { nombre: "", costoEnvio: 0 }] })}>
          + Agregar barrio
        </button>
      </section>
    </div>
  );
}
