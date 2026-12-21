// Copies the Obsidian vault into this project (vault -> site).
//
//   npm run sync:vault                       preview only: shows what would change, writes nothing
//   npm run sync:vault -- --apply            copy notes and images
//   npm run sync:vault -- --apply --prune    also delete notes/images that are no longer in the vault
//   npm run sync:vault -- --apply --push     then git add / commit / push (Vercel redeploys)
//
// Options: --vault "<path>"  (default: VAULT_PATH from .env.local)   --max-width 1600   --exclude-prefix "(0)"
//
// What gets copied:
//   - EVERY note, as it is, to content/ (same sub-folders), except the ones inside a folder whose name starts
//     with "(0)" (templates, image folders...). `dg-publish: true` decides who reads a note on the site:
//     ticked = players and visitors (the visibility rules still apply), not ticked = the Master only.
//   - the images those notes mention (by file name), to public/img/user/ (same sub-folders),
//     downscaled to --max-width and recompressed, keeping name and format so every reference still works
// Never copied: .obsidian, .git, .trash, desktop.ini, notes inside "(0)..." folders, images nobody mentions.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { spawnSync } from "node:child_process";
import matter from "gray-matter";
import yaml from "js-yaml";

// ---------------------------------------------------------------- options
const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const option = (name) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};

function envFromFile(key) {
  try {
    const line = fs.readFileSync(".env.local", "utf8").split(/\r?\n/).find((l) => l.startsWith(key + "="));
    return line ? line.slice(key.length + 1).trim().replace(/^["']|["']$/g, "") : undefined;
  } catch {
    return undefined;
  }
}

const vaultRoot = path.resolve(option("vault") ?? process.env.VAULT_PATH ?? envFromFile("VAULT_PATH") ?? "");
const contentDir = path.resolve(option("content-dir") ?? "content"); // overridable for tests
const imageDir = path.resolve(option("img-dir") ?? path.join("public", "img", "user"));
const maxWidth = Number(option("max-width") ?? 1600);
// Folders whose name starts with this are never copied (the vault's "(0) Template", "(0) Immagini"...).
const excludePrefix = option("exclude-prefix") ?? "(0)";
const apply = flag("apply");
const prune = flag("prune");
const push = flag("push");
const verbose = flag("verbose");

if (!option("vault") && !process.env.VAULT_PATH && !envFromFile("VAULT_PATH")) {
  console.error('No vault given. Use --vault "C:\\path\\to\\vault" or put VAULT_PATH=... in .env.local');
  process.exit(1);
}
if (!fs.existsSync(vaultRoot) || !fs.statSync(vaultRoot).isDirectory()) {
  console.error(`Vault folder not found: ${vaultRoot}`);
  process.exit(1);
}
if (prune && !apply) console.warn("--prune only works together with --apply: ignored.");
if (push && !apply) console.warn("--push only works together with --apply: ignored.");

// ---------------------------------------------------------------- helpers
const SKIP_DIRS = new Set([".obsidian", ".git", ".trash", ".foldermania", "node_modules", ".stfolder"]);
const SKIP_FILES = new Set(["desktop.ini", ".ds_store", "thumbs.db"]);
const IMAGE_EXT = /\.(png|jpe?g|webp|gif|svg|avif)$/i;
const nfc = (s) => s.normalize("NFC");
const key = (s) => nfc(s).toLowerCase();
const rel = (root, full) => nfc(path.relative(root, full).split(path.sep).join("/"));
const mb = (n) => (n / 1048576).toFixed(1) + " MB";
const isExcluded = (relPath) => relPath.split("/").some((segment) => segment.startsWith(excludePrefix));

function walk(root, onFile) {
  const go = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        if (!SKIP_DIRS.has(entry.name)) go(path.join(dir, entry.name));
      } else if (!SKIP_FILES.has(entry.name.toLowerCase())) {
        onFile(path.join(dir, entry.name));
      }
    }
  };
  if (fs.existsSync(root)) go(root);
}

// Same trick as the site: Obsidian writes [[Page\|Alias]] in frontmatter, "\|" is not valid YAML.
const matterOptions = {
  engines: { yaml: { parse: (s) => yaml.load(s.replace(/\\\|/g, "|")) ?? {}, stringify: (o) => yaml.dump(o) } },
};

// ---------------------------------------------------------------- 1. read the vault
const warnings = { parse: [], missingImages: [], duplicateImages: [], deadLinks: new Map(), noteEmbeds: new Set(), plugins: [], pdf: new Set() };
const mdFiles = [];
const vaultImages = new Map(); // lowercase file name -> absolute path (first one wins, like the site)

walk(vaultRoot, (full) => {
  if (/\.md$/i.test(full)) mdFiles.push(full);
  else if (IMAGE_EXT.test(full)) {
    const k = key(path.basename(full));
    if (vaultImages.has(k)) warnings.duplicateImages.push(rel(vaultRoot, full));
    else vaultImages.set(k, full);
  }
});

// Every note that goes to the site (the variable keeps its old name). `data["dg-publish"] === true` means
// "visible to players"; the others are on the site too, but only the Master sees them.
const published = []; // { file, relPath, raw, data, body }
let excludedNotes = 0;
for (const file of mdFiles) {
  const relPath = rel(vaultRoot, file);
  if (isExcluded(relPath)) {
    excludedNotes++;
    continue;
  }
  const raw = fs.readFileSync(file, "utf8");
  let parsed;
  try {
    parsed = matter(raw, matterOptions);
  } catch (err) {
    warnings.parse.push(`${relPath}: ${String(err.message).split("\n")[0]}`);
    continue;
  }
  published.push({ file, relPath, raw, data: parsed.data, body: parsed.content });
}
const visibleToPlayers = published.filter((n) => n.data["dg-publish"] === true).length;

// ---------------------------------------------------------------- 2. which images do the notes use?
const titles = new Set();
for (const n of published) {
  titles.add(key(n.relPath.replace(/\.md$/i, "").split("/").pop()));
  titles.add(key(n.relPath.replace(/\.md$/i, "")));
  for (const a of [].concat(n.data.aliases ?? [])) if (a) titles.add(key(String(a)));
}

// Like the site: "%20" decoded, case ignored, and a different image extension accepted
// (a note says "Map.png" but the vault has "Map.jpeg").
const EXTS = ["png", "jpg", "jpeg", "webp", "gif", "avif", "svg"];
function findImage(raw) {
  let name = raw.trim();
  try { name = decodeURIComponent(name); } catch { /* not encoded */ }
  name = nfc(name.split("/").pop()).toLowerCase();
  if (vaultImages.has(name)) return vaultImages.get(name);
  const stem = name.replace(/\.(png|jpe?g|webp|gif|avif|svg)$/, "");
  for (const ext of EXTS) if (vaultImages.has(`${stem}.${ext}`)) return vaultImages.get(`${stem}.${ext}`);
  return undefined;
}
// Names with spaces, apostrophes (Knight's Gauntlet.png) and accents; "(" ")" "[" "]" "|" "/" "\\" end a name.
const MENTION = /([^\\/\[\]()|"`<>:\n]+?\.(?:png|jpe?g|webp|gif|svg|avif))/gi;
const needed = new Set(); // absolute paths of images to copy
for (const n of published) {
  for (const m of n.raw.matchAll(MENTION)) {
    const name = m[1].trim();
    // a YAML 'quoted' value or a sentence can put a quote / word in front: try the name as it is, then without it
    const hit = findImage(name) ?? findImage(name.replace(/^['\u2019\u2018\s]+/, ""));
    if (hit) needed.add(hit);
    else warnings.missingImages.push(`${n.relPath}: ${name}`);
  }
  // Wikilinks to pages that are not published (they will look dead on the site) + other oddities.
  for (const m of n.body.matchAll(/(!?)\[\[([^\]|#\\]+)(?:#[^\]|\\]*)?(?:\\?\|[^\]]*)?\]\]/g)) {
    const target = m[2].trim();
    if (IMAGE_EXT.test(target)) continue;
    if (/\.pdf$/i.test(target)) {
      warnings.pdf.add(n.relPath);
      continue;
    }
    if (/^up:/i.test(target)) continue;
    const known = titles.has(key(target)) || titles.has(key(target.split("/").pop()));
    if (m[1] === "!" && known) warnings.noteEmbeds.add(`${n.relPath}: ![[${target}]]`);
    else if (!known) warnings.deadLinks.set(target, (warnings.deadLinks.get(target) ?? 0) + 1);
  }
  // Plain ```dataview queries (TABLE/LIST/FROM/WHERE/SORT) are run by the site; these are not.
  if (/```(dataviewjs|tasks)\b|<%[^%]*%>/.test(n.body) || /```dataview\b(?:(?!```)[\s\S])*?\b(GROUP\s+BY|FLATTEN|CALENDAR|TASK)\b/i.test(n.body)) warnings.plugins.push(n.relPath);
}

// ---------------------------------------------------------------- 3. compare with the project
const cachePath = path.resolve(".sync-cache.json");
const cache = fs.existsSync(cachePath) ? JSON.parse(fs.readFileSync(cachePath, "utf8")) : {};
const plan = { newNotes: [], changedNotes: [], sameNotes: 0, images: [], imagesSame: 0, extraNotes: [], extraImages: [] };

const noteTargets = new Set();
for (const n of published) {
  const target = path.join(contentDir, n.relPath);
  noteTargets.add(nfc(path.resolve(target)));
  if (!fs.existsSync(target)) plan.newNotes.push(n);
  else if (fs.readFileSync(target, "utf8") !== n.raw) plan.changedNotes.push(n);
  else plan.sameNotes++;
}
const imageTargets = new Set();
for (const src of needed) {
  const relPath = rel(vaultRoot, src);
  const target = path.join(imageDir, relPath);
  imageTargets.add(nfc(path.resolve(target)));
  const st = fs.statSync(src);
  const sig = `${st.size}:${Math.round(st.mtimeMs)}:${maxWidth}`;
  if (fs.existsSync(target) && cache[relPath] === sig) plan.imagesSame++;
  else plan.images.push({ src, target, relPath, sig, size: st.size });
}
walk(contentDir, (full) => {
  if (/\.md$/i.test(full) && !noteTargets.has(nfc(path.resolve(full)))) plan.extraNotes.push(rel(contentDir, full));
});
walk(imageDir, (full) => {
  if (!imageTargets.has(nfc(path.resolve(full)))) plan.extraImages.push(rel(imageDir, full));
});

// ---------------------------------------------------------------- 4. report
const list = (title, items, max = 12) => {
  if (!items.length) return;
  console.log(`\n${title} (${items.length})`);
  for (const i of items.slice(0, verbose ? items.length : max)) console.log("  - " + i);
  if (!verbose && items.length > max) console.log(`  ... and ${items.length - max} more (use --verbose)`);
};

console.log(`Vault:   ${vaultRoot}\nContent: ${contentDir}\nImages:  ${imageDir}  (max width ${maxWidth}px)\n`);
console.log(`Notes for the site: ${published.length}  (new ${plan.newNotes.length}, changed ${plan.changedNotes.length}, unchanged ${plan.sameNotes})`);
console.log(`  visible to players (dg-publish ticked): ${visibleToPlayers}   Master only: ${published.length - visibleToPlayers}   skipped, in "${excludePrefix}" folders: ${excludedNotes}`);
console.log(`Images used:     ${needed.size}  (to process ${plan.images.length}, up to date ${plan.imagesSame}; ${mb(plan.images.reduce((a, i) => a + i.size, 0))} to read)`);
list("New notes", plan.newNotes.map((n) => n.relPath));
list("Changed notes", plan.changedNotes.map((n) => n.relPath));
list(prune && apply ? "Notes deleted from the project (no longer in the vault, or moved into a skipped folder)" : "In the project but no longer in the vault (use --prune to delete)", plan.extraNotes);
list(prune && apply ? "Images deleted from the project (not used any more)" : "Images in the project that no note uses (use --prune to delete)", plan.extraImages, 8);

console.log("\n--- Things to check in the vault ---");
list("Notes with a frontmatter that does not parse (skipped!)", warnings.parse);
list("Images mentioned but not found in the vault", [...new Set(warnings.missingImages)]);
list("Links to pages that are not on the site (they look dead)", [...warnings.deadLinks].sort((a, b) => b[1] - a[1]).map(([t, c]) => `[[${t}]] x${c}`));
list("Page embeds ![[Note]] (the site shows them as a link, not the page's text)", [...warnings.noteEmbeds]);
list("Code the site cannot run: dataviewjs, tasks, Templater, Dataview GROUP BY / FLATTEN / TASK / CALENDAR", warnings.plugins);
list("Notes embedding a PDF file (PDFs are not copied: upload them from the editor or use Incorpora)", [...warnings.pdf]);
list("Two images with the same file name (the first one is used)", warnings.duplicateImages);

if (!apply) {
  console.log("\nPreview only: nothing was written. Run again with --apply to copy.");
  process.exit(0);
}

// ---------------------------------------------------------------- 5. write
let sharp = null;
try {
  sharp = (await import("sharp")).default;
} catch {
  console.warn("\nsharp is not installed: images are copied without shrinking (npm install sharp).");
}

async function writeImage({ src, target, size }) {
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const ext = path.extname(src).toLowerCase();
  if (!sharp || ![".png", ".jpg", ".jpeg", ".webp"].includes(ext)) {
    fs.copyFileSync(src, target);
    return size;
  }
  try {
    const img = sharp(src, { failOn: "none" }).rotate();
    const meta = await sharp(src, { failOn: "none" }).metadata();
    const resize = meta.width && meta.width > maxWidth;
    let pipeline = resize ? img.resize({ width: maxWidth }) : img;
    if (ext === ".png") pipeline = pipeline.png({ compressionLevel: 9, effort: 8 });
    else if (ext === ".webp") pipeline = pipeline.webp({ quality: 82 });
    else pipeline = pipeline.jpeg({ quality: 82, mozjpeg: true });
    const out = await pipeline.toBuffer();
    // Never make a file bigger: keep the original when there is nothing to gain.
    if (!resize && out.length >= size) {
      fs.copyFileSync(src, target);
      return size;
    }
    fs.writeFileSync(target, out);
    return out.length;
  } catch (err) {
    console.warn(`  could not process ${path.basename(src)} (${err.message}): copied as is`);
    fs.copyFileSync(src, target);
    return size;
  }
}

let notesWritten = 0;
for (const n of [...plan.newNotes, ...plan.changedNotes]) {
  const target = path.join(contentDir, n.relPath);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, n.raw);
  notesWritten++;
}

let before = 0, after = 0, done = 0;
for (const img of plan.images) {
  before += img.size;
  after += await writeImage(img);
  cache[img.relPath] = img.sig;
  if (++done % 25 === 0) console.log(`  images ${done}/${plan.images.length}...`);
}
fs.writeFileSync(cachePath, JSON.stringify(cache, null, 1));

// When each note was last changed in the vault: the site's "latest changes" list and
// Dataview's file.mtime read content/note-dates.json. New or changed notes get their file date
// (a note seen for the first time gets it too, so the list is useful from the first run).
{
  const datesPath = path.join(contentDir, "note-dates.json");
  let dates = {};
  try { dates = JSON.parse(fs.readFileSync(datesPath, "utf8")); } catch { /* first run */ }
  const touched = new Set([...plan.newNotes, ...plan.changedNotes]);
  for (const n of published) {
    const key = n.relPath.replace(/\.md$/i, "").normalize("NFC");
    if (touched.has(n) || !dates[key]) dates[key] = fs.statSync(n.file).mtime.toISOString();
  }
  const live = new Set(published.map((n) => n.relPath.replace(/\.md$/i, "").normalize("NFC")));
  for (const k of Object.keys(dates)) if (!live.has(k)) delete dates[k];
  fs.writeFileSync(datesPath, JSON.stringify(dates, null, 1));
}

let deleted = 0;
if (prune) {
  for (const f of plan.extraNotes) fs.rmSync(path.join(contentDir, f), { force: true });
  for (const f of plan.extraImages) fs.rmSync(path.join(imageDir, f), { force: true });
  deleted = plan.extraNotes.length + plan.extraImages.length;
}

console.log(`\nDone: ${notesWritten} note(s) written, ${plan.images.length} image(s) processed (${mb(before)} -> ${mb(after)}), ${deleted} deleted.`);

// ---------------------------------------------------------------- 6. git
if (push) {
  const git = (...a) => spawnSync("git", a, { stdio: "inherit" });
  git("add", "-A", path.relative(process.cwd(), contentDir), path.relative(process.cwd(), imageDir));
  const status = spawnSync("git", ["status", "--porcelain"], { encoding: "utf8" }).stdout.trim();
  if (!status) console.log("Nothing to commit.");
  else {
    git("commit", "-m", `Sync vault (${new Date().toISOString().slice(0, 10)})`);
    git("push");
  }
}
