"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { sendReveal } from "@/app/admin/rivelazioni/actions";
import type { RevealCampaign, RevealItem } from "@/lib/reveal/catalog";

interface Category {
  id: string;
  label: string;
  iconHtml: string;
}

interface Props {
  categories: Category[];
  campaigns: RevealCampaign[];
  items: RevealItem[];
  /** False in local mode (no database): "Pubblica nota" is unavailable. */
  canPublish: boolean;
  iconHtml: Record<"send" | "link" | "eyeOff" | "world" | "lock" | "check" | "close" | "text", string>;
}

type Status = "all" | "published" | "hidden";
const STATUS_LABELS: [Status, string][] = [
  ["all", "Tutte"],
  ["published", "Pubblicate"],
  ["hidden", "Nascoste"],
];

const STORAGE_KEY = "reveal-options";
const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Tablet-first board: tap a card, choose the options, send the picture to the players' Telegram group. */
export default function RevealBoard({ categories, campaigns, items: initial, canPublish, iconHtml }: Props) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [items, setItems] = useState(initial);
  const [category, setCategory] = useState<string>("all");
  const [query, setQuery] = useState("");
  const [campaign, setCampaign] = useState<string>("all");
  const [status, setStatus] = useState<Status>("all");
  const [selected, setSelected] = useState<RevealItem | null>(null);
  const [publish, setPublish] = useState(false);
  const [link, setLink] = useState(true);
  const [hideName, setHideName] = useState(false);
  const [description, setDescription] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ text: string; warn?: boolean } | null>(null);

  // The server is the source of truth (a page published elsewhere shows up after a refresh).
  useEffect(() => setItems(initial), [initial]);

  // Remember the last options between visits (this device only).
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
      if (saved && typeof saved === "object") {
        setPublish(Boolean(saved.publish));
        setLink(saved.link !== false);
        setHideName(Boolean(saved.hideName));
        setDescription(Boolean(saved.description));
      }
    } catch {
      /* ignore a damaged value */
    }
  }, []);
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ publish, link, hideName, description }));
    } catch {
      /* private mode: options just are not remembered */
    }
  }, [publish, link, hideName, description]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(t);
  }, [toast]);

  // Sheet: close with Esc, freeze the page behind it.
  useEffect(() => {
    if (!selected) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !pending && setSelected(null);
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [selected, pending]);

  const visible = useMemo(() => {
    const q = plain(query.trim());
    return items.filter(
      (i) =>
        (category === "all" || i.category === category) &&
        (campaign === "all" || i.campaigns.includes(campaign)) &&
        (status === "all" || (status === "published") === i.published) &&
        (!q || plain(i.title).includes(q)),
    );
  }, [items, category, campaign, status, query]);

  const open = (item: RevealItem) => {
    setError(null);
    setSelected(item);
  };

  // "Nascondi nome" overrides the other two: nothing but the picture leaves, and nothing gets published.
  const effPublish = !hideName && publish && canPublish && !selected?.published;
  const effLink = !hideName && link;
  const hasDescription = Boolean(selected?.description);
  const effDescription = description && hasDescription;
  const hiddenLinkWarning = Boolean(selected && effLink && !effPublish && !selected.published);

  const send = () => {
    if (!selected) return;
    const item = selected;
    setError(null);
    start(async () => {
      const r = await sendReveal({ path: item.path, publish: effPublish, link: effLink, hideName, description: effDescription });
      if (!r.ok) {
        setError(r.error);
        return;
      }
      if (r.published) setItems((all) => all.map((i) => (i.path === item.path ? { ...i, published: true } : i)));
      setSelected(null);
      setToast({ text: `Inviato${hideName ? "" : `: ${item.title}`}${r.published ? " (pagina pubblicata)" : ""}.${r.warning ? " " + r.warning : ""}`, warn: Boolean(r.warning) });
      if (r.published) router.refresh();
    });
  };

  return (
    <div className="reveal">
      <div className="reveal-bar">
        <input
          type="search"
          className="reveal-search"
          placeholder="Cerca…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Cerca"
        />
        <div className="reveal-chips" role="tablist" aria-label="Categorie">
          <button type="button" role="tab" aria-selected={category === "all"} onClick={() => setCategory("all")}>
            Tutti
          </button>
          {categories.map((c) => (
            <button key={c.id} type="button" role="tab" aria-selected={category === c.id} onClick={() => setCategory(c.id)}>
              <span dangerouslySetInnerHTML={{ __html: c.iconHtml }} />
              {c.label}
            </button>
          ))}
        </div>
        <div className="reveal-filters">
          {campaigns.length > 0 && (
            <div className="reveal-chips" role="tablist" aria-label="Campagne">
              <span className="reveal-chips-label">Campagna</span>
              <button type="button" role="tab" aria-selected={campaign === "all"} onClick={() => setCampaign("all")}>
                Tutte
              </button>
              {campaigns.map((c) => (
                <button key={c.id} type="button" role="tab" aria-selected={campaign === c.id} onClick={() => setCampaign(c.id)}>
                  {c.label}
                </button>
              ))}
            </div>
          )}
          <div className="reveal-segment" role="group" aria-label="Stato">
            {STATUS_LABELS.map(([value, label]) => (
              <button key={value} type="button" aria-pressed={status === value} onClick={() => setStatus(value)}>
                {value === "hidden" && <span dangerouslySetInnerHTML={{ __html: iconHtml.lock }} />}
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {visible.length === 0 ? (
        <p className="reveal-empty">Nessuna pagina trovata.</p>
      ) : (
        <ul className="reveal-grid">
          {visible.map((item) => (
            <li key={item.path}>
              <button type="button" className="reveal-card" onClick={() => open(item)}>
                <span className="reveal-thumb">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={item.image} alt="" loading="lazy" decoding="async" className={item.ownImage ? "" : "is-placeholder"} />
                  {!item.published && (
                    <span className="reveal-badge" title="Nascosta ai giocatori">
                      <span dangerouslySetInnerHTML={{ __html: iconHtml.lock }} />
                    </span>
                  )}
                </span>
                <span className="reveal-name">{item.title}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {toast && (
        <div className={"reveal-toast" + (toast.warn ? " is-warn" : "")} role="status">
          {toast.text}
        </div>
      )}

      {selected && (
        <div className="reveal-backdrop" onClick={() => !pending && setSelected(null)}>
          <div className="reveal-sheet" role="dialog" aria-modal="true" aria-label={selected.title} onClick={(e) => e.stopPropagation()}>
            <button type="button" className="reveal-close" onClick={() => setSelected(null)} disabled={pending} aria-label="Chiudi">
              <span dangerouslySetInnerHTML={{ __html: iconHtml.close }} />
            </button>

            <div className="reveal-preview">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={selected.image} alt="" />
              <div className="reveal-caption">
                {hideName && !effDescription ? (
                  <em>Solo immagine, senza testo</em>
                ) : (
                  <>
                    {!hideName && <strong>{selected.title}</strong>}
                    {effDescription && <span className="reveal-caption-text">{selected.description}</span>}
                    {effLink && <span className="reveal-caption-link">Apri la pagina</span>}
                  </>
                )}
              </div>
            </div>

            <div className="reveal-options">
              <button
                type="button"
                className="reveal-toggle"
                aria-pressed={effPublish}
                disabled={hideName || !canPublish || selected.published || pending}
                onClick={() => setPublish((v) => !v)}
              >
                <span dangerouslySetInnerHTML={{ __html: selected.published ? iconHtml.check : iconHtml.world }} />
                <span className="reveal-toggle-text">
                  Pubblica nota
                  <small>
                    {selected.published
                      ? "Già pubblica"
                      : !canPublish
                        ? "Non disponibile in locale"
                        : hideName
                          ? "Disattivato da «Nascondi nome»"
                          : "Rende la pagina visibile a tutti"}
                  </small>
                </span>
              </button>

              <button type="button" className="reveal-toggle" aria-pressed={effLink} disabled={hideName || pending} onClick={() => setLink((v) => !v)}>
                <span dangerouslySetInnerHTML={{ __html: iconHtml.link }} />
                <span className="reveal-toggle-text">
                  Allega link
                  <small>{hideName ? "Disattivato da «Nascondi nome»" : "Aggiunge il link alla pagina"}</small>
                </span>
              </button>

              <button
                type="button"
                className="reveal-toggle"
                aria-pressed={effDescription}
                disabled={!hasDescription || pending}
                onClick={() => setDescription((v) => !v)}
              >
                <span dangerouslySetInnerHTML={{ __html: iconHtml.text }} />
                <span className="reveal-toggle-text">
                  Allega descrizione
                  <small>{hasDescription ? "Aggiunge il testo base della nota" : "Questa pagina non ha un testo base"}</small>
                </span>
              </button>

              <button type="button" className="reveal-toggle" aria-pressed={hideName} disabled={pending} onClick={() => setHideName((v) => !v)}>
                <span dangerouslySetInnerHTML={{ __html: iconHtml.eyeOff }} />
                <span className="reveal-toggle-text">
                  Nascondi nome
                  <small>Invia solo l&apos;immagine: niente nome, link o pubblicazione</small>
                </span>
              </button>
            </div>

            {hiddenLinkWarning && (
              <p className="reveal-warning">Questa pagina è nascosta ai giocatori: il link non si aprirà. Attiva «Pubblica nota» per rivelarla.</p>
            )}
            {error && <p className="reveal-error">{error}</p>}

            <button type="button" className="reveal-send" onClick={send} disabled={pending}>
              <span dangerouslySetInnerHTML={{ __html: iconHtml.send }} />
              {pending ? "Invio…" : "Invia su Telegram"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
