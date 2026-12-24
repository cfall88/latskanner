"use strict";
const $ = id => document.getElementById(id);
const body = document.body, root = document.documentElement.style;
const COLORS = ["#ff9fc6", "#7fd0ff", "#ffb45e", "#8fe3a6", "#cdb7ff", "#ff9d8a", "#c5e354", "#ffe58a"];
const START_COLOR = "#ffd83d";
const still = matchMedia("(prefers-reduced-motion:reduce)").matches;

// Add ?logg to the address to see what the player reports.
if (new URLSearchParams(location.search).has("logg")) {
  const box = body.appendChild(document.createElement("pre"));
  box.style.cssText = "position:fixed;left:8px;top:8px;z-index:9;margin:0;padding:8px;max-height:60vh;overflow:auto;background:#fff;color:#000;font:13px/1.35 monospace;user-select:text";
  window.gameLog = (...x) => { box.textContent += `${(performance.now() / 1000).toFixed(1)} ${x.join(" ")}\n`; box.scrollTop = 1e6; };
}

const saved = {
  get(k, other) { try { return JSON.parse(localStorage.getItem(k)) ?? other; } catch { return other; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode: nothing is remembered */ } },
};

let songs = [], G = null, heard = [];
let turnId = 0;                 // changes when a spin is over, so late answers from YouTube are ignored
let sound = "off", hint = 0;    // sound: off, waiting, playing, paused, ended, blocked, offline
const key = s => `${s.a}|${s.t}`;

/* ---------- The wheel ---------- */

const STEP = 360 / Game.POCKETS, at = (r, deg) => { const a = deg * Math.PI / 180; return `${(r * Math.sin(a)).toFixed(2)} ${(-r * Math.cos(a)).toFixed(2)}`; };

function drawWheel() {
  const pockets = [...Array(Game.POCKETS).keys()].map(n => {
    const a = n * STEP - STEP / 2, b = a + STEP;
    return `<g class="p${n % 2}"><path d="M${at(150, a)}L${at(263, a)}A263 263 0 0 1 ${at(263, b)}L${at(150, b)}A150 150 0 0 0 ${at(150, a)}Z"/>
      <text transform="rotate(${n * STEP}) translate(0 -226)" font-size="46">?</text></g>`;
  }).join("");
  const studs = [...Array(8).keys()].map(n => `<path fill="#fff" transform="rotate(${n * 45}) translate(0 -281)" d="M0-9L6 0 0 9-6 0Z"/>`).join("");
  $("disc").innerHTML = `<circle r="299" fill="#22103a"/>${pockets}${studs}<circle r="150" fill="#22103a"/>`;
}
function markPockets() {
  [...$("disc").querySelectorAll("g")].forEach((g, n) => {
    const y = G && G.wheel[n] ? G.wheel[n].y : 0;
    g.classList.toggle("used", !!y);
    g.lastElementChild.textContent = y || "?";
  });
}

const W = { a: 0, v: 7, aim: 7, plan: null, ball: 0, r: 281 };
const mix = (a, b, u) => a + (b - a) * u;
let last = performance.now();
function frame(now) {
  const dt = Math.min(.05, (now - last) / 1000);
  last = now;
  if (W.plan) step(W.plan, (now - W.plan.t0) / 1000);
  else {
    W.v += (W.aim - W.v) * (1 - Math.exp(-dt / .5));
    W.a += W.v * dt;
    W.ball = G && G.pocket != null ? W.a + G.pocket * STEP : W.ball - 14 * dt;
    W.r = G && G.pocket != null ? 178 : 281;
  }
  $("disc").style.transform = `rotate(${W.a.toFixed(3)}deg)`;
  $("ball").style.transform = `rotate(${W.ball.toFixed(3)}deg) translateY(${(-W.r / 6).toFixed(3)}cqmin)`;
  requestAnimationFrame(frame);
}

// The wheel turns one way, the ball the other. The ball slows down, falls and rides along in its pocket.
const TIME = 5.4, DROP = 4.1, FAST = 320, SLOW = 20;
const wheelAt = t => SLOW * t + (FAST - SLOW) * TIME / 3 * (1 - (1 - Math.min(t, TIME) / TIME) ** 3);
function roll(pocket) {
  if (still) { W.a = -pocket * STEP; return new Promise(r => setTimeout(r, 700)); }
  return new Promise(done => {
    const land = W.a + wheelAt(DROP) + pocket * STEP;
    const lap = (((W.ball - land) % 360) + 360) % 360;
    W.plan = { t0: performance.now(), a0: W.a, pocket, land, travel: 1440 + lap, done, tickAt: 0, tickNo: 0, landed: false };
  });
}
function step(p, t) {
  W.a = p.a0 + wheelAt(t);
  if (t < DROP) {
    W.ball = p.land + p.travel * (1 - t / DROP) ** 1.75;
    const fall = Math.max(0, (t - DROP * .66) / (DROP * .34));
    W.r = t < .35 ? mix(178, 281, 1 - (1 - t / .35) ** 2) : mix(281, 178, fall ** 1.6) + Math.abs(Math.sin(fall * Math.PI * 3)) * 26 * (1 - fall) * (fall > 0);
  } else {
    const u = t - DROP;
    if (!p.landed) { p.landed = true; clonk(); }
    W.ball = W.a + p.pocket * STEP + 4 * Math.exp(-5 * u) * Math.sin(26 * u);
    W.r = 178 + 14 * Math.exp(-6 * u) * Math.abs(Math.sin(15 * u));
  }
  const no = Math.floor((W.ball - W.a) / STEP);
  if (no !== p.tickNo && t < DROP) { p.tickNo = no; if (t - p.tickAt > .045) { p.tickAt = t; click(.12 + .3 * (t / DROP)); } }
  if (t >= TIME) { W.plan = null; W.v = SLOW; p.done(); }
}

/* ---------- Small sounds ---------- */

let ac = null, noise = null;
function openSound() {
  if (ac) return;
  try {
    ac = new (window.AudioContext || window.webkitAudioContext)();
    noise = ac.createBuffer(1, 600, ac.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < 600; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / 600) ** 6;
  } catch { ac = null; }
}
function click(v) {
  if (!ac) return;
  const s = ac.createBufferSource(), g = ac.createGain();
  s.buffer = noise; g.gain.value = v;
  s.connect(g).connect(ac.destination); s.start();
}
function tone(f, when, long, v, type = "triangle") {
  if (!ac) return;
  const t = ac.currentTime + when, o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.value = f;
  g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.001, t + long);
  o.connect(g).connect(ac.destination); o.start(t); o.stop(t + long);
}
const clonk = () => { click(.7); tone(190, 0, .13, .4); };
function verdict(right) {
  Music.volume(30);
  setTimeout(() => Music.volume(100), 1300);
  if (right) [523, 659, 784, 1047].forEach((f, i) => tone(f, i * .1, .45, .3));
  else [233, 175].forEach((f, i) => tone(f, i * .22, .5, .32));
}

/* ---------- The game ---------- */

const me = () => G.players[G.turn];
const songNow = () => songs[G.wheel[G.pocket].i];
const save = () => saved.set("spel", { ...G, count: songs.length });
function hear(i) { heard = [...heard.filter(x => x !== i), i]; saved.set("hörda", heard.map(x => key(songs[x]))); }

function newGame(names, goal, mixName) {
  const first = Game.deal(songs, mixName, heard, names.length);
  first.forEach(hear);
  G = { goal, mix: mixName, turn: 0, phase: "spin", pocket: null, slot: null, right: false, wheel: [],
        players: names.map((name, i) => ({ name, color: COLORS[i], points: 0, tries: 0, line: [{ y: songs[first[i]].y }] })) };
  fillWheel();
  begin();
}
function fillWheel() { G.wheel = Game.deal(songs, G.mix, heard, Game.POCKETS).map(i => ({ i, y: 0 })); }

function begin() {
  openSound();
  if (!matchMedia("(display-mode:fullscreen),(display-mode:standalone)").matches && document.documentElement.requestFullscreen)
    document.documentElement.requestFullscreen({ navigationUI: "hide" }).catch(() => {});
  keepAwake();
  save(); markPockets(); draw(); flood(me().color);
}

async function spin() {
  if (!G || G.phase !== "spin") return;
  openSound();
  const open = G.wheel.map((w, n) => (w.y ? -1 : n)).filter(n => n >= 0);
  const pocket = open[Math.floor(Math.random() * open.length)], id = ++turnId;
  G.slot = null; G.phase = "roll"; G.landing = pocket;
  setSound("waiting"); showVideo(false); draw();
  bringSong(pocket, id);                     // loads while the wheel turns
  await roll(pocket);
  if (id !== turnId) return;
  G.pocket = pocket; G.phase = "listen";
  W.aim = SLOW;
  Music.play();
  clearTimeout(hint);
  hint = setTimeout(() => { if (sound === "waiting") setSound("slow"); }, 5000);
  save(); draw();
}

// If YouTube refuses every version of a song, the pocket quietly gets another one.
async function bringSong(pocket, id) {
  for (let i = 0; i < 3; i++) {
    if (i) await new Promise(r => setTimeout(r, 700));      // go easy on YouTube
    if (id !== turnId) return;
    const w = G.wheel[pocket];
    hear(w.i);
    let ok;
    try { ok = await Music.prepare(songs[w.i].v); } catch { ok = null; }
    if (id !== turnId) return;
    if (ok === null) { setSound("offline"); return; }
    if (ok) { if (G.phase === "listen") Music.play(); return; }
    swap(pocket);
  }
  setSound("offline");
}
function swap(pocket) {
  const busy = G.wheel.map(w => w.i);
  G.wheel[pocket].i = Game.deal(songs, G.mix, heard, Game.POCKETS + 2).find(i => !busy.includes(i)) ?? G.wheel[pocket].i;
}

function lock() {
  const p = me(), s = songNow();
  G.right = Game.fits(p.line, G.slot, s.y);
  p.tries++;
  G.wheel[G.pocket].y = s.y;
  verdict(G.right);
  settle();
}
function settle() {
  const p = me(), s = songNow();
  if (G.right) { p.points++; p.line = Game.insert(p.line, { y: s.y, now: 1 }); }
  G.phase = p.points >= G.goal ? "won" : "reveal";
  save(); markPockets(); draw();
  if (G.phase === "won") party();
}
function next() {
  me().line.forEach(x => delete x.now);
  G.turn = (G.turn + 1) % G.players.length;
  G.phase = "spin"; G.slot = null;
  if (G.wheel.every(w => w.y)) { fillWheel(); G.pocket = null; markPockets(); }
  turnId++;
  showVideo(false); save(); draw(); flood(me().color);
}
function skip() {
  turnId++;
  Music.stop(); setSound("off");
  swap(G.pocket);
  G.phase = "spin"; G.slot = null;
  showVideo(false); save(); draw();
}
function party() {
  G.players.map(p => p.color).concat(me().color).forEach((c, i) => setTimeout(() => { if (G && G.phase === "won") flood(c); }, 700 + i * 420));
}

/* ---------- What the screen shows ---------- */

function setSound(s) {
  sound = s;
  body.toggleAttribute("data-sound", s === "playing" || !G);
  if (G) { W.aim = G.phase === "listen" ? (s === "playing" ? SLOW : 0) : 7; if (G.phase === "listen") draw(); }
}
Music.on(e => { if (e !== "failed") setSound(e); });

function showVideo(on) { body.toggleAttribute("data-video", on); }

const text = (el, s) => { el.textContent = s; };
const title = s => { text($("head"), s); $("head").className = s.length > 15 ? "long" : ""; };
function buttons(list) {
  $("keys").replaceChildren(...list.filter(Boolean).map(([label, does, main]) => {
    const b = document.createElement("button");
    b.type = "button"; b.textContent = label; b.onclick = does;
    if (main) b.className = "main";
    return b;
  }));
}
const videoButton = () => [body.hasAttribute("data-video") ? "Dölj videon" : "Visa videon", () => { showVideo(!body.hasAttribute("data-video")); draw(); }];

function draw() {
  const p = me(), ph = G.phase;
  body.dataset.phase = ph;
  body.dataset.hub = { spin: "go", roll: "roll", listen: "ask", reveal: "year", won: "year" }[ph];
  const s = G.pocket != null && (ph === "reveal" || ph === "won") ? songNow() : null;
  text($("hubText"), ph === "spin" ? "Snurra" : ph === "roll" ? "" : s ? s.y : "?");
  $("hub").setAttribute("aria-label", ph === "spin" ? "Snurra hjulet" : ph === "listen" ? "Pausa eller fortsätt låten" : s ? `År ${s.y}` : "Hjulet snurrar");
  $("hub").disabled = ph === "roll";

  if (ph === "spin") {
    title(`${Game.owner(p.name)} tur`);
    text($("sub"), "Tryck på Snurra så väljer hjulet en låt.");
    buttons([]);
  } else if (ph === "roll") {
    title(`${Game.owner(p.name)} tur`);
    text($("sub"), "Hjulet snurrar.");
    buttons([]);
  } else if (ph === "listen") {
    title(G.slot == null ? "När kom låten?" : `${Game.place(p.line, G.slot)}?`);
    const say = { waiting: "Låten startar.", slow: "Kommer det reklam? Visa videon så går det att hoppa över den.",
      blocked: "Webbläsaren väntar på ett tryck innan ljudet får starta.", offline: "YouTube svarar inte. Kontrollera internet och tryck på Byt låt.",
      ended: "Låten är slut." }[sound];
    text($("sub"), say || (G.slot == null ? "Tryck på ett plus på tidslinjen där låten passar in." : "Du kan ändra dig tills du låser."));
    buttons([
      sound === "blocked" ? ["Spela", () => Music.play(), 1] : G.slot != null && ["Lås svaret", lock, 1],
      sound === "slow" ? videoButton() : (sound === "playing" || sound === "paused") && [sound === "paused" ? "Fortsätt" : "Pausa", toggle],
      ["Från början", () => Music.restart()],
      ["Byt låt", skip],
    ]);
  } else {
    const after = G.players[(G.turn + 1) % G.players.length];
    const won = ph === "won";
    title(won ? `${p.name} vinner!` : G.right ? "Rätt!" : "Fel");
    text($("sub"), `${s.t} med ${s.a} kom ${s.y}.${won ? ` ${p.points} rätt på ${p.tries} försök.` : ""}`);
    buttons(won
      ? [["Spela igen", () => newGame(G.players.map(x => x.name), G.goal, G.mix), 1], ["Ändra spelare", toSetup], videoButton()]
      : [[G.players.length > 1 ? `Nästa: ${after.name}` : "Nästa låt", next, 1], videoButton(), !G.right && ["Räkna som rätt", () => { G.right = true; settle(); }]]);
  }

  for (const el of [$("score"), body]) el.toggleAttribute("data-many", G.players.length > 4);
  $("score").replaceChildren(...G.players.map((x, i) => {
    const li = document.createElement("li"), n = document.createElement("span"), b = document.createElement("b");
    n.textContent = x.name; b.textContent = x.points;
    li.style.setProperty("--c", x.color);
    li.style.setProperty("--p", `${Math.min(100, x.points / G.goal * 100)}%`);
    li.className = i === G.turn ? "on" : "";
    li.append(n, b);
    return li;
  }));

  text($("whose"), `${Game.owner(p.name)} tidslinje`);
  const row = [];
  for (let i = 0; i <= p.line.length; i++) {
    if (ph === "listen") {
      const g = document.createElement("button");
      g.type = "button"; g.className = G.slot === i ? "gap on" : "gap";
      g.textContent = G.slot === i ? "?" : "+";
      g.setAttribute("aria-label", Game.place(p.line, i));
      g.onclick = () => { G.slot = i; draw(); };
      row.push(g);
    }
    if (p.line[i]) {
      const y = document.createElement("div");
      y.className = p.line[i].now ? "year new" : "year";
      y.textContent = p.line[i].y;
      row.push(y);
    }
  }
  $("years").dataset.size = p.line.length > 8 ? "s" : p.line.length > 5 ? "m" : "l";
  $("years").replaceChildren(...row);
}

function flood(color) {
  const f = $("flood"), r = $("hub").getBoundingClientRect();
  const done = () => { root.setProperty("--bg", color); f.classList.remove("go"); f.style.background = ""; };
  document.querySelector("meta[name=theme-color]").content = color;
  clearTimeout(flood.t);
  if (still) return done();
  f.style.setProperty("--x", `${r.left + r.width / 2}px`);
  f.style.setProperty("--y", `${r.top + r.height / 2}px`);
  f.style.background = color;
  f.classList.remove("go");
  void f.offsetWidth;
  f.classList.add("go");
  flood.t = setTimeout(done, 550);
}

function toggle() { if (sound === "paused" || sound === "ended") Music.play(); else Music.pause(); }
$("hub").onclick = () => { if (!G) return; if (G.phase === "spin") spin(); else if (G.phase === "listen") toggle(); };

/* ---------- Start screen ---------- */

let names = saved.get("spelare", ["", ""]);
function drawNames(focus) {
  const box = $("names");
  box.replaceChildren(...names.map((name, i) => {
    const d = document.createElement("div"), input = document.createElement("input");
    d.className = "name"; d.style.setProperty("--c", COLORS[i]);
    input.value = name; input.maxLength = 14; input.placeholder = `Spelare ${i + 1}`;
    input.setAttribute("aria-label", `Namn på spelare ${i + 1}`); input.enterKeyHint = "next";
    input.oninput = () => { names[i] = input.value; };
    input.onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); const all = box.querySelectorAll("input"); (all[i + 1] || $("start")).focus(); } };
    d.append(input);
    if (names.length > 1) {
      const x = document.createElement("button");
      x.type = "button"; x.textContent = "×"; x.setAttribute("aria-label", `Ta bort spelare ${i + 1}`);
      x.onclick = () => { names.splice(i, 1); drawNames(); };
      d.append(x);
    }
    return d;
  }));
  if (names.length < COLORS.length) {
    const add = document.createElement("button");
    add.type = "button"; add.id = "add"; add.textContent = "Lägg till spelare";
    add.onclick = () => { names.push(""); drawNames(names.length - 1); };
    box.append(add);
  }
  if (focus != null) box.querySelectorAll("input")[focus].focus();
}
function toSetup() {
  turnId++;
  G = null; W.aim = 7;
  Music.stop();
  saved.set("spel", null);
  showVideo(false); setSound("off"); markPockets();
  body.dataset.phase = "setup"; body.dataset.hub = "ask"; text($("hubText"), "?"); $("resume").hidden = true;
  body.removeAttribute("data-many");
  drawNames(); flood(START_COLOR);
}
$("form").onsubmit = e => {
  e.preventDefault();
  if (!songs.length) return;
  saved.set("spelare", names);
  const f = new FormData(e.target);
  saved.set("val", { goal: f.get("goal"), mix: f.get("mix") });
  newGame(names.map((n, i) => n.trim() || `Spelare ${i + 1}`), +f.get("goal"), f.get("mix"));
};

let awake = null;
async function keepAwake() { try { awake = await navigator.wakeLock.request("screen"); } catch { /* the screen may dim */ } }
document.addEventListener("visibilitychange", () => { if (!document.hidden && G) keepAwake(); });

async function load() {
  try { songs = await (await fetch("songs.json")).json(); }
  catch { setTimeout(load, 3000); return; }
  $("start").disabled = false; text($("start"), "Starta spelet");
  const place = new Map(songs.map((s, i) => [key(s), i]));
  heard = saved.get("hörda", []).map(k => place.get(k)).filter(i => i != null);
  const old = saved.get("spel", null);
  if (old && old.phase !== "won") {
    $("resume").hidden = false;
    $("resume").onclick = () => {
      G = old;
      const newList = G.count !== songs.length;      // the song list was updated since the game was saved
      if (G.phase !== "reveal" || newList) {
        if (G.phase === "reveal") { me().line.forEach(x => delete x.now); G.turn = (G.turn + 1) % G.players.length; }
        G.phase = "spin"; G.pocket = null; G.slot = null;
      }
      if (newList) { const fresh = Game.deal(songs, G.mix, heard, Game.POCKETS); G.wheel = G.wheel.map((w, n) => (w.y ? w : { i: fresh[n], y: 0 })); }
      begin();
    };
  }
}

const val = saved.get("val", null);
if (val) for (const k of ["goal", "mix"]) { const r = document.querySelector(`input[name=${k}][value="${val[k]}"]`); if (r) r.checked = true; }
drawWheel(); drawNames(); load();
requestAnimationFrame(frame);
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
