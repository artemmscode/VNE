import express from "express";
import { randomBytes, createHash, timingSafeEqual, scrypt } from "node:crypto";
import { promisify } from "node:util";
import { DateTime } from "luxon";
import { rateLimit } from "express-rate-limit";
import {
  all,
  one,
  run,
  now,
  str,
  num,
  check,
  save,
  get,
  transaction,
  cities,
  select,
  unpack,
} from "./db.js";
import { sources, sync } from "./sync.js";
import { page } from "./search.js";
export const admin = express.Router();
const random = () => randomBytes(32).toString("hex"),
  hash = (s) => createHash("sha256").update(s).digest("hex");
export const cookie = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "strict",
  path: "/api/admin",
};
export const limit = (n, minutes = 1) =>
  rateLimit({
    windowMs: minutes * 60000,
    limit: n,
    message: { error: "Слишком часто. Попробуйте позже." },
  });
admin.post("/login", limit(8, 10), async (req, res) => {
  const user = one(
    "select * from admin_users where login=?",
    str(req.body.login),
  );
  const input = await promisify(scrypt)(
    typeof req.body.password === "string" && req.body.password.length <= 512
      ? req.body.password
      : "",
    user?.salt || random(),
    64,
  );
  check(
    user && timingSafeEqual(input, Buffer.from(user.hash, "hex")),
    "Неверный логин или пароль",
    401,
  );
  const sid = random(),
    csrf = random(),
    ttl = 8 * 3600000;
  run(
    "insert into admin_sessions values(?,?,?,?)",
    hash(sid),
    user.id,
    csrf,
    Date.now() + ttl,
  );
  res.cookie("vne", sid, { ...cookie, maxAge: ttl }).json({ csrf });
});
admin.use((req, res, next) => {
  const sid = req.headers.cookie?.match(/(?:^|; *)vne=([a-f0-9]{64})/)?.[1];
  const session =
    sid &&
    one(
      "select * from admin_sessions where hash=? and expires>?",
      hash(sid),
      Date.now(),
    );
  check(session, "Войдите в панель", 401);
  check(
    req.method === "GET" || session.csrf === req.get("X-CSRF-Token"),
    "Обновите страницу",
    403,
  );
  req.session = session;
  next();
});
admin.get("/session", (req, res) => res.json({ csrf: req.session.csrf }));
admin.post("/logout", (req, res) => {
  run("delete from admin_sessions where hash=?", req.session.hash);
  res.clearCookie("vne", cookie).json({ ok: true });
});
admin.get("/dashboard", (req, res) =>
  res.json({
    status: all(
      "select status name,count(*) count from events group by status",
    ),
    cities: all(
      "select name,count(e.id) count from cities c left join events e on e.cityId=c.id group by c.id",
    ),
    sources: all(
      "select name,count(e.id) count from sources s left join events e on e.source=s.id group by s.id",
    ),
    stats: one(
      "select (select count(*) from event_views) views,(select count(*) from outbound_clicks) clicks,(select count(*) from event_sources)-(select count(distinct eventId) from event_sources) duplicates",
    ),
    popular: all(
      "select title,(select count(*) from event_views where eventId=e.id) views,(select count(*) from outbound_clicks where eventId=e.id) clicks from events e order by views desc,clicks desc limit 8",
    ),
    logs: all("select * from source_sync_logs order by id desc limit 15"),
    reports: all(
      "select r.*,e.title from event_reports r join events e on r.eventId=e.id order by r.id desc limit 100",
    ),
  }),
);
const entries = () =>
  all(select + " order by e.id desc").map((r) => ({
    ...unpack(r),
    contact:
      one("select contact from event_submissions where eventId=?", r.id)
        ?.contact || "",
  }));
admin.get("/events", (req, res) => {
  const q = req.query;
  res.json(
    page(
      entries().filter(
        (e) =>
          (!q.status || q.status === e.status) &&
          (!q.city || e.citySlug === q.city) &&
          (!q.source || e.source === q.source) &&
          (!q.q || e.title.toLowerCase().includes(String(q.q).toLowerCase())),
      ),
      q,
    ),
  );
});
function edit(id, b) {
  const old = id ? get(id) : {};
  check(old, "Нет такого события", 404);
  const lock =
    id &&
    (one("select locked from events where id=?", id).locked ||
      Object.keys(b).some((k) => k !== "status" && k !== "contact") ||
      ["pending", "archived", "cancelled"].includes(b.status));
  const event = save(
    {
      ...old,
      ...b,
      lastSyncedAt: old.lastSyncedAt,
      externalId: old.externalId,
    },
    old.source,
    id,
    !!lock,
  );
  if (
    b.contact !== undefined &&
    (b.contact || old.source === "submission" || id)
  )
    run(
      "insert into event_submissions(eventId,contact) values(?,?) on conflict(eventId) do update set contact=excluded.contact",
      event.id,
      str(b.contact),
    );
  return event;
}
admin.post("/events", (req, res) =>
  res.status(201).json(transaction(() => edit(null, req.body))),
);
admin.patch("/events/:id", (req, res) =>
  res.json(transaction(() => edit(req.params.id, req.body))),
);
admin.delete("/events/:id", (req, res) => {
  check(
    run("delete from events where id=?", req.params.id).changes,
    "Событие не найдено",
    404,
  );
  res.sendStatus(204);
});
admin.get("/submissions", (req, res) =>
  res.json(
    page(
      all(
        "select s.*,e.title,e.status from event_submissions s join events e on e.id=s.eventId where s.consentAt is not null order by s.id desc",
      ),
      req.query,
    ),
  ),
);
admin.patch("/submissions/:id", (req, res) => {
  const row = one(
    "select eventId from event_submissions where id=?",
    req.params.id,
  );
  check(row, "Нет заявки", 404);
  res.json(transaction(() => edit(row.eventId, req.body)));
});
admin.get("/cities", (req, res) => res.json(cities()));
function city(req, res) {
  let id = req.params.id,
    old = id ? one("select * from cities where id=?", id) : { active: 1 };
  check(old, "Город не найден", 404);
  const x = { ...old, ...req.body },
    fields = [
      str(x.name),
      str(x.slug),
      num(x.latitude, -90, 90),
      num(x.longitude, -180, 180),
      str(x.timezone),
      +!!x.active,
    ];
  check(
    fields[0] &&
      /^[a-z0-9-]+$/.test(fields[1]) &&
      fields[2] != null &&
      fields[3] != null &&
      fields[4] &&
      DateTime.now().setZone(fields[4]).isValid,
    "Проверьте город, slug, координаты и часовой пояс",
  );
  if (id)
    run(
      "update cities set name=?,slug=?,latitude=?,longitude=?,timezone=?,active=? where id=?",
      ...fields,
      id,
    );
  else
    id = run(
      "insert into cities(name,slug,latitude,longitude,timezone,active) values(?,?,?,?,?,?)",
      ...fields,
    ).lastInsertRowid;
  res.json(one("select * from cities where id=?", id));
}
admin.post("/cities", city);
admin.patch("/cities/:id", city);
admin.get("/sources", (req, res) => res.json(sources()));
admin.patch("/sources/:id", (req, res) => {
  let s = sources().find((r) => r.id === req.params.id);
  check(s?.automatic, "Источник не поддерживает автоимпорт");
  let b = { ...s, ...req.body };
  check(!b.enabled || s.configured, "Сначала настройте .env");
  check(
    Array.isArray(b.cities) &&
      b.cities.every((id) => cities().some((c) => c.id === id)) &&
      (!b.enabled || b.cities.length),
    "Укажите города",
  );
  run(
    "update sources set enabled=?,trusted=?,intervalHours=?,cities=? where id=?",
    +!!b.enabled,
    +!!b.trusted,
    num(b.intervalHours, 1, 8760) || 6,
    JSON.stringify(b.cities),
    s.id,
  );
  res.json({ ok: true });
});
admin.post("/sources/:id/sync", async (req, res) =>
  res.json(await sync(req.params.id)),
);
admin.get("/sources/:id/logs", (req, res) =>
  res.json(
    page(
      all(
        "select * from source_sync_logs where source=? order by id desc",
        req.params.id,
      ),
      req.query,
    ),
  ),
);
