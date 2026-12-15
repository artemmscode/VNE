import { rank } from "../public/js/rank.js";
import { DateTime } from "luxon";
import { all, select, unpack, visible, now } from "./db.js";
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
  const events = all(
    select.replace("select e.*", "select k.name categoryName,e.*") +
      " join categories k on k.id=e.category where " +
      where +
      " order by e.id",
    ...args,
  ).map(unpack);
  return rank(events, q, DateTime);
}
export { page } from "../public/js/rank.js";
