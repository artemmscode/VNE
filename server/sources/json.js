import { request, adapter } from "./base.js";
export default adapter(async (city, { url, read = request }) => {
  const data = JSON.parse(await read(url.replaceAll("{city}", city.slug)));
  return data.events ?? data;
});
