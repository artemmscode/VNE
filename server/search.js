import { DateTime } from "luxon";
import { all, select, unpack, visible, now, check } from "./db.js";
export function page(items, q) {
  const page = Math.max(1, parseInt(q.page) || 1),
    limit = Math.min(100, Math.max(1, parseInt(q.limit) || 24));
  return {
    items: items.slice((page - 1) * limit, page * limit),
    total: items.length,
    page,
    limit,
  };
}
const rad = (x) => (x * Math.PI) / 180;
export function search(q) {
  let where = visible,
    args = [now()];
  for (const [key, col] of Object.entries({
    city: "c.slug",
    cityId: "e.cityId",
    source: "e.source",
    category: "e.category",
  }))
    if (q[key]) {
      where += " and " + col + "=?";
      args.push(String(q[key]));
    }
  const clocks = new Map();
  const likes = String(q.likes || "")
      .split(",")
      .map(Number),
    interests = String(q.interests || "")
      .toLowerCase()
      .split(",");
  const events = all(
    select.replace("select e.*", "select k.name categoryName,e.*") +
      " join categories k on k.id=e.category where " +
      where +
      " order by e.id",
    ...args,
  ).map(unpack);
  const liked = events.filter((e) => likes.includes(e.id));
  const terms = String(q.q || "")
    .trim()
    .toLowerCase()
    .split(/\s+/);
  const items = events.filter((e) => {
    if (
      (q.saved && !likes.includes(e.id)) ||
      (q.free && !e.isFree) ||
      (q.min && !(e.priceMin != null && e.priceMin >= +q.min)) ||
      (q.max && !(e.priceMin != null && e.priceMin <= +q.max)) ||
      (q.age && (e.ageRestriction == null || e.ageRestriction > +q.age))
    )
      return false;
    if (!clocks.has(e.timezone))
      clocks.set(e.timezone, DateTime.now().setZone(e.timezone).startOf("day"));
    const today = clocks.get(e.timezone);
    const dt = DateTime.fromMillis(Date.parse(e.startDate), {
        zone: e.timezone,
      }),
      days = Math.round((dt.startOf("day") - today) / 86400000);
    if (
      q.date &&
      !(
        {
          __proto__: null,
          today: days === 0,
          tomorrow: days === 1,
          week: days >= 0 && days < 7,
          weekend: days >= 0 && days <= 7 - today.weekday && dt.weekday >= 6,
          evening: days === 0 && dt.hour >= 18,
        }[q.date] ?? q.date === dt.toISODate()
      )
    )
      return false;
    if (q.lat && q.lon) {
      if (e.latitude == null) return false;
      e.distance =
        12742 *
        Math.asin(
          Math.sqrt(
            Math.sin(rad(e.latitude - q.lat) / 2) ** 2 +
              Math.cos(rad(q.lat)) *
                Math.cos(rad(e.latitude)) *
                Math.sin(rad(e.longitude - q.lon) / 2) ** 2,
          ),
        );
      if (!(e.distance <= 5)) return false;
    }
    e.score =
      e.tags.filter((t) => interests.includes(t.toLowerCase())).length * 6 +
      liked.filter(
        (l) =>
          l.category === e.category || e.tags.some((t) => l.tags.includes(t)),
      ).length *
        2 +
      (q.budget && e.priceMin != null && e.priceMin <= +q.budget ? 2 : 0) +
      1 / (1 + Math.max(0, days));
    return terms.every((t) =>
      [
        e.title,
        e.description,
        e.category,
        e.categoryName,
        e.venue,
        e.organizer,
        ...e.tags,
      ]
        .join(" ")
        .toLowerCase()
        .includes(t),
    );
  });
  const sorts = {
    date: (a, b) => a.startDate.localeCompare(b.startDate),
    new: (a, b) => b.id - a.id,
    price: (a, b) => (a.priceMin ?? Infinity) - (b.priceMin ?? Infinity),
    popular: (a, b) => b.views - a.views,
    recommended: (a, b) => b.score - a.score,
  };
  items.sort(
    Object.hasOwn(sorts, q.sort)
      ? sorts[q.sort]
      : (a, b) =>
          q.lat ? a.distance - b.distance : b.isFeatured - a.isFeatured,
  );
  if (!q.sort)
    for (const e of items.filter((e) => e.ad && e.position)) {
      items.splice(items.indexOf(e), 1);
      items.splice(e.position - 1, 0, e);
    }
  return page(items, q);
}
