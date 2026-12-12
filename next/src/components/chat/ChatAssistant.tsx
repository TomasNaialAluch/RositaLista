"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { addRecipe } from "@/lib/account/data";
import { planAsado, type AsadoState } from "@/lib/asadoChat";
import { updateData, useAccount, withAccount } from "@/lib/account/store";
import { advise, proposalTotal, suggestExtras, type Advice, type Memory } from "@/lib/advisor";
import { askAssistant, assistantEnabled, loadAssistant, turnText, type AskModel, type PastTurn } from "@/lib/assistantClient";
import type { AssistantTurn } from "@/lib/aiAssistant";
import { toSavedItem } from "@/lib/account/data";
import { getActiveTicketId, getConfig, getTicket, getTicketEntries, getTicketOrder, getTotalKg, useCart } from "@/lib/cartStore";
import { countToday, isClosed, MESSAGES, NO_USAGE, register, shouldNudge, usedToday } from "@/lib/chatBudget";
import { openCart } from "@/lib/cartUi";
import { applyOrderChanges, cartLines, describeLine, draftTotals, lineKey, mergeLines, removedLines, stillThere } from "@/lib/orderDraft";
import { describeChange, MODIFY, REMOVE_ANYWHERE, removeFromOrder, replaceInOrder, askIfRepeated } from "@/lib/orderEdit";
import { amountText, parseOrder, type Choice, type DraftLine, type Question } from "@/lib/orderParser";
import { DEFAULT_OPTION } from "@/lib/preparation";
import { money } from "@/lib/pricing";
import { normalize } from "@/lib/search";
import { applyTicketCommand, readTicketCommand } from "@/lib/ticketChat";
import type { Products } from "@/lib/types";
import { useDialog } from "@/lib/useDialog";

export type ChatStep = "closed" | "welcome" | "chat";

interface Message {
  id: number;
  from: "bot" | "user";
  text: string;
}
type PendingQuestion = Question & { id: number };

const CONFIRM = /^(si|sip|dale|ok|okey|confirmo|confirmar|confirmado|completo|perfecto|listo|de una|esta bien|esta completo)( si| dale| confirmo| esta completo| agregalo| agrega)?$/;
const DECLINE = /^(no|nop|no gracias|todavia no|no todavia|falta|no esta completo)( gracias)?$/;
const ACCEPT_ADD = /^(si )?(agregalo|agregala|agrega|sumalo|sumala)$/;
const REMOVE = /^(saca|sacame|sacar|quita|quitame|quitar|borra|borrame|borrar|elimina|eliminar)(lo|la|los|las|melo|mela|melos|melas)?\b/;
const COMPLAINT = /\b(agregaste (mal|cualquier cosa)|deshace|deshacelo)\b/;
const ACCEPT_CHANGE = /^(si )?(sacalo|sacalos|sacala|borralo|borralos|hacelo|cambialo)$/;
const lineList = (lines: DraftLine[]) => lines.map((l) => `• ${amountText(l)} de ${l.item.name}`).join("\n");
const GREETING =
  "Escribime tu pedido como se lo dirías al carnicero. Por ejemplo: “3 kilos de vacío y una provoleta”. También te digo cuánta carne llevar o te paso una receta.";
const STARTERS = ["¿Cuánta carne llevo?", "Quiero una receta"];

/** En pantallas anchas el pedido va en una columna al costado de la conversación. */
const WIDE = "(min-width: 900px)";
function useWide() {
  return useSyncExternalStore(
    (notify) => {
      const query = window.matchMedia(WIDE);
      query.addEventListener("change", notify);
      return () => query.removeEventListener("change", notify);
    },
    () => window.matchMedia(WIDE).matches,
    () => false
  );
}

/**
 * Popup de entrada + chat para armar el pedido escribiendo. Anota directo en el carrito y queda montado
 * aunque esté minimizado, así la conversación no se pierde. Al confirmar, abre el pedido (checkout).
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
  const wide = useWide();
  /** El último corte corregido: "perdón, 3" sin nombrarlo se refiere a este. */
  const lastChanged = useRef<DraftLine["item"] | undefined>(undefined);
  const [messages, setMessages] = useState<Message[]>([{ id: 0, from: "bot", text: GREETING }]);
  const cartVersion = useCart();
  // eslint-disable-next-line react-hooks/exhaustive-deps -- se vuelve a leer cuando cambia el carrito
  const draft = useMemo(cartLines, [cartVersion]);
  /** Cambia el pedido a partir de lo que hay en el carrito en este momento. */
  const updateOrder = (change: (lines: DraftLine[]) => DraftLine[]) => {
    const now = cartLines();
    applyOrderChanges(now, change(now));
  };
  const [questions, setQuestions] = useState<PendingQuestion[]>([]);
  const [input, setInput] = useState("");
  // Lo que el asistente está ofreciendo ahora: una propuesta, agregados sueltos o respuestas rápidas.
  const [offer, setOffer] = useState<(Omit<Advice, "text" | "memory"> & { isAsado?: boolean }) | null>({ replies: STARTERS });
  const [wantsMore, setWantsMore] = useState(false);
  const memory = useRef<Memory>({});
  const account = useAccount();
  const [thinking, setThinking] = useState(false);
  const past = useRef<PastTurn[]>([]);
  const usage = useRef(NO_USAGE);
  // Un cambio que saca cosas del carrito no se aplica hasta que el cliente dice que sí.
  const [change, setChange] = useState<{ before: DraftLine[]; after: DraftLine[] } | null>(null);
  const asado = useRef<AsadoState>({});
  /** Lo último que se sumó desde el chat, para poder sacarlo sin tocar el resto. */
  const lastAdded = useRef<{ ticket: string; lines: DraftLine[]; asado: boolean }>({ ticket: "", lines: [], asado: false });
  const remember = (user: string, assistant: string) => {
    past.current = [...past.current, { role: "user" as const, content: user }, { role: "assistant" as const, content: assistant }].slice(-6);
  };
  const nextId = useRef(1);
  const panelRef = useRef<HTMLDivElement>(null);
  const logRef = useRef<HTMLDivElement>(null);
  const open = step !== "closed";
  useDialog(panelRef, () => onStep("closed"), open);

  useEffect(() => {
    document.body.classList.toggle("chat-open", open);
    return () => document.body.classList.remove("chat-open");
  }, [open]);

  // Al contestar, se muestra la respuesta desde su comienzo y no el final de la conversación, donde está
  // el detalle del pedido. Mientras "escribe", se ve el final.
  useEffect(() => {
    const log = logRef.current;
    if (!log) return;
    if (thinking) {
      log.scrollTop = log.scrollHeight;
      return;
    }
    const bubbles = [...log.querySelectorAll<HTMLElement>(".chat-messages > .chat-bubble")];
    let first = bubbles.length - 1;
    while (first > 0 && bubbles[first].matches(".chat-bubble--bot") && bubbles[first - 1].matches(".chat-bubble--bot")) first--;
    let target: HTMLElement | null | undefined = bubbles[first];
    // Si la respuesta es solo una pregunta con botones, se va a ella.
    if (target?.matches(".chat-bubble--user") && questions.length) target = [...log.querySelectorAll<HTMLElement>(".chat-question")].pop();
    if (target) log.scrollTop += target.getBoundingClientRect().top - log.getBoundingClientRect().top - 12;
  }, [messages, questions, offer, step, thinking]);

  const msg = (from: Message["from"], text: string): Message => ({ id: nextId.current++, from, text });
  const say = (...added: Message[]) => setMessages((m) => [...m, ...added]);

  function confirm() {
    if (cartLines().length === 0) return;
    say(msg("bot", "¡Listo! Revisá tu pedido, completá tus datos y mandalo por WhatsApp."));
    setQuestions([]);
    setOffer({ replies: STARTERS });
    setWantsMore(false);
    memory.current = {};
    past.current = [];
    usage.current = NO_USAGE;
    asado.current = {};
    setChange(null);
    onStep("closed");
    openCart();
  }

  /** El pedido avanzó: la racha de consultas sin avanzar empieza de nuevo. */
  const progressed = () => {
    usage.current = { ...usage.current, stalled: 0 };
  };

  /** Agrega al borrador lo que el cliente aceptó. */
  function add(lines: DraftLine[]) {
    progressed();
    updateOrder((d) => mergeLines(d, lines));
    setWantsMore(false);
  }

  /** La propuesta del asado junto con todos sus acompañamientos, de un toque. */
  function acceptAll() {
    if (!offer?.proposal || !offer.extras) return;
    const sides = offer.extras.map((c) => c.line);
    acceptProposal("Sí, con todo");
    add(sides);
    setOffer(null);
  }

  function acceptProposal(said: string) {
    if (!offer?.proposal) return;
    const { extras, recipe, proposal, isAsado } = offer;
    const ticket = getActiveTicketId();
    // Un asado recalculado reemplaza al que se había sumado antes, no se acumula.
    const replaced = isAsado && lastAdded.current.asado && lastAdded.current.ticket === ticket
      ? stillThere(lastAdded.current.lines, cartLines())
      : [];
    applyOrderChanges(replaced, []);
    add(proposal);
    lastAdded.current = { ticket, lines: proposal, asado: !!isAsado };
    setOffer(extras?.length || recipe ? { extras, recipe } : null);
    say(msg("user", said), msg("bot", replaced.length ? "¡Anotado! Reemplacé el asado de antes." : "¡Anotado!"));
  }

  /** Muestra qué se sacaría y espera el sí. */
  function askChange(before: DraftLine[], after: DraftLine[]) {
    const out = removedLines(before, after);
    const added = removedLines(after, before);
    setChange({ before, after });
    setOffer(null);
    say(
      msg(
        "bot",
        [`¿Saco esto de tu pedido?\n${lineList(out)}`, ...(added.length ? [`Y sumo:\n${lineList(added)}`] : [])].join("\n")
      )
    );
  }

  function resolveChange(accept: boolean, said: string) {
    if (!change) return;
    say(msg("user", said), msg("bot", accept ? "Listo, ya lo cambié." : "Dale, lo dejo como estaba."));
    if (accept) {
      progressed();
      applyOrderChanges(change.before, change.after);
    }
    setChange(null);
  }

  function declineProposal(said: string) {
    // La receta se puede guardar aunque no lleve la carne ahora.
    setOffer({ replies: onlyOrders() ? undefined : STARTERS, recipe: offer?.recipe });
    say(msg("user", said), msg("bot", "Dale, no lo agrego. ¿Qué más preparamos?"));
  }

  function addExtra(choice: Choice) {
    add([choice.line]);
    const extras = offer?.extras?.filter((e) => e.label !== choice.label) ?? [];
    // Si todavía hay una propuesta esperando, se mantiene.
    setOffer(offer?.proposal ? { ...offer, extras } : extras.length ? { extras } : null);
    say(msg("user", choice.label), msg("bot", "¡Sumado!"));
  }

  function askMore(said: string) {
    setWantsMore(true);
    const closed = assistantEnabled() && isClosed(usage.current, usedToday());
    setOffer({
      extras: suggestExtras(products, draft, memory.current.people),
      replies: closed ? undefined : ["Es para un asado", "Es para una comida", "Quiero una receta"],
    });
    say(
      msg("user", said),
      msg("bot", "¿Qué más te preparo? Escribime otro corte, o tocá alguna de estas ideas.")
    );
  }

  /** Aplica lo que respondió la IA (ya validado contra el catálogo). */
  function applyTurn(text: string, turn: AssistantTurn) {
    if (turn.intent === "confirmar" && turn.draft.length > 0 && !turn.questions.length) return confirm();
    const removes = removedLines(draft, turn.draft).length > 0;
    const answerText = turnText(turn);
    // La IA tiene que acordarse de lo que propuso, no solo de la frase.
    remember(text, turn.proposal.length ? `${turn.reply}\nPropuse:\n${lineList(turn.proposal)}` : turn.reply);
    if (!removes) applyOrderChanges(draft, turn.draft); // `draft` es el pedido que se le mandó a la IA
    setQuestions(turn.questions.map((q) => ({ ...q, id: nextId.current++ })));
    const recipe = turn.recipe && {
      id: `ia-${normalize(turn.recipe.title).replace(/[^a-z0-9]+/g, "-")}`,
      title: turn.recipe.title,
      text: [
        ...(turn.recipe.extras ? [`Además: ${turn.recipe.extras}.`] : []),
        ...turn.recipe.steps.map((s, i) => `${i + 1}. ${s}`),
      ].join("\n"),
      items: turn.proposal.map((l) => toSavedItem({ ...l, category: l.catKey, product: l.item })),
    };
    const proposal = turn.proposal.length ? turn.proposal : undefined;
    setOffer(proposal || recipe ? { proposal, recipe: recipe ?? undefined } : null);
    setWantsMore(false);

    const summary = (lines: DraftLine[]) => lines.map((l) => `${lineKey(l)}:${l.qty}`).join();
    usage.current = register(usage.current, {
      progress: turn.questions.length > 0 || summary(turn.draft) !== summary(draft),
      offTopic: turn.intent === "fuera_de_tema",
    });
    const limit = isClosed(usage.current, usedToday())
      ? turn.draft.length ? MESSAGES.cierreConPedido : MESSAGES.cierre
      : shouldNudge(usage.current) ? MESSAGES.aviso : null;
    if (removes) {
      askChange(draft, turn.draft); // la respuesta de la IA puede decir que ya lo sacó: no se muestra
      if (limit) say(msg("bot", limit));
      return;
    }
    say(msg("bot", answerText), ...(limit ? [msg("bot", limit)] : []));
  }

  async function askAI(text: string) {
    say(msg("user", text));
    setThinking(true);
    // El tope del día cuenta cada consulta real (a veces son dos: elegir la rama y responder).
    const counted = loadAssistant().then((ask): AskModel => (request) => {
      countToday();
      return ask(request);
    });
    const turn = await askAssistant(counted, text, draft, past.current, products);
    setThinking(false);
    if (turn) applyTurn(text, turn);
    else sendWithRules(text, false);
  }

  /** Con la IA en su tope, el chat solo anota cortes y cantidades. */
  const onlyOrders = () => assistantEnabled() && isClosed(usage.current, usedToday());

  function send(raw: string) {
    const text = raw.trim();
    if (!text || thinking) return;
    setInput("");
    const user = msg("user", text);
    const plain = normalize(text).replace(/[^a-z0-9 ]/g, "").replace(/\s+/g, " ").trim();

    if (change) {
      if (CONFIRM.test(plain) || ACCEPT_CHANGE.test(plain)) return resolveChange(true, text);
      if (DECLINE.test(plain)) return resolveChange(false, text);
      setChange(null); // sigue con otra cosa: no se saca nada
    }

    if (offer?.proposal) {
      if (CONFIRM.test(plain) || ACCEPT_ADD.test(plain)) return acceptProposal(text);
      if (DECLINE.test(plain)) return declineProposal(text);
    }
    if (draft.length > 0 && questions.length === 0 && CONFIRM.test(plain)) {
      say(user);
      confirm();
      return;
    }
    if (draft.length > 0 && DECLINE.test(plain)) return askMore(text);

    // "Borralo", "me agregaste cualquier cosa": se refiere a lo último que sumó el chat, no a todo.
    const everything = REMOVE.test(plain) && /\btodo\b/.test(plain);
    const removeWords = REMOVE.test(plain) || COMPLAINT.test(plain);
    // "Quiero sacar el peceto", "che, quitame el vacío": el verbo puede estar en cualquier parte.
    const removeAnywhere = !removeWords && REMOVE_ANYWHERE.test(plain) && !MODIFY.test(plain);
    if (removeWords || removeAnywhere) {
      const removal = removeFromOrder(plain.replace(REMOVE, ""), products, draft);
      if (removal) {
        applyOrderChanges(draft, removal.next);
        const names = new Set(draft.map((l) => l.item.name).filter((n) => !removal.next.some((l) => l.item.name === n)));
        setQuestions((qs) => qs.filter((q) => !q.choices.some((c) => names.has(c.line.item.name))));
        say(user, msg("bot", removal.changed ? "Listo, lo saqué." : "No encontré ese corte en tu pedido."));
        return;
      }
    }
    if (removeWords) {
      const recent = lastAdded.current.ticket === getActiveTicketId() ? stillThere(lastAdded.current.lines, draft) : [];
      const out = everything ? draft : recent;
      say(user);
      if (!out.length) {
        say(msg("bot", "Decime qué corte saco. Si querés vaciar este pedido, escribí “borrá todo”."));
        return;
      }
      const rest = draft.flatMap((l) => {
        const qty = l.qty - (out.find((o) => lineKey(o) === lineKey(l))?.qty ?? 0);
        return qty > 0 ? { ...l, qty } : [];
      });
      askChange(draft, rest);
      return;
    }

    // "El vacío que sean 4", "cambiame el peceto a 2 kilos": la cantidad nueva reemplaza a la anotada.
    const asked = questions.length === 1 && questions[0].choices[0]?.replace ? questions[0].choices[0].line.item : undefined;
    const recent = lastChanged.current ?? lastAdded.current.lines.at(-1)?.item;
    const replacement = replaceInOrder(text, plain, products, draft, asked, recent);
    if (replacement) {
      progressed();
      applyOrderChanges(draft, replacement.next);
      lastChanged.current = replacement.changed.at(-1)?.item ?? lastChanged.current;
      // Las preguntas que quedaban sobre esos cortes ya no valen.
      const touched = new Set([...replacement.changed, ...replacement.questions.flatMap((q) => q.choices.map((c) => c.line))].map((l) => l.item));
      setQuestions((qs) => [
        ...qs.filter((q) => !q.choices.some((c) => touched.has(c.line.item))),
        ...replacement.questions.map((q) => ({ ...q, id: nextId.current++ })),
      ]);
      setOffer(null);
      setWantsMore(false);
      const done = replacement.changed.length ? [msg("bot", `Listo, lo cambié:\n${describeChange(replacement.changed)}`)] : [];
      say(user, ...done, ...(replacement.note ? [msg("bot", replacement.note)] : []));
      return;
    }

    // Repite un corte ya anotado sin decir si suma o corrige: se pregunta.
    const repeated = askIfRepeated(text, plain, products, draft);
    if (repeated) {
      const touched = new Set(repeated.map((q) => q.choices[0].line.item));
      setQuestions((qs) => [
        ...qs.filter((q) => !q.choices.some((c) => touched.has(c.line.item))),
        ...repeated.map((q) => ({ ...q, id: nextId.current++ })),
      ]);
      setOffer(null);
      say(user);
      return;
    }

    // Pedidos con nombre y cuentas del asado: los resuelve la página, sin gastar IA.
    const command = readTicketCommand(text);
    const notice = command ? applyTicketCommand(command) : null;
    const plan = planAsado(text, products, asado.current);
    if (command || plan) {
      progressed();
      asado.current = plan?.state ?? asado.current;
      let planText = plan?.text;
      // "Otro pedido para Marta con 2 kg de vacío": además de abrirlo, se anota.
      const extra = command && !plan ? parseOrder(text, products).lines : [];
      if (extra.length) updateOrder((d) => mergeLines(d, extra));
      const previous = lastAdded.current;
      if (plan?.proposal && previous.asado && previous.ticket === getActiveTicketId() && stillThere(previous.lines, cartLines()).length) {
        planText += "\nSi decís que sí, reemplaza el asado que sumé antes.";
      }
      if (plan) {
        const { proposal, extras, replies } = plan;
        setOffer({ proposal, extras, replies, isAsado: true });
        setWantsMore(!proposal);
      } else setOffer(null);
      const answers = [notice, extra.length ? `Anoté:\n${lineList(extra)}` : null, planText].flatMap((t) => (t ? t : []));
      remember(text, answers.join("\n"));
      say(user, ...answers.map((t) => msg("bot", t)));
      return;
    }
    asado.current = {}; // cambió de tema: lo próximo no recalcula el asado anterior

    if (assistantEnabled() && !onlyOrders()) void askAI(text);
    else sendWithRules(text, true);
  }

  /** Sin IA (o si no contesta): las reglas fijas. `echo` repite el mensaje del cliente en el chat. */
  function sendWithRules(text: string, echo: boolean) {
    const plain = normalize(text).replace(/[^a-z0-9 ]/g, "").replace(/\s+/g, " ").trim();
    const user = echo ? [msg("user", text)] : [];
    // Consultas al carnicero: cuánto llevar, recetas, ideas.
    const advice = onlyOrders() ? null : advise(text, products, memory.current, draft);
    if (advice) {
      const { text: answerText, memory: remembered, ...offered } = advice;
      memory.current = remembered;
      setOffer(offered);
      setWantsMore(!offered.proposal);
      say(...user, msg("bot", answerText));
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
    if (result.unknown.length && !onlyOrders()) {
      replies.push(`No entendí o no tenemos: ${result.unknown.map((u) => `“${u}”`).join(", ")}.`);
    }
    // Con la IA cerrada, lo que no es un pedido recibe siempre la misma respuesta.
    if (!result.lines.length && !result.questions.length && (onlyOrders() || !result.unknown.length)) {
      replies.push(
        onlyOrders()
          ? draft.length ? MESSAGES.cierreConPedido : MESSAGES.cierre
          : "Decime qué cortes querés y cuánto, preguntame cuánta carne llevar o pedime una receta."
      );
      if (onlyOrders()) {
        setOffer(null);
        setWantsMore(false);
      }
    }
    if (result.lines.length || result.questions.length) progressed();
    if (result.lines.length) {
      updateOrder((d) => mergeLines(d, result.lines));
      replies.push("¡Anotado!");
      setOffer(null);
      setWantsMore(false);
    }
    // Si vuelve a nombrar un corte con una pregunta pendiente, la respuesta nueva la reemplaza.
    const named = new Set(
      [...result.lines, ...result.questions.flatMap((q) => q.choices.map((c) => c.line))].map((l) => l.item.name)
    );
    setQuestions((qs) => [
      ...qs.filter((q) => !q.choices.some((c) => named.has(c.line.item.name))),
      ...result.questions.map((q) => ({ ...q, id: nextId.current++ })),
    ]);
    say(...user, ...replies.map((r) => msg("bot", r)));
  }

  function answer(question: PendingQuestion, choice: Choice) {
    progressed();
    updateOrder((d) => mergeLines(choice.replace ? d.filter((l) => l.item !== choice.line.item) : d, [choice.line]));
    setOffer(null);
    setWantsMore(false);
    setQuestions((qs) => qs.filter((q) => q.id !== question.id));
    // La pregunta queda en la conversación junto con la respuesta elegida.
    say(msg("bot", question.text), msg("user", choice.label));
  }

  const totals = draftTotals(draft);
  const minKg = getConfig().ventaMinimaKg;
  const totalKg = Math.round(getTotalKg() * 10) / 10;
  const tickets = getTicketOrder();
  const others = tickets
    .filter((id) => id !== getActiveTicketId())
    .map((id) => {
      const count = getTicketEntries(id).length;
      return `${getTicket(id).name} (${count} ${count === 1 ? "corte" : "cortes"})`;
    })
    .join(", ");

  const orderCard = draft.length > 0 && (
    <section className="chat-summary" aria-label="Tu pedido">
      <h3>{tickets.length > 1 ? getTicket(getActiveTicketId()).name : "Tu pedido"}</h3>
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
                disabled={thinking}
                aria-label={`Quitar ${line.item.name}`}
                onClick={() => updateOrder((ds) => ds.filter((l) => lineKey(l) !== lineKey(line)))}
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
        Ya está en tu carrito. El total puede variar según el peso real de cada pieza.
        {others && ` También tenés: ${others}.`}
        {totalKg < minKg
          ? ` Son ${totalKg} kg: con menos de ${minKg} kg el envío se calcula según tu barrio.`
          : " Envío gratis."}
      </p>
    </section>
  );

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
          <button type="button" className="chat-close" aria-label="Minimizar el chat" onClick={() => onStep("closed")}>
            &minus;
          </button>
        </header>

        {step === "welcome" ? (
          <div className="chat-welcome">
            <p className="chat-bubble chat-bubble--bot">¡Hola! 👋 ¿Querés hacer un pedido? Elegí cómo te queda más cómodo.</p>
            <div className="chat-options">
              <button type="button" className="chat-btn chat-btn--primary" onClick={() => onStep("chat")}>
                Pedir por chat
                <small>Escribís lo que querés y te armo el pedido</small>
              </button>
              <button type="button" className="chat-btn" onClick={() => onStep("closed")}>
                Elegir de la lista
                <small>Como siempre, tocando cada producto</small>
              </button>
            </div>
          </div>
        ) : (
          <div className="chat-body">
            <div className="chat-main">
              <div ref={logRef} className="chat-log">
                <div className="chat-messages" role="log" aria-live="polite">
                  {messages.map((m) => (
                    <p key={m.id} className={`chat-bubble chat-bubble--${m.from}`}>
                      {m.text}
                    </p>
                  ))}
                </div>

                {thinking && (
                  <p className="chat-bubble chat-bubble--bot chat-thinking" role="status">
                    Escribiendo<span aria-hidden="true">…</span>
                  </p>
                )}

                {offer && !thinking && (
                  <div className="chat-offer">
                    {offer.proposal && (
                      <div className="chat-choices">
                        {offer.isAsado && !!offer.extras?.length && (
                          <button type="button" className="chat-choice chat-choice--primary" onClick={acceptAll}>
                            Sí, con todo · {money(proposalTotal([...offer.proposal, ...offer.extras.map((c) => c.line)]))}
                          </button>
                        )}
                        <button
                          type="button"
                          className={"chat-choice" + (offer.isAsado && offer.extras?.length ? "" : " chat-choice--primary")}
                          onClick={() => acceptProposal("Sí, agregalo")}
                        >
                          {offer.isAsado && offer.extras?.length ? "Solo la carne" : "Sí, agregar"}
                        </button>
                        <button type="button" className="chat-choice" onClick={() => declineProposal("No, gracias")}>
                          No, gracias
                        </button>
                      </div>
                    )}
                    {offer.recipe && account.status !== "off" && (
                      <div className="chat-choices">
                        {account.data.recipes.some((r) => r.id === offer.recipe!.id) ? (
                          <p className="chat-saved">🔖 Receta guardada en tu cuenta</p>
                        ) : (
                          <button
                            type="button"
                            className="chat-choice chat-choice--soft"
                            onClick={() => {
                              const recipe = offer.recipe!;
                              withAccount("Ingresá o creá una cuenta para guardar la receta.", () =>
                                updateData((d) => addRecipe(d, recipe))
                              );
                            }}
                          >
                            🔖 Guardar receta
                          </button>
                        )}
                      </div>
                    )}
                    {!!offer.extras?.length && (
                      <div className="chat-choices">
                        {offer.extras.map((c) => (
                          <button key={c.label} type="button" className="chat-choice" onClick={() => addExtra(c)}>
                            {c.label}
                          </button>
                        ))}
                      </div>
                    )}
                    {offer.replies && (
                      <div className="chat-choices">
                        {offer.replies.map((r) => (
                          <button key={r} type="button" className="chat-choice chat-choice--soft" onClick={() => send(r)}>
                            {r}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {change && !thinking && (
                  <div className="chat-offer">
                    <div className="chat-choices">
                      <button type="button" className="chat-choice chat-choice--primary" onClick={() => resolveChange(true, "Sí, sacalo")}>
                        Sí, sacar
                      </button>
                      <button type="button" className="chat-choice" onClick={() => resolveChange(false, "No, dejalo")}>
                        No, dejalo
                      </button>
                    </div>
                  </div>
                )}

                  {!thinking && questions.map((q) => (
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

              {!wide && orderCard}

                {!thinking && draft.length > 0 && questions.length === 0 && !offer?.proposal && !change && !wantsMore && (
                  <div className="chat-question">
                    <p className="chat-bubble chat-bubble--bot">¿Tu pedido está completo?</p>
                    <button type="button" className="chat-btn chat-btn--primary chat-confirm" onClick={confirm}>
                      Sí, confirmar pedido
                    </button>
                    <button type="button" className="chat-btn chat-more" onClick={() => askMore("No, quiero algo más")}>
                      No, quiero algo más
                    </button>
                  </div>
                )}
              </div>

              {assistantEnabled() && (
                <p className="chat-privacy">Escribí solo tu pedido: no pongas datos personales.<span className="chat-privacy-extra"> Los completás al final.</span></p>
              )}
              <form
                className="chat-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  send(input);
                }}
              >
                {/* Varias líneas para poder pegar una receta; Enter envía. */}
                <textarea
                  rows={1}
                  maxLength={1500}
                  className="chat-input"
                  placeholder="Escribí tu pedido…"
                  aria-label="Escribí tu pedido"
                  enterKeyHint="send"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      send(input);
                    }
                  }}
                />
                <button type="submit" className="chat-send" disabled={!input.trim() || thinking}>
                  Enviar
                </button>
              </form>
              <button type="button" className="chat-to-list" onClick={() => onStep("closed")}>
                Prefiero elegir de la lista
              </button>
            </div>
            {wide && (
              <aside className="chat-side">
                {orderCard || (
                  <p className="chat-side-empty">
                    <strong>Tu pedido</strong>
                    Acá vas a ver los cortes que sumes, con el total aproximado.
                  </p>
                )}
              </aside>
            )}
          </div>
        )}
        {step === "welcome" && (
          <footer className="chat-welcome-foot">Envío gratis desde {getConfig().ventaMinimaKg} kg</footer>
        )}
      </div>
    </div>
  );
}
