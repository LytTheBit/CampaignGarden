import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";
import remarkRehype from "remark-rehype";
import rehypeSanitize, { defaultSchema, type Options as SanitizeOptions } from "rehype-sanitize";
import rehypeSlug from "rehype-slug";
import rehypeStringify from "rehype-stringify";
import { visit } from "unist-util-visit";
import type { Element, ElementContent, Root } from "hast";
import type { VFile } from "vfile";
import { remarkCallouts } from "./callouts";
import { remarkStrayBackslash } from "./strayBackslash";
import { rehypeImageOptions } from "./imageOptions";
import { preprocess } from "./preprocess";
import { typeOf } from "@/lib/properties/schema";
import { buildMapConfig } from "@/lib/maps/build";
import type { MapConfig } from "@/lib/maps/types";
import { UPLOAD_BUCKET } from "@/lib/uploads";
import { supabaseUrl } from "@/lib/supabase/config";
import { safeEmbedUrl } from "@/lib/embedHosts";
import type { PdfConfig } from "@/lib/uploads";
import type { Note } from "@/lib/content/types";
import type { Vault } from "@/lib/content/vault";

/** Marks wikilinks (resolved / dead) so CSS can style them; dead ones lose their href. */
function rehypeWikilinks() {
  return (tree: Root) => {
    visit(tree, "element", (node: Element) => {
      if (node.tagName !== "a") return;
      const title = node.properties?.title;
      if (title === "wikilink") {
        node.properties = { ...node.properties, className: ["wikilink"], title: undefined };
      } else if (title === "wikilink-dead") {
        node.tagName = "span";
        node.properties = { className: ["wikilink-dead"], title: "Pagina non ancora scritta" };
      }
    });
  };
}

const textLength = (node: any): number =>
  node.type === "text" ? String(node.value).length : (node.children ?? []).reduce((n: number, c: any) => n + textLength(c), 0);

/** Runs after sanitizing: lazy images, readable alt text, safe external links, drop-cap class. */
function rehypeFinish() {
  return (tree: Root) => {
    // Illuminated initial only on a genuinely long opening paragraph.
    const first = tree.children.find((c): c is Element => c.type === "element" && c.tagName === "p");
    if (first && textLength(first) >= 120) {
      first.properties = { ...first.properties, className: ["has-dropcap"] };
    }
    visit(tree, "element", (node: Element) => {
      if (node.tagName === "img") {
        // alt text and size / position options are handled by rehypeImageOptions (next step)
        node.properties = { ...node.properties, loading: "lazy" };
      }
      if (node.tagName === "a") {
        const href = String(node.properties?.href ?? "");
        if (/^https?:\/\//.test(href)) {
          node.properties = { ...node.properties, target: "_blank", rel: ["noopener", "noreferrer"] };
        }
      }
    });
  };
}

// Raw HTML in notes is never parsed (remark-rehype drops it); the schema below only
// widens what our own plugins emit (`aside` for infoboxes, `className` for styling).
// Players cannot inject attributes or tags through markdown.
/**
 * Wraps every top-level "## heading" and what follows it (up to the next "##") in
 * <section class="fold"><h2 class="fold-head">…</h2><div class="fold-body">…</div></section>,
 * so the browser can fold sections like Wikipedia on phones (components/SectionFolds.tsx).
 * Text before the first "##" (intro, infobox) is left as it is. Runs after sanitizing.
 * The home page, folder indexes (type Indice) and pages with the css class "no-fold" are not folded.
 */
function rehypeSections(opts: { enabled: boolean }) {
  return (tree: Root) => {
    if (!opts.enabled) return;
    const isH2 = (n: Root["children"][number]): n is Element => n.type === "element" && n.tagName === "h2";
    if (!tree.children.some(isH2)) return;
    const out: Root["children"] = [];
    const sections: Element[] = [];
    let body: ElementContent[] | null = null;
    for (const node of tree.children) {
      if (isH2(node)) {
        body = [];
        node.properties = { ...node.properties, className: [...((node.properties?.className as string[]) ?? []), "fold-head"] };
        const wrap = el("div", { className: ["fold-body"] }, body);
        sections.push(wrap);
        out.push(el("section", { className: ["fold"] }, [node, wrap]));
      } else if (body) {
        body.push(node as ElementContent);
      } else {
        out.push(node);
      }
    }
    // An illuminated initial on the first paragraph of a section, when it is a long one.
    for (const wrap of sections) {
      const first = wrap.children.find((c): c is Element => c.type === "element");
      if (first?.tagName === "p" && textLength(first) >= 200 && (first.children[0] as { type: string }).type !== "element") {
        first.properties = { ...first.properties, className: ["has-dropcap"] };
      }
    }
    tree.children = out;
  };
}

const withoutClassRules = (rules: unknown[] = []) =>
  rules.filter((r) => !(Array.isArray(r) && r[0] === "className"));

const schema: SanitizeOptions = {
  ...defaultSchema,
  tagNames: [...(defaultSchema.tagNames ?? []), "aside"],
  attributes: {
    ...defaultSchema.attributes,
    // default `a` only allows className for footnote backrefs, which would drop ours
    a: [...withoutClassRules(defaultSchema.attributes?.a), "className"] as never,
    "*": [...withoutClassRules(defaultSchema.attributes?.["*"]), "className"] as never,
  },
};

export interface RenderResult {
  html: string;
  /** Interactive maps found in the page, in order; the HTML holds a placeholder for each. */
  maps: MapConfig[];
  /** PDFs found in the page (uploaded files), in order; the HTML holds a placeholder for each. */
  pdfs: PdfConfig[];
}

const textOf = (node: any): string =>
  node.type === "text" ? String(node.value) : (node.children ?? []).map(textOf).join("");

const el = (tagName: string, properties: Element["properties"], children: ElementContent[] = []): Element => ({
  type: "element",
  tagName,
  properties,
  children,
});
const notice = (message: string, error = false) =>
  el("p", { className: error ? ["notice", "notice-error"] : ["notice"] }, [{ type: "text", value: message }]);

/**
 * ```mappa  (JSON)  -> placeholder for an interactive map (the browser mounts it)
 * ```cosmo          -> the 3D Cosmo, as a small embedded view with a link to the full page
 * Runs after sanitizing, so the elements created here are never user-controlled markup.
 */
function rehypeEmbeds(opts: { note: Note; vault: Vault; preview: boolean }) {
  return (tree: Root, file: VFile) => {
    const maps: MapConfig[] = [];
    const pdfs: PdfConfig[] = [];

    const mapNode = (source: string): Element => {
      if (opts.preview) return notice("La mappa interattiva compare nella pagina, non nell'anteprima.");
      let raw: unknown;
      try {
        raw = JSON.parse(source);
      } catch {
        return notice("Mappa non valida: il JSON ha un errore di sintassi.", true);
      }
      const fm = opts.note.frontmatter;
      const built = buildMapConfig(raw, {
        vault: opts.vault,
        note: opts.note,
        defaults: { width: fm.mapWidth, height: fm.mapHeight, zoomOut: fm.mapZoomOut },
      });
      if (!built.ok) return notice(`Mappa non valida: ${built.error}.`, true);
      maps.push(built.config);
      return el("div", { className: ["embed-map"], dataEmbed: "map", dataIndex: String(maps.length - 1) });
    };

    const cosmoNode = (source: string): Element => {
      if (opts.preview) return notice("Il Cosmo interattivo compare nella pagina, non nell'anteprima.");
      const wanted = Number(/altezza\s*:\s*(\d+)/i.exec(source)?.[1]);
      const height = Number.isFinite(wanted) ? Math.min(900, Math.max(240, wanted)) : 480;
      // "pannello: sì" keeps the layer panel (checkboxes, speed...); by default the small view hides it.
      const withPanel = /pannello\s*:\s*(s[iì]|true|1)/i.test(source);
      return el("div", { className: ["embed-cosmo"] }, [
        el("iframe", {
          src: withPanel ? "/cosmo.html?fade=2.5" : "/cosmo.html?mini=1&fade=2.5",
          title: "Cosmo di Harret, vista interattiva",
          loading: "lazy",
          style: `--h:${height}px`,
        }),
        el("p", { className: ["embed-caption"] }, [
          el("a", { href: "/cosmo" }, [{ type: "text", value: "Apri il Cosmo a schermo intero" }]),
        ]),
      ]);
    };

    // ```pdf  (url, title) -> placeholder the browser turns into a page-turning book.
    // Only files of our own uploads bucket are accepted.
    const pdfNode = (source: string): Element => {
      const [url = "", title = "PDF"] = source.split("\n").map((l) => l.trim());
      const allowed = `${supabaseUrl.replace(/\/$/, "")}/storage/v1/object/public/${UPLOAD_BUCKET}/`;
      if (!supabaseUrl || !url.startsWith(allowed) || !url.endsWith(".pdf")) return notice("PDF non valido.", true);
      const link = el("a", { href: url }, [{ type: "text", value: `${title} (PDF)` }]);
      if (opts.preview) return el("p", { className: ["embed-pdf-link"] }, [link, { type: "text", value: " — nella pagina si sfoglia come un libro." }]);
      pdfs.push({ url, title });
      return el("div", { className: ["embed-pdf"], dataEmbed: "pdf", dataIndex: String(pdfs.length - 1) }, [
        el("p", { className: ["embed-pdf-fallback"] }, [link]),
      ]);
    };

    // ```incorpora  (url, altezza: N) -> another site's page in a frame (OneDrive, Google Drive...).
    const frameNode = (source: string): Element => {
      const url = safeEmbedUrl(source.split("\n")[0] ?? "");
      if (!url) return notice("Link da incorporare non valido: sono ammessi OneDrive, SharePoint, Google Drive e YouTube (https).", true);
      const wanted = Number(/altezza\s*:\s*(\d+)/i.exec(source)?.[1]);
      const height = Number.isFinite(wanted) && wanted > 0 ? Math.min(1400, Math.max(300, wanted)) : 700;
      const link = el("a", { href: url }, [{ type: "text", value: "Apri in una nuova scheda" }]);
      if (opts.preview) return el("p", { className: ["embed-pdf-link"] }, [link, { type: "text", value: " — nella pagina compare incorporato." }]);
      return el("div", { className: ["embed-frame"] }, [
        el("iframe", {
          src: url,
          title: "Contenuto incorporato",
          loading: "lazy",
          allowFullScreen: true,
          referrerPolicy: "no-referrer",
          sandbox: ["allow-scripts", "allow-same-origin", "allow-popups", "allow-forms", "allow-downloads"],
          style: `--h:${height}px`,
        }),
        el("p", { className: ["embed-caption"] }, [link]),
      ]);
    };

    visit(tree, "element", (node: Element, index, parent) => {
      if (node.tagName !== "pre" || !parent || index === undefined) return;
      const code = node.children.find((c): c is Element => c.type === "element" && c.tagName === "code");
      const lang = (code?.properties?.className as string[] | undefined)?.find((c) => c.startsWith("language-"));
      if (!["language-mappa", "language-cosmo", "language-pdf", "language-incorpora"].includes(lang ?? "")) return;
      parent.children[index] =
        lang === "language-mappa"
          ? mapNode(textOf(code))
          : lang === "language-pdf"
            ? pdfNode(textOf(code))
            : lang === "language-incorpora"
              ? frameNode(textOf(code))
              : cosmoNode(textOf(code));
    });

    file.data.maps = maps;
    file.data.pdfs = pdfs;
  };
}

async function run(note: Note, vault: Vault, preview: boolean): Promise<RenderResult> {
  const file = await unified()
    .use(remarkParse)
    .use(remarkGfm)
    .use(remarkStrayBackslash)
    .use(remarkCallouts)
    .use(remarkRehype)
    .use(rehypeWikilinks)
    .use(rehypeSanitize, schema)
    .use(rehypeSlug)
    .use(rehypeFinish)
    .use(rehypeImageOptions)
    .use(rehypeEmbeds, { note, vault, preview })
    .use(rehypeSections, { enabled: !note.isHome && !note.contentClasses.includes("no-fold") && typeOf(note.frontmatter)?.name !== "Indice" })
    .use(rehypeStringify)
    .process(preprocess(note, vault));
  return {
    html: String(file),
    maps: (file.data.maps as MapConfig[] | undefined) ?? [],
    pdfs: (file.data.pdfs as PdfConfig[] | undefined) ?? [],
  };
}

// Rendered pages, kept as long as the vault they were rendered with (see getVault): the same
// page asked again for the same role and the same approved edits is not rendered twice.
const rendered = new WeakMap<Vault, Map<string, Promise<RenderResult>>>();

/** Page rendering: HTML plus the interactive maps found in it. */
export function renderNoteFull(note: Note, vault: Vault): Promise<RenderResult> {
  let pages = rendered.get(vault);
  if (!pages) rendered.set(vault, (pages = new Map()));
  let result = pages.get(note.path);
  if (!result) {
    result = run(note, vault, false);
    result.catch(() => pages!.delete(note.path)); // a failed render is retried next time
    pages.set(note.path, result);
  }
  return result;
}

/** Editor preview: HTML only (maps and the Cosmo are replaced by a short notice). */
export async function renderNote(note: Note, vault: Vault): Promise<string> {
  return (await run(note, vault, true)).html;
}
