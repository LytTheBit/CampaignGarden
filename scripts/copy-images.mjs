// Copies an image folder into public/img/user/, keeping its sub-folders.
//   npm run copy-images -- "C:\path\to\vault\(0) Immagini"
// The folder keeps its own name: "(0) Immagini" ends up in public/img/user/(0) Immagini.
// Files that are already there with the same size are skipped, so it is safe to run again.
import fs from "node:fs";
import path from "node:path";

const source = process.argv[2];
if (!source) {
  console.error('Usage: npm run copy-images -- "<path to the images folder>"');
  process.exit(1);
}
const from = path.resolve(source);
if (!fs.existsSync(from) || !fs.statSync(from).isDirectory()) {
  console.error(`Not a folder: ${from}`);
  process.exit(1);
}

const to = path.join("public", "img", "user", path.basename(from));
const IMAGE = /\.(png|jpe?g|webp|gif|svg|avif)$/i;
let copied = 0, skipped = 0, bytes = 0;

function walk(dir, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const a = path.join(dir, entry.name);
    const b = path.join(dest, entry.name);
    if (entry.isDirectory()) walk(a, b);
    else if (IMAGE.test(entry.name)) {
      const size = fs.statSync(a).size;
      if (fs.existsSync(b) && fs.statSync(b).size === size) { skipped++; continue; }
      fs.copyFileSync(a, b);
      copied++; bytes += size;
    }
  }
}

walk(from, to);
console.log(`${from}\n  -> ${path.resolve(to)}`);
console.log(`Copied ${copied} image(s) (${(bytes / 1048576).toFixed(1)} MB), skipped ${skipped} already present.`);
if (!path.basename(from).startsWith("(0)")) {
  console.log('Note: notes written for the old site refer to "(0) Immagini/..."; check the folder name if some images do not show.');
}
