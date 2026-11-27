"use client";

/**
 * Botón flotante del chat: la rosa del logo con tallo y dos hojas, que se mecen como con viento.
 * Cada tanto llega una ráfaga. El movimiento está en styles/components/chat/fab.css.
 */
export function ChatFab({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" className="rosa-fab" aria-label="Pedir por chat" aria-haspopup="dialog" onClick={onClick}>
      <svg viewBox="0 0 100 140" aria-hidden="true" focusable="false">
        {/* De afuera hacia adentro: la ráfaga, la brisa y cada parte con su propio movimiento. */}
        <g className="fab-rafaga">
          <g className="fab-brisa">
            <path className="fab-tallo" d="M50 136C47 116 55 98 50 62" />
            <g className="fab-hoja-rafaga fab-hoja-rafaga--izq">
              <g className="fab-hoja fab-hoja--izq">
                <path className="fab-limbo" d="M50 108C38 112 18 108 10 90c18-6 36 0 40 18z" />
                <path className="fab-nervio" d="M49 107C38 102 27 97 17 93" />
              </g>
            </g>
            <g className="fab-hoja-rafaga fab-hoja-rafaga--der">
              <g className="fab-hoja fab-hoja--der">
                <path className="fab-limbo" d="M51 94c4-18 20-28 40-24-4 20-22 30-40 24z" />
                <path className="fab-nervio" d="M52 93C62 86 72 80 84 74" />
              </g>
            </g>
            <g className="fab-flor">
              <circle className="fab-halo" cx="50" cy="38" r="36" />
              <image href="/rosa.svg" x="18" y="8" width="64" height="60" />
            </g>
          </g>
        </g>
      </svg>
    </button>
  );
}
