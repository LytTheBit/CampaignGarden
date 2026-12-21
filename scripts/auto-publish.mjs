#!/usr/bin/env node
// Keeps the site and the vault aligned without typing anything. Leave this window open while you work.
//
//   npm run auto
//
//  - every 5 minutes it brings back the edits made on the site (step 1 of `npm run publish`)
//  - when the vault has changed and nothing has changed for 3 minutes, it publishes (step 2)
//  - Ctrl+C stops it
// Pages are published only after a quiet period, so half-written notes do not go out while you type.
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const PULL_EVERY_MS = 5 * 60 * 1000;
const QUIET_MS = 3 * 60 * 1000;

function envFromFile(key) {
  try {
    const line = fs.readFileSync(".env.local", "utf8").split(/\r?\n/).find((l) => l.startsWith(key + "="));
    return line ? line.slice(key.length + 1).trim().replace(/^["']|["']$/g, "") : undefined;
  } catch {
    return undefined;
  }
}
const vault = path.resolve(process.env.VAULT_PATH ?? envFromFile("VAULT_PATH") ?? "");
if (!fs.existsSync(path.join(vault, ".obsidian"))) {
  console.error("VAULT_PATH in .env.local does not point to an Obsidian vault.");
  process.exit(1);
}

const time = () => new Date().toLocaleTimeString("it-IT");
const log = (msg) => console.log(`[${time()}] ${msg}`);

let busy = false;
let dirtyAt = 0; // when the vault last changed (0 = nothing waiting)

function run(label, scriptArgs) {
  if (busy) return;
  busy = true;
  log(label);
  const child = spawn(process.execPath, [path.join(here, "publish.mjs"), ...scriptArgs], { stdio: ["ignore", "pipe", "pipe"] });
  let out = "";
  child.stdout.on("data", (d) => (out += d));
  child.stderr.on("data", (d) => (out += d));
  child.on("close", (code) => {
    busy = false;
    const useful = out
      .split("\n")
      .filter((l) => /Done:|written|Fatto|conflitt|CONFLITTO|Web edits found|No web edits|Nothing to commit|Error|non riesco/i.test(l))
      .map((l) => l.replace(/\x1b\[[0-9;]*m/g, "").trim())
      .filter(Boolean);
    (useful.length ? useful : [code === 0 ? "ok" : "errore (codice " + code + ")"]).forEach((l) => log("  " + l));
    if (code !== 0) log("  qualcosa non è andato: riproverò al prossimo giro. Per i dettagli usa: npm run pubblica");
  });
}

// anything that changes a note or a picture counts; Obsidian's own files do not
const IGNORED = /(^|[\\/])(\.obsidian|\.trash|\(0\) Template)([\\/]|$)|desktop\.ini|\.foldermania|~$/i;
fs.watch(vault, { recursive: true }, (_event, file) => {
  if (!file || IGNORED.test(file)) return;
  if (!/\.(md|png|jpe?g|webp|gif|svg|avif)$/i.test(file)) return;
  dirtyAt = Date.now();
});

setInterval(() => {
  if (busy) return;
  if (dirtyAt && Date.now() - dirtyAt >= QUIET_MS) {
    dirtyAt = 0;
    run("Il vault è cambiato e sei fermo da 3 minuti: pubblico…", []);
  }
}, 30 * 1000);

setInterval(() => {
  if (!busy && !dirtyAt) run("Controllo le modifiche fatte dal sito…", ["--pull-only"]);
}, PULL_EVERY_MS);

log(`In ascolto su ${vault}`);
log("Controllo il sito ogni 5 minuti e pubblico quando smetti di modificare per 3 minuti. Ctrl+C per fermare.");
run("Controllo iniziale…", ["--pull-only"]);
