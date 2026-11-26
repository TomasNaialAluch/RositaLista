// Opciones de preparación (ej: Peceto entero o para milanesa). Port de js/preparation.js.
import type { Product } from "./types";

export const DEFAULT_OPTION = "Sin manipular";

export function getOptions(item: Product): string[] {
  return [DEFAULT_OPTION, ...(item.opcionesPreparacion || [])];
}

export function hasChoice(item: Product): boolean {
  return getOptions(item).length > 1;
}
