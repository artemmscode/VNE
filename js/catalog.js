// Read-only catalog for the public GitHub Pages demo.
import { DateTime } from "./luxon.js";
import { rank } from "./rank.js";
import { catalog } from "./data.js";

const events = catalog.events.map(({ day, hour, ...e }) => {
  const today = DateTime.now().setZone(e.timezone);
  let start = today
    .startOf("day")
    .plus({ days: day > 3 ? (day - today.weekday + 7) % 7 : day, hours: hour });
  if (start <= today) start = start.plus({ days: day > 3 ? 7 : 1 });
  return {
    ...e,
    startDate: start.toISO(),
    endDate: start.plus({ hours: 2 }).toISO(),
  };
});
function search(q) {
  const matches = events.filter(
    (e) =>
      (!q.city || e.citySlug === q.city) &&
      (!q.category || e.category === q.category) &&
      (!q.source || e.source === q.source),
  );
  return rank(
    matches.map((e) => ({ ...e })),
    q,
    DateTime,
  );
}
export function readCatalog(route) {
  const [resource, params] = route.split("?");
  if (["categories", "cities", "sources"].includes(resource))
    return catalog[resource];
  if (resource === "events")
    return search(Object.fromEntries(new URLSearchParams(params)));
  const [, key, sub] = resource.split("/");
  if (sub === "related") {
    const e = events.find((e) => e.id === Number(key));
    return search({
      city: e.citySlug,
      sort: "recommended",
      likes: e.id,
      interests: e.tags.join(","),
    })
      .items.filter((x) => x.id !== e.id)
      .slice(0, 4);
  }
  const event = events.find((e) => e.slug === decodeURIComponent(key));
  if (!event) throw Error("Событие не найдено");
  return event;
}
