import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import yaml from "js-yaml";
import { getViewer } from "@/lib/auth/viewer";
import { getVault } from "@/lib/content/vault";

export const dynamic = "force-dynamic";

type Table = Record<string, unknown>;

/** Page links for the Cosmo, resolved against what this visitor is allowed to see. */
export async function GET() {
  const viewer = await getViewer();
  const vault = await getVault(viewer.role);

  let config: { bodies?: Table; gods?: Table } = {};
  try {
    config = (yaml.load(fs.readFileSync(path.join(process.cwd(), "config", "cosmo-links.yaml"), "utf8")) ?? {}) as typeof config;
  } catch (err) {
    console.error("[cosmo] could not read config/cosmo-links.yaml:", err);
  }

  const resolve = (table: Table | undefined) =>
    Object.fromEntries(
      Object.entries(table ?? {}).flatMap(([key, target]) => {
        const note = typeof target === "string" ? vault.resolve(target) : undefined;
        return note ? [[key, note.isHome ? "/" : note.url]] : [];
      }),
    );

  return NextResponse.json(
    { bodies: resolve(config.bodies), gods: resolve(config.gods) },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
