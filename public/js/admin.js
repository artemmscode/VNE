import {
  $,
  $$,
  main,
  api,
  h,
  init,
  cities,
  cats,
  sources,
  field,
  formData,
  editor,
  bindEditor,
  statuses,
  popup,
  dialog,
  toast,
  icons,
  date,
} from "./ui.js";
const tabs = ["Обзор", "События", "Модерация", "Города", "Источники"];
const actions = Object.entries(statuses);
const time = (v) => (v ? new Date(v).toLocaleString("ru") : "—");
const table = (heads, rows) =>
  `<div class="scroll"><table><thead><tr>${heads.map((t) => "<th>" + h(t) + "</th>").join("")}</tr></thead><tbody>${rows.map((row) => "<tr>" + row.map((v) => "<td>" + v + "</td>").join("") + "</tr>").join("")}</tbody></table>${rows.length ? "" : "<p>Записей пока нет</p>"}</div>`;
const logs = (rows) =>
  table(
    ["Источник", "Время", "Записей", "Дубликаты", "Ошибка"],
    rows.map((r) => [
      r.source,
      time(r.at),
      r.imported,
      r.duplicates,
      h(r.error) || "—",
    ]),
  );
function login() {
  $("header").innerHTML = "";
  main.innerHTML = `<form class="form login"><a href="/" class="brand">VNE.</a><h2>Панель редактора</h2>${field("login", "Логин", "", "text", 'required autocomplete="username"')}${field("password", "Пароль", "", "password", 'required autocomplete="current-password"')}<button class="primary">Войти</button></form>`;
  $(".login").onsubmit = async (ev) => {
    ev.preventDefault();
    await api("admin/login", formData(ev.target));
    await open(0);
  };
}
export async function startAdmin() {
  document.title = "VNE · Редакция";
  document.body.classList.add("admin");
  try {
    await api("admin/session");
    await open(0);
  } catch (e) {
    if (e.status === 401) login();
    else throw e;
  }
}
async function open(index) {
  await init(true);
  $("header").innerHTML =
    `<div class="wrap"><a href="/" class="brand">VNE.</a><div class="chips">${tabs.map((t, i) => `<button data-tab="${i}" class="pill ${i === index ? "active" : ""}">${t}</button>`).join("")}</div><button id="logout">Выйти</button></div>`;
  $$("[data-tab]").forEach((b) => (b.onclick = () => open(+b.dataset.tab)));
  $("#logout").onclick = async () => {
    await api("admin/logout", {});
    login();
  };
  main.innerHTML = '<div class="skeleton"></div>';
  await [
    dashboard,
    () => events(),
    () => events("pending"),
    cityList,
    sourceList,
  ][index]();
}
async function dashboard() {
  const d = await api("admin/dashboard");
  main.innerHTML = `<h1>Обзор</h1><div class="grid">${[
    ["Опубликовано", d.status.find((r) => r.name === "published")?.count || 0],
    ["На модерации", d.status.find((r) => r.name === "pending")?.count || 0],
    ["Просмотры", d.stats.views],
    ["Переходы", d.stats.clicks],
    ["Дубликаты", d.stats.duplicates],
  ]
    .map(([k, v]) => `<div class="panel">${k}<h2 class="link">${v}</h2></div>`)
    .join("")}</div>
<div class="fields">${table(
    ["Город", "События"],
    d.cities.map((r) => [h(r.name), r.count]),
  )}${table(
    ["Источник", "События"],
    d.sources.map((r) => [h(r.name), r.count]),
  )}</div>
<h2>Популярное</h2>${table(
    ["Название", "Просмотры", "Переходы"],
    d.popular.map((e) => [h(e.title), e.views, e.clicks]),
  )}
<h2>Последние импорты</h2>${logs(d.logs)}<h2>Сообщения об ошибках</h2>${table(
    ["Событие", "Время", "Текст"],
    d.reports.map((r) => [h(r.title), time(r.at), h(r.message)]),
  )}`;
}
async function events(status = "", page = 1, query = "") {
  const params = new URLSearchParams({ status, page, q: query });
  const { items, total, limit } = await api("admin/events?" + params);
  main.innerHTML = `<div class="line"><h2>События · ${total}</h2><button class="primary" id="create">Создать</button></div>
<form id="find" class="row"><input name="q" placeholder="Поиск по названию" value="${h(query)}">${field("status", "Статус", status, [["", "Все"], ...actions])}<button class="pill">Найти</button></form>
${table(
  ["", "Событие", "Город", "Начало", "Источник", "Статус", ""],
  items.map((e) => [
    `<input type="checkbox" class="pick" value="${e.id}">`,
    `<button class="link" data-edit="${e.id}">${h(e.title)}</button>`,
    h(e.city),
    date(e, true),
    h(e.sourceName),
    statuses[e.status],
    `<button data-remove="${e.id}">Удалить</button>`,
  ]),
)}
<div class="row"><button id="all" class="pill">Выбрать все</button>${field("next", "Для выбранных", "published", actions)}<button class="primary" id="mass">Применить</button></div>
<div class="row"><button id="prev" ${page === 1 ? "disabled" : ""}>←</button>${page}<button id="next" ${page * limit >= total ? "disabled" : ""}>→</button></div>`;
  const again = () => events(status, page, query);
  $("#find").onsubmit = (ev) => {
    ev.preventDefault();
    const f = formData(ev.target);
    events(f.status, 1, f.q);
  };
  $("#prev").onclick = () => events(status, page - 1, query);
  $("#next").onclick = () => events(status, page + 1, query);
  $("#all").onclick = () => {
    const v = $$(".pick:not(:checked)").length > 0;
    $$(".pick").forEach((el) => (el.checked = v));
  };
  $("#mass").onclick = async () => {
    const ids = $$(".pick:checked");
    if (!ids.length) return toast("Выберите события");
    for (const el of ids)
      await api(
        "admin/events/" + el.value,
        { status: $("[name=next]").value },
        "PATCH",
      );
    await again();
  };
  const edit = (e) => {
    main.innerHTML =
      '<div class="line"><h2>' +
      h(e.title || "Новое событие") +
      '</h2><button id="cancel">Назад</button></div>' +
      editor(e, true);
    $("#cancel").onclick = again;
    bindEditor(e, true, async () => {
      toast("Сохранено");
      await again();
    });
    window.scrollTo(0, 0);
  };
  $("#create").onclick = () => edit({});
  $$("[data-edit]").forEach(
    (el) =>
      (el.onclick = () => edit(items.find((e) => e.id == el.dataset.edit))),
  );
  $$("[data-remove]").forEach(
    (el) =>
      (el.onclick = async () => {
        if (confirm("Удалить событие без возможности восстановления?")) {
          await api("admin/events/" + el.dataset.remove, {}, "DELETE");
          await again();
        }
      }),
  );
}
function cityList() {
  main.innerHTML = `<div class="line"><h2>Города</h2><button class="primary" id="create">Добавить город</button></div>${table(
    ["Название", "Slug", "Часовой пояс", "Статус"],
    cities.map((c) => [
      `<button class="link" data-edit="${c.id}">${h(c.name)}</button>`,
      h(c.slug),
      h(c.timezone),
      c.active ? "Включён" : "Отключён",
    ]),
  )}`;
  function edit(c) {
    popup(
      "Город",
      `<form id="cityform">${field("name", "Название", c.name)}${field("slug", "Slug", c.slug)}${field("timezone", "Часовой пояс", c.timezone || "Europe/Moscow")}${field("latitude", "Широта", c.latitude)}${field("longitude", "Долгота", c.longitude)}${field("active", "Активен", c.active, "checkbox")}<button class="primary">Сохранить</button></form>`,
    );
    $("#cityform").onsubmit = async (ev) => {
      ev.preventDefault();
      await api(
        "admin/cities" + (c.id ? "/" + c.id : ""),
        formData(ev.target),
        c.id ? "PATCH" : "POST",
      );
      dialog.close();
      await open(3);
    };
  }
  $("#create").onclick = () => edit({ active: true });
  $$("[data-edit]").forEach(
    (el) =>
      (el.onclick = () => edit(cities.find((c) => c.id == el.dataset.edit))),
  );
}
function sourceList() {
  main.innerHTML =
    '<h1>Источники</h1><div class="fields">' +
    sources
      .filter((s) => s.automatic)
      .map(
        (
          s,
        ) => `<form class="panel" data-source="${s.id}"><h2>${s.name}</h2><p>${!s.configured ? "Требуется настройка .env" : s.enabled ? "Включён" : "Выключен"} · записей ${s.imported}</p>
<small>Попытка — ${time(s.lastAttempt)}<br>Успех — ${time(s.lastSuccess)}<br>${h(s.error)}</small>
${field("intervalHours", "Интервал в часах", s.intervalHours, "number", 'min="1" required')}
<div class="row">${cities.map((c) => field("city" + c.id, c.name, s.cities.includes(c.id), "checkbox")).join("")}</div>
${field("enabled", "Включить", s.enabled, "checkbox", s.configured ? "" : "disabled")}${field("trusted", "Доверенный · публиковать автоматически", s.trusted, "checkbox")}
<div class="row"><button class="primary">Сохранить</button><button type="button" class="pill sync" ${s.enabled && s.configured ? "" : "disabled"}>Обновить сейчас</button><button type="button" class="link logs">Журнал</button></div></form>`,
      )
      .join("") +
    "</div>";
  $$("[data-source]").forEach((f) => {
    const url = "admin/sources/" + f.dataset.source;
    f.onsubmit = async (ev) => {
      ev.preventDefault();
      const b = formData(f);
      b.cities = cities.filter((c) => b["city" + c.id]).map((c) => c.id);
      await api(url, b, "PATCH");
      await open(4);
      toast("Сохранено");
    };
    f.querySelector(".sync").onclick = async (ev) => {
      ev.target.disabled = true;
      try {
        const r = await api(url + "/sync", {});
        toast(r.error || "Обработано — " + r.imported);
        await open(4);
      } finally {
        ev.target.disabled = false;
      }
    };
    f.querySelector(".logs").onclick = async () =>
      popup("Журнал", logs((await api(url + "/logs")).items));
  });
}
