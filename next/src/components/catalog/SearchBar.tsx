"use client";

import { useEffect, useRef, useState } from "react";
import { normalize } from "@/lib/search";

const DEBOUNCE_MS = 150;

const SearchIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="11" cy="11" r="7" />
    <line x1="21" y1="21" x2="16.65" y2="16.65" />
  </svg>
);

interface Props {
  /** Texto tal cual lo tipeó el usuario (controlado desde afuera para poder limpiarlo). */
  value: string;
  /** Se llama con el texto normalizado (para filtrar) y el crudo (para mostrar), con debounce. */
  onChange: (query: string, raw: string) => void;
}

export function SearchBar({ value, onChange }: Props) {
  // El input responde al instante; `onChange` hacia afuera va con debounce para no recalcular en cada tecla.
  const [text, setText] = useState(value);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Si desde afuera limpian la búsqueda (ej: "Ver todo el catálogo"), el input se vacía.
  useEffect(() => {
    if (value === "") setText("");
  }, [value]);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    []
  );

  function handleInput(raw: string) {
    setText(raw);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => onChange(normalize(raw), raw), DEBOUNCE_MS);
  }

  function clear() {
    if (timer.current) clearTimeout(timer.current);
    setText("");
    onChange("", "");
    inputRef.current?.focus();
  }

  return (
    <div className="search-bar">
      <div className="search-bar-field">
        <span className="search-bar-icon">
          <SearchIcon />
        </span>
        <input
          ref={inputRef}
          type="text"
          className="search-bar-input"
          placeholder="Buscar producto..."
          aria-label="Buscar producto"
          value={text}
          onChange={(e) => handleInput(e.target.value)}
        />
        <button
          type="button"
          className={"search-bar-clear" + (text.length > 0 ? " search-bar-clear--visible" : "")}
          aria-label="Limpiar búsqueda"
          onClick={clear}
        >
          ✕
        </button>
      </div>
    </div>
  );
}
