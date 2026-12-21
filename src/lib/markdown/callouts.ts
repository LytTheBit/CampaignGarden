import { visit } from "unist-util-visit";
import type { Blockquote, Paragraph, Root } from "mdast";

const CALLOUT_RE = /^\[!([\w-]+)(?:\|([^\]]*))?\]([+-])?[ \t]*([^\n]*)(?:\n|$)/;

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * Obsidian callouts: `> [!warning] Title` becomes a styled box, and
 * `> [!infobox|right]` becomes the Wikipedia-style side panel.
 */
export function remarkCallouts() {
  return (tree: Root) => {
    visit(tree, "blockquote", (node: Blockquote) => {
      const first = node.children[0];
      if (!first || first.type !== "paragraph") return;
      const text = first.children[0];
      if (!text || text.type !== "text") return;
      const match = CALLOUT_RE.exec(text.value);
      if (!match) return;

      const [whole, rawType, meta, , rawTitle] = match;
      const type = rawType.toLowerCase() === "master" ? "dm" : rawType.toLowerCase();
      text.value = text.value.slice(whole.length);
      if (!text.value) first.children.shift();
      if (first.children.length === 0) node.children.shift();

      if (type === "infobox") {
        const side = meta?.trim() === "left" ? "left" : "right";
        node.data = {
          hName: "aside",
          hProperties: { className: ["infobox", `infobox-${side}`] },
        };
        return;
      }

      const title: Paragraph = {
        type: "paragraph",
        data: { hProperties: { className: ["callout-title"] } },
        children: [{ type: "text", value: rawTitle.trim() || (type === "dm" ? "Solo DM" : capitalize(type)) }],
      };
      node.children.unshift(title);
      node.data = {
        hName: "div",
        hProperties: { className: ["callout", `callout-${type}`] },
      };
    });
  };
}
