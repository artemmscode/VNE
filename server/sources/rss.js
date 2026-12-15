import { XMLParser } from "fast-xml-parser";
import { adapter, request } from "./base.js";
import { check } from "../db.js";
export default adapter(
  async (city, { url, read = request }) => {
    const xml = await read(url.replaceAll("{city}", city.slug));
    check(!/<!DOCTYPE|<!ENTITY/i.test(xml), "DTD не поддерживается");
    const channel = new XMLParser({
      processEntities: false,
      parseTagValue: false,
      removeNSPrefix: true,
    }).parse(xml).rss?.channel;
    check(channel, "Ожидается RSS 2.0");
    return [channel.item || []].flat();
  },
  (r) => ({
    ...r,
    externalId: r.guid || r.externalId || r.link,
    sourceUrl: r.link || r.sourceUrl,
    description: String(r.description || "").replace(/<[^>]*>/g, ""),
  }),
);
