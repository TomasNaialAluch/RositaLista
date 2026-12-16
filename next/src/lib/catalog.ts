// Catálogo de productos en Firestore: lectura pública en vivo, escritura solo para el admin
// (ver reglas en firebase/firestore.rules). El sitio arranca con el JSON local (instantáneo) y lo
// reemplaza apenas llega la primera respuesta de Firestore.
import { doc, getFirestore, onSnapshot, setDoc } from "firebase/firestore";
import { sharedApp } from "./firebaseApp";
import { firebaseConfig } from "./firebaseApp";
import type { Config, Products } from "./types";

export const CATALOG_COLLECTION = "catalogo";
export const CATALOG_DOC = "productos";
export const CONFIG_DOC = "config";

function hasFirebaseConfig(): boolean {
  const { apiKey, projectId } = firebaseConfig();
  return Boolean(apiKey && projectId);
}

/** Se suscribe al catálogo. Devuelve una función para cancelar la suscripción. */
export function watchCatalog(
  onData: (categories: Products) => void,
  onError?: (error: unknown) => void
): () => void {
  if (!hasFirebaseConfig()) return () => {};
  const db = getFirestore(sharedApp());
  return onSnapshot(
    doc(db, CATALOG_COLLECTION, CATALOG_DOC),
    (snap) => {
      const data = snap.data();
      if (data && data.categories) onData(data.categories as Products);
    },
    onError
  );
}

/** Reemplaza el catálogo entero. Solo funciona si quien llama está logueado como admin (reglas). */
export async function saveCatalog(categories: Products): Promise<void> {
  const db = getFirestore(sharedApp());
  await setDoc(doc(db, CATALOG_COLLECTION, CATALOG_DOC), { categories });
}

/** Se suscribe a la config de la tienda (envíos, mínimo de venta, WhatsApp). Mismo esquema que `watchCatalog`. */
export function watchConfig(
  onData: (config: Config) => void,
  onError?: (error: unknown) => void
): () => void {
  if (!hasFirebaseConfig()) return () => {};
  const db = getFirestore(sharedApp());
  return onSnapshot(
    doc(db, CATALOG_COLLECTION, CONFIG_DOC),
    (snap) => {
      const data = snap.data();
      if (data && data.config) onData(data.config as Config);
    },
    onError
  );
}

/** Reemplaza la config entera. Solo funciona si quien llama está logueado como admin (reglas). */
export async function saveConfig(config: Config): Promise<void> {
  const db = getFirestore(sharedApp());
  await setDoc(doc(db, CATALOG_COLLECTION, CONFIG_DOC), { config });
}
