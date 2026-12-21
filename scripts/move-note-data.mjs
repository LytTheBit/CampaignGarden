#!/usr/bin/env node
// Carries comments, page owners and edit proposals over to the new path of pages that moved or were
// merged in the vault. On the site a page is identified by its path, so without this a moved page
// starts again without its comments.
//
//   npm run move:note-data               preview: how many rows each move would touch, writes nothing
//   npm run move:note-data -- --apply    asks for confirmation, then updates the database
//   npm run move:note-data -- --apply --yes
//
// The list of moves is config/path-moves.yaml (old path -> new path, without ".md"). Add a line there
// whenever you move or rename pages in the vault, and run this BEFORE `sync:vault --prune`.
// Order: pull:edits -> move:note-data -> sync:vault -- --apply --prune --push
import fs from "node:fs";
import readline from "node:readline";
import yaml from "js-yaml";
import { createClient } from "@supabase/supabase-js";

const args = process.argv.slice(2);
const APPLY = args.includes("--apply");

function env(key) {
  if (process.env[key]) return process.env[key];
  try {
    const line = fs.readFileSync(".env.local", "utf8").split(/\r?\n/).find((l) => l.startsWith(key + "="));
    return line ? line.slice(key.length + 1).trim().replace(/^["']|["']$/g, "") : undefined;
  } catch {
    return undefined;
  }
}
const url = env("NEXT_PUBLIC_SUPABASE_URL");
const key = env("SUPABASE_SERVICE_ROLE_KEY");
if (!url || !key) {
  console.error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are needed (in .env.local).");
  process.exit(1);
}
const db = createClient(url, key, { auth: { persistSession: false } });

const doc = yaml.load(fs.readFileSync("config/path-moves.yaml", "utf8")) ?? {};
const moves = Object.entries(doc.moves ?? {}).filter(([from, to]) => from !== to);
if (moves.length === 0) {
  console.log("config/path-moves.yaml has no moves.");
  process.exit(0);
}

// table -> does the path belong to a primary key together with another column?
const TABLES = ["comments", "note_revisions", "note_owners"];

async function count(table, path) {
  const { count: n, error } = await db.from(table).select("*", { count: "exact", head: true }).eq("note_path", path);
  if (error) throw new Error(`${table}: ${error.message}`);
  return n ?? 0;
}

const plan = [];
for (const [from, to] of moves) {
  const counts = {};
  for (const t of TABLES) counts[t] = await count(t, from);
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  if (total > 0) plan.push({ from, to, counts, total });
}

console.log(`Moves in config/path-moves.yaml: ${moves.length}`);
if (plan.length === 0) {
  console.log("No comments, owners or proposals are attached to the old paths: nothing to do.");
  process.exit(0);
}
console.log(`\nWith data attached (${plan.length}):`);
for (const p of plan) console.log(`  ${p.from}\n    -> ${p.to}   ${TABLES.map((t) => `${t}: ${p.counts[t]}`).join(", ")}`);

if (!APPLY) {
  console.log("\nPreview only. Run with --apply to update the database.");
  process.exit(0);
}
if (!args.includes("--yes")) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const answer = await new Promise((r) => rl.question("\nMove this data to the new paths? (s/N) ", r));
  rl.close();
  if (!/^(s|si|sì|y|yes)$/i.test(answer.trim())) {
    console.log("Cancelled, nothing changed.");
    process.exit(0);
  }
}

for (const p of plan) {
  for (const t of TABLES) {
    if (!p.counts[t]) continue;
    if (t === "note_owners") {
      // (note_path, user_id) is the primary key: an owner already present on the new path is kept, the old row is dropped
      const { data: rows } = await db.from(t).select("user_id").eq("note_path", p.from);
      for (const r of rows ?? []) {
        const { data: exists } = await db.from(t).select("user_id").eq("note_path", p.to).eq("user_id", r.user_id).maybeSingle();
        if (exists) await db.from(t).delete().eq("note_path", p.from).eq("user_id", r.user_id);
        else await db.from(t).update({ note_path: p.to }).eq("note_path", p.from).eq("user_id", r.user_id);
      }
    } else {
      const { error } = await db.from(t).update({ note_path: p.to }).eq("note_path", p.from);
      if (error) console.error(`  ${t} (${p.from}): ${error.message}`);
    }
  }
  console.log(`  moved: ${p.from} -> ${p.to}`);
}
console.log("\nDone. Next: npm run sync:vault -- --apply --prune --push");
