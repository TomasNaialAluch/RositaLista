import type { Category } from "./types";

/**
 * Normaliza texto para comparar sin importar mayúsculas ni acentos
 * ("vacio" encuentra "Vacío"). Mismo criterio que SearchBar.normalize del estático.
 */
export function normalize(str: string): string {
  // U+0300–U+036F: diacríticos combinantes que deja normalize("NFD").
  return str.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
}

/** Filtra los items de una categoría por nombre y tipo de corte a la vez. */
export function filterCategory(category: Category, query: string): Category {
  if (!query) return category;
  return {
    ...category,
    items: category.items.filter((item) => normalize([item.name, item.cut].filter(Boolean).join(" ")).includes(query)),
  };
}
