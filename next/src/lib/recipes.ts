// Las recetas de la casa (data/recetario.json): un árbol corte → recetas.
import recetario from "@/data/recetario.json";
import { normalize } from "./search";

export interface Recipe {
  id: string;
  nombre: string;
  /** El corte del árbol del que cuelga. */
  producto: string;
  claves: string[];
  preparacion?: string;
  kgPorPersona?: number;
  /** A la parrilla se calcula con la porción de asado. */
  porcionDeAsado?: boolean;
  ademas: string;
  pasos: string[];
  inspiradaEn?: string;
}

const tree: Record<string, Omit<Recipe, "producto">[]> = recetario.cortes;

export const recipes: Recipe[] = Object.entries(tree).flatMap(([producto, list]) => list.map((r) => ({ ...r, producto })));

/** Lo único que lee la IA del recetario: una línea por corte con los nombres de sus recetas. */
export const recipeIndex = (cuts: string[] = []) =>
  Object.entries(tree)
    .filter(([cut]) => !cuts.length || cuts.includes(cut))
    .map(([cut, list]) => `${cut}: ${list.map((r) => (r.kgPorPersona ? `${r.nombre} (${r.kgPorPersona} kg por persona)` : r.nombre)).join("; ")}`)
    .join("\n");

const plain = (text: string) => normalize(text).replace(/[^a-z0-9]+/g, " ").trim();

/** La receta de la casa con ese nombre, aunque cambien mayúsculas o acentos. */
export const recipeByName = (name: string) => recipes.find((r) => plain(r.nombre) === plain(name));
