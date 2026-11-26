"use client";

import { Icons } from "@/lib/icons";
import type { Category } from "@/lib/types";
import { ProductItem, type ItemVariant, type SelectionController } from "./ProductItem";

interface Props {
  catKey: string;
  category: Category;
  view: ItemVariant;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  /** Controlador del modo selección si está activo para ESTA categoría (Calcular Asado). */
  selection?: SelectionController;
  entering?: boolean;
}

/** Título colapsable + grilla o lista de productos de una categoría. */
export function CategorySection({ catKey, category, view, collapsed, onToggleCollapsed, selection, entering }: Props) {
  const grid = view === "grid";
  return (
    <section
      id={`cat-${catKey}`}
      className={
        "category-section" + (collapsed ? " category-section--collapsed" : "") + (entering ? " category-section--entering" : "")
      }
    >
      <h2 onClick={onToggleCollapsed}>
        <span className="category-title">
          {/* Los SVG son constantes del código (lib/icons.ts), no datos del usuario. */}
          <span className="category-icon" dangerouslySetInnerHTML={{ __html: Icons[catKey] || "" }} /> {category.label}
        </span>
        <span className="category-chevron">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="6 9 12 15 18 9" />
          </svg>
        </span>
      </h2>
      <div className="category-collapse">
        <div className="category-collapse-inner">
          <div className={grid ? "rc-grid" : "rl-list"}>
            {category.items.map((item) => (
              <ProductItem
                key={item.name}
                variant={view}
                catKey={catKey}
                item={item}
                selection={selection}
                entering={entering}
              />
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
