import { request, adapter } from "./base.js";
export default adapter(
  async (city, { url }) => {
    let query = new URLSearchParams({
      cities: city.name,
      organization_ids: url,
      limit: "100",
      starts_at_min: new Date().toISOString(),
    });
    const list = JSON.parse(
      await request("https://api.timepad.ru/v1/events.json?" + query),
    ).values;
    return list.filter(
      (r) =>
        r.location?.city === city.name &&
        url.split(",").includes(String(r.organization?.id)),
    );
  },
  (r) => ({
    externalId: r.id,
    title: r.name,
    city: r.location.city,
    address: r.location.address,
    startDate: r.starts_at,
    endDate: r.ends_at,
    category: r.categories?.[0]?.name,
    sourceUrl: r.url,
    organizer: r.organization.name,
  }),
);
