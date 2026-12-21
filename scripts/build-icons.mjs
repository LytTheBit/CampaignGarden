// Writes src/generated/tabler-icons.json: the SVG of every Tabler icon named in
// config/icons.yaml and config/note-types.yaml (only those, so the bundle stays small).
// Runs by itself before `dev`, `build` and `typecheck`. Needs the dev dependency @tabler/icons.
import fs from "node:fs";
import path from "node:path";
import yaml from "js-yaml";

const read = (file) => {
  try {
    return yaml.load(fs.readFileSync(path.join("config", file), "utf8")) ?? {};
  } catch {
    return {};
  }
};

const names = new Set(["folder", "chevron-down", "topology-star-3", "search", "x", "zoom-scan", "typography", "link-off", "filter", "send", "link", "eye-off", "world-upload", "lock", "check"]); // used by the site itself
const icons = read("icons.yaml");
if (typeof icons.defaultFolder === "string") names.add(icons.defaultFolder);
Object.values(icons.folders ?? {}).forEach((n) => typeof n === "string" && names.add(n.trim()));
Object.values(read("note-types.yaml").types ?? {}).forEach((t) => typeof t?.icon === "string" && names.add(t.icon.trim()));
(read("reveal.yaml").categories ?? []).forEach((c) => typeof c?.icon === "string" && names.add(c.icon.trim())); // "Rivelazioni" panel

const dir = path.join("node_modules", "@tabler", "icons", "icons", "outline");
const out = {};
const missing = [];
for (const name of [...names].sort()) {
  const file = path.join(dir, `${name}.svg`);
  if (!/^[a-z0-9-]+$/.test(name) || !fs.existsSync(file)) {
    missing.push(name);
    continue;
  }
  // Keep only the drawing (the <path>, <circle>... inside <svg>), minus the invisible bounding box.
  const svg = fs.readFileSync(file, "utf8");
  const inner = svg
    .replace(/^[\s\S]*?<svg[^>]*>/, "")
    .replace(/<\/svg>\s*$/, "")
    .replace(/<path stroke="none" d="M0 0h24v24H0z" fill="none"\s*\/>/, "")
    .replace(/\s+/g, " ")
    .trim();
  out[name] = inner;
}

fs.mkdirSync(path.join("src", "generated"), { recursive: true });
fs.writeFileSync(path.join("src", "generated", "tabler-icons.json"), JSON.stringify(out));
console.log(`icons: ${Object.keys(out).length} icon(s)`);
if (missing.length) {
  console.warn(`icons: not found in Tabler Icons (check the name on https://tabler.io/icons): ${missing.join(", ")}`);
}
