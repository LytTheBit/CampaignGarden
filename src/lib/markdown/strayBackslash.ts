import { visit } from "unist-util-visit";
import type { Paragraph, Root } from "mdast";

/**
 * Obsidian authors often stack lone "\" lines to push content down (e.g. to line up a
 * header with an infobox). In CommonMark every "\" before a newline is a hard break, but the
 * LAST one has nothing after it, so it would show up as a literal backslash.
 * This drops that final backslash and keeps the line it was holding open.
 */
export function remarkStrayBackslash() {
  return (tree: Root) => {
    visit(tree, "paragraph", (node: Paragraph) => {
      const last = node.children[node.children.length - 1];
      if (!last || last.type !== "text" || !last.value.endsWith("\\")) return;
      const stripped = last.value.slice(0, -1);
      // A zero-width space keeps the preceding <br> from collapsing at the end of the block.
      last.value = stripped.trim() === "" ? "\u200b" : stripped;
    });
  };
}
