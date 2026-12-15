import express from "express";
import helmet from "helmet";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import sharp from "sharp";
import {
  all,
  one,
  run,
  now,
  check,
  save,
  select,
  visible,
  unpack,
  dir,
  categories,
  str,
  transaction,
} from "./db.js";
import { search } from "./search.js";
import { admin, limit } from "./admin.js";
import { tick } from "./sync.js";
const app = express(),
  port = +process.env.PORT || 3000,
  base = process.env.PUBLIC_URL || "http://localhost:" + port;
if (process.env.TRUST_LOCAL_PROXY === "1") app.set("trust proxy", "loopback");
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        "img-src": ["'self'", "https:", "data:", "blob:"],
        "upgrade-insecure-requests": null,
        "script-src": ["'self'"],
      },
    },
    referrerPolicy: { policy: "strict-origin-when-cross-origin" },
    strictTransportSecurity: process.env.NODE_ENV === "production",
  }),
);
for (const [path, pkg] of Object.entries({
  leaflet: "leaflet/dist",
  cluster: "leaflet.markercluster/dist",
  icons: "lucide/dist/umd",
  fonts: "@fontsource-variable/inter/files",
}))
  app.use("/" + path, express.static("node_modules/" + pkg, { maxAge: "7d" }));
app.use("/uploads", express.static(dir + "/uploads", { maxAge: "30d" }));
app.use("/assets", express.static("public/assets", { maxAge: "7d" }));
app.use(express.static("public", { index: false }));
app.use(
  "/api",
  limit(400),
  express.json({ limit: "80kb" }),
  (req, res, next) => {
    res.set("Cache-Control", "no-store");
    if (req.method !== "GET") {
      check(
        req.path.endsWith("/uploads")
          ? req.is("image/*")
          : req.is("application/json") &&
              req.body &&
              typeof req.body === "object" &&
              !Array.isArray(req.body),
        "Неверный формат",
        415,
      );
      check(
        !req.get("origin") ||
          [base, req.protocol + "://" + req.get("host")].includes(
            req.get("origin"),
          ),
        "Недопустимый источник",
        403,
      );
    }
    next();
  },
);
app.use("/api/admin", admin);
const upload = [
  limit(12),
  express.raw({ type: "image/*", limit: "5mb" }),
  async (req, res) => {
    check(Buffer.isBuffer(req.body));
    const image = sharp(req.body, { limitInputPixels: 20000000 });
    const info = await image.metadata().catch(() => null);
    check(
      ["jpeg", "webp", "png"].includes(info?.format),
      "Нужен JPEG, PNG или WebP",
    );
    const file = randomUUID() + ".webp";
    await image
      .rotate()
      .resize({ width: 1600, withoutEnlargement: true })
      .webp()
      .toFile(dir + "/uploads/" + file);
    res.status(201).json({ url: "/uploads/" + file });
  },
];
app.post("/api/admin/uploads", ...upload);
app.post("/api/uploads", limit(6, 60), ...upload);
app.get("/api/cities", (req, res) =>
  res.json(all("select * from cities where active=1")),
);
app.get("/api/categories", (req, res) => res.json(categories));
app.get("/api/sources", (req, res) =>
  res.json(
    all(
      "select id,name,lastSuccess,error is not null unavailable from sources where enabled=1 or id in(select source from events where status='published')",
    ),
  ),
);
app.get(["/api/search", "/api/events", "/api/recommendations"], (req, res) =>
  res.json(
    search(
      req.path.endsWith("recommendations")
        ? { ...req.query, sort: "recommended" }
        : req.query,
    ),
  ),
);
function event(id, slug = false) {
  const e = unpack(
    one(
      select + " where " + visible + " and e." + (slug ? "slug" : "id") + "=?",
      now(),
      id,
    ),
  );
  check(e, "Событие не найдено", 404);
  return e;
}
app.get("/api/events/:slug", (req, res) =>
  res.json(event(req.params.slug, true)),
);
app.get("/api/events/:id/related", (req, res) => {
  let e = event(req.params.id);
  res.json(
    search({
      city: e.citySlug,
      sort: "recommended",
      likes: e.id,
      interests: e.tags.join(","),
      limit: 5,
    })
      .items.filter((x) => x.id !== e.id)
      .slice(0, 4),
  );
});
app.post("/api/submissions", limit(5, 60), (req, res) => {
  let x = req.body;
  check(
    x.consent === true &&
      x.rights === true &&
      !x.website &&
      str(x.contact) &&
      str(x.description, 10000) &&
      one("select id from cities where active=1 and id=?", +x.cityId),
    "Проверьте заявку и согласия",
  );
  transaction(() => {
    const e = save(
      {
        ...x,
        status: "pending",
        isFeatured: false,
        promoted: false,
        position: null,
        lastSyncedAt: null,
        externalId: null,
      },
      "submission",
    );
    check(e.startDate > now(), "Укажите будущую дату");
    run(
      "insert into event_submissions(eventId,contact,consentAt) values(?,?,?)",
      e.id,
      str(x.contact),
      now(),
    );
  });
  res.status(201).json({ ok: true });
});
app.post("/api/reports", limit(10, 60), (req, res) => {
  const msg = str(req.body.message, 1000);
  check(msg);
  run(
    "insert into event_reports(eventId,message,at) values(?,?,?)",
    event(+req.body.eventId).id,
    msg,
    now(),
  );
  res.status(201).json({ ok: true });
});
app.post("/api/analytics/view", limit(60), (req, res) => {
  run(
    "insert into event_views values(?,?)",
    event(+req.body.eventId).id,
    now(),
  );
  res.sendStatus(204);
});
app.get("/go/:id", limit(60), (req, res) => {
  const e = event(req.params.id);
  check(e.ticketUrl && !e.demo, "Билетов нет", 404);
  const u = new URL(e.ticketUrl);
  check(
    u.protocol === "https:" &&
      (!process.env.TICKET_HOSTS ||
        process.env.TICKET_HOSTS.split(",").includes(u.hostname)),
    "Домен не разрешён",
    403,
  );
  run("insert into outbound_clicks values(?,?)", e.id, now());
  res.redirect(u.href);
});
const html = readFileSync("public/index.html", "utf8"),
  esc = (v) =>
    String(v ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
app.get("/event/:slug", (req, res) => {
  const e = event(req.params.slug, true),
    url = base + "/event/" + encodeURIComponent(e.slug),
    image = e.imageUrl ? new URL(e.imageUrl, base).href : undefined,
    title = esc(e.title + " · " + e.city + " — VNE"),
    description = esc(e.description.slice(0, 160) || e.title);
  const schema = {
    "@context": "https://schema.org",
    "@type": "Event",
    name: e.title,
    startDate: e.startDate,
    endDate: e.endDate || undefined,
    description: e.description,
    image,
    url,
    location: {
      "@type": "Place",
      name: e.venue,
      address: [e.city, e.address].join(" "),
    },
  };
  const head = `<title>${title}</title><meta name="description" content="${description}"><meta property="og:title" content="${title}"><meta property="og:description" content="${description}"><meta property="og:url" content="${url}">${image ? '<meta property="og:image" content="' + esc(image) + '">' : ""}${e.demo ? '<meta name="robots" content="noindex">' : '<script type="application/ld+json">' + JSON.stringify(schema).replaceAll("<", "\\u003c") + "</script>"}`;
  const content = `<article><h1>${title}</h1>${e.demo ? "Демо · " : ""}${new Date(e.startDate).toLocaleString("ru", { timeZone: e.timezone })} · ${esc(e.venue)} ${esc(e.address)}<p>${esc(e.description)}</p>${image ? '<img width="400" src="' + esc(image) + '" alt="">' : ""}${e.ticketUrl ? '<a href="/go/' + e.id + '">Билеты</a>' : ""}</article>`;
  res.send(
    html
      .replace(/<title>.*?<\/title>/, () => head)
      .replace("<!--content-->", () => content),
  );
});
app.get("/robots.txt", (req, res) =>
  res
    .type("text")
    .send(
      "User-agent: *\nDisallow: /admin\nDisallow: /api/\nSitemap: " +
        base +
        "/sitemap.xml",
    ),
);
app.get("/sitemap.xml", (req, res) =>
  res
    .type("xml")
    .send(
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
        [
          "/",
          ...all(
            "select e.slug from events e join cities c on c.id=e.cityId where " +
              visible +
              " and source!='demo'",
            now(),
          ).map((e) => "/event/" + encodeURIComponent(e.slug)),
        ]
          .map((p) => "<url><loc>" + esc(base + p) + "</loc></url>")
          .join("") +
        "</urlset>",
    ),
);
app.get(
  [
    "/",
    "/search",
    "/map",
    "/favorites",
    "/profile",
    "/submit",
    "/privacy",
    "/admin",
  ],
  (req, res) => res.send(html),
);
app.use((req, res) => res.status(404).json({ error: "Не найдено" }));
app.use((err, req, res, next) => {
  const status = err.status || (/UNIQUE/.test(err.message) ? 409 : 500);
  if (status === 500) console.error(err.message);
  res
    .status(status)
    .json({
      error:
        status === 500
          ? "Ошибка сервера"
          : status === 409
            ? "Запись уже существует или занята"
            : status === 413
              ? "Слишком большой файл"
              : err.type
                ? "Проверьте формат данных"
                : err.message,
    });
});
tick();
setInterval(tick, 60000).unref();
export const server = app.listen(port, process.env.HOST || "127.0.0.1", () =>
  console.log("VNE", base),
);
