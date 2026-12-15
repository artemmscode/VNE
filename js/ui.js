export const $ = (s) => document.querySelector(s),
  $$ = (s) => [...document.querySelectorAll(s)],
  main = $("main"),
  dialog = $("dialog");
export const h = (v) =>
  String(v ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
export const icon = (name) => `<i data-lucide="${name}"></i>`,
  icons = () => window.lucide?.createIcons();
export const load = (key, fallback = []) =>
    JSON.parse(localStorage.getItem(key) || "null") ?? fallback,
  store = (key, x) => localStorage.setItem(key, JSON.stringify(x));
export let likes = load("likes"),
  cities = [],
  cats = [],
  sources = [];
export const base = document.documentElement.dataset.pages || "";
export const route = (path) =>
  base && path !== "/" ? base + path + "/" : base + path;
export const eventUrl = (e) => route("/event/" + encodeURIComponent(e.slug));
export const path =
    location.pathname.slice(base.length).replace(/\/$/, "") || "/",
  q = new URLSearchParams(location.search);
let csrf = "",
  timer;
export async function api(route, body, method = body ? "POST" : "GET") {
  if (base) {
    if (method !== "GET") throw Error("Для записи данных нужен сервер VNE");
    return (await import("./catalog.js")).readCatalog(route);
  }
  const file = body instanceof File;
  const r = await fetch("/api/" + route, {
    method,
    headers: {
      "Content-Type": file ? body.type : "application/json",
      "X-CSRF-Token": csrf,
    },
    body: file ? body : JSON.stringify(body),
  });
  if (r.status === 204) return;
  const data = await r.json();
  if (!r.ok) throw Object.assign(Error(data.error), { status: r.status });
  if (data.csrf) csrf = data.csrf;
  return data;
}
export async function init(admin = false) {
  [cities, cats, sources] = await Promise.all([
    api(admin ? "admin/cities" : "cities"),
    api("categories"),
    api(admin ? "admin/sources" : "sources"),
  ]);
}
export function toast(text) {
  clearTimeout(timer);
  (dialog.open ? dialog : document.body).append($("#toast"));
  $("#toast").textContent = text;
  $("#toast").hidden = false;
  timer = setTimeout(() => ($("#toast").hidden = true), 4000);
}
export function popup(title, body) {
  document.body.append($("#toast"));
  dialog.innerHTML = `<div class="line"><h2>${h(title)}</h2><button aria-label="Закрыть" id="close">${icon("x")}</button></div>${body}`;
  $("#close").onclick = () => dialog.close();
  dialog.showModal();
  icons();
}
export function price(e) {
  return e.isFree
    ? "Бесплатно"
    : e.priceMin != null
      ? (e.priceMin !== e.priceMax ? "от " : "") +
        Number(e.priceMin).toLocaleString("ru") +
        " ₽"
      : e.priceMax != null
        ? "до " + e.priceMax + " ₽"
        : "Цена не указана";
}
export const date = (e, full = false) =>
  new Date(e.startDate)
    .toLocaleDateString("ru", {
      timeZone: e.timezone,
      weekday: "short",
      ...(full ? { day: "numeric", month: "long" } : {}),
    })
    .toUpperCase() +
  " · " +
  new Date(e.startDate).toLocaleTimeString("ru", {
    timeZone: e.timezone,
    hour: "2-digit",
    minute: "2-digit",
  });
export const age = (e) =>
  e.ageRestriction != null ? " · " + e.ageRestriction + "+" : "";
export const favorite = (e, big = false) =>
  `<button aria-label="В избранное" aria-pressed="${likes.includes(e.id)}" class="heart ${big ? "pill" : "float"}" data-like="${e.id}">${icon("heart")}${big ? "<span>" + (likes.includes(e.id) ? "Сохранено" : "В избранное") + "</span>" : ""}</button>`;
function eventPhoto(e, large = false) {
  const img = e.imageUrl || base + "/assets/hero.webp";
  const responsive =
    !large && /\/assets\/\d+\.webp$/.test(img)
      ? `srcset="${img.replace(".webp", "s.webp")} 360w, ${img} 760w" sizes="(max-width:680px) 46vw, (max-width:1080px) 30vw, 24vw"`
      : "";
  return `<img ${large ? 'fetchpriority="high"' : 'loading="lazy"'} src="${h(img)}" ${responsive} alt="">`;
}
const category = (e) => h(cats.find((c) => c.id === e.category)?.name);
const promo = (e) =>
  e.ad ? `<small>Реклама · ${h(e.advertiser)} ${h(e.erid)}</small>` : "";
export function spotlight(e) {
  return `<article class="feature"><a href="${eventUrl(e)}">
${eventPhoto(e, true)}
<span class="flag">${icon("radio")} В фокусе</span>
<div class="caption"><div class="micro">${category(e)} · ${date(e, true)}${age(e)}</div>
<h2>${h(e.title)} ${icon("arrow-up-right")}</h2>
<div class="byline">${h([e.venue, price(e), e.sourceName].filter(Boolean).join("  /  "))}</div>${promo(e)}</div></a>${favorite(e)}</article>`;
}
export function card(e, preview = false) {
  const time = new Date(e.startDate);
  const day = time
    .toLocaleDateString("ru", {
      timeZone: e.timezone,
      day: "numeric",
      month: "short",
    })
    .replace(/\.$/, "");
  return `<article class="card" data-id="${e.id}"><a ${preview ? "" : 'href="' + eventUrl(e) + '"'}>
<div class="cover">${eventPhoto(e)}<time datetime="${h(e.startDate)}">${day}</time></div>
<div class="copy">
<div class="micro">${category(e)} <span>/</span> ${date(e)}${age(e)}</div>
<div class="title-row"><h3>${h(e.title)}</h3><strong>${price(e)}</strong></div>
<div class="place">${h([e.city, e.venue, e.sourceName].filter(Boolean).join(" · "))}${e.distance != null ? " · " + e.distance.toFixed(1) + " км" : ""}</div>${promo(e)}</div></a>${preview ? "" : favorite(e)}</article>`;
}
export const grid = (items, variant = "") =>
  '<div class="grid ' +
  variant +
  '">' +
  items.map((e) => card(e)).join("") +
  "</div>";
export const opts = (pairs, value) =>
  pairs
    .map(
      ([v, label]) =>
        `<option value="${h(v)}" ${String(value) === String(v) ? "selected" : ""}>${h(label)}</option>`,
    )
    .join("");
export const field = (k, label, v = "", type = "text", extra = "") =>
  `<label class="${type === "checkbox" ? "check" : ""}">${h(label)}${Array.isArray(type) ? '<select name="' + k + '" ' + extra + ">" + opts(type, v) + "</select>" : type === "textarea" ? '<textarea name="' + k + '" ' + extra + ">" + h(v) + "</textarea>" : `<input type="${type}" name="${k}" ${type === "checkbox" ? (v ? "checked" : "") : 'value="' + h(v) + '"'} ${extra}>`}</label>`;
export function formData(f) {
  const b = Object.fromEntries(new FormData(f));
  for (const el of f.querySelectorAll("[type=checkbox]"))
    b[el.name] = el.checked;
  return b;
}
export const statuses = {
  pending: "На модерации",
  published: "Опубликовано",
  rejected: "Отклонено",
  cancelled: "Отменено",
  archived: "В архиве",
};
const local = (v, zone) =>
  v
    ? new Date(v)
        .toLocaleString("sv-SE", { timeZone: zone })
        .replace(" ", "T")
        .slice(0, 16)
    : "";
export function editor(e = {}, admin = false) {
  const f = (k, label, t, attr) =>
    field(
      k,
      label,
      t === "datetime-local" ? local(e[k], e.timezone) : e[k],
      t,
      attr,
    );
  return `<form id="editor" class="form"><div class="fields">
${f("title", "Название", "text", 'required maxlength="160"')}${f(
    "cityId",
    "Город",
    cities.map((c) => [c.id, c.name]),
  )}
${f(
  "category",
  "Категория",
  cats.map((c) => [c.id, c.name]),
)}${f("tags", "Теги через запятую")}
${f("startDate", "Начало по времени города", "datetime-local", "required")}${f("endDate", "Окончание", "datetime-local")}
${f("venue", "Площадка")}${f("address", "Адрес")}
${f("latitude", "Широта", "number", 'step="any"')}${f("longitude", "Долгота", "number", 'step="any"')}
${f("priceMin", "Цена от, ₽", "number", 'min="0"')}${f("priceMax", "Цена до, ₽", "number", 'min="0"')}
${f("isFree", "Бесплатно", "checkbox")}${f("ageRestriction", "Возраст от", "number", 'min="0" max="99"')}
${f("organizer", "Организатор")}${f("contact", "Контакт для связи", "text", admin ? "" : "required")}
${f("ticketUrl", "Билеты · HTTPS", "url")}${f("sourceUrl", "Источник · HTTPS", "url")}
${admin ? f("status", "Статус", Object.entries(statuses)) + f("isFeatured", "Закрепить", "checkbox") + f("promoted", "Реклама", "checkbox") + f("position", "Позиция в афише", "number") + f("promoFrom", "Продвигать с", "datetime-local") + f("promoTo", "До", "datetime-local") + f("advertiser", "Рекламодатель") + f("erid", "ERID") : ""}
</div>${f("description", "Описание", "textarea", admin ? "" : "required")}
<label>Обложка до 5 МБ<input type="file" accept="image/png,image/jpeg,image/webp" id="file"></label>
${admin ? "" : '<input hidden name="website" autocomplete="off"><a href="/privacy" target="_blank">Политика конфиденциальности ↗</a>' + f("consent", "Согласен на обработку контактных данных", "checkbox", "required") + f("rights", "Подтверждаю права на материалы", "checkbox", "required")}
<div class="row"><button type="button" class="pill" id="preview">Предпросмотр</button><button class="primary">${admin ? "Сохранить" : "Отправить на модерацию"}</button></div></form>`;
}
export function bindEditor(e, admin, done) {
  const form = $("#editor");
  $("#preview").onclick = () => {
    if (!form.reportValidity()) return;
    const b = formData(form),
      city = cities.find((c) => c.id == b.cityId),
      file = $("#file").files[0],
      url = file ? URL.createObjectURL(file) : e.imageUrl;
    popup(
      "Предпросмотр",
      card(
        {
          ...b,
          imageUrl: url,
          city: city.name,
          ageRestriction: b.ageRestriction || null,
          priceMin: b.priceMin || null,
          priceMax: b.priceMax || null,
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          sourceName: e.sourceName || "VNE",
        },
        true,
      ),
    );
    if (file)
      dialog.addEventListener("close", () => URL.revokeObjectURL(url), {
        once: true,
      });
  };
  form.onsubmit = async (ev) => {
    ev.preventDefault();
    const b = formData(form),
      file = $("#file").files[0];
    ev.submitter.disabled = true;
    try {
      if (file)
        b.imageUrl = (await api((admin ? "admin/" : "") + "uploads", file)).url;
      if (admin && e.id) {
        if (e.isFree && !b.isFree) {
          if (b.priceMax === "0") b.priceMax = "";
          if (b.priceMin === "0") b.priceMin = "";
        }
        for (const el of form.elements) {
          if (!el.name || el.name === "status") continue;
          const original =
            el.type === "checkbox"
              ? el.defaultChecked
              : el.tagName === "SELECT"
                ? [...el.options].find((o) => o.defaultSelected)?.value
                : el.defaultValue;
          if (b[el.name] === original) delete b[el.name];
        }
      }
      await api(
        admin ? "admin/events" + (e.id ? "/" + e.id : "") : "submissions",
        b,
        e.id ? "PATCH" : "POST",
      );
      await done();
    } finally {
      ev.submitter.disabled = false;
    }
  };
}
window.addEventListener("unhandledrejection", (ev) => {
  toast(ev.reason?.message || "Ошибка сети");
});
document.addEventListener(
  "error",
  (ev) => {
    if (
      ev.target.matches?.("img:not(.leaflet-tile)") &&
      !ev.target.src.endsWith("/assets/hero.webp")
    )
      ev.target.src = base + "/assets/hero.webp";
  },
  true,
);
