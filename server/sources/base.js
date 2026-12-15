import https from "node:https";
import { lookup } from "node:dns/promises";
import ipaddr from "ipaddr.js";
import { setTimeout as sleep } from "node:timers/promises";
import { prepare, check, categories, norm, link } from "../db.js";
async function download(url) {
  const u = new URL(link(url));
  check(
    !u.port && !ipaddr.isValid(u.hostname.replace(/[\[\]]/g, "")),
    "Нужен домен HTTPS",
  );
  const { address, family } = await lookup(u.hostname, { family: 4 });
  check(ipaddr.parse(address).range() === "unicast", "Запрещённый адрес");
  return new Promise((resolve, reject) => {
    const req = https.get(
      u,
      {
        agent: false,
        family,
        lookup: (name, opts, cb) => cb(null, address, family),
        signal: AbortSignal.timeout(12000),
        headers: { "User-Agent": "VNE/1.0" },
      },
      (res) => {
        res.on("error", reject);
        if (res.statusCode !== 200) {
          res.destroy();
          return reject(
            Object.assign(Error("HTTP " + res.statusCode), {
              permanent: res.statusCode < 500 && res.statusCode !== 429,
            }),
          );
        }
        let size = 0,
          chunks = [];
        res.on("data", (chunk) => {
          size += chunk.length;
          if (size > 4000000) res.destroy(Error("Фид больше 4 МБ"));
          else chunks.push(chunk);
        });
        res.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
      },
    );
    req.on("error", reject);
  });
}
let last = 0;
export async function request(url) {
  link(url);
  for (let i = 0; i < 3; i++) {
    const slot = (last = Math.max(Date.now(), last + 1200));
    await sleep(slot - Date.now());
    try {
      return await download(url);
    } catch (e) {
      if (i === 2 || e.permanent || e.status) throw e;
      await sleep(2000 * 2 ** i);
    }
  }
}
export function adapter(fetchEvents, normalizeEvent = (x) => x) {
  return {
    fetchEvents,
    normalizeEvent(raw, city) {
      const x = normalizeEvent(raw);
      check(
        !x.city || [city.slug, city.name].map(norm).includes(norm(x.city)),
        "Чужой город",
      );
      check(!x.cityId || +x.cityId === city.id, "Чужой город");
      const category =
        categories.find((c) =>
          [c.id, c.name].map(norm).includes(norm(x.category)),
        )?.id || "other";
      check(
        x.externalId != null &&
          String(x.externalId).trim() &&
          String(x.externalId).length <= 256,
        "Нет ID",
      );
      check(!x.currency || x.currency === "RUB", "Валюта должна быть RUB");
      return {
        ...x,
        externalId: String(x.externalId),
        cityId: city.id,
        category,
        isFeatured: false,
        promoted: false,
        position: null,
        status: x.status === "cancelled" ? "cancelled" : "pending",
      };
    },
    validateEvent: prepare,
  };
}
