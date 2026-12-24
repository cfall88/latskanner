// node tools/test_rules.js
const assert = require("assert"), Rules = require("../rules.js");
const key = t => (Rules.parse(t) || {}).key;
assert.equal(key("www.hitstergame.com/se/aaaa0044/00243"), "aaaa0044/243");
assert.equal(key("https://www.hitstergame.com/SE/AAAA0045/00001"), "aaaa0045/1");
assert.equal(key("https://youtu.be/BaxnrepwXck?si=x"), "yt/BaxnrepwXck");
assert.equal(key("https://music.youtube.com/watch?list=abc&v=BaxnrepwXck&feature=share"), "yt/BaxnrepwXck");
assert.equal(key("https://example.com/menu"), undefined);
assert.equal(key(""), undefined);

const w = Rules.watcher();
assert.equal(w.sighting("a", 0, false), true, "a first card starts");
for (let t = 100; t < 5000; t += 100) assert.equal(w.sighting("a", t, true), false, "the same card is read many times but starts once");
assert.equal(w.sighting("b", 5000, true), true, "a new card starts at once, even while a song plays");
assert.equal(w.sighting("a", 5100, true), false, "the old card still in view does not take over");
assert.equal(w.sighting("a", 12000, true), false, "nor when a hand covered it for a while");
assert.equal(w.sighting("b", 13000, true), false, "the playing card never restarts itself");
assert.equal(w.sighting("b", 20000, false), true, "shown again after the song has stopped: plays again");
assert.equal(w.sighting("a", 90000, true), true, "an old card can be used in the next game");
console.log("rules ok");
