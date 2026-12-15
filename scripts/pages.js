import {
  mkdirSync,
  readdirSync,
  writeFileSync,
  readFileSync,
  mkdtempSync,
} from "node:fs";
import { join, dirname } from "node:path";
import { tmpdir } from "node:os";

// Never open the operator's database during publication.
process.env.DATA_DIR = mkdtempSync(join(tmpdir(), "vne-pages-"));
const { rows } = await import("./demo.js");
const { cities, categories } = await import("../server/db.js");
const { search } = await import("../server/search.js");
const base = "/VNE";
const out = "dist" + base;
function write(name, content) {
  const target = join(out, name);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, content);
}
const read = (path) => readFileSync(path, "utf8");
const events = search({ source: "demo", limit: 100 }).items.map((e) => {
  const [, , day, hour] = rows[(e.id - 1) % rows.length];
  return {
    ...e,
    slug: e.citySlug + "-" + e.category + "-" + e.id,
    imageUrl: base + e.imageUrl,
    day,
    hour,
  };
});
if (
  events.length !== cities().length * rows.length ||
  events.some((e) => !e.demo)
)
  throw Error("Неверный демокаталог");
write(".nojekyll", "");
write(
  "js/data.js",
  "export const catalog=" +
    JSON.stringify({
      cities: cities(),
      categories,
      sources: [{ id: "demo", name: "Демо" }],
      events,
    }),
);
const html = read("public/index.html")
  .replace(
    '<html lang="ru">',
    '<html lang="ru" data-pages="' + base + '"><!-- VNE GitHub Pages -->',
  )
  .replaceAll('href="/', 'href="' + base + "/")
  .replaceAll('src="/', 'src="' + base + "/")
  .replace("<head>", '<head><meta name="robots" content="noindex">');
for (const route of [
  "",
  "search",
  "map",
  "favorites",
  "profile",
  "privacy",
  ...events.map((e) => "event/" + e.slug),
])
  write(join(route, "index.html"), html);
write(
  "css/main.css",
  read("public/css/main.css").replaceAll(
    "url(/fonts/",
    "url(" + base + "/fonts/",
  ),
);
for (const name of ["app", "map", "ui", "rank"])
  write("js/" + name + ".js", read("public/js/" + name + ".js"));
write("js/catalog.js", read("scripts/catalog.js"));
for (const [source, folder] of [
  ["public/assets", "assets"],
  ["node_modules/leaflet/dist/images", "leaflet/images"],
]) {
  for (const file of readdirSync(source))
    if (/\.(png|webp|svg)$/.test(file))
      write(join(folder, file), readFileSync(join(source, file)));
}
for (const [target, file] of Object.entries({
  "js/luxon.js": "luxon/build/es6/luxon.mjs",
  "icons/lucide.min.js": "lucide/dist/umd/lucide.min.js",
  "leaflet/leaflet.js": "leaflet/dist/leaflet.js",
  "leaflet/leaflet.css": "leaflet/dist/leaflet.css",

  "cluster/MarkerCluster.Default.css":
    "leaflet.markercluster/dist/MarkerCluster.Default.css",
  "cluster/leaflet.markercluster-global.js":
    "leaflet.markercluster/dist/leaflet.markercluster-global.js",
  "licenses/leaflet.txt": "leaflet/LICENSE",
  "licenses/luxon.txt": "luxon/LICENSE.md",
  "licenses/inter.txt": "@fontsource-variable/inter/LICENSE",
  "licenses/lucide.txt": "lucide/LICENSE",
}))
  write(target, readFileSync("node_modules/" + file));
for (const lang of ["latin", "cyrillic"]) {
  const font = "inter-" + lang + "-wght-normal.woff2";
  write(
    "fonts/" + font,
    readFileSync("node_modules/@fontsource-variable/inter/files/" + font),
  );
}
write("licenses/markercluster.txt", read("scripts/markercluster-license.txt"));
console.log(out, events.length, "событий");
