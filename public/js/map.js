import { $, h, price, date } from "./ui.js";
let map;
export function showMap(city, items, list, coords) {
  if (map) map.remove();
  const points = items.filter((e) => e.latitude != null);
  const markup =
    '<div class="mapbox"><div id="map"></div><small id="mapnote">' +
    (items.some((e) => e.demo) ? "Демо · условные точки. " : "") +
    (items.length - points.length
      ? "Без координат в списке — " + (items.length - points.length)
      : "") +
    "</small></div>";
  if (list) {
    const grid = $("#results .grid");
    if (!grid) return;
    grid.insertAdjacentHTML(
      "beforebegin",
      '<button class="mobile pill" id="switch">Показать карту</button><div class="split">' +
        markup +
        "</div>",
    );
    $(".split").append(grid);
    $("#switch").onclick = () => {
      let on = $(".split").classList.toggle("open");
      $("#switch").textContent = on ? "Показать список" : "Показать карту";
      map.invalidateSize();
      if (on && points.length)
        map.fitBounds(group.getBounds(), {
          maxZoom: 14,
          padding: [32, 32],
          animate: false,
        });
    };
  } else $("#related").insertAdjacentHTML("beforebegin", markup);
  const center = coords
    ? [coords.lat, coords.lon]
    : list
      ? [city.latitude, city.longitude]
      : [points[0].latitude, points[0].longitude];
  const interactive = Boolean(list);
  map = L.map("map", {
    scrollWheelZoom: interactive,
    dragging: interactive,
    touchZoom: interactive,
    doubleClickZoom: interactive,
    boxZoom: interactive,
    keyboard: interactive,
    zoomControl: interactive,
  }).setView(center, list ? 12 : 15);
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution:
      '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  })
    .on("tileerror", () => {
      $("#mapnote").textContent =
        "Подложка карты недоступна. Адреса есть в карточках.";
    })
    .addTo(map);
  if (coords) L.circle(center, { radius: 5000, color: "#6e8720" }).addTo(map);
  if (!list) {
    L.marker(center, {
      icon: L.divIcon({ className: "pin", iconSize: [22, 22] }),
      interactive: false,
      keyboard: false,
    }).addTo(map);
    return;
  }
  const group = L.markerClusterGroup({ maxClusterRadius: 42 });
  for (const e of points) {
    const marker = L.marker([e.latitude, e.longitude], {
      title: e.title,
      icon: L.divIcon({ className: "pin", iconSize: [22, 22] }),
    }).bindPopup(
      `<a href="/event/${encodeURIComponent(e.slug)}"><b>${h(e.title)}</b><br>${date(e, true)} · ${price(e)}<br>${h(e.venue)} ↗</a>`,
    );
    group.addLayer(marker);
    if (list) {
      const card = $('[data-id="' + e.id + '"]');
      marker
        .on("popupopen", () => {
          card.classList.add("highlight");
          if (card.offsetWidth) card.scrollIntoView({ block: "nearest" });
        })
        .on("popupclose", () => card.classList.remove("highlight"));
      card.onmouseenter = () => {
        if (map.getZoom() >= 12)
          map.panTo(marker.getLatLng(), { animate: false });
      };
    }
  }
  map.addLayer(group);
  if (list && points.length && $("#map").offsetWidth)
    map.fitBounds(group.getBounds(), { maxZoom: 14, padding: [32, 32] });
}
