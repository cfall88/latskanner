"use strict";
const $ = id => document.getElementById(id);
const body = document.body, video = $("video"), cam = $("cam");
const COLORS = ["#ff9fc6", "#7fd0ff", "#ffb45e", "#8fe3a6", "#cdb7ff", "#ff9d8a", "#c5e354", "#ffd83d"];

let phase = "start", facing = "user", cards = null, song = null, count = 0;
let stream = null, wakeLock = null, sound = null, slowTimer = 0;

// Add ?logg to the address to see what the player and the camera report.
const logBox = new URLSearchParams(location.search).has("logg") ? document.body.appendChild(document.createElement("pre")) : null;
if (logBox) logBox.style.cssText = "position:fixed;left:8px;top:8px;z-index:9;margin:0;padding:8px;max-height:70vh;overflow:auto;background:#fff;color:#000;font:14px/1.35 monospace;user-select:text";
const log = (...x) => { if (logBox) logBox.textContent += `${(performance.now() / 1000).toFixed(1)} ${x.join(" ")}\n`; };

/* ---------- What the screen says ---------- */

const clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const played = () => (yt && yt.getCurrentTime && yt.getCurrentTime()) || 0;

const SCREENS = {
  wait:    { head: "Visa ett kort", sub: "Håll QR-koden mot kameran, ungefär 30 cm från surfplattan." },
  load:    { head: "Vilket år", ask: 1, sub: () => `Låt ${count} startar`, keys: ["reveal"] },
  slow:    { head: "Vilket år", ask: 1, sub: "Kommer det reklam? Tryck på Visa videon för att hoppa över den.", main: "Prova en annan video", keys: ["reveal"] },
  play:    { head: "Vilket år", ask: 1, sub: () => `Låt ${count}, ${clock(played())}`, main: "Pausa", keys: ["again", "reveal"] },
  pause:   { head: "Pausad", sub: () => `Låt ${count}, ${clock(played())}`, main: "Fortsätt", keys: ["again", "reveal"] },
  end:     { head: "Låten är slut", sub: "Håll upp nästa kort.", main: "Spela igen", keys: ["reveal"] },
  blocked: { head: "Tryck på Spela", sub: "Webbläsaren väntar på ett tryck innan ljudet får starta.", main: "Spela" },
  nosong:  { head: "Låten går inte att spela", sub: "YouTube har spärrat den. Ta ett nytt kort." },
  unknown: { head: "Okänt kort", sub: () => `Koden finns inte i listan: ${lastUnknown}` },
  nocam:   { head: "Kameran är avstängd", sub: () => camHelp, main: "Försök igen" },
  offline: { head: "Ingen kontakt med YouTube", sub: "Kontrollera att surfplattan har internet.", main: "Försök igen" },
};
let lastUnknown = "", camHelp = "";

function show(name) {
  phase = name;
  const s = SCREENS[name], text = v => (typeof v === "function" ? v() : v);
  body.dataset.phase = name;
  body.toggleAttribute("data-ask", !!s.ask);
  $("head").textContent = s.head;
  $("sub").textContent = text(s.sub);
  $("toggle").hidden = !s.main;
  if (s.main) $("toggle").textContent = s.main;
  for (const k of ["again", "reveal"]) $(k).hidden = !(s.keys || []).includes(k);
}
setInterval(() => { if (phase === "play") $("sub").textContent = SCREENS.play.sub(); }, 500);

function showVideo(on) {
  body.toggleAttribute("data-video", on);
  $("reveal").textContent = on ? "Dölj videon" : "Visa videon";
}

/* The new colour spreads from the camera picture, so everyone sees that the card was read. */
function flood(color) {
  const f = $("flood"), r = cam.getBoundingClientRect(), root = document.documentElement.style;
  const done = () => { root.setProperty("--bg", color); f.classList.remove("go"); f.style.background = ""; };
  document.querySelector("meta[name=theme-color]").content = color;
  if (matchMedia("(prefers-reduced-motion:reduce)").matches) return done();
  f.style.setProperty("--x", `${r.left + r.width / 2}px`);
  f.style.setProperty("--y", `${r.top + r.height / 2}px`);
  f.style.background = color;
  f.classList.remove("go");
  void f.offsetWidth;
  f.classList.add("go");
  clearTimeout(flood.t);
  flood.t = setTimeout(done, 500);
}

function blip() {
  if (!sound) return;
  const t = sound.currentTime, o = sound.createOscillator(), g = sound.createGain();
  o.frequency.setValueAtTime(880, t);
  o.frequency.setValueAtTime(1320, t + .07);
  g.gain.setValueAtTime(.16, t);
  g.gain.exponentialRampToValueAtTime(.001, t + .2);
  o.connect(g).connect(sound.destination);
  o.start(t);
  o.stop(t + .21);
}

/* ---------- Music ---------- */

let yt = null, ytReady = null;
function loadPlayer() {
  ytReady = new Promise((ready, fail) => {
    const make = () => {
      const p = new YT.Player("yt", {
        width: "100%", height: "100%",
        playerVars: { autoplay: 1, playsinline: 1, rel: 0, iv_load_policy: 3, disablekb: 1, fs: 0, hl: "sv", origin: location.origin },
        events: {
          onReady: () => { log("player ready"); yt = p; ready(); },
          onStateChange: e => onPlayer(e.data),
          onError: e => { log("player error", e.data); tryNext(); },
          onAutoplayBlocked: () => { log("autoplay blocked"); show("blocked"); },
        },
      });
    };
    if (window.YT && YT.Player) return make();
    window.onYouTubeIframeAPIReady = make;
    const s = document.createElement("script");
    s.src = "https://www.youtube.com/iframe_api";
    s.onerror = fail;
    document.head.append(s);
    setTimeout(fail, 20000);
  });
  ytReady.catch(() => {});
}

async function play(key, ids) {
  song = { key, ids, i: 0 };
  count++;
  showVideo(false);
  show("load");
  flood(COLORS[(count - 1) % COLORS.length]);
  const mine = song;
  try { await ytReady; } catch { if (song === mine) show("offline"); return; }
  if (song === mine) start();
}

function start() {
  clearTimeout(slowTimer);
  slowTimer = setTimeout(() => { if (phase === "load") show("slow"); }, 7000);
  yt.unMute();
  yt.setVolume(100);
  log("load", song.key, song.ids[song.i]);
  yt.loadVideoById({ videoId: song.ids[song.i], startSeconds: 0 });
}

function tryNext() {
  if (!song) return;
  if (++song.i < song.ids.length) { show("load"); start(); }
  else { clearTimeout(slowTimer); show("nosong"); }
}

function onPlayer(s) {
  log("player state", s);
  if (!song) return;
  if (s === 1) { clearTimeout(slowTimer); show("play"); }
  else if (s === 2 && phase === "play") show("pause");
  else if (s === 0 && phase === "play") show("end");
}

/* ---------- Cards ---------- */

const watcher = Rules.watcher();
let odd = { text: "", n: 0 };

function onCode(text) {
  const card = Rules.parse(text);
  if (!card) {
    // Something else with a QR code. Read it twice before saying anything, and never cut off a song.
    odd = odd.text === text ? { text, n: odd.n + 1 } : { text, n: 1 };
    if (odd.n === 2 && phase !== "play" && phase !== "load") { lastUnknown = text.slice(0, 90); show("unknown"); }
    return;
  }
  const busy = phase === "play" || phase === "load" || phase === "slow";
  if (!watcher.sighting(card.key, performance.now(), busy)) return;
  const ids = card.video ? [card.video] : cards && cards[card.set] && cards[card.set][card.card];
  if (!ids) { lastUnknown = text.slice(0, 90); if (phase !== "play") show("unknown"); return; }
  blip();
  cam.classList.add("hit");
  setTimeout(() => cam.classList.remove("hit"), 900);
  play(card.key, ids);
}

/* ---------- Camera and QR reading ---------- */

async function openCamera() {
  closeCamera();
  const wants = [
    { facingMode: { ideal: facing }, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } },
    { facingMode: { ideal: facing } },
    true,
  ];
  let problem;
  for (const v of wants) {
    try { stream = await navigator.mediaDevices.getUserMedia({ video: v, audio: false }); break; }
    catch (e) { problem = e; if (e.name === "NotAllowedError") break; }
  }
  if (!stream) {
    camHelp = !navigator.mediaDevices || problem.name === "NotAllowedError"
      ? "Tryck på ikonen till vänster om adressen, öppna Behörigheter och tillåt kameran."
      : problem.name === "NotReadableError" ? "En annan app använder kameran. Stäng den och försök igen."
      : "Ingen kamera hittades.";
    show("nocam");
    return false;
  }
  const track = stream.getVideoTracks()[0];
  const set = track.getSettings ? track.getSettings() : {};
  cam.classList.toggle("mirror", (set.facingMode || facing) === "user");
  const can = track.getCapabilities ? track.getCapabilities() : {};
  if ((can.focusMode || []).includes("continuous")) track.applyConstraints({ advanced: [{ focusMode: "continuous" }] }).catch(() => {});
  track.onended = () => { if (!document.hidden && phase !== "start") setTimeout(openCamera, 800); };
  log("camera", set.width, "x", set.height, set.facingMode || "?", native ? "own reader" : "jsQR");
  video.srcObject = stream;
  await video.play().catch(() => {});
  return true;
}
function closeCamera() {
  if (stream) stream.getTracks().forEach(t => { t.onended = null; t.stop(); });
  stream = null;
}

const canvas = document.createElement("canvas");
const pen = canvas.getContext("2d", { willReadFrequently: true });
let native = null, nativeWorks = false, worker = null, workerBusy = false, turn = 0;

async function setUpReaders() {
  try {
    if ("BarcodeDetector" in window && (await BarcodeDetector.getSupportedFormats()).includes("qr_code"))
      native = new BarcodeDetector({ formats: ["qr_code"] });
  } catch { native = null; }
  worker = new Worker("scan-worker.js");
  worker.onmessage = e => { workerBusy = false; if (e.data) onCode(e.data); };
  worker.onerror = () => { workerBusy = true; };
}

// Alternates between the whole picture and an enlarged middle, so both near and far cards are found.
function grab(limit, close, invert) {
  const w = video.videoWidth, h = video.videoHeight;
  const sw = close ? Math.min(w, h) * .7 : w, sh = close ? sw : h;
  const k = Math.min(1, limit / Math.max(sw, sh));
  canvas.width = Math.round(sw * k);
  canvas.height = Math.round(sh * k);
  pen.drawImage(video, (w - sw) / 2, (h - sh) / 2, sw, sh, 0, 0, canvas.width, canvas.height);
  if (invert) {
    // The cards are printed white on black. The tablet's own reader wants black on white.
    pen.globalCompositeOperation = "difference";
    pen.fillStyle = "#fff";
    pen.fillRect(0, 0, canvas.width, canvas.height);
    pen.globalCompositeOperation = "source-over";
  }
}

async function look() {
  if (stream && video.videoWidth && !document.hidden) {
    turn++;
    if (native) {
      grab(1440, turn & 1, turn & 2);
      try {
        for (const c of await native.detect(canvas)) { nativeWorks = true; onCode(c.rawValue); }
      } catch { native = null; }
    }
    if (!workerBusy && worker && !nativeWorks) {
      grab(turn & 1 ? 760 : 1000, turn & 1, false);
      const p = pen.getImageData(0, 0, canvas.width, canvas.height);
      workerBusy = true;
      worker.postMessage({ data: p.data.buffer, w: p.width, h: p.height }, [p.data.buffer]);
    }
  }
  setTimeout(look, 70);
}

/* ---------- Buttons and start ---------- */

async function keepAwake() {
  try { wakeLock = await navigator.wakeLock.request("screen"); } catch { /* the screen may dim, nothing else happens */ }
}

const prefs = { get: () => { try { return localStorage.getItem("kamera"); } catch { return null; } },
                set: v => { try { localStorage.setItem("kamera", v); } catch { /* private mode */ } } };

$("go").onclick = async () => {
  facing = document.querySelector("input[name=cam]:checked").value;
  prefs.set(facing);
  try { sound = new (window.AudioContext || window.webkitAudioContext)(); } catch { sound = null; }
  if (!matchMedia("(display-mode:fullscreen),(display-mode:standalone)").matches && document.documentElement.requestFullscreen)
    document.documentElement.requestFullscreen({ navigationUI: "hide" }).catch(() => {});
  show("wait");
  keepAwake();
  if (!cards) loadCards();
  await openCamera();
  const test = new URLSearchParams(location.search).get("kort");
  if (test) onCode(`www.hitstergame.com/se/${test.includes("/") ? test : "aaaa0044/" + test}`);
};

$("toggle").onclick = () => {
  if (phase === "nocam") { show("wait"); openCamera(); }
  else if (phase === "offline") { loadPlayer(); show("load"); ytReady.then(start, () => show("offline")); }
  else if (phase === "slow") tryNext();
  else if (phase === "play") yt.pauseVideo();
  else if (phase === "end") { yt.seekTo(0, true); yt.playVideo(); }
  else yt.playVideo();
};
$("again").onclick = () => { yt.seekTo(0, true); yt.playVideo(); };
$("reveal").onclick = () => showVideo(!body.hasAttribute("data-video"));
$("flip").onclick = () => {
  facing = facing === "user" ? "environment" : "user";
  prefs.set(facing);
  openCamera();
};

document.addEventListener("visibilitychange", () => {
  if (document.hidden || phase === "start") return;
  keepAwake();
  const t = stream && stream.getVideoTracks()[0];
  if (!t || t.readyState === "ended") openCamera(); else video.play().catch(() => {});
});

async function loadCards() {
  try { cards = await (await fetch("cards.json")).json(); } catch { cards = null; setTimeout(loadCards, 3000); }
}

const saved = prefs.get();
if (saved) { const r = document.querySelector(`input[name=cam][value="${saved === "environment" ? "environment" : "user"}"]`); r.checked = true; }
loadCards();
loadPlayer();
setUpReaders().then(look);
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
