"use client";

import { useEffect, useRef, useState } from "react";
import { getAllEntries, getConfig } from "@/lib/cartStore";
import { openCart } from "@/lib/cartUi";
import { addDraftToCart, describeLine, draftTotals, lineKey, mergeLines } from "@/lib/orderDraft";
import { parseOrder, type Choice, type DraftLine, type Question } from "@/lib/orderParser";
import { DEFAULT_OPTION } from "@/lib/preparation";
import { money } from "@/lib/pricing";
import { normalize } from "@/lib/search";
import type { Products } from "@/lib/types";
import { useDialog } from "@/lib/useDialog";

export type ChatStep = "closed" | "welcome" | "chat";

interface Message {
  id: number;
  from: "bot" | "user";
  text: string;
}
type PendingQuestion = Question & { id: number };

const CONFIRM = /^(si|sip|dale|ok|okey|confirmo|confirmar|confirmado|perfecto|listo|de una|esta bien)( si| dale| confirmo)?$/;
const REMOVE = /^(saca|sacame|sacar|quita|quitame|quitar|borra|borrame|borrar|elimina|eliminar)\b/;
const GREETING =
  "Escribime tu pedido como se lo dirías al carnicero. Por ejemplo: “3 kilos de vacío, 2 pecetos para milanesa y una provoleta”.";

/**
 * Popup de entrada + chat para armar el pedido escribiendo. Queda montado aunque esté cerrado, así
 * la conversación no se pierde. Al confirmar, carga el carrito y abre el pedido (checkout).
 */
export function ChatAssistant({
  products,
  step,
  onStep,
}: {
  products: Products;
  step: ChatStep;
  onStep: (step: ChatStep) => void;
}) {
  const [messages, setMessages] = useState<Message[]>([{ id: 0, from: "bot", text: GREETING }]);
  const [draft, setDraft] = useState<DraftLine[]>([]);
  const [questions, setQuestions] = useState<PendingQuestion[]>([]);
  const [input, setInput] = useState("");
  const nextId = useRef(1);
  const panelRef = useRef<HTMLDivElement>(null);
  const logRef = useRef<HTMLDivElement>(null);
  const open = step !== "closed";
  useDialog(panelRef, () => onStep("closed"), open);

  useEffect(() => {
    document.body.classList.toggle("chat-open", open);
    return () => document.body.classList.remove("chat-open");
  }, [open]);

  // Siempre a la vista lo último que pasó.
  useEffect(() => {
    const log = logRef.current;
    if (log) log.scrollTop = log.scrollHeight;
  }, [messages, draft, questions, step]);

  const msg = (from: Message["from"], text: string): Message => ({ id: nextId.current++, from, text });
  const say = (...added: Message[]) => setMessages((m) => [...m, ...added]);

  function confirm() {
    if (draft.length === 0) return;
    addDraftToCart(draft);
    say(msg("bot", "¡Listo! Cargué tu pedido. Completá tus datos y mandalo por WhatsApp."));
    setDraft([]);
    setQuestions([]);
    onStep("closed");
    openCart();
  }

  function send(raw: string) {
    const text = raw.trim();
    if (!text) return;
    setInput("");
    const user = msg("user", text);
    const plain = normalize(text).replace(/[^a-z0-9 ]/g, "").replace(/\s+/g, " ").trim();

    if (draft.length > 0 && questions.length === 0 && CONFIRM.test(plain)) {
      say(user);
      confirm();
      return;
    }

    if (REMOVE.test(plain)) {
      const target = parseOrder(plain.replace(REMOVE, ""), products);
      const names = new Set(
        [...target.lines, ...target.questions.flatMap((q) => q.choices.map((c) => c.line))].map((l) => l.item.name)
      );
      const kept = draft.filter((l) => !names.has(l.item.name));
      setDraft(kept);
      setQuestions((qs) => qs.filter((q) => !q.choices.some((c) => names.has(c.line.item.name))));
      say(user, msg("bot", kept.length < draft.length ? "Listo, lo saqué." : "No encontré ese corte en tu pedido."));
      return;
    }

    let result = parseOrder(text, products, draft);
    // "3 kilos" o "la pieza" sueltos contestan la única pregunta pendiente sobre un corte.
    if (!result.lines.length && !result.questions.length && questions.length === 1) {
      const options = questions[0].choices.map((c) => c.line);
      const sameProduct = options.every((l) => l.item === options[0].item);
      if (sameProduct && /\d|\b(kilos?|kg|pieza|entero|entera|un|una|dos|tres|cuatro|cinco|seis)\b/.test(plain)) {
        const prep = options[0].preparacion === DEFAULT_OPTION ? "" : ` ${options[0].preparacion}`;
        const retry = parseOrder(`${text} de ${options[0].item.name}${prep}`, products, draft);
        if (retry.lines.length || retry.questions.length) result = retry;
      }
    }
    const replies: string[] = [...result.notes];
    if (result.unknown.length) {
      replies.push(`No entendí o no tenemos: ${result.unknown.map((u) => `“${u}”`).join(", ")}.`);
    }
    if (!result.lines.length && !result.questions.length && !result.unknown.length) {
      replies.push("Decime qué cortes querés y cuánto. Por ejemplo: “2 kg de nalga para milanesa”.");
    }
    if (result.lines.length) {
      setDraft((d) => mergeLines(d, result.lines));
      replies.push("Anotado. Revisá tu pedido y confirmalo, o seguí agregando.");
    }
    // Si vuelve a nombrar un corte con una pregunta pendiente, la respuesta nueva la reemplaza.
    const named = new Set(
      [...result.lines, ...result.questions.flatMap((q) => q.choices.map((c) => c.line))].map((l) => l.item.name)
    );
    setQuestions((qs) => [
      ...qs.filter((q) => !q.choices.some((c) => named.has(c.line.item.name))),
      ...result.questions.map((q) => ({ ...q, id: nextId.current++ })),
    ]);
    say(user, ...replies.map((r) => msg("bot", r)));
  }

  function answer(question: PendingQuestion, choice: Choice) {
    setDraft((d) => mergeLines(choice.replace ? d.filter((l) => l.item !== choice.line.item) : d, [choice.line]));
    setQuestions((qs) => qs.filter((q) => q.id !== question.id));
    // La pregunta queda en la conversación junto con la respuesta elegida.
    say(msg("bot", question.text), msg("user", choice.label));
  }

  const totals = draftTotals(draft);
  const minKg = getConfig().ventaMinimaKg;
  const inCart = getAllEntries().length > 0;

  return (
    <div
      className={"chat-overlay" + (open ? "" : " chat-overlay--hidden")}
      onClick={(e) => {
        if (e.target === e.currentTarget) onStep("closed");
      }}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        className={"chat-panel" + (step === "chat" ? " chat-panel--full" : "")}
        role="dialog"
        aria-modal="true"
        aria-label="Asistente de Rosita"
      >
        <header className="chat-header">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.png" alt="" className="chat-logo" />
          <p className="chat-title">Asistente de Rosita</p>
          <button type="button" className="chat-close" aria-label="Cerrar" onClick={() => onStep("closed")}>
            &times;
          </button>
        </header>

        {step === "welcome" ? (
          <div className="chat-welcome">
            <p className="chat-bubble chat-bubble--bot">¡Hola! 👋 ¿Querés hacer un pedido? Elegí cómo te queda más cómodo.</p>
            <button type="button" className="chat-btn chat-btn--primary" onClick={() => onStep("chat")}>
              Pedir por chat
              <small>Escribís lo que querés y te armo el pedido</small>
            </button>
            <button type="button" className="chat-btn" onClick={() => onStep("closed")}>
              Elegir de la lista
              <small>Como siempre, tocando cada producto</small>
            </button>
          </div>
        ) : (
          <>
            <div ref={logRef} className="chat-log">
              <div className="chat-messages" role="log" aria-live="polite">
                {messages.map((m) => (
                  <p key={m.id} className={`chat-bubble chat-bubble--${m.from}`}>
                    {m.text}
                  </p>
                ))}
              </div>

              {draft.length > 0 && (
                <section className="chat-summary" aria-label="Tu pedido">
                  <h3>Tu pedido</h3>
                  <ul>
                    {draft.map((line) => {
                      const d = describeLine(line);
                      return (
                        <li key={lineKey(line)}>
                          <div>
                            <p className="chat-line-title">{d.title}</p>
                            <p className="chat-line-detail">{d.detail}</p>
                          </div>
                          <strong>{money(d.price)}</strong>
                          <button
                            type="button"
                            className="chat-remove"
                            aria-label={`Quitar ${line.item.name}`}
                            onClick={() => setDraft((ds) => ds.filter((l) => lineKey(l) !== lineKey(line)))}
                          >
                            &times;
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                  <p className="chat-total">
                    <span>Total aproximado</span>
                    <strong>{money(totals.total)}</strong>
                  </p>
                  <p className="chat-hint">
                    El total puede variar según el peso real de cada pieza.
                    {inCart
                      ? " Se suma a lo que ya tenés en el carrito."
                      : totals.kg < minKg
                        ? ` Son ${totals.kg} kg: con menos de ${minKg} kg el envío se calcula según tu barrio.`
                        : " Envío gratis."}
                  </p>
                </section>
              )}

              {questions.map((q) => (
                <div key={q.id} className="chat-question">
                  <p className="chat-bubble chat-bubble--bot">{q.text}</p>
                  <div className="chat-choices">
                    {q.choices.map((c) => (
                      <button key={c.label} type="button" className="chat-choice" onClick={() => answer(q, c)}>
                        {c.label}
                      </button>
                    ))}
                  </div>
                </div>
              ))}

              {draft.length > 0 && questions.length === 0 && (
                <button type="button" className="chat-btn chat-btn--primary chat-confirm" onClick={confirm}>
                  Confirmar pedido
                </button>
              )}
            </div>

            <form
              className="chat-form"
              onSubmit={(e) => {
                e.preventDefault();
                send(input);
              }}
            >
              <input
                type="text"
                className="chat-input"
                placeholder="Escribí tu pedido…"
                aria-label="Escribí tu pedido"
                enterKeyHint="send"
                value={input}
                onChange={(e) => setInput(e.target.value)}
              />
              <button type="submit" className="chat-send" disabled={!input.trim()}>
                Enviar
              </button>
            </form>
            <button type="button" className="chat-to-list" onClick={() => onStep("closed")}>
              Prefiero elegir de la lista
            </button>
          </>
        )}
      </div>
    </div>
  );
}
