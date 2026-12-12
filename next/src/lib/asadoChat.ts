// El asado en el chat. Las cuentas las hace la página (no la IA): cada persona cuenta una sola vez, se
// reparte entre vaca, cerdo y pollo, y los pedidos de cambio ("sin hueso", "somos 8") recalculan el mismo
// asado. Las bases están en data/asesor.json.
import asesor from "@/data/asesor.json";
import { asadoPortion, proposalTotal, readPeople, sellable, suggestExtras, type Advice } from "./advisor";
import type { DraftLine } from "./orderParser";
import { money } from "./pricing";
import { amountText } from "./saleRules";
import { normalize } from "./search";
import type { Products } from "./types";

const { porciones } = asesor;
type Animal = "vaca" | "cerdo" | "pollo";
const ANIMALS: Record<Animal, RegExp> = {
  vaca: /\b(?:vaca|vacuno|ternera|res)\b/,
  cerdo: /\b(?:cer[ds]o|chancho)\b/,
  pollo: /\bpollo\b/,
};
const CATEGORY: Record<string, Animal> = { vacuno: "vaca", cerdo: "cerdo", pollo: "pollo" };

/** Lo que se recuerda del asado que se está armando. */
export interface AsadoState {
  people?: number;
  animals?: Animal[];
  /** Cortes que nombró el cliente, por animal. */
  cuts?: Partial<Record<Animal, string>>;
  boneless?: boolean;
  waiting?: boolean;
}

export type AsadoReply = Omit<Advice, "memory"> & { state: AsadoState };

/** El asado como comida: "un asado", "armar el asado". "2 kg de asado" o "quiero asado" es el corte. */
const MEAL = /\basado\b(?! del medio)|\bparrillada\b/;
const PLANNING = /\b(?:un asado|parrillada|somos|personas|comensales|para \d+)\b|\b(?:ayud|arm|calcul|recomend|qued|cuant|organiz)\w*|\bhac(?:er|emos)\b/;
const FOLLOW_UP = /\b(?:vaca|vacuno|ternera|res|cer[ds]o|chancho|pollo|mitad|hueso|somos|personas|asado)\b|\bmucha carne\b|\bmenos carne\b|\bdemasiad\w*|\bse me van\b|\bqued\w*/;
const QUANTITY = /\b\d+(?: \d+)? ?(?:kg|kilos?|gramos|grs?)\b|\bmedio kilo\b/;

/** Cortes de parrilla que el cliente nombró ("bondiola", "pechito", "vacío"). */
function namedCuts(plain: string, products: Products) {
  const found: { animal: Animal; name: string; at: number }[] = [];
  for (const [catKey, category] of Object.entries(products)) {
    const animal = CATEGORY[catKey];
    if (!animal) continue;
    for (const item of category.items) {
      const full = normalize(item.name).replace(/[^a-z0-9]+/g, " ").trim();
      const short = full.replace(/ de (?:cerdo|pollo|cuadril)$/, "");
      const at = Math.max(...[full, short].map((alias) => plain.search(new RegExp(`\\b${alias}\\b`))));
      if (at >= 0) found.push({ animal, name: item.name, at });
    }
  }
  return found.sort((a, b) => a.at - b.at);
}

/** Devuelve null si el mensaje no es sobre armar un asado (lo resuelven las otras partes del chat). */
export function planAsado(text: string, products: Products, state: AsadoState): AsadoReply | null {
  const plain = normalize(text).replace(/[^a-z0-9]+/g, " ").trim();
  if (/\breceta|\bagreg\w*|\bsac\w*|\bquit\w*|\bborr\w*/.test(plain) && !/\bayud|\barm/.test(plain)) return null;
  if (QUANTITY.test(plain)) return null;

  const active = state.people !== undefined || !!state.waiting;
  const bare = state.waiting ? Number(plain.match(/^(?:somos )?(\d{1,3})$/)?.[1]) || undefined : undefined;
  const said = readPeople(plain) ?? bare;
  const cuts = namedCuts(plain, products);
  const meal = MEAL.test(plain) && !/\bde asado\b/.test(plain) && PLANNING.test(plain);
  const followUp =
    active && (said !== undefined || FOLLOW_UP.test(plain) || (cuts.length > 0 && /\b(?:mejor|prefiero|cambi\w*|en vez)\b/.test(plain)));
  if (!meal && !followUp) return null;

  // Un asado nuevo ("un asado para…") no hereda los gustos del anterior.
  const base: AsadoState = meal && said !== undefined ? {} : state;
  const mentioned = (Object.keys(ANIMALS) as Animal[]).filter((a) => ANIMALS[a].test(plain));
  const next: AsadoState = {
    people: said ?? state.people,
    animals: mentioned.length ? mentioned : base.animals,
    cuts: { ...base.cuts, ...Object.fromEntries(cuts.map((c) => [c.animal, c.name])) },
    boneless: /\bsin hueso\b/.test(plain) ? true : /\bcon hueso\b/.test(plain) ? false : base.boneless,
  };
  for (const c of cuts) {
    if (next.animals && !next.animals.includes(c.animal)) next.animals = [...next.animals, c.animal];
  }
  if (!next.animals && cuts.length) next.animals = [...new Set(cuts.map((c) => c.animal))];

  if (!next.people) {
    return { state: { ...next, waiting: true }, text: "¡Dale! ¿Cuántos van a ser?", replies: ["Somos 4", "Somos 6", "Somos 10"] };
  }
  return asadoFor(products, next, next.people, /\bmucha carne\b|\bmenos carne\b|\bdemasiad|\bse me van\b/.test(plain));
}

function asadoFor(products: Products, state: AsadoState, count: number, tooMuch: boolean): AsadoReply {
  const animals: Animal[] = state.animals?.length ? state.animals : ["vaca"];
  const style = state.boneless ? "sinHueso" : "conHueso";
  const names = animals.map((a) => state.cuts?.[a] ?? porciones.asadoPorAnimal[a][style]);
  // Con mucha gente y un solo animal, van dos cortes de vaca.
  if (animals.length === 1 && animals[0] === "vaca" && !state.cuts?.vaca && !state.boneless && count >= porciones.asadoRepartirDesdePersonas) {
    names.push(porciones.asadoCortes[1]);
  }
  const share = (i: number) => Math.floor(count / names.length) + (i < count % names.length ? 1 : 0);
  const rows = names.flatMap((name, i) => {
    const item = Object.values(products).flatMap((c) => c.items).find((x) => x.name === name);
    const sale = share(i) > 0 ? sellable(products, name, share(i) * asadoPortion(item?.cut)) : null;
    return sale ? [{ ...sale, name, diners: share(i) }] : [];
  });
  const lines: DraftLine[] = rows.map((r) => r.line);
  const kg = Math.round(rows.reduce((s, r) => s + r.kg, 0) * 10) / 10;
  const people = (n: number) => `${n} ${n === 1 ? "persona" : "personas"}`;
  const withBone = !state.boneless && rows.some((r) => asadoPortion(Object.values(products).flatMap((c) => c.items).find((x) => x.name === r.name)?.cut) === 1);
  return {
    state,
    text: [
      `Para el asado de ${people(count)}:`,
      ...rows.map((r) => `• ${amountText(r.line)} de ${r.name}${rows.length > 1 ? ` (para ${r.diners})` : ""}`),
      ...rows.flatMap((r) => (r.minimum ? `${r.name}: ${r.minimum}, por eso va un poco más.` : [])),
      `Calculo ${porciones.asado.gramosCortesConHueso / 1000} kg por persona con hueso y ${porciones.asado.gramosCortesMagros} g sin hueso. En total son unos ${kg} kg de carne.`,
      ...(tooMuch && withBone ? ["Si te parece mucho, con cortes sin hueso se lleva menos peso."] : []),
      `${money(proposalTotal(lines))} aprox., unos ${money(Math.round(proposalTotal(lines) / count / 100) * 100)} de carne por persona. ¿Te lo agrego?`,
    ].join("\n"),
    proposal: lines,
    extras: suggestExtras(products, lines, count),
    replies: [...(withBone ? ["Mejor sin hueso"] : []), ...(animals.length === 1 ? ["Mitad vaca y mitad cerdo"] : [])],
  };
}
