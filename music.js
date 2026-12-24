// Plays songs through YouTube's own player. A song is loaded silently first, so refused videos
// can be swapped for a backup before anyone notices.
const Music = (() => {
  let yt = null, ids = [], at = 0, want = "", settle = null, tell = () => {};
  const log = (...x) => window.gameLog && window.gameLog(...x);
  const store = { get() { try { return JSON.parse(localStorage.getItem("spärrade") || "[]"); } catch { return []; } },
                  add(id) { try { localStorage.setItem("spärrade", JSON.stringify([...new Set([...store.get(), id])].slice(-400))); } catch { /* private mode */ } } };

  const ready = new Promise((ok, no) => {
    window.onYouTubeIframeAPIReady = () => {
      const p = new YT.Player("yt", {
        width: "100%", height: "100%",
        playerVars: { autoplay: 1, playsinline: 1, rel: 0, iv_load_policy: 3, disablekb: 1, fs: 0, hl: "sv", origin: location.origin },
        events: { onReady: () => { yt = p; log("player ready"); ok(); }, onStateChange: e => state(e.data), onError: e => refused(e.data),
                  onAutoplayBlocked: () => { log("autoplay blocked"); if (want === "play") tell("blocked"); } },
      });
    };
    const s = document.createElement("script");
    s.src = "https://www.youtube.com/iframe_api";
    s.onerror = no;
    document.head.append(s);
    setTimeout(no, 25000);
  });
  ready.catch(() => log("no contact with YouTube"));

  function load() {
    log("load", ids[at]);
    yt.mute();
    yt.loadVideoById({ videoId: ids[at], startSeconds: 0 });
  }
  function done(ok) { if (settle) { settle(ok); settle = null; } }
  function state(s) {
    log("state", s, want);
    if (s === 1 && want === "prepare") { yt.pauseVideo(); yt.seekTo(0, true); want = "ready"; done(true); }
    else if (s === 1 && want === "ready") yt.pauseVideo();
    else if (s === 1 && want === "play") tell("playing");
    else if (s === 2 && want === "play") tell("paused");
    else if (s === 0 && want === "play") tell("ended");
  }
  function refused(code) {
    log("error", code, ids[at]);
    if (code === 100 || code === 101 || code === 150) store.add(ids[at]);
    if (++at < ids.length) { load(); if (want === "play") sound(); }
    else { done(false); if (want === "play") tell("failed"); }
  }
  function sound() { yt.unMute(); yt.setVolume(100); }

  return {
    ready,
    on(f) { tell = f; },
    // Resolves true when the song can start from 0:00, false when no video works.
    async prepare(list) {
      done(false);
      await ready;
      const bad = new Set(store.get());
      ids = [...list.filter(x => !bad.has(x)), ...list.filter(x => bad.has(x))];
      at = 0;
      want = "prepare";
      const p = new Promise(r => { settle = r; });
      load();
      return p;
    },
    play() { want = "play"; sound(); yt.playVideo(); },
    pause() { if (yt) yt.pauseVideo(); },
    restart() { want = "play"; sound(); yt.seekTo(0, true); yt.playVideo(); },
    stop() { want = ""; if (yt) yt.stopVideo(); },
    another() { if (at + 1 < ids.length) { at++; load(); if (want === "play") sound(); return true; } return false; },
    volume(v) { if (yt) yt.setVolume(v); },
    time() { return (yt && yt.getCurrentTime && yt.getCurrentTime()) || 0; },
  };
})();
