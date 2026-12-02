"use client";

import { useCallback, useEffect, useState } from "react";
import asadoOrder from "@/data/asadoOrder.json";
import { applyAsadoOrder, reorderForAsado } from "@/lib/asado";
import { setupAccounts } from "@/lib/account/setup";
import { watchCatalog } from "@/lib/catalog";
import { useEstilo } from "@/lib/estilo";
import { initCart } from "@/lib/cartStore";
import { startPersisting } from "@/lib/persist";
import { filterCategory } from "@/lib/search";
import type { Config, Products } from "@/lib/types";
import { AccountSheet } from "./account/AccountSheet";
import { AsadoButton, AsadoChips, AsadoOverlays } from "./asado/AsadoUi";
import { useAsado } from "./asado/useAsado";
import { Cart } from "./cart/Cart";
import { ChatAssistant, type ChatStep } from "./chat/ChatAssistant";
import { ChatFab } from "./chat/ChatFab";
import { CategorySection } from "./catalog/CategorySection";
import { SearchBar } from "./catalog/SearchBar";
import { Orbe } from "./nav/Orbe";
import { CollapseToggle } from "./chrome/CollapseToggle";
import { Footer } from "./chrome/Footer";
import { Header } from "./chrome/Header";
import { Intro } from "./chrome/Intro";
import { StyleController, StyleHero } from "./chrome/StyleSwitcher";
import { ViewToggle, type View } from "./chrome/ViewToggle";

const ASADO_ORDER: Record<string, string[]> = asadoOrder;

/** Raíz de la página (equivalente a js/app.js). */
export function Shell({ config, products: initialProducts }: { config: Config; products: Products }) {
  // El carrito necesita la config (mínimo de venta, barrios) antes de que se agregue nada.
  initCart(config);

  // Arranca con el JSON empaquetado (instantáneo) y lo reemplaza apenas llega Firestore, si hay precios ahí.
  const [products, setProducts] = useState<Products>(initialProducts);
  useEffect(() => watchCatalog(setProducts), []);

  const [view, setView] = useState<View>("grid");
  const [allCollapsed, setAllCollapsed] = useState(false);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [query, setQuery] = useState("");
  const [rawQuery, setRawQuery] = useState("");
  // Las animaciones de entrada solo aplican a lo que aparece por la búsqueda, no a la carga inicial.
  const [searched, setSearched] = useState(false);

  const estilo = useEstilo();
  const withFab = estilo === "a" || estilo === "e";

  // El popup de bienvenida aparece al entrar (en el cliente: el HTML estático sale sin él).
  const [chatStep, setChatStep] = useState<ChatStep>("closed");
  useEffect(() => setChatStep("welcome"), []);

  // Se restaura el pedido guardado recién en el cliente, para no chocar con el HTML estático.
  useEffect(() => startPersisting(products), [products]);
  useEffect(() => setupAccounts(), []);

  const catKeys = Object.keys(products);

  const toggleAll = useCallback(() => {
    const next = !allCollapsed;
    setAllCollapsed(next);
    setCollapsed(Object.fromEntries(catKeys.map((k) => [k, next])));
  }, [allCollapsed, catKeys]);

  /** Despliega la categoría (si estaba minimizada) y hace scroll hasta ella. */
  const goToCategory = useCallback((catKey: string) => {
    setCollapsed((c) => ({ ...c, [catKey]: false }));
    requestAnimationFrame(() => {
      const target = document.getElementById(`cat-${catKey}`);
      if (target) window.scrollTo({ top: target.offsetTop - 16, behavior: "smooth" });
    });
  }, []);

  const asado = useAsado(products, goToCategory);
  const asadoOnly = asado.active && asado.chip === "asado";

  // Primero el orden/filtro del modo Asado y después el de la búsqueda.
  const visible = (asado.active ? reorderForAsado(catKeys) : catKeys)
    .map((catKey) => {
      const category = asadoOnly ? applyAsadoOrder(products[catKey], ASADO_ORDER[catKey]) : products[catKey];
      return { catKey, category: filterCategory(category, query) };
    })
    .filter(({ category }) => category.items.length > 0);

  function onSearch(q: string, raw: string) {
    setQuery(q);
    setRawQuery(raw);
    setSearched(true);
  }

  return (
    <>
      <StyleController />
      <Header />
      <StyleHero />
      <main>
        <Intro onOpenChat={() => setChatStep("chat")} />
      </main>
      <div className="catalog-toolbar">
        <CollapseToggle collapsed={allCollapsed} onToggle={toggleAll} />
        <ViewToggle view={view} onChange={setView} />
        <AsadoButton asado={asado} />
      </div>
      <SearchBar value={rawQuery} onChange={onSearch} />
      <AsadoChips asado={asado} />
      <section id="catalog">
        {query && visible.length === 0 ? (
          <div className="search-empty">
            <p>
              No encontramos productos para &quot;<strong>{rawQuery}</strong>&quot;
            </p>
            <button type="button" className="search-empty-clear" onClick={() => onSearch("", "")}>
              Ver todo el catálogo
            </button>
          </div>
        ) : (
          visible.map(({ catKey, category }) => (
            <CategorySection
              key={catKey}
              catKey={catKey}
              category={category}
              view={view}
              collapsed={!!collapsed[catKey]}
              onToggleCollapsed={() => setCollapsed((c) => ({ ...c, [catKey]: !c[catKey] }))}
              entering={searched}
              // El modo selección solo existe en la grilla (mismo límite que el estático).
              selection={view === "grid" ? asado.selectionFor(catKey) : undefined}
            />
          ))
        )}
      </section>
      <AsadoOverlays asado={asado} />
      <Cart />
      <Orbe categories={products} onSelectCategory={goToCategory} />
      <Footer whatsappNumber={config.whatsappNumber} about={config.quienesSomos} />
      {withFab && chatStep === "closed" && <ChatFab onClick={() => setChatStep("chat")} />}
      <ChatAssistant products={products} step={chatStep} onStep={setChatStep} />
      <AccountSheet products={products} />
    </>
  );
}
