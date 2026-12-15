import { DatabaseSync } from "node:sqlite";
import { readFileSync, mkdirSync } from "node:fs";
import { DateTime } from "luxon";
import { randomUUID } from "node:crypto";
export const dir = process.env.DATA_DIR || "data";
mkdirSync(dir + "/uploads", { recursive: true });
const db = new DatabaseSync(dir + "/vne.sqlite");
db.exec(
  "PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000",
);
export const all = (sql, ...args) => db.prepare(sql).all(...args),
  one = (sql, ...args) => db.prepare(sql).get(...args),
  run = (sql, ...args) => db.prepare(sql).run(...args);
export function transaction(fn) {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = fn();
    db.exec("COMMIT");
    return result;
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}
if (!one("pragma user_version").user_version)
  transaction(() =>
    db.exec(readFileSync(new URL("./schema.sql", import.meta.url), "utf8")),
  );
export const now = () => new Date().toISOString();
export function check(value, message = "Проверьте поля формы", status = 400) {
  if (!value) throw Object.assign(new Error(message), { status });
}
export function str(v, max = 250) {
  if (v == null) return "";
  check(typeof v === "string" && v.length <= max);
  return v.trim();
}
export function num(v, min = 0, max = 1e9) {
  if (v == null || v === "") return null;
  check(
    ["number", "string"].includes(typeof v) &&
      Number.isFinite(+v) &&
      +v >= min &&
      +v <= max,
    "Число вне диапазона",
  );
  return +v;
}
export function link(v) {
  if (!v) return null;
  check(URL.canParse(str(v, 2048)), "Некорректная ссылка");
  let u = new URL(v);
  check(
    u.protocol === "https:" && !u.username && !u.password,
    "Допустимы только ссылки HTTPS",
  );
  return u.href;
}
export const cities = () => all("select * from cities"),
  categories = all("select * from categories");
export const select = `select e.*,c.name city,c.slug citySlug,c.timezone,o.name organizer,s.name sourceName,(select count(*) from event_views where eventId=e.id) views from events e join cities c on c.id=e.cityId join sources s on s.id=e.source left join organizers o on e.organizerId=o.id`;
export function unpack(row) {
  if (!row) return;
  const { details, locked, fingerprint, organizerId, ...e } = row;
  let d = JSON.parse(details),
    active =
      d.promoted &&
      (!d.promoFrom || d.promoFrom <= now()) &&
      (!d.promoTo || d.promoTo >= now());
  return { ...e, ...d, demo: e.source === "demo", ad: !!active };
}
export const get = (id) => unpack(one(select + " where e.id=?", id));
export const visible =
  " c.active=1 and e.status='published' and coalesce(e.endDate,e.startDate)>=? ";
export function archive() {
  run(
    "update events set status='archived' where status in ('published','pending') and coalesce(endDate,startDate)<?",
    now(),
  );
  run("delete from admin_sessions where expires<?", Date.now());
}
export const norm = (s) =>
  String(s)
    .toLowerCase()
    .replaceAll("ё", "е")
    .replace(/[^a-zа-я0-9]/g, "");
export function prepare(x) {
  const city = cities().find((c) => c.id === +x.cityId);
  check(city, "Выберите город");
  const date = (v) => {
    if (!v) return null;
    let t = DateTime.fromISO(str(v), { zone: city.timezone });
    check(t.isValid && v.includes("T"), "Укажите дату и время");
    return t.toUTC().toISO();
  };
  let title = str(x.title, 160),
    category = str(x.category),
    startDate = date(x.startDate),
    endDate = date(x.endDate),
    status = x.status || "pending";
  check(
    title && startDate && categories.some((c) => c.id === category),
    "Нужны название, дата и категория",
  );
  check(!endDate || endDate > startDate, "Проверьте окончание события");
  check(
    ["pending", "published", "rejected", "cancelled", "archived"].includes(
      status,
    ),
  );
  check(
    !x.ticketUrl ||
      !process.env.TICKET_HOSTS ||
      process.env.TICKET_HOSTS.split(",").includes(
        new URL(link(x.ticketUrl)).hostname,
      ),
    "Билетный домен не в списке разрешённых",
  );
  const tags = [
    ...new Set(
      (Array.isArray(x.tags) ? x.tags : str(x.tags, 500).split(","))
        .map((t) => str(t, 48))
        .filter(Boolean),
    ),
  ];
  check(tags.length <= 30);
  let priceMin = num(x.priceMin),
    priceMax = num(x.priceMax);
  const isFree =
    x.isFree === true || x.isFree === "true" || (priceMin === 0 && !priceMax)
      ? true
      : priceMin === null && priceMax === null && x.isFree !== false
        ? null
        : false;
  if (isFree) priceMin = priceMax = 0;
  check(
    priceMax === null || priceMin === null || priceMax >= priceMin,
    "Проверьте диапазон цен",
  );
  check(x.imageUrl == null || typeof x.imageUrl === "string");
  const imageUrl = /^\/(uploads\/[\da-f-]{36}|assets\/\d+)\.webp$/.test(
    x.imageUrl,
  )
    ? str(x.imageUrl)
    : link(x.imageUrl);
  const details = {
    description: str(x.description, 10000),
    venue: str(x.venue),
    address: str(x.address, 500),
    latitude: num(x.latitude, -90, 90),
    longitude: num(x.longitude, -180, 180),
    ageRestriction: num(x.ageRestriction, 0, 99),
    tags,
    priceMin,
    priceMax,
    currency: "RUB",
    isFree,
    imageUrl,
    ticketUrl: link(x.ticketUrl),
    sourceUrl: link(x.sourceUrl),
    isFeatured: x.isFeatured === true,
    promoted: x.promoted === true,
    promoFrom: date(x.promoFrom),
    promoTo: date(x.promoTo),
    advertiser: str(x.advertiser),
    erid: str(x.erid),
    position: num(x.position, 1, 100),
    lastSyncedAt: x.lastSyncedAt || null,
    externalId: x.externalId || null,
  };
  check(
    (details.latitude === null) === (details.longitude === null),
    "Укажите обе координаты",
  );
  check(
    !details.promoted ||
      (details.advertiser &&
        (!details.promoTo ||
          !details.promoFrom ||
          details.promoTo > details.promoFrom)),
    "Проверьте рекламодателя и период",
  );
  return {
    title,
    category,
    cityId: city.id,
    startDate,
    endDate,
    status,
    organizer: str(x.organizer),
    details,
    fingerprint: [city.id, norm(title), norm(details.venue), startDate].join(
      "|",
    ),
  };
}
export function save(x, source = "manual", id = null, lock = false) {
  const {
    title,
    cityId,
    category,
    startDate,
    endDate,
    status,
    organizer,
    details,
    fingerprint,
  } = prepare(x);
  function ref(table, name) {
    if (!name) return null;
    run("insert or ignore into " + table + "(name) values(?)", name);
    return one("select id from " + table + " where name=?", name).id;
  }
  let values = [
    title,
    cityId,
    category,
    startDate,
    endDate,
    status,
    ref("organizers", organizer),
    JSON.stringify(details),
    fingerprint,
    now(),
    +lock,
  ];
  if (id) {
    run(
      "update events set title=?,cityId=?,category=?,startDate=?,endDate=?,status=?,organizerId=?,details=?,fingerprint=?,updatedAt=?,locked=? where id=?",
      ...values,
      id,
    );
    run("delete from event_tags where eventId=?", id);
  } else
    id = run(
      "insert into events(title,cityId,category,startDate,endDate,status,organizerId,details,fingerprint,updatedAt,locked,source,slug,createdAt) values(?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
      ...values,
      source,
      title.toLowerCase().replace(/[^а-яёa-z0-9]+/g, "-") +
        "-" +
        randomUUID().slice(0, 8),
      now(),
    ).lastInsertRowid;
  for (let tag of details.tags)
    run("insert into event_tags values(?,?)", id, ref("tags", tag));
  return get(id);
}
