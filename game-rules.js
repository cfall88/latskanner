// The rules of the wheel game, without any screen or sound. Tested in tools/test_game.js.
const Game = {
  POCKETS: 24,

  // slot 0 is before the first song, slot 1 between the first and second, and so on.
  // The same year as a neighbour is right on either side of it.
  fits(line, slot, year) {
    const before = line[slot - 1], after = line[slot];
    return (!before || before.y <= year) && (!after || year <= after.y);
  },

  insert(line, song) {
    const at = line.findIndex(x => x.y > song.y);
    const i = at < 0 ? line.length : at;
    return [...line.slice(0, i), song, ...line.slice(i)];
  },

  // Draws songs that have not been heard yet. Starts over with the oldest ones when they run out.
  deal(songs, mix, heard, n, random = Math.random) {
    const wanted = songs.map((s, i) => i).filter(i => mix === "alla" || !!songs[i].s === (mix === "svenska"));
    const order = new Map(heard.map((i, at) => [i, at]));
    const fresh = wanted.filter(i => !order.has(i));
    for (let i = fresh.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [fresh[i], fresh[j]] = [fresh[j], fresh[i]];
    }
    const again = wanted.filter(i => order.has(i)).sort((a, b) => order.get(a) - order.get(b));
    return [...fresh, ...again].slice(0, n);
  },

  // "Mormor" -> "Mormors", "Lars" -> "Lars", "Spelare 1" -> "Spelare 1:s"
  owner: name => (/[sxz]$/i.test(name) ? name : /\d$/.test(name) ? `${name}:s` : `${name}s`),

  // What a tapped place on the timeline means, in words.
  place(line, slot) {
    const before = line[slot - 1], after = line[slot];
    if (!before) return `Före ${after.y}`;
    if (!after) return `Efter ${before.y}`;
    return before.y === after.y ? `Samma år som ${before.y}` : `Mellan ${before.y} och ${after.y}`;
  },
};
if (typeof module !== "undefined") module.exports = Game;
