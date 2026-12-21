import Link from "next/link";
import ArticleEmbeds from "./embeds/ArticleEmbeds";
import Sidebar from "./Sidebar";
import { displayTitle } from "@/lib/content/title";
import Icon from "./Icon";
import SectionFolds from "./SectionFolds";
import DeletePageButton from "./DeletePageButton";
import LinkPreviews from "./LinkPreviews";
import ImageLightbox from "./ImageLightbox";
import { getIconsConfig, pageIcon } from "@/lib/icons";
import type { MapConfig } from "@/lib/maps/types";
import type { PdfConfig } from "@/lib/uploads";
import type { Viewer } from "@/lib/auth/roles";
import type { EditMode } from "@/lib/data/permissions";
import type { Note, TreeNode } from "@/lib/content/types";

interface Props {
  viewer: Viewer;
  tree: TreeNode;
  note?: Note;
  html?: string;
  toc?: { depth: number; text: string; id: string }[];
  backlinks?: Note[];
  /** Shows the Edit / Propose button when set. */
  editMode?: EditMode | null;
  /** Automatic infobox, drawn from the properties. */
  infobox?: React.ReactNode;
  /** Picture shown as a band above the page (pages with the css class "banner"). */
  banner?: string | null;
  /** Interactive maps of the page (placeholders in the HTML). */
  maps?: MapConfig[];
  /** PDFs of the page, shown as books (placeholders in the HTML). */
  pdfs?: PdfConfig[];
  /** Full-width layout without the right column (Cosmo, map editor). */
  wide?: boolean;
  children?: React.ReactNode;
}

export default function NoteShell({ viewer, tree, note, html, toc = [], backlinks = [], editMode = null, infobox = null, banner = null, maps = [], pdfs = [], wide = false, children }: Props) {
  const hasRail = !wide && (toc.length > 0 || backlinks.length > 0);
  // Navigation far left, article centred, "in this page" far right.
  const shellClass = wide ? "shell shell-wide" : hasRail ? "shell" : "shell shell-norail";
  // A folder index "(Mesi)" is shown as "Mesi".
  const title = note ? displayTitle(note.title) : "";
  const titleIcon = note && getIconsConfig().show.pageTitle ? pageIcon(note) : null;

  return (
    <div className={shellClass}>
      <Sidebar viewer={viewer} tree={tree} current={note?.path ?? ""} currentPlace={note ? (note.location ?? note.path) : ""} />

      <main className={wide ? "main main-wide" : "main"}>
        {note && editMode && (
          <div className="page-actions">
            <Link href={note.isHome ? "/modifica" : `/modifica/${note.slug}`} className="button button-small">
              {editMode === "direct" ? "Modifica" : "Proponi modifica"}
            </Link>
            {/* a page that exists only on the site can be deleted here; vault pages are deleted in the vault */}
            {viewer.role === "master" && note.source === "db" && !note.isHome && <DeletePageButton path={note.path} title={displayTitle(note.title)} />}
          </div>
        )}
        {banner && <div className="banner" role="img" aria-label={note ? displayTitle(note.title) : undefined} style={{ backgroundImage: `url("${banner}")` }} />}
        {note && !note.isHome && (
          <p className="crumbs">
            {(note.location ?? note.path).split("/").slice(0, -1).join(" › ")}
            <Link href={`/grafo?pagina=${note.slug}`} className="graph-link" title="Vedi questa pagina nel grafo">
              <Icon name="topology-star-3" className="icon" /> Grafo
            </Link>
          </p>
        )}
        {note && !note.isHome && (
          <h1 className="page-title">
            <Icon name={titleIcon} className="icon title-icon" />
            {title}
          </h1>
        )}
        {note && html !== undefined && (
          <div className="note-body">
            {infobox}
            <article
              className={["prose", ...note.contentClasses].join(" ")}
              dangerouslySetInnerHTML={{ __html: html }}
            />
            {(maps.length > 0 || pdfs.length > 0) && <ArticleEmbeds key={note.path} maps={maps} pdfs={pdfs} />}
            <SectionFolds key={`folds-${note.path}`} />
            <LinkPreviews />
            <ImageLightbox />
          </div>
        )}
        {children}
      </main>

      {hasRail && (
        <aside className="rail" aria-label="In questa pagina">
          {toc.length > 0 && (
            <section>
              <h2>In questa pagina</h2>
              <ul className="toc">
                {toc.map((h) => (
                  <li key={h.id} style={{ paddingLeft: `${(h.depth - 2) * 0.9}rem` }}>
                    <a href={`#${h.id}`}>{h.text}</a>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {backlinks.length > 0 && (
            <section>
              <h2>Citata in</h2>
              <ul className="backlinks">
                {backlinks.map((b) => (
                  <li key={b.path}>
                    <Link href={b.url}>{displayTitle(b.title)}</Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </aside>
      )}
    </div>
  );
}
