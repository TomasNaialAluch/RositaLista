export interface VentaKilo { precioPorKg: number; minKg?: number }
export interface VentaUnidad { precioPorKg: number; pesoAproxKg: number; nombre?: string }

export interface Product {
  name: string;
  cut?: string;
  min?: string;
  venta: { kilo?: VentaKilo; unidad?: VentaUnidad };
  opcionesPreparacion?: string[];
  indiceAsado?: number;
  [extra: string]: unknown;
}

export interface Category { label: string; items: Product[] }
export type Products = Record<string, Category>;

export interface Barrio { nombre: string; costoEnvio: number }
export interface Config {
  whatsappNumber: string;
  ventaMinimaKg: number;
  barrios: Barrio[];
  quienesSomos: {
    titulo: string;
    parrafos: string[];
    frigorifico: { titulo: string; texto: string; direccion: string };
  };
}

export type ModeKey = "kilo" | "unidad";

export interface SaleMode {
  key: ModeKey;
  label: string;
  aliasName: string | null;
  unitPrice: number;
  unitLabel: "kg" | "unidad";
  minQty: number;
  precioPorKg: number;
  pesoAproxKg: number | null;
  detail: string;
}
