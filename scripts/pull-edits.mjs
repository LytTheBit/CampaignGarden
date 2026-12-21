// Brings the edits made on the website back into the Obsidian vault (site -> vault).
// The counterpart of sync-vault.mjs (vault -> site). Run this BEFORE sync:vault.
//
//   npm run pull:edits                          preview only: shows what would change, writes nothing
//   npm run pull:edits -- --apply               writes the vault after asking for confirmation (--yes skips the question)
//   npm run pull:edits -- --dismiss <id> [id]   marks revisions as applied without writing (after merging by hand)
//
// Options: --vault "<path>"  --attachments "Allegati dal sito"  --verbose
//
// What it does, for every approved web edit not yet applied (latest edit per page wins):
//   - text and properties of a page, with the properties patched in place (the rest of the frontmatter is untouched);
//   - pages created on the site become new files in the vault;
//   - renames and moves: the file is renamed/moved, `[[Old]]` links in the other notes become `[[New]]`
//     (text and #section are kept; links with a folder keep the folder and get the new path), and the old
//     name is added to the page's aliases;
//   - images uploaded from the editor are downloaded into the attachments folder and the embed becomes a
//     normal ![[name.webp]]. PDFs stay as ![[up:...]] embeds (the site shows them from Supabase).
// Conflicts (the vault page changed since the edit was made) are listed, never overwritten: the site's version
// is saved in pull-conflicts/ so you can compare. Originals are copied to pull-backup/<date>/ before any write.
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import readline from "node:readline/promises";
import matter from "gray-matter";
import yaml from "js-yaml";
import { diffLines } from "diff";

// ---------------------------------------------------------------- options
const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const option = (name) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
function envValue(key) {
  if (process.env[key]) return process.env[key];
  try {
    const line = fs.readFileSync(".env.local", "utf8").split(/\r?\n/).find((l) => l.startsWith(key + "="));
    return line ? line.slice(key.length + 1).trim().replace(/^["']|["']$/g, "") : undefined;
  } catch {
    return undefined;
  }
}

const apply = flag("apply");
const verbose = flag("verbose");
const dismissIdx = args.indexOf("--dismiss");
const dismissIds = dismissIdx >= 0 ? args.slice(dismissIdx + 1).filter((a) => !a.startsWith("--")) : null;
const attachmentsDir = option("attachments") ?? "Allegati dal sito";
const vaultRoot = path.resolve(option("vault") ?? envValue("VAULT_PATH") ?? "");
const supabaseUrl = (envValue("NEXT_PUBLIC_SUPABASE_URL") ?? "").replace(/\/$/, "");
const serviceKey = envValue("SUPABASE_SERVICE_ROLE_KEY") ?? "";

if (!option("vault") && !envValue("VAULT_PATH")) fail('No vault given. Use --vault "C:\\path\\to\\vault" or put VAULT_PATH=... in .env.local');
if (!fs.existsSync(vaultRoot) || !fs.statSync(vaultRoot).isDirectory()) fail(`Vault folder not found: ${vaultRoot}`);
if (!supabaseUrl || !serviceKey) fail("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are needed in .env.local");

function fail(message) {
  console.error(message);
  process.exit(1);
}

// ---------------------------------------------------------------- helpers (hash code mirrors src/lib/content/hash.ts)
const nfc = (s) => s.normalize("NFC");
const key = (s) => nfc(s).toLowerCase();
const sha1 = (text) => createHash("sha1").update(text).digest("hex");
function stableStringify(value) {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stableStringify(value[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value ?? null);
}
const fileFingerprint = (body, frontmatter) => sha1(body + "\u0000" + stableStringify(frontmatter));
function normalizeDates(value) {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (Array.isArray(value)) return value.map(normalizeDates);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, normalizeDates(v)]));
  return value;
}
// Obsidian writes [[Page\|Alias]] in frontmatter; "\|" is not valid YAML (same trick as the site).
const matterOptions = {
  engines: { yaml: { parse: (s) => yaml.load(s.replace(/\\\|/g, "|")) ?? {}, stringify: (o) => yaml.dump(o) } },
};

const SKIP_DIRS = new Set([".obsidian", ".git", ".trash", ".foldermania", "node_modules", ".stfolder"]);
const SKIP_FILES = new Set(["desktop.ini", ".ds_store", "thumbs.db"]);
const IMAGE_EXT = /\.(png|jpe?g|webp|gif|svg|avif)$/i;
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const rel = (root, full) => nfc(path.relative(root, full).split(path.sep).join("/"));
const toEol = (text, eol) => (eol === "\r\n" ? text.replace(/\r?\n/g, "\r\n") : text);

function walk(root, onFile) {
  const go = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        if (!SKIP_DIRS.has(entry.name)) go(path.join(dir, entry.name));
      } else if (!SKIP_FILES.has(entry.name.toLowerCase())) onFile(path.join(dir, entry.name));
    }
  };
  go(root);
}

async function rest(pathAndQuery, init = {}) {
  const res = await fetch(`${supabaseUrl}/rest/v1/${pathAndQuery}`, {
    ...init,
    headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, "Content-Type": "application/json", ...init.headers },
  });
  if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
  return res.status === 204 ? null : res.json();
}
const inList = (ids) => `in.(${ids.join(",")})`;

async function markApplied(ids) {
  if (!ids.length) return;
  await rest(`note_revisions?id=${inList(ids)}`, {
    method: "PATCH",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify({ applied_at: new Date().toISOString() }),
  });
}

// ---------------------------------------------------------------- vault index
const vaultMd = new Map(); // key(rel path without .md) -> { abs, rel }
const nameCount = new Map(); // key(file name) -> how many notes carry it
const vaultImageNames = new Set();
walk(vaultRoot, (full) => {
  if (/\.md$/i.test(full)) {
    const r = rel(vaultRoot, full).replace(/\.md$/i, "");
    vaultMd.set(key(r), { abs: full, rel: r });
    const n = key(r.split("/").pop());
    nameCount.set(n, (nameCount.get(n) ?? 0) + 1);
  } else if (IMAGE_EXT.test(full)) vaultImageNames.add(key(path.basename(full)));
});

// ---------------------------------------------------------------- frontmatter / text helpers
const FM_RE = /^---\r?\n(?:[\s\S]*?\r?\n)?---[ \t]*(?:\r?\n|$)/;
function splitRaw(raw) {
  const m = FM_RE.exec(raw);
  const fm = m ? m[0] : "";
  return { fm, body: raw.slice(fm.length) };
}
const unquoteDates = (s) => s.replace(/'(\d{4}-\d{2}-\d{2})'/g, "$1");
const dumpKey = (k, v) => unquoteDates(yaml.dump({ [k]: v }, { lineWidth: -1 })).trimEnd();
const isEmpty = (v) => v === null || v === undefined || v === "" || (Array.isArray(v) && v.length === 0);

/** Changes only the given keys inside the frontmatter text; everything else stays byte for byte. */
function patchFrontmatter(fmBlock, patch, eol) {
  const entries = Object.entries(patch);
  if (!entries.length) return fmBlock;
  let lines = fmBlock ? fmBlock.replace(/\r\n/g, "\n").replace(/^---\n/, "").replace(/---[ \t]*\n?$/, "") : "";
  if (lines && !lines.endsWith("\n")) lines += "\n";
  for (const [k, v] of entries) {
    const re = new RegExp(`^(?:${escapeRe(k)}|"${escapeRe(k)}"|'${escapeRe(k)}')[ \\t]*:.*(?:\\n(?:[ \\t]+\\S.*|-[ \\t].*))*\\n?`, "m");
    const text = isEmpty(v) ? "" : dumpKey(k, v) + "\n";
    if (re.test(lines)) lines = lines.replace(re, () => text);
    else lines += text;
  }
  return lines ? toEol(`---\n${lines}---\n`, eol) : "";
}

/** Applies `fn` to every line outside fenced code blocks (Obsidian does not touch links inside them). */
function mapOutsideFences(text, fn) {
  let inFence = false;
  return text
    .split(/(\r?\n)/)
    .map((part, i) => {
      if (i % 2 === 1) return part; // the line break
      if (/^\s*(```|~~~)/.test(part)) {
        inFence = !inFence;
        return part;
      }
      return inFence ? part : fn(part);
    })
    .join("");
}

const LINK_RE = /(!?)\[\[([^\]|#\n]*?)(#[^\]|\n]*?)?(\\?\|[^\]\n]*)?\]\]/g;
function rewriteLinks(text, spec) {
  let count = 0;
  const out = mapOutsideFences(text, (line) =>
    line.replace(LINK_RE, (whole, bang, target, heading = "", alias = "") => {
      const t = nfc(target).trim();
      const tk = t.toLowerCase();
      let replacement = null;
      if (!t.includes("/")) {
        if (!spec.nameAmbiguous && tk === spec.oldNameKey && spec.newName !== spec.oldName) replacement = spec.newName;
      } else if (tk === spec.oldPathKey || spec.oldPathKey.endsWith("/" + tk)) {
        if (tk === spec.oldPathKey || spec.folderChanged) replacement = spec.newPath;
        else replacement = [...t.split("/").slice(0, -1), spec.newName].join("/");
      }
      if (replacement === null) return whole;
      count++;
      return `${bang}[[${replacement}${heading}${alias}]]`;
    }),
  );
  return { text: out, count };
}

const UP_RE = /(!?)\[\[up:([0-9a-f-]{36}\/([a-z0-9][a-z0-9-]{0,80}\.(webp|png|jpg|gif|pdf)))([#|][^\]\n]*)?\]\]/g;
function convertUploads(body) {
  const downloads = [];
  let pdfs = 0;
  const out = body.replace(UP_RE, (whole, bang, storagePath, fileName, ext, rest = "") => {
    if (ext === "pdf") {
      pdfs++;
      return whole;
    }
    downloads.push({ storagePath, fileName });
    return `${bang}[[${fileName}${rest}]]`;
  });
  return { body: out, downloads, pdfs };
}

function finalPathOf(rev) {
  const parts = rev.note_path.split("/");
  const original = parts.pop();
  const dir = rev.folder === null || rev.folder === undefined ? parts : rev.folder.split("/").filter(Boolean);
  return nfc([...dir, rev.title ?? original].join("/"));
}

function lineStats(a, b) {
  let added = 0;
  let removed = 0;
  const parts = diffLines(a, b);
  for (const p of parts) {
    if (p.added) added += p.count ?? 0;
    else if (p.removed) removed += p.count ?? 0;
  }
  return { added, removed, parts };
}

// ---------------------------------------------------------------- dismiss mode
if (dismissIds) {
  if (!dismissIds.length) fail("Give at least one revision id: npm run pull:edits -- --dismiss <id> [id ...]");
  const pending = await rest("note_revisions?status=eq.approved&applied_at=is.null&select=id,note_path");
  const chosen = pending.filter((r) => dismissIds.some((d) => r.id.startsWith(d)));
  if (!chosen.length) fail("No unapplied revision matches those ids.");
  await markApplied(chosen.map((r) => r.id));
  console.log(`Marked as applied: ${chosen.map((r) => r.note_path).join(", ")}`);
  process.exit(0);
}

// ---------------------------------------------------------------- 1. load the approved, not yet applied edits
let revisions;
try {
  revisions = await rest(
    "note_revisions?status=eq.approved&applied_at=is.null&order=reviewed_at.asc" +
      "&select=id,note_path,kind,body,file_hash,visibility,frontmatter,title,folder,former_titles,message,reviewed_at,author_id",
  );
} catch (err) {
  fail(`Could not read the edits (${String(err.message).slice(0, 200)}).\nIs migration 0007 applied in Supabase?`);
}
if (!revisions.length) {
  console.log("No web edits to bring back: the vault is up to date.");
  process.exit(0);
}

const authors = new Map();
const authorIds = [...new Set(revisions.map((r) => r.author_id))];
try {
  for (const p of await rest(`profiles?id=${inList(authorIds)}&select=id,display_name`)) authors.set(p.id, p.display_name);
} catch {
  /* names are only cosmetic */
}
const bases = new Map();
try {
  for (const b of await rest(`note_revision_bases?revision_id=${inList(revisions.map((r) => r.id))}&select=revision_id,body`)) {
    bases.set(b.revision_id, String(b.body).replace(/\r\n/g, "\n"));
  }
} catch {
  /* without bases every divergence is reported as a conflict */
}

const byPath = new Map();
for (const r of revisions) byPath.set(r.note_path, [...(byPath.get(r.note_path) ?? []), r]);

// ---------------------------------------------------------------- 2. plan
const originals = new Map(); // abs -> raw text on disk
const outputs = new Map(); // abs -> new text
const moves = new Map(); // abs -> new abs
const readText = (abs) => outputs.get(abs) ?? originals.get(abs) ?? (originals.set(abs, fs.readFileSync(abs, "utf8")), originals.get(abs));
const items = [];

function propsPatchFor(data, patch) {
  const changed = {};
  for (const [k, v] of Object.entries(patch ?? {})) {
    const cur = data[k];
    const same = isEmpty(v) ? isEmpty(cur) : stableStringify(normalizeDates(v)) === stableStringify(cur ?? null);
    if (!same) changed[k] = v;
  }
  return changed;
}

for (const [notePath, revs] of byPath) {
  const rev = revs[revs.length - 1];
  const item = {
    rev,
    revIds: revs.map((r) => r.id),
    notePath,
    author: authors.get(rev.author_id) ?? "?",
    status: "ok", // ok | noop | conflict
    reasons: [],
    props: [],
    link: { files: 0, links: 0 },
    downloads: [],
    pdfs: 0,
    stats: null,
    renamed: null,
    text: null,
    abs: null,
    target: null,
  };
  items.push(item);

  if (/%%DM#\d+%%/.test(rev.body)) {
    item.status = "conflict";
    item.reasons.push("il testo contiene ancora un segnaposto dei riquadri DM: riapprova la proposta dal sito");
    continue;
  }
  const converted = convertUploads(rev.body.replace(/\r\n/g, "\n"));
  item.downloads = converted.downloads;
  item.pdfs = converted.pdfs;
  const finalRel = finalPathOf(rev);
  const finalKey = key(finalRel);

  if (rev.kind === "new") {
    const existing = vaultMd.get(finalKey);
    if (existing) {
      item.status = "conflict";
      item.reasons.push(`nel vault esiste già "${existing.rel}.md"`);
    }
    const fm = Object.fromEntries(Object.entries(rev.frontmatter ?? {}).filter(([, v]) => !isEmpty(v)));
    const aliases = [...new Set([...(fm.aliases ?? []), ...(rev.former_titles ?? [])])].filter((t) => t !== finalRel.split("/").pop());
    const full = { "dg-publish": true, visibility: rev.visibility, ...fm, ...(aliases.length ? { aliases } : {}) };
    const body = converted.body.endsWith("\n") ? converted.body : converted.body + "\n";
    item.text = `---\n${unquoteDates(yaml.dump(full, { lineWidth: -1 }))}---\n${body}`;
    item.abs = path.join(vaultRoot, ...finalRel.split("/")) + ".md";
    item.target = finalRel;
    item.kindLabel = "nuova pagina";
    item.stats = lineStats("", body);
    item.props = Object.keys(fm);
    continue;
  }

  // ---- edit of a page that exists as a file in the vault
  const entry = vaultMd.get(key(notePath));
  if (!entry) {
    item.status = "conflict";
    item.reasons.push("la pagina non è più nel vault al percorso di partenza (spostata o rinominata in Obsidian?)");
    continue;
  }
  item.abs = entry.abs;
  item.kindLabel = "modifica";
  const raw = readText(entry.abs);
  const eol = raw.includes("\r\n") ? "\r\n" : "\n";
  const parsed = matter(raw, matterOptions);
  const data = normalizeDates(parsed.data);
  const { fm: fmBlock, body: bodyRaw } = splitRaw(raw);
  const vaultBody = bodyRaw.replace(/\r\n/g, "\n");
  const clean = fileFingerprint(parsed.content, data) === rev.file_hash;

  let useWebBody = true;
  if (!clean) {
    const base = bases.get(rev.id);
    if (vaultBody === converted.body || vaultBody === rev.body.replace(/\r\n/g, "\n")) useWebBody = false; // the vault already has this text
    else if (base !== undefined && vaultBody === base) useWebBody = true; // the vault changed only the properties
    else {
      item.status = "conflict";
      item.reasons.push(
        base === undefined
          ? "la pagina nel vault è cambiata dopo la modifica e di questa modifica non è stato salvato il testo di partenza"
          : "la pagina è stata modificata anche nel vault: unisci a mano",
      );
    }
  }
  const newBody = useWebBody ? converted.body : vaultBody;

  // properties (plus the old names as aliases when the page was renamed)
  const patch = { ...(rev.frontmatter ?? {}) };
  const currentName = entry.rel.split("/").pop();
  const finalName = finalRel.split("/").pop();
  const nameChanged = finalName !== currentName;
  if (nameChanged && !("aliases" in patch)) {
    const existing = Array.isArray(data.aliases) ? data.aliases.map(String) : data.aliases ? [String(data.aliases)] : [];
    patch.aliases = [...new Set([...existing, ...(rev.former_titles ?? []), currentName])].filter((t) => t !== finalName);
  }
  const changed = propsPatchFor(data, patch);
  item.props = Object.keys(changed);

  const newFm = patchFrontmatter(fmBlock, changed, eol);
  item.text = newFm + toEol(newBody, eol);
  item.stats = lineStats(vaultBody, newBody);

  const moved = key(finalRel) !== key(entry.rel);
  const caseOnly = finalRel !== entry.rel && !moved;
  if (moved || caseOnly) {
    const clash = vaultMd.get(finalKey);
    if (moved && clash) {
      item.status = "conflict";
      item.reasons.push(`nel vault esiste già "${clash.rel}.md"`);
    }
    item.renamed = { from: entry.rel, to: finalRel };
    item.target = finalRel;
  }
  if (item.status === "ok" && item.text === raw && !item.renamed && !item.downloads.length) item.status = "noop";
}

// links elsewhere in the vault, for every rename / move that can be applied
for (const item of items.filter((i) => i.status === "ok" && i.renamed)) {
  const { from, to } = item.renamed;
  const spec = {
    oldPath: from,
    oldPathKey: key(from),
    oldName: from.split("/").pop(),
    oldNameKey: key(from.split("/").pop()),
    newPath: to,
    newName: to.split("/").pop(),
    folderChanged: key(from.split("/").slice(0, -1).join("/")) !== key(to.split("/").slice(0, -1).join("/")),
    nameAmbiguous: (nameCount.get(key(from.split("/").pop())) ?? 0) > 1,
  };
  if (spec.nameAmbiguous && spec.newName !== spec.oldName) item.reasons.push(`altre note si chiamano "${spec.oldName}": i link senza cartella non sono stati riscritti`);
  for (const { abs } of vaultMd.values()) {
    if (abs === item.abs) {
      const r = rewriteLinks(item.text, spec);
      item.text = r.text;
      continue;
    }
    const current = outputs.has(abs) ? outputs.get(abs) : readText(abs);
    const r = rewriteLinks(current, spec);
    if (r.count) {
      outputs.set(abs, r.text);
      item.link.files++;
      item.link.links += r.count;
    }
  }
  moves.set(item.abs, path.join(vaultRoot, ...to.split("/")) + ".md");
}
// the text of every page that was edited, after the link rewrites above touched it
for (const item of items) if (item.status === "ok" && item.abs) outputs.set(item.abs, item.text);

// ---------------------------------------------------------------- 3. report
const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
const line = (s = "") => console.log(s);
line(`Web edits found: ${items.length} page(s)  (vault: ${vaultRoot})`);
line();
for (const it of items) {
  const icon = it.status === "conflict" ? "⚠" : it.status === "noop" ? "=" : it.kindLabel === "nuova pagina" ? "+" : "✎";
  const when = String(it.rev.reviewed_at ?? "").slice(0, 10);
  line(`${icon} ${it.notePath}   [${it.kindLabel ?? "modifica"} di ${it.author}, ${when}${it.rev.message ? `, "${it.rev.message}"` : ""}]`);
  if (it.status === "noop") line("    già allineata al vault: sarà solo segnata come applicata");
  if (it.stats && (it.stats.added || it.stats.removed)) line(`    testo: +${it.stats.added} −${it.stats.removed} righe`);
  if (it.props.length) line(`    proprietà: ${it.props.join(", ")}`);
  if (it.renamed) line(`    ${it.renamed.from.split("/").pop() !== it.renamed.to.split("/").pop() ? "rinomina" : "sposta"}: ${it.renamed.from} → ${it.renamed.to}`);
  if (it.link.links) line(`    link riscritti: ${it.link.links} in ${it.link.files} nota/e`);
  if (it.downloads.length) line(`    immagini da scaricare: ${it.downloads.map((d) => d.fileName).join(", ")}`);
  if (it.pdfs) line(`    PDF: ${it.pdfs} (restano incorporati dal sito)`);
  for (const r of it.reasons) line(`    ${it.status === "conflict" ? "CONFLITTO" : "attenzione"}: ${r}`);
  if (verbose && it.stats) {
    for (const p of it.stats.parts) {
      if (!p.added && !p.removed) continue;
      for (const l of p.value.replace(/\n$/, "").split("\n")) line(`      ${p.added ? "+" : "−"} ${l}`);
    }
  }
  if (it.status === "conflict") line(`    id: ${it.rev.id.slice(0, 8)}   (dopo aver unito a mano: npm run pull:edits -- --dismiss ${it.rev.id.slice(0, 8)})`);
}
const ready = items.filter((i) => i.status === "ok");
const noops = items.filter((i) => i.status === "noop");
const conflicts = items.filter((i) => i.status === "conflict");
line();
line(`Da applicare: ${ready.length} · già allineate: ${noops.length} · conflitti: ${conflicts.length}`);

if (!apply) {
  line("Anteprima: non è stato scritto nulla. Per applicare: npm run pull:edits -- --apply");
  process.exit(0);
}
if (!ready.length && !noops.length && !conflicts.length) process.exit(0);

if (ready.length && !flag("yes")) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const answer = (await rl.question("Scrivere queste modifiche nel vault? (s/N) ")).trim().toLowerCase();
  rl.close();
  if (!["s", "si", "sì", "y", "yes"].includes(answer)) {
    line("Annullato: il vault non è stato toccato.");
    process.exit(0);
  }
}

// ---------------------------------------------------------------- 4. write
const backupRoot = path.resolve("pull-backup", stamp);
function backup(abs) {
  if (!fs.existsSync(abs)) return;
  const dest = path.join(backupRoot, path.relative(vaultRoot, abs));
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(abs, dest);
}

// images first: if a download fails the page is not written (and stays unapplied)
const failed = new Set();
for (const it of ready) {
  for (const d of it.downloads) {
    if (vaultImageNames.has(key(d.fileName))) continue;
    try {
      const res = await fetch(`${supabaseUrl}/storage/v1/object/public/uploads/${d.storagePath}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buf = Buffer.from(await res.arrayBuffer());
      if (!buf.length) throw new Error("empty file");
      const dest = path.join(vaultRoot, attachmentsDir, d.fileName);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, buf);
      vaultImageNames.add(key(d.fileName));
    } catch (err) {
      failed.add(it);
      line(`⚠ ${it.notePath}: immagine ${d.fileName} non scaricata (${err.message}); pagina saltata`);
    }
  }
}

const writtenItems = ready.filter((i) => !failed.has(i));
const touched = new Set(writtenItems.map((i) => i.abs));
// files whose links were rewritten, only because of a page that is really written
const rewritten = [...outputs.keys()].filter((abs) => !touched.has(abs));
let written = 0;
for (const it of writtenItems) {
  backup(it.abs);
  const dest = moves.get(it.abs) ?? it.abs;
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  if (dest !== it.abs && fs.existsSync(it.abs)) fs.renameSync(it.abs, dest);
  fs.writeFileSync(dest, outputs.get(it.abs), "utf8");
  written++;
}
let touchedLinks = 0;
if (writtenItems.some((i) => i.renamed)) {
  for (const abs of rewritten) {
    backup(abs);
    fs.writeFileSync(abs, outputs.get(abs), "utf8");
    touchedLinks++;
  }
}

for (const it of conflicts) {
  if (!it.text) continue;
  const dest = path.resolve("pull-conflicts", stamp, ...it.notePath.split("/")) + ".web.md";
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, it.text, "utf8");
}

await markApplied([...writtenItems, ...noops].flatMap((i) => i.revIds));

line();
line(`Fatto: ${written} pagina/e scritte nel vault, ${touchedLinks} altra/e nota/e con link aggiornati.`);
if (written) line(`Copie dei file originali in: ${backupRoot}`);
if (conflicts.length) line(`Conflitti: ${conflicts.length}. La versione del sito è in pull-conflicts/${stamp}/ per confrontarla.`);
if (written) line("\nProssimo passo: npm run sync:vault -- --apply --prune --push   (--prune toglie dal sito i vecchi nomi)");
