import test, { after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID, scryptSync } from "node:crypto";
process.env.DATA_DIR = mkdtempSync(join(tmpdir(), "vne-test-"));
process.env.PORT = String(32000 + Math.floor(Math.random() * 8000));
process.env.NODE_ENV = "test";
const { server } = await import("../server/index.js");
const { run, one, get, save, archive, cities } =
  await import("../server/db.js");
const { ingest, sync } = await import("../server/sync.js");
after(() => server.close());
const url = "http://127.0.0.1:" + process.env.PORT;
const req = (path, body, method = body ? "POST" : "GET", headers = {}) =>
  fetch(url + "/api/" + path, {
    method,
    headers: { "Content-Type": "application/json", ...headers },
    body: body && JSON.stringify(body),
    redirect: "manual",
  });
const sample = {
  title: "Музыка",
  category: "live",
  startDate: "2035-02-01T22:00",
  cityId: 1,
  tags: ["Jazz"],
  venue: "Клуб",
  description: "Соло",
  priceMin: 300,
  contact: "test@example.org",
  rights: true,
  consent: true,
};
const password = randomUUID();
run(
  "insert into admin_users(login,salt,hash) values(?,?,?)",
  "test",
  "salt",
  scryptSync(password, "salt", 64).toString("hex"),
);
test("Города и категории", async () => {
  assert.equal((await (await req("cities")).json()).length, 3);
  assert.equal((await (await req("categories")).json()).length, 14);
});
test("Закрытая панель, заявка, публикация, поиск, HTML, обложка, переход и выход", async () => {
  assert.equal((await req("admin/dashboard")).status, 401);
  assert.equal((await req("submissions", sample)).status, 201);
  assert.equal((await (await req("events")).json()).total, 0);
  const auth = await req("admin/login", { login: "test", password });
  const headers = {
    Cookie: auth.headers.get("set-cookie").split(";")[0],
    "X-CSRF-Token": (await auth.json()).csrf,
  };
  const call = (p, b, m) => req("admin/" + p, b, m, headers);
  assert.equal((await call("dashboard")).status, 200);
  const sub = (await (await call("submissions")).json()).items[0];
  assert.equal(sub.status, "pending");
  const published = await call(
    "submissions/" + sub.id,
    { status: "published", ticketUrl: "https://example.org/ticket" },
    "PATCH",
  );
  assert.equal(published.status, 200);
  const e = await published.json();
  assert.equal(e.startDate, "2035-02-01T19:00:00.000Z");
  assert.equal(e.contact, undefined);
  assert.equal(
    (
      await (
        await req("search?q=jazz&category=live&max=350&city=moscow")
      ).json()
    ).total,
    1,
  );
  assert.equal((await (await req("events?city=omsk")).json()).total, 0);
  assert.match(
    await (await fetch(url + "/event/" + e.slug)).text(),
    /schema.org/,
  );
  assert.equal(
    (await fetch(url + "/go/" + e.id, { redirect: "manual" })).status,
    302,
  );
  const r = await fetch(url + "/api/admin/uploads", {
    method: "POST",
    headers: { ...headers, "Content-Type": "image/webp" },
    body: readFileSync("public/assets/0s.webp"),
  });
  assert.equal(r.status, 201);
  assert.equal((await fetch(url + (await r.json()).url)).status, 200);
  const created = await call("events", sample);
  assert.equal(created.status, 201);
  const id = (await created.json()).id;
  assert.equal(
    (await call("events/" + id, { title: "Поправка" }, "PATCH")).status,
    200,
  );
  assert.equal((await call("events/" + id, {}, "DELETE")).status, 204);
  await call("logout", {});
  assert.equal((await call("events")).status, 401);
});
test("Повтор, связь источников, правка, отмена и архив", () => {
  const city = cities()[0],
    s = { id: "json", trusted: 1 },
    row = { ...sample, title: "Новая дата", externalId: "a" };
  const publish = (x) => ingest(s, city, [{ ...row, ...x }]);
  publish({});
  publish({ priceMin: 500 });
  const id = one("select id from events where source='json'").id;
  assert.equal(get(id).priceMin, 500);
  assert.equal(ingest({ id: "rss" }, city, [row]).duplicates, 1);
  assert.equal(one("select count(*) n from event_sources").n, 2);
  publish({ status: "cancelled" });
  assert.equal(get(id).status, "cancelled");
  save({ ...get(id), title: "Ручная правка" }, "json", id, true);
  publish({});
  assert.equal(get(id).title, "Ручная правка");
  const past = save({
    ...sample,
    startDate: "2020-01-01T10:00",
    status: "published",
  });
  archive();
  assert.equal(get(past.id).status, "archived");
});
test("Сбой фида сохраняет базу и фиксируется в журнале", async () => {
  process.env.JSON_URL = "invalid";
  run("update sources set enabled=1 where id='json'");
  const r = await sync("json");
  assert.ok(r.error);
  assert.ok(one("select * from source_sync_logs where error is not null"));
  assert.ok(one("select id from events where source='json'"));
});
test("JSON и RSS — парсинг, категория, часовой пояс и отсутствие выдуманной цены", async () => {
  const json = (await import("../server/sources/json.js")).default;
  const rss = (await import("../server/sources/rss.js")).default;
  const city = cities()[2];
  const data = {
    externalId: "concert-17",
    title: "Двор",
    category: "Концерты",
    startDate: "2035-02-01T22:00",
    city: "Омск",
  };
  const xml =
    "<rss><channel><item><guid>concert-17</guid><title>Двор</title><category>Концерты</category><startDate>2035-02-01T22:00</startDate><city>Омск</city></item></channel></rss>";
  for (const [adapter, body] of [
    [json, JSON.stringify({ events: [data] })],
    [rss, xml],
  ]) {
    const rows = await adapter.fetchEvents(city, {
      url: "https://example.org/{city}",
      read: async (url) => {
        assert.equal(url, "https://example.org/omsk");
        return body;
      },
    });
    const event = adapter.validateEvent(adapter.normalizeEvent(rows[0], city));
    assert.equal(event.category, "live");
    assert.equal(event.details.priceMin, null);
    assert.equal(event.details.isFree, null);
    assert.equal(event.startDate, "2035-02-01T16:00:00.000Z");
  }
});
test("Изменение города, статус, метки и отчёты", async () => {
  const auth = await req("admin/login", { login: "test", password });
  const headers = {
    Cookie: auth.headers.get("set-cookie").split(";")[0],
    "X-CSRF-Token": (await auth.json()).csrf,
  };
  const add = await req(
    "admin/cities",
    {
      name: "Казань",
      slug: "kazan",
      latitude: 55.79,
      longitude: 49.12,
      timezone: "Europe/Moscow",
    },
    "POST",
    headers,
  );
  const c = await add.json();
  assert.ok(c.id);
  const e = save({
    ...sample,
    cityId: c.id,
    status: "published",
    promoted: true,
    advertiser: "Тест",
    position: 1,
  });
  assert.equal(e.ad, true);
  assert.equal((await req("analytics/view", { eventId: e.id })).status, 204);
  assert.equal(
    (await req("reports", { eventId: e.id, message: "Уточните дату" })).status,
    201,
  );
  assert.equal(
    (await req("admin/cities/" + c.id, { active: false }, "PATCH", headers))
      .status,
    200,
  );
  assert.equal((await (await req("events?city=kazan")).json()).total, 0);
});
