import json from "./sources/json.js";
import rss from "./sources/rss.js";
import timepad from "./sources/timepad.js";
import yandex from "./sources/yandex.js";
import vk from "./sources/vk.js";
import kudago from "./sources/kudago.js";
import {
  all,
  one,
  run,
  cities,
  save,
  transaction,
  check,
  now,
  archive,
  get,
} from "./db.js";
const adapters = { json, rss, timepad, yandex, vk, kudago },
  busy = new Set();
const config = (id) =>
  process.env[
    id === "timepad" ? "TIMEPAD_ORGANIZATIONS" : id.toUpperCase() + "_URL"
  ];
export function sources() {
  return all(
    "select s.*,(select count(*) from event_sources where source=s.id) imported from sources s",
  ).map((s) => ({
    ...s,
    cities: JSON.parse(s.cities),
    automatic: Object.hasOwn(adapters, s.id),
    configured: !!config(s.id),
    busy: busy.has(s.id),
  }));
}
export function ingest(s, city, rows, adapter = adapters[s.id]) {
  check(
    Array.isArray(rows) && rows.length <= 2000,
    "Ожидается до 2000 записей",
  );
  let imported = 0,
    duplicates = 0;
  transaction(() => {
    for (const raw of rows) {
      const x = adapter.normalizeEvent(raw, city);
      x.lastSyncedAt = now();
      const key = [s.id, x.externalId, city.id];
      const old = one(
        "select e.* from event_sources l join events e on e.id=l.eventId where l.source=? and l.externalId=? and l.cityId=?",
        ...key,
      );
      if (old && x.status === "cancelled")
        Object.assign(x, {
          ...get(old.id),
          status: "cancelled",
          lastSyncedAt: now(),
        });
      const data = adapter.validateEvent(x);
      const match =
        old ||
        one(
          "select * from events where fingerprint=? and source!='demo'",
          data.fingerprint,
        );
      let id = match?.id;
      if (!old && match) duplicates++;
      if (
        !match ||
        (old &&
          !old.locked &&
          old.source === s.id &&
          get(id).externalId === x.externalId)
      ) {
        if (x.status !== "cancelled")
          x.status =
            old && ["published", "rejected"].includes(old.status)
              ? old.status
              : s.trusted
                ? "published"
                : "pending";
        id = save(x, s.id, id).id;
        imported++;
      }
      run(
        "insert or replace into event_sources values(?,?,?,?,?,?)",
        ...key,
        id,
        data.details.sourceUrl,
        now(),
      );
    }
  });
  return { imported, duplicates };
}
export async function sync(id) {
  const s = sources().find((r) => r.id === id);
  check(s?.automatic && s.enabled && s.configured, "Подключите источник");
  check(!busy.has(id), "Уже синхронизируется", 409);
  busy.add(id);
  let imported = 0,
    duplicates = 0,
    errors = [];
  try {
    const selected = cities().filter(
      (c) => c.active && s.cities.includes(c.id),
    );
    if (!selected.length) errors.push("Нет активных городов");
    for (const city of selected)
      try {
        const rows = await adapters[id].fetchEvents(city, { url: config(id) });
        const result = ingest(s, city, rows);
        imported += result.imported;
        duplicates += result.duplicates;
      } catch (e) {
        errors.push(
          city.name +
            " — " +
            (e.status || /^HTTP \d+$/.test(e.message)
              ? e.message
              : e.code || "Ошибка загрузки или формата фида"),
        );
      }
    const at = now(),
      error = errors.join(", ") || null;
    run(
      "insert into source_sync_logs(source,at,imported,duplicates,error) values(?,?,?,?,?)",
      id,
      at,
      imported,
      duplicates,
      error,
    );
    run(
      "update sources set lastAttempt=?,lastSuccess=coalesce(?,lastSuccess),error=? where id=?",
      at,
      error ? null : at,
      error,
      id,
    );
    archive();
    return { imported, duplicates, error };
  } finally {
    busy.delete(id);
  }
}
export function tick() {
  archive();
  for (const s of sources())
    if (
      s.enabled &&
      s.configured &&
      !s.busy &&
      (!s.lastAttempt ||
        Date.now() - Date.parse(s.lastAttempt) >= s.intervalHours * 3600000)
    )
      sync(s.id).catch(console.error);
}
