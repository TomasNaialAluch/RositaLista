"use client";

export type View = "grid" | "list";

const GridIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="3" width="7" height="7" rx="1.5" />
    <rect x="14" y="3" width="7" height="7" rx="1.5" />
    <rect x="3" y="14" width="7" height="7" rx="1.5" />
    <rect x="14" y="14" width="7" height="7" rx="1.5" />
  </svg>
);

const ListIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <line x1="4" y1="6" x2="20" y2="6" />
    <line x1="4" y1="12" x2="20" y2="12" />
    <line x1="4" y1="18" x2="20" y2="18" />
  </svg>
);

/** Toggle Grilla/Lista. El estado vive en quien lo usa (controlado). */
export function ViewToggle({ view, onChange }: { view: View; onChange: (v: View) => void }) {
  return (
    <div className="view-toggle" role="group" aria-label="Vista del catálogo">
      <button
        type="button"
        className={"view-toggle-btn" + (view === "grid" ? " view-toggle-btn--active" : "")}
        aria-label="Ver en grilla"
        aria-pressed={view === "grid"}
        title="Grilla"
        onClick={() => onChange("grid")}
      >
        <GridIcon />
      </button>
      <button
        type="button"
        className={"view-toggle-btn" + (view === "list" ? " view-toggle-btn--active" : "")}
        aria-label="Ver en lista"
        aria-pressed={view === "list"}
        title="Lista"
        onClick={() => onChange("list")}
      >
        <ListIcon />
      </button>
    </div>
  );
}
