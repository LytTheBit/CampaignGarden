"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import MiniSearch from "minisearch";

interface Doc {
  id: string;
  title: string;
  path: string;
  url: string;
  text: string;
}

export default function SearchBox() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [results, setResults] = useState<Doc[]>([]);
  const engine = useRef<MiniSearch<Doc> | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const close = useCallback(() => {
    setOpen(false);
    setQuery("");
    setResults([]);
  }, []);

  // Ctrl/Cmd+K opens the palette, Escape closes it.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen(true);
      } else if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close]);

  // Lazy-load the index the first time the palette opens.
  useEffect(() => {
    if (!open) return;
    inputRef.current?.focus();
    if (engine.current) return;
    fetch("/api/search-index")
      .then((r) => r.json())
      .then((docs: Doc[]) => {
        const ms = new MiniSearch<Doc>({
          fields: ["title", "text"],
          storeFields: ["title", "path", "url"],
          searchOptions: { boost: { title: 4 }, prefix: true, fuzzy: 0.2 },
        });
        ms.addAll(docs);
        engine.current = ms;
      });
  }, [open]);

  function onChange(value: string) {
    setQuery(value);
    setActive(0);
    const hits = engine.current?.search(value).slice(0, 8) ?? [];
    setResults(hits as unknown as Doc[]);
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((a) => Math.min(a + 1, results.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === "Enter" && results[active]) {
      router.push(results[active].url);
      close();
    }
  }

  return (
    <>
      <button type="button" className="search-trigger" onClick={() => setOpen(true)}>
        <span>Cerca…</span>
        <kbd>Ctrl K</kbd>
      </button>

      {open && (
        <div className="search-overlay" onMouseDown={close}>
          <div
            className="search-dialog"
            role="dialog"
            aria-label="Ricerca"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <input
              ref={inputRef}
              value={query}
              onChange={(e) => onChange(e.target.value)}
              onKeyDown={onKeyDown}
              placeholder="Cerca nella wiki"
              aria-label="Cerca nella wiki"
            />
            <ul>
              {results.map((r, i) => (
                <li key={r.id} className={i === active ? "is-active" : undefined}>
                  <a
                    href={r.url}
                    onClick={(e) => {
                      e.preventDefault();
                      router.push(r.url);
                      close();
                    }}
                  >
                    <strong>{r.title}</strong>
                    <span>{r.path}</span>
                  </a>
                </li>
              ))}
              {query && results.length === 0 && <li className="empty">Nessun risultato.</li>}
            </ul>
          </div>
        </div>
      )}
    </>
  );
}
