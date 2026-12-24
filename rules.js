// What a QR code means, and when a card in front of the camera should start a new song.
// Kept apart from the page so it can be tested on its own (tools/test_rules.js).
const Rules = {
  // "www.hitstergame.com/se/aaaa0044/00243" -> { key: "aaaa0044/243", set: "aaaa0044", card: "243" }
  // A YouTube address works too, so home-made cards can be used.
  parse(text) {
    const t = String(text || "").trim();
    let m = t.match(/hitstergame\.com\/(?:[a-z-]+\/)?([a-z]{4}\d{4})\/0*(\d{1,5})(?!\d)/i);
    if (m) return { key: `${m[1].toLowerCase()}/${m[2]}`, set: m[1].toLowerCase(), card: m[2] };
    m = t.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:[^#]*&)?v=|shorts\/|embed\/))([\w-]{11})(?![\w-])/i);
    if (m) return { key: `yt/${m[1]}`, video: m[1] };
    return null;
  },

  // Decides per sighting. The camera reads the same card many times a second, and an old card may
  // still be lying in view, so only a card that has just appeared counts.
  watcher({ away = 2500, usedAway = 45000, remember = 3 } = {}) {
    const seen = new Map();
    let used = [];
    return {
      sighting(key, now, playing) {
        const last = seen.has(key) ? seen.get(key) : -Infinity;
        seen.set(key, now);
        const current = used[0] === key;
        if (playing && current) return false;
        const wait = playing && used.includes(key) ? usedAway : away;
        if (now - last < wait) return false;
        used = [key, ...used.filter(k => k !== key)].slice(0, remember);
        return true;
      },
    };
  },
};
if (typeof module !== "undefined") module.exports = Rules;
