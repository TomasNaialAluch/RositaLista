"use client";

import { useState } from "react";
import type { Config } from "@/lib/types";

/** Modal "¿Quiénes somos?". Todavía sin Orbe: se conecta en el paso de nav/orbe/modales. */
function AboutModal({ about, onClose }: { about: Config["quienesSomos"]; onClose: () => void }) {
  return (
    <div
      className="footer-about-overlay"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="footer-about-modal" role="dialog" aria-modal="true" aria-label={about.titulo}>
        <button type="button" className="footer-about-close" aria-label="Cerrar" onClick={onClose}>
          &times;
        </button>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/abuela-rosita-nueva.png" alt="Nuestra abuela Rosita" className="footer-about-photo" />
        <p className="footer-about-title">{about.titulo}</p>
        <div className="footer-about-text">
          {(about.parrafos || []).map((p, i) => (
            <p key={i}>{p}</p>
          ))}
          {about.frigorifico && (
            <>
              <p className="footer-about-sub">{about.frigorifico.titulo}</p>
              <p>{about.frigorifico.texto}</p>
              <p className="footer-about-address">📍 {about.frigorifico.direccion}</p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export function Footer({ whatsappNumber, about }: { whatsappNumber: string; about?: Config["quienesSomos"] }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <footer className="site-footer">
        <p>
          Rosita Carnicería Premium · Pedidos por WhatsApp{" "}
          <a href={`https://wa.me/${whatsappNumber}`} target="_blank" rel="noopener noreferrer">
            +{whatsappNumber}
          </a>
        </p>
        <button type="button" className="site-footer-about" onClick={() => about && setOpen(true)}>
          ¿Quiénes somos?
        </button>
      </footer>
      {open && about && <AboutModal about={about} onClose={() => setOpen(false)} />}
    </>
  );
}
