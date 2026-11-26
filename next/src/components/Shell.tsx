"use client";

import { useState } from "react";
import type { Config, Products } from "@/lib/types";
import { Header } from "./chrome/Header";
import { Intro } from "./chrome/Intro";
import { ViewToggle, type View } from "./chrome/ViewToggle";
import { CollapseToggle } from "./chrome/CollapseToggle";
import { Footer } from "./chrome/Footer";

/** Raíz de la página (equivalente a js/app.js). Se va completando paso a paso. */
export function Shell({ config }: { config: Config; products: Products }) {
  const [view, setView] = useState<View>("grid");
  const [allCollapsed, setAllCollapsed] = useState(false);

  return (
    <>
      <Header />
      <main>
        <Intro />
      </main>
      <div className="catalog-toolbar">
        <CollapseToggle collapsed={allCollapsed} onToggle={() => setAllCollapsed((c) => !c)} />
        <ViewToggle view={view} onChange={setView} />
      </div>
      <section id="catalog" data-view={view} data-collapsed={allCollapsed} />
      <Footer whatsappNumber={config.whatsappNumber} about={config.quienesSomos} />
    </>
  );
}
