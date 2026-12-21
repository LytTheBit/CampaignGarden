#!/usr/bin/env node
// One command for the whole round trip between the site and the Obsidian vault.
//
//   npm run pubblica           1) site edits -> vault   2) vault -> site (commit + push, Vercel redeploys)
//   npm run anteprima          the same, but only shows what would happen: nothing is written or pushed
//   npm run dal-sito           only step 1 (bring back what players and you edited on the site)
//   npm run auto               keeps running: pulls every few minutes, publishes when you stop editing
//
// Options (after "--"):  --no-pull   skip step 1      --no-prune   keep pages that left the vault
// Step 1 never overwrites a page you changed in the vault since the site edit: those are listed as
// conflicts, with the site's version saved in pull-conflicts/ (see `npm run pull:edits`).
// Step 2 then publishes the vault as it is.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const has = (f) => args.includes(f);
const DRY = has("--dry");
const MODE = args.includes("--pull-only") ? "pull" : "all";

// options passed on to the two scripts (handy for tests)
const forwarded = [];
const pullForwarded = [];
for (const name of ["--vault", "--content-dir", "--img-dir"]) {
  const i = args.indexOf(name);
  if (i >= 0 && args[i + 1]) {
    forwarded.push(name, args[i + 1]);
    if (name === "--vault") pullForwarded.push(name, args[i + 1]);
  }
}

const bold = (s) => `\x1b[1m${s}\x1b[0m`;
const green = (s) => `\x1b[32m${s}\x1b[0m`;
const red = (s) => `\x1b[31m${s}\x1b[0m`;
const step = (n, total, text) => console.log(`\n${bold(`[${n}/${total}] ${text}`)}\n${"─".repeat(60)}`);

function run(script, scriptArgs) {
  const r = spawnSync(process.execPath, [path.join(here, script), ...scriptArgs], { stdio: "inherit" });
  return r.status ?? 1;
}

const total = MODE === "pull" || has("--no-pull") ? 1 : 2;
let n = 0;

if (MODE === "pull" || !has("--no-pull")) {
  step(++n, MODE === "pull" ? 1 : total, "Modifiche fatte dal sito  →  vault");
  const code = run("pull-edits.mjs", [...(DRY ? [] : ["--apply", "--yes"]), ...pullForwarded]);
  if (code !== 0) {
    console.error(red("\nNon riesco a leggere le modifiche del sito: mi fermo, così il vault non sovrascrive nulla."));
    console.error("Controlla la connessione e il file .env.local, poi riprova.");
    process.exit(code);
  }
}

const headOf = () => (spawnSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).stdout ?? "").trim();
let headBefore = "";
if (MODE !== "pull") {
  headBefore = headOf();
  step(++n, total, DRY ? "Vault  →  sito (solo anteprima)" : "Vault  →  sito");
  const syncArgs = [...(DRY ? [] : ["--apply", "--push"]), ...(DRY || has("--no-prune") ? [] : ["--prune"]), ...forwarded];
  const code = run("sync-vault.mjs", syncArgs);
  if (code !== 0) {
    console.error(red("\nLa sincronizzazione non è riuscita: guarda il messaggio qui sopra."));
    process.exit(code);
  }
}

if (DRY) console.log(`\n${bold("Anteprima finita.")} Per pubblicare davvero: ${bold("npm run pubblica")}`);
else if (MODE === "pull") console.log(`\n${green("Fatto.")} Le modifiche del sito sono nel vault.`);
else if (headOf() === headBefore) console.log(`\n${green("Fatto.")} Non c'era nulla di nuovo da pubblicare: il sito è già allineato al vault.`);
else console.log(`\n${green("Fatto.")} Vercel sta pubblicando (di solito 1-2 minuti): your Vercel URL`);

// commits that were made but not sent to GitHub (the push may have been refused)
if (!DRY && MODE !== "pull") {
  const ahead = spawnSync("git", ["rev-list", "--count", "@{u}..HEAD"], { encoding: "utf8" });
  const n2 = Number((ahead.stdout ?? "0").trim());
  if (n2 > 0) console.log(red(`\nAttenzione: ci sono ${n2} commit non inviati a GitHub. Prova: git push`));
}

// a reminder about code that was not part of the publication
const dirty = spawnSync("git", ["status", "--porcelain", "--", ".", ":!content", ":!public/img/user"], { encoding: "utf8" });
const lines = (dirty.stdout ?? "").split("\n").filter(Boolean);
if (!DRY && lines.length) {
  console.log(`\nNota: ci sono ${lines.length} file del codice non salvati su git (non fanno parte della pubblicazione del vault):`);
  lines.slice(0, 6).forEach((l) => console.log("  " + l));
  if (lines.length > 6) console.log(`  … e altri ${lines.length - 6}`);
}
