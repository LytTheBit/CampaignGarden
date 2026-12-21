// Writes src/generated/image-index.json: the list of images in public/img/user/.
// On Vercel the serverless functions cannot see the public/ folder (it is served from the CDN),
// so the site reads this list, bundled with the code, to resolve ![[image.png]] by file name.
// Runs by itself before `dev`, `build` and `typecheck`.
import fs from "node:fs";
import path from "node:path";

const root = path.join("public", "img", "user");
const IMAGE = /\.(png|jpe?g|webp|gif|svg|avif)$/i;
const files = fs.existsSync(root)
  ? fs
      .readdirSync(root, { recursive: true })
      .filter((f) => IMAGE.test(f))
      .map((f) => f.split(path.sep).join("/").normalize("NFC"))
      .sort()
  : [];

fs.mkdirSync(path.join("src", "generated"), { recursive: true });
fs.writeFileSync(path.join("src", "generated", "image-index.json"), JSON.stringify({ files }));
console.log(`image index: ${files.length} image(s)`);
