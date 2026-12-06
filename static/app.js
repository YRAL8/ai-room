"use strict";
const token = location.hash.slice(1);
const NAMES = { user: "Вы", claude: "Claude", gpt: "GPT", gemini: "Gemini", system: "Комната" };
let room = null, lastId = 0, busy = null, target = "all";
const $ = (id) => document.getElementById(id);

async function api(path, body) {
  const opt = { headers: { "X-Room-Token": token } };
  if (body) { opt.method = "POST"; opt.headers["Content-Type"] = "application/json"; opt.body = JSON.stringify(body); }
  const r = await fetch(path, opt);
  if (!r.ok) throw new Error(r.status + " " + (await r.text()));
  return r.json();
}

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text; // never innerHTML: model output is untrusted
  return e;
}

async function loadRooms() {
  const d = await api("/api/rooms");
  if (room && !d.rooms.includes(room)) room = null;
  const box = $("rooms"); box.replaceChildren();
  for (const name of d.rooms) {
    const b = el("button", "room" + (name === room ? " active" : ""), name);
    b.type = "button"; b.onclick = () => openRoom(name);
    box.append(b);
  }
  const pick = $("roomPick"); pick.replaceChildren();
  for (const name of d.rooms) { const o = el("option", "", name); o.value = name; o.selected = name === room; pick.append(o); }
  const sel = $("newProject"); sel.replaceChildren();
  for (const p of d.projects) { const o = el("option", "", p); o.value = p; sel.append(o); }
  if (!room && d.rooms.length) openRoom(d.rooms[0]);
}

function openRoom(name) {
  room = name; lastId = 0; $("log").replaceChildren(); document.body.classList.remove("aside-open");
  try { localStorage.setItem("room", name); } catch (e) {}
  loadRooms(); poll();
}

// Minimal, safe formatting: **bold** and `code`. Built from text nodes only, never innerHTML.
function richText(text) {
  const div = el("div");
  for (const part of text.split(/(\*\*[^*\n]+\*\*|`[^`\n]+`)/)) {
    if (/^\*\*[^*\n]+\*\*$/.test(part)) div.append(el("b", "", part.slice(2, -2)));
    else if (/^`[^`\n]+`$/.test(part)) div.append(el("code", "", part.slice(1, -1)));
    else if (part) div.append(document.createTextNode(part));
  }
  return div;
}

function render(m) {
  const box = el("div", "msg " + m.who);
  box.append(el("div", "who", (NAMES[m.who] || m.who) + (m.kind === "summary" ? " · итог" : "")));
  box.append(richText(m.text));
  $("log").append(box);
}

function setControls() {
  const off = !room || !!busy;
  document.querySelectorAll("#chips .chip, #text, #send").forEach((b) => (b.disabled = off));
  $("send").hidden = !!busy; $("stop").hidden = !busy;
  const who = busy ? busy.split("+").map((b) => NAMES[b] || b).join(" и ") : "";
  $("typing").textContent = busy ? `${who} ${busy.includes("+") ? "думают" : "думает"}… (может занять несколько минут)` : "";
}

async function poll() {
  if (!room) return;
  try {
    const d = await api(`/api/room/${encodeURIComponent(room)}?after=${lastId}`);
    const log = $("log");
    const atBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 80;
    for (const m of d.messages) { render(m); lastId = m.id; }
    if (d.messages.length && atBottom) log.scrollTop = log.scrollHeight;
    busy = d.busy;
    renderTasks(d.tasks || []);
    const hv = d.heavy ? ` · ⚙ тяжёлая задача: ${d.heavy.who === "terminal" ? "Claude в терминале" : d.heavy.who} (${Math.round(d.heavy.seconds / 60)} мин)` : "";
    $("head").textContent = `${room} — проект: ${d.project.split("/projects/").pop()}${hv}`;
    $("pull").hidden = !d.github;
  } catch (e) {
    $("typing").textContent = "Нет связи с программой комнаты: " + e.message;
  }
  setControls();
}

const STATUS = {
  queued: "⏳ ждёт кабинета", working: "🛠 Claude работает в кабинете…", reviewing: "🔍 GPT проверяет…",
  ready: "✅ готово — решите", accepted: "✔ принято в проект", publish: "📦 готово к публикации — скажите Claude в терминале «опубликуй задание»",
  pushed: "☁️ на GitHub", rejected: "✖ отклонено", failed: "⚠ не завершено",
};
let tasksKey = "";
function renderTasks(tasks) {
  const show = tasks.filter((t) => !["pushed", "rejected", "accepted"].includes(t.status) || t === tasks[tasks.length - 1]);
  const key = JSON.stringify(show);
  if (key === tasksKey) return;
  tasksKey = key;
  const box = $("tasks"); box.replaceChildren();
  for (const t of show) {
    const row = el("div", "task");
    row.append(el("b", "", `№${t.n}`), el("span", "", t.title), el("span", "st", STATUS[t.status] || t.status));
    const act = (label, action, cls, confirmText) => {
      const b = el("button", cls || "", label); b.type = "button";
      b.onclick = async () => {
        if (confirmText && !window.confirm(confirmText)) return;
        b.disabled = true;
        try { await api(`/api/room/${encodeURIComponent(room)}/task/${t.n}/${action}`, {}); }
        catch (e) { alertBox(e.message); }
        tasksKey = ""; poll();
      };
      row.append(b);
    };
    if (t.status === "ready") { act("Принять", "accept", "ok"); act("Отклонить", "reject"); }
    if (t.status === "failed") act("Убрать", "reject");
    box.append(row);
  }
}

async function send(text, to) {
  if (!text.trim()) return;
  try {
    await api(`/api/room/${encodeURIComponent(room)}/send`, { text, target: to });
    $("text").value = ""; grow(); setTarget("all");
    if (to !== "cabinet") { busy = ["gpt", "gemini"].includes(to) ? to : "claude"; setControls(); }
    setTimeout(poll, 300);
  } catch (e) { alertBox(e.message); }
}

function alertBox(msg) { $("typing").textContent = "Ошибка: " + msg; }

const PLACEHOLDER = { all: "Сообщение всем…", claude: "Только Claude…", gpt: "Только GPT…",
  gemini: "Только Gemini…", cabinet: "Задание Claude в кабинет…" };
function setTarget(t) {
  target = t;
  document.querySelectorAll("#chips .chip[data-target]").forEach((c) => c.classList.toggle("on", c.dataset.target === t));
  $("text").placeholder = PLACEHOLDER[t];
}
function grow() { const x = $("text"); x.style.height = "auto"; x.style.height = Math.min(x.scrollHeight + 2, 150) + "px"; }
document.querySelectorAll("#chips .chip[data-target]").forEach((c) => (c.onclick = () => { setTarget(c.dataset.target); $("text").focus(); }));
$("text").oninput = grow;
$("form").onsubmit = (e) => { e.preventDefault(); send($("text").value, target); };
$("text").onkeydown = (e) => { if (e.key === "Enter" && e.ctrlKey) { $("form").requestSubmit(); } };
$("simple").onclick = () => send("Объясните, пожалуйста, последнее сообщение проще: без терминов, как для человека, далёкого от программирования.", "all");
$("stop").onclick = () => api(`/api/room/${encodeURIComponent(room)}/stop`, {}).then(poll);
$("roomPick").onchange = (e) => openRoom(e.target.value);
$("create").onclick = async () => {
  const name = $("newName").value.trim();
  if (!name) return;
  const fromGithub = document.querySelector('input[name="src"]:checked').value === "github";
  const body = fromGithub ? { name, github: $("newRepo").value } : { name, project: $("newProject").value };
  if (fromGithub && !body.github) return;
  $("create").disabled = true; $("create").textContent = fromGithub ? "Скачиваю…" : "Создаю…";
  try { await api("/api/rooms", body); $("newName").value = ""; document.body.classList.remove("aside-open"); openRoom(name); }
  catch (e) { alertBox(e.message); }
  finally { $("create").disabled = false; $("create").textContent = "Создать"; }
};

let reposLoaded = false;
document.querySelectorAll('input[name="src"]').forEach((r) => (r.onchange = async () => {
  const gh = r.value === "github" && r.checked;
  $("newRepo").hidden = !gh; $("newProject").hidden = gh;
  if (gh && !reposLoaded) {
    try {
      const d = await api("/api/github/repos");
      const sel = $("newRepo"); sel.replaceChildren();
      for (const x of d.repos) {
        const o = el("option", "", (x.isPrivate ? "🔒 " : "") + x.nameWithOwner); o.value = x.nameWithOwner; sel.append(o);
      }
      reposLoaded = true;
      if (!$("newName").value && sel.value) $("newName").value = sel.value.split("/")[1];
    } catch (e) { alertBox(e.message); }
  }
}));
$("newRepo").onchange = () => { $("newName").value = $("newRepo").value.split("/")[1]; };
$("menu").onclick = () => document.body.classList.toggle("aside-open");
$("pull").onclick = async () => {
  if (!room) return;
  $("pull").disabled = true;
  try { await api(`/api/room/${encodeURIComponent(room)}/pull`, {}); poll(); }
  catch (e) { alertBox(e.message); }
  finally { $("pull").disabled = false; }
};

if (!token) $("head").textContent = "Откройте комнату через ярлык «Комната ИИ» (нужен ключ в адресе).";
else {
  let saved = null;
  try { saved = localStorage.getItem("room"); } catch (e) {}
  if (saved) room = saved;
  loadRooms().then(poll);
  setInterval(poll, 1500);
}

// Voice dictation (Chrome/Samsung Internet). Text lands in the box for review; nothing is sent automatically.
(function () {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return;
  const mic = $("mic"); mic.hidden = false;
  let rec = null, base = "";
  mic.onclick = () => {
    if (rec) { rec.stop(); return; }
    rec = new SR(); rec.lang = "ru-RU"; rec.interimResults = true; rec.continuous = true;
    base = $("text").value ? $("text").value.replace(/\s*$/, " ") : "";
    rec.onresult = (e) => {
      let finalText = "", interim = "";
      for (let i = 0; i < e.results.length; i++) {
        (e.results[i].isFinal ? (finalText += e.results[i][0].transcript) : (interim += e.results[i][0].transcript));
      }
      $("text").value = base + finalText + interim; grow();
    };
    rec.onerror = (e) => { $("typing").textContent = "Голос: " + (e.error === "not-allowed" ? "нет доступа к микрофону" : e.error); };
    rec.onend = () => { rec = null; mic.classList.remove("on"); mic.textContent = "🎤"; };
    rec.start(); mic.classList.add("on"); mic.textContent = "⏹";
  };
})();
