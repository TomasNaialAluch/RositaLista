export function Intro({ onOpenChat }: { onOpenChat: () => void }) {
  return (
    <section className="intro">
      <h1>Lista de Precios</h1>
      <p>
        Elegí tus cortes, sumá cantidades y mirá el total al instante. Cuando estés listo, enviá tu pedido por
        WhatsApp con un solo toque.
      </p>
      <button type="button" className="intro-chat-btn" onClick={onOpenChat}>
        💬 Pedir por chat
      </button>
    </section>
  );
}
