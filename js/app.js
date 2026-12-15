import {
  $,
  $$,
  main,
  base,
  route,
  eventUrl,
  h,
  api,
  init,
  icon,
  icons,
  path,
  q,
  likes,
  load,
  store,
  cities,
  cats,
  sources,
  spotlight,
  grid,
  field,
  age,
  date,
  price,
  favorite,
  toast,
  popup,
  dialog,
  editor,
  bindEditor,
} from "./ui.js";
import { showMap } from "./map.js";
let city,
  serial = 0;
const nav = [
  ["/", "Афиша", "compass"],
  ["/map", "Карта", "map"],
  ["/search", "Поиск", "search"],
  ["/favorites", "Избранное", "heart"],
  ["/profile", "Профиль", "user"],
];
const symbols = [
  "music",
  "audio-lines",
  "flag",
  "gamepad-2",
  "image",
  "clapperboard",
  "mic",
  "house",
  "shopping-bag",
  "dumbbell",
  "graduation-cap",
  "cat",
  "users",
  "layout-grid",
];
const dates = [
  ["", "Все даты"],
  ["today", "Сегодня"],
  ["tomorrow", "Завтра"],
  ["weekend", "Выходные"],
  ["week", "Неделя"],
];
const interests = [
  "Techno",
  "Hip-hop",
  "Phonk",
  "Rock",
  "Indie",
  "Gaming",
  "Anime",
  "Streetwear",
  "Skate",
  "Art",
  "Stand-up",
  "Cosplay",
  "Vintage",
  "IT",
  "K-pop",
  "Board games",
];
const clear = '<button class="link" data-reset>Сбросить фильтры</button>';
let coords;
function header() {
  $("header").innerHTML =
    `<div class="wrap"><a class="brand" href="${route("/")}">VNE<span>.</span></a><nav>${nav.map(([url, label, i]) => `<a href="${route(url)}" class="${url === path ? "active" : ""}">${icon(i)}${label}</a>`).join("")}</nav><button id="city">${icon("map-pin")}${h(city.name)}${icon("chevron-down")}</button>${base ? '<span class="demo-label">Демо</span>' : `<a class="primary" href="/submit">${icon("plus")}Добавить событие</a>`}<button class="mobile" id="alerts" aria-label="Обновления">${icon("bell")}</button></div>`;
  $("#city").onclick = () =>
    popup(
      "Твой город",
      cities
        .map(
          (c) =>
            `<button class="choice ${c.id === city.id ? "link" : ""}" data-city="${c.slug}">${h(c.name)}${icon(c.id === city.id ? "check" : "arrow-up-right")}</button>`,
        )
        .join(""),
    );
  $("#alerts").onclick = async () =>
    popup(
      "Новые события",
      (await api("events?city=" + city.slug + "&sort=new&limit=5")).items
        .map(
          (e) =>
            `<a class="choice" href="${eventUrl(e)}">${h(e.title)} ${date(e, true)}</a>`,
        )
        .join("") || "Пока нет обновлений",
    );
  $("footer").innerHTML =
    `<span>VNE. Жизнь происходит вне дома.</span><a href="${route("/profile")}">Профиль</a>${base ? "" : '<a href="/submit">Добавить событие</a>'}<a href="${route("/privacy")}">Конфиденциальность</a>`;
  icons();
}
document.addEventListener("click", (ev) => {
  const b = ev.target.closest("button");
  if (!b) return;
  const d = b.dataset;
  if (d.city) {
    store("city", d.city);
    q.set("city", d.city);
    location.href = route(path.startsWith("/event/") ? "/" : path) + "?" + q;
  }
  if (d.like) {
    let id = +d.like,
      idx = likes.indexOf(id);
    if (idx === -1) likes.push(id);
    else likes.splice(idx, 1);
    store("likes", likes);
    $$('[data-like="' + id + '"]').forEach((el) => {
      el.setAttribute("aria-pressed", idx === -1);
      if (el.querySelector("span"))
        el.querySelector("span").textContent =
          idx === -1 ? "Сохранено" : "В избранное";
    });
    if (path === "/favorites") refresh();
  }
  if ("reset" in d) {
    for (const k of [...q.keys()]) if (k !== "city") q.delete(k);
    $("#query").value = "";
    refresh();
  }
  if (d.key) {
    if (!d.val || q.get(d.key) === d.val) q.delete(d.key);
    else q.set(d.key, d.val);
    refresh();
  }
  if ("preferences" in d) preferences();
});
function preferences() {
  popup(
    "Твои интересы",
    `<form id="preferences"><p>Выбери темы для рекомендаций в своём городе.</p><div class="row">${interests.map((t) => `<label class="pill"><input type="checkbox" name="interest" value="${t}" ${load("interests").includes(t) ? "checked" : ""}>${t}</label>`).join("")}</div>${field("budget", "Бюджет на событие, ₽", load("budget", ""), "number", 'min="0"')}<button class="primary">Сохранить</button></form>`,
  );
  $("#preferences").onsubmit = (ev) => {
    ev.preventDefault();
    const f = new FormData(ev.target);
    store("interests", f.getAll("interest"));
    store("budget", f.get("budget"));
    store("chosen", true);
    dialog.close();
    location.reload();
  };
}
function filters() {
  const f = (k, name, t, extra = "") => field(k, name, q.get(k), t, extra);
  popup(
    "Фильтры",
    `<form id="filters"><div class="fields">
${f("category", "Категория", [["", "Все"], ...cats.map((c) => [c.id, c.name])])}
${f("source", "Источник", [["", "Все"], ...sources.map((s) => [s.id, s.name])])}
${f("date", "Точная дата", "date")}
${f("age", "Мой возраст", "number", 'min="0" max="99"')}
${f("min", "Цена от", "number", 'min="0"')}${f("max", "До, ₽", "number", 'min="0"')}
${f("free", "Бесплатно", "checkbox")}${f("sort", "Сортировка", [
      ["", "По умолчанию"],
      ["popular", "По популярности"],
      ["date", "По дате"],
      ["price", "По цене"],
      ["new", "По новизне"],
    ])}
</div><div class="row"><button class="primary">Показать</button><button type="button" class="link" id="clear">Сбросить</button></div></form>`,
  );
  $("#clear").onclick = () => {
    dialog.close();
    location.href = route(path) + "?city=" + city.slug;
  };
  $("#filters").onsubmit = (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    for (const [k, v] of f) {
      if (k === "date" && !v && q.get(k) && !q.get(k).includes("-")) continue;
      if (v) q.set(k, v);
      else q.delete(k);
    }
    if (f.has("free")) {
      q.delete("min");
      q.delete("max");
      q.set("free", "1");
    } else q.delete("free");
    dialog.close();
    refresh();
  };
}
function fitCategories() {
  const rail = $(".cats");
  const buttons = [...rail.children];
  for (const b of buttons) b.hidden = false;
  if ($("#expand").getAttribute("aria-expanded") === "true") return;
  const first = buttons[0].offsetTop;
  const hidden = buttons.filter((b) => b.offsetTop !== first);
  for (const b of hidden) b.hidden = true;
}
function catalog() {
  const home = path === "/";
  const today = new Date().toLocaleDateString("ru", {
    day: "numeric",
    month: "long",
    weekday: "short",
    timeZone: city.timezone,
  });
  main.innerHTML = `<section class="hero ${home ? "home" : ""}">
<div class="intro">
${home ? `<div class="edition micro"><span>${h(city.name)}</span><span>${today}</span><span id="count"></span></div><h1>Город не спит.<br><em>А ты?</em></h1>` : "<h1>" + nav.find((n) => n[0] === path)?.[1] + "</h1>"}
<div class="search">${icon("search")}<input id="query" type="search" placeholder="События, места, артисты" aria-label="Поиск событий" value="${h(q.get("q"))}"><button id="findEvents" aria-label="Искать">${icon("arrow-right")}</button></div>
<div class="quick">
<div class="dates">${dates.map(([v, t]) => `<button data-key="date" data-val="${v}">${t}</button>`).join("")}</div>
<div class="refine"><div class="cost"><select aria-label="Стоимость" id="cost"><option value="">Любая цена</option><option value="free">Бесплатно</option><option value="500">До 500 ₽</option><option value="1000">До 1 000 ₽</option></select>${icon("chevron-down")}</div>
<button data-key="near" data-val="1">${icon("locate-fixed")}Рядом</button><button id="tune">${icon("sliders-horizontal")}Фильтры</button></div></div></div>
${home ? '<div id="focus" class="skeleton"></div>' : ""}</section>
<div class="categories"><div class="cats">${[{ id: "", name: "Все" }, ...cats].map((c, i) => `<button data-key="category" data-val="${c.id}">${icon(i ? symbols[i - 1] : "grid-2x2")}${h(c.name)}</button>`).join("")}</div><button id="expand" aria-label="Все категории" aria-expanded="false">${icon("chevron-down")}</button></div>
<div id="results"></div>`;
  const rail = $(".cats"),
    expand = $("#expand");
  expand.onclick = () => {
    const open = $(".categories").classList.toggle("expanded");
    expand.setAttribute("aria-expanded", open);
    if (!open)
      for (const b of rail.children)
        b.classList.toggle(
          "prioritize",
          b.classList.contains("active") && !!b.dataset.val,
        );
    fitCategories();
  };
  new ResizeObserver(fitCategories).observe(rail);
  document.fonts.ready.then(fitCategories);
  let timer;
  $("#query").oninput = (e) => {
    clearTimeout(timer);
    const v = e.target.value.trim();
    timer = setTimeout(() => {
      if (v) q.set("q", v);
      else q.delete("q");
      refresh();
    }, 280);
  };
  const submitSearch = () => {
    clearTimeout(timer);
    const value = $("#query").value.trim();
    if (value) q.set("q", value);
    else q.delete("q");
    if (path === "/") location.href = route("/search") + "?" + q;
    else refresh();
  };
  $("#findEvents").onclick = submitSearch;
  $("#query").onkeydown = (e) => {
    if (e.key === "Enter") submitSearch();
  };
  $("#tune").onclick = filters;
  if (path === "/search") $("#query").focus();
  icons();
  refresh();
}
const block = (title, items, action = "", variant = "") =>
  items.length
    ? `<section class="shelf"><div class="line"><h2>${title}</h2>${action}</div>${grid(items, variant)}</section>`
    : "";
function feature(items, total) {
  const focus = $("#focus");
  $("#count").textContent =
    total +
    " " +
    ({ one: "событие", few: "события", many: "событий" }[
      new Intl.PluralRules("ru").select(total)
    ] || "событий");
  focus.classList.remove("skeleton");
  focus.hidden = !items.length;
  if (!items.length) return;
  let index = 0;
  focus.innerHTML = `<div id="slide" aria-live="polite"></div>${items.length > 1 ? `<div class="controls"><div id="number"></div><button aria-label="Предыдущее событие" id="previous">${icon("arrow-left")}</button><button aria-label="Следующее событие" id="forward">${icon("arrow-right")}</button></div>` : ""}`;
  const change = (step) => {
    index = (index + step + items.length) % items.length;
    $("#slide").innerHTML = spotlight(items[index]);
    if ($("#number"))
      $("#number").innerHTML =
        `${String(index + 1).padStart(2, "0")} <span>/ ${String(items.length).padStart(2, "0")}</span>`;
    icons();
  };
  if (items.length > 1) {
    $("#previous").onclick = () => change(-1);
    $("#forward").onclick = () => change(1);
  }
  change(0);
}
async function refresh() {
  const version = ++serial,
    out = $("#results");
  out.innerHTML = '<div class="skeleton"></div>';
  if (q.has("near") && !coords)
    try {
      const pos = await new Promise((ok, no) =>
        navigator.geolocation
          ? navigator.geolocation.getCurrentPosition(ok, no, { timeout: 9000 })
          : no(),
      );
      coords = { lat: pos.coords.latitude, lon: pos.coords.longitude };
    } catch {
      q.delete("near");
      toast("Нет доступа к геопозиции. Разреши её в браузере.");
    }
  if (version !== serial) return;
  const home = path === "/" && ![...q.keys()].some((k) => k !== "city");
  if (q.size || path !== "/") q.set("city", city.slug);
  history.replaceState(null, "", route(path) + (q.size ? "?" + q : ""));
  $$(".hero").forEach((el) => el.classList.toggle("browsing", !home));
  $$("[data-key]").forEach((b) => {
    const on = (q.get(b.dataset.key) || "") === b.dataset.val;
    b.classList.toggle("active", on);
    b.setAttribute("aria-pressed", on);
  });
  const cost = $("#cost");
  cost.value = q.has("free") ? "free" : q.get("max") || "";
  if (cost.selectedIndex < 0) cost.selectedIndex = 0;
  cost.classList.toggle("selected", !!cost.value);
  const rail = $(".cats");
  const selected = rail.querySelector(".active");
  if (!$("#expand").matches('[aria-expanded="true"]')) {
    for (const b of rail.children)
      b.classList.toggle("prioritize", b === selected && !!b.dataset.val);
  }
  fitCategories();
  $("#tune").classList.toggle(
    "link",
    ["age", "min", "category", "source", "sort", "date", "free", "max"].some(
      (k) => q.has(k),
    ),
  );
  const params = new URLSearchParams(q);
  params.set("city", city.slug);
  params.set("limit", 100);
  if (q.has("near"))
    for (const [k, v] of Object.entries(coords)) params.set(k, v);
  if (path === "/favorites") {
    params.set("saved", 1);
    params.set("likes", likes.join(","));
  }
  const fetchList = (p = {}) =>
    api(
      "events?" + new URLSearchParams({ ...Object.fromEntries(params), ...p }),
    );
  try {
    if (home) {
      const [week, pop, evening, weekend, free, local, newest, rec] =
        await Promise.all(
          [
            { date: "week" },
            { sort: "popular" },
            { date: "evening" },
            { date: "weekend" },
            { free: 1 },
            { category: "market" },
            { sort: "new" },
            {
              sort: "recommended",
              interests: load("interests"),
              likes,
              budget: load("budget", ""),
            },
          ].map((p) => fetchList({ ...p, limit: 12 })),
        );
      if (version !== serial) return;
      const lead = week.items.length ? week.items : newest.items;
      feature(lead.slice(0, 4), newest.total);
      const more = `<a class="link" href="${route("/search")}?city=${city.slug}">Все события ${icon("arrow-up-right")}</a>`;
      const prefs = `<button class="link" data-preferences>${icon("sliders-horizontal")}${load("chosen", false) ? "Настроить" : "Выбрать интересы"}</button>`;
      const first = lead.slice(1, 5);
      const other = rec.items.filter(
        (e) => !lead.slice(0, 5).some((f) => e.id === f.id),
      );
      out.innerHTML =
        block(
          week.items.length ? "На этой неделе" : "Новые события",
          first,
          more,
        ) +
        block(
          "Для тебя",
          (other.length ? other : rec.items).slice(0, 4),
          prefs,
          "compact",
        ) +
        block(
          "Планы на выходные",
          weekend.items.slice(-3),
          `<a class="link" href="${route("/search")}?city=${city.slug}&date=weekend">Все выходные ${icon("arrow-up-right")}</a>`,
          "collection",
        ) +
        block("Сегодня вечером", evening.items.slice(0, 4), "", "compact") +
        block("Бесплатно", free.items.slice(0, 4)) +
        block("Локальная культура", local.items.slice(0, 4), "", "compact") +
        block(
          "Популярное в городе",
          pop.items.filter((e) => e.views).slice(0, 4),
        ) +
        (week.items.length
          ? block("Новые события", newest.items.slice(0, 4), more, "compact")
          : "") +
        (newest.total
          ? ""
          : "<p>Пока нет событий в этом городе.</p>" +
            (base
              ? ""
              : '<a class="link" href="/submit">Добавить событие</a>'));
    } else {
      let { items, total } = await fetchList();
      if (version !== serial) return;
      const draw = () => {
        let title =
          path === "/favorites"
            ? "Сохранено"
            : q.get("near")
              ? "В радиусе 5 км"
              : "Все события";
        out.innerHTML = `<div class="line"><h2>${title} · ${total}</h2>${clear}</div>${items.length ? grid(items.map((e) => ({ ...e, full: true }))) : "<p>Событий нет. Попробуй изменить фильтры или город.</p>"}${items.length < total ? '<button class="pill" id="more">Показать ещё</button>' : ""}`;
        if ($("#more"))
          $("#more").onclick = async () => {
            items.push(
              ...(await fetchList({ page: items.length / 100 + 1 })).items,
            );
            draw();
          };
        if (path === "/map")
          showMap(city, items, true, coords && q.has("near") ? coords : null);
        icons();
      };
      draw();
    }
    for (const s of sources.filter((s) => s.unavailable))
      out.insertAdjacentHTML(
        "beforeend",
        `<p>${h(s.name)} временно недоступен. Последнее обновление — ${s.lastSuccess ? new Date(s.lastSuccess).toLocaleString("ru") : "нет данных"}</p>`,
      );
    icons();
  } catch (err) {
    $("#focus")?.classList.remove("skeleton");
    out.innerHTML =
      '<p>Не удалось загрузить события.</p><button class="pill" id="retry">Повторить</button>';
    $("#retry").onclick = refresh;
    console.error(err);
  }
}
async function detail() {
  const e = await api("events/" + path.split("/").pop());
  city = cities.find((c) => c.id === e.cityId);
  header();
  main.innerHTML = `<a class="back" href="${route("/")}?city=${city.slug}">${icon("arrow-left")} Афиша</a><div class="detail"><img src="${h(e.imageUrl || base + "/assets/hero.webp")}" alt=""><section><div class="micro">${h(e.sourceName)} · ${date(e, true)}${e.endDate ? " — " + new Date(e.endDate).toLocaleString("ru", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: e.timezone }) : ""}${age(e)}</div><h1>${h(e.title)}</h1><address>${icon("map-pin")}<div><b>${h([e.venue, e.city].filter(Boolean).join(" · "))}</b><div>${h(e.address || "Точный адрес не указан")}</div></div></address><h2>${price(e)} ${e.priceMax != null && e.priceMin != null && e.priceMax > e.priceMin ? " до " + e.priceMax + " ₽" : ""}</h2>
<p>${h(e.description)}</p>
${e.organizer ? "<p>Организатор — " + h(e.organizer) + "</p>" : ""}${e.ad ? "<p>Реклама · " + h(e.advertiser) + " " + h(e.erid) + "</p>" : ""}
<div class="row">${e.ticketUrl && !e.demo ? '<a class="primary" href="/go/' + e.id + '" target="_blank" rel="noopener">Купить билет ↗</a>' : ""}${favorite(e, true)}<button class="pill" id="share">${icon("share-2")}Поделиться</button></div>
<p>${e.sourceUrl ? '<a class="link" href="' + h(e.sourceUrl) + '" rel="noopener" target="_blank">Источник ↗</a> · ' : ""}Обновлено ${new Date(e.updatedAt).toLocaleDateString("ru")}</p>${base ? "" : '<button class="link" id="report">Сообщить об ошибке</button>'}</section></div><div id="related"></div>`;
  if (e.latitude != null) showMap(city, [e], false);
  $("#share").onclick = async () => {
    if (navigator.share)
      await navigator.share({ title: e.title, url: location.href });
    else {
      await navigator.clipboard.writeText(location.href);
      toast("Ссылка скопирована");
    }
  };
  if (!base)
    $("#report").onclick = () => {
      popup(
        "Что исправить?",
        '<form id="issue"><textarea required maxlength="1000"></textarea><button class="primary">Отправить</button></form>',
      );
      $("#issue").onsubmit = async (ev) => {
        ev.preventDefault();
        await api("reports", {
          eventId: e.id,
          message: $("#issue textarea").value,
        });
        dialog.close();
        toast("Спасибо за сообщение");
      };
    };
  icons();
  if (!base) api("analytics/view", { eventId: e.id }).catch(console.warn);
  $("#related").innerHTML = block(
    "Похожие события",
    await api("events/" + e.id + "/related"),
  );
  icons();
}
async function start() {
  if (path === "/admin") return (await import("./admin.js")).startAdmin();
  await init();
  city =
    cities.find((c) => c.slug === (q.get("city") || load("city", ""))) ||
    cities[0];
  if (!city) throw Error("Пока нет активных городов");
  if (q.has("city")) q.set("city", city.slug);
  store("city", city.slug);
  header();
  if (path.startsWith("/event/")) return detail();
  if (path === "/profile")
    main.innerHTML =
      "<h1>Профиль</h1><p>Настройки хранятся на этом устройстве.</p><p>" +
      h(load("interests").join(" · ")) +
      '</p><div class="row"><button class="pill" data-preferences>Мои интересы и бюджет</button>' +
      (base ? "" : '<a href="/submit" class="primary">Добавить событие</a>') +
      "</div>";
  else if (base && path === "/privacy")
    main.innerHTML =
      '<article class="form"><h1>Конфиденциальность</h1><p>Это демоверсия на GitHub Pages. Все события и площадки условные. Город, избранное и интересы сохраняются в браузере. Чтобы удалить их, очистите данные сайта.</p><p>Фильтр «Рядом» использует геопозицию на устройстве. Для отображения карты браузер загружает тайлы OpenStreetMap. Приём заявок отключён.</p></article>';
  else if (path === "/privacy")
    main.innerHTML = `<article class="form"><h1>Конфиденциальность</h1><p>Город, избранное, интересы и бюджет сохраняются только в этом браузере. Чтобы удалить их, очисти данные сайта.</p><p>При выборе «Рядом» координаты передаются серверу для расчёта расстояния и не записываются в базу. При открытии карты браузер запрашивает тайлы у OpenStreetMap. При загрузке внешних обложек их владельцы могут видеть IP-адрес.</p><p>Контакт из заявки нужен редактору для проверки события, он не публикуется. Остальные поля и обложка предназначены для публикации. Не указывай личные сведения в описании. Мы сохраняем время просмотров и переходов без идентификатора посетителя.</p><p>Для исправления или удаления данных обратись к администратору экземпляра VNE. В локальном деморежиме используй тестовые контакты.</p></article>`;
  else if (path === "/submit") {
    main.innerHTML =
      "<h1>Добавить событие</h1><p>После проверки редактором событие появится в афише.</p>" +
      editor({ cityId: city.id });
    bindEditor(
      {},
      false,
      () =>
        (main.innerHTML =
          '<h1>Заявка на модерации</h1><a href="/" class="link">К афише ↗</a>'),
    );
  } else catalog();
}
start().catch((e) => {
  console.error(e);
  main.innerHTML =
    "<p>" +
    h(e.message) +
    `</p><a class="link" href="${route("/")}">К афише ↗</a>`;
});
