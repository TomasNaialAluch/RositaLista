"use client";

const CollapseIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <polyline points="7 9 12 5 17 9" />
    <polyline points="7 15 12 19 17 15" />
  </svg>
);
const ExpandIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <polyline points="7 5 12 9 17 5" />
    <polyline points="7 19 12 15 17 19" />
  </svg>
);

/** Minimiza/expande todas las categorías de una vez. Controlado por quien lo usa. */
export function CollapseToggle({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
  const label = collapsed ? "Expandir todas las categorías" : "Minimizar todas las categorías";
  return (
    <button type="button" className="collapse-toggle-btn" aria-label={label} title={label} onClick={onToggle}>
      {collapsed ? <ExpandIcon /> : <CollapseIcon />}
    </button>
  );
}
