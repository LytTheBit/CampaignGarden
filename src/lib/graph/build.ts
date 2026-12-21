import { displayTitle } from "@/lib/content/title";
import type { Vault } from "@/lib/content/vault";

export interface GraphNode {
  id: string; // note path: stable id
  title: string;
  url: string;
  /** Top-level folder, used for the colour and the filter. "Home" for the home page. */
  group: string;
  /** Number of links in and out. */
  degree: number;
}

export interface GraphData {
  nodes: GraphNode[];
  /** [source index, target index] into `nodes`. */
  edges: [number, number][];
  /** Group names, most pages first. */
  groups: string[];
}

/**
 * The link graph of the pages a role can see: one node per page, one edge per [[link]]
 * (pages linking each other twice count once). Built from the vault's backlinks, so it follows
 * exactly the same rules as the "pages that link here" list: embeds are not links, links in
 * properties are, and hidden pages never appear.
 */
export function buildGraph(vault: Vault): GraphData {
  const index = new Map<string, number>();
  const nodes: GraphNode[] = vault.notes.map((n, i) => {
    index.set(n.path, i);
    const place = n.location ?? n.path;
    return {
      id: n.path,
      title: displayTitle(n.title),
      url: n.url,
      group: n.isHome ? "Home" : place.includes("/") ? place.split("/")[0] : "Altro",
      degree: 0,
    };
  });

  const edges: [number, number][] = [];
  const seen = new Set<string>();
  for (const [targetPath, sources] of vault.backlinks) {
    const t = index.get(targetPath);
    if (t === undefined) continue;
    for (const source of sources) {
      const s = index.get(source.path);
      if (s === undefined || s === t) continue;
      const key = s < t ? `${s}-${t}` : `${t}-${s}`;
      if (seen.has(key)) continue;
      seen.add(key);
      edges.push([s, t]);
      nodes[s].degree++;
      nodes[t].degree++;
    }
  }

  const counts = new Map<string, number>();
  nodes.forEach((n) => counts.set(n.group, (counts.get(n.group) ?? 0) + 1));
  const groups = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([g]) => g);
  return { nodes, edges, groups };
}
