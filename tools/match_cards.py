"""Builds the card list for the app: card number -> YouTube video ids.

Runs in GitHub Actions. For every card in the chosen sets it
  1. reads which song the card points to (the game's own public card list),
  2. looks up title, artist and length,
  3. finds the same recording on YouTube Music, plus backup videos,
  4. keeps only videos that allow playback on other sites.

Output (folder "out"):
  cards.json   what the app uses: {"aaaa0044": {"243": ["videoId", "backupId"]}}
  check.json   titles and scores, only for checking the matches by eye
  sets.json    all sets in the card list, for adding more boxes later
"""
import concurrent.futures as cf
import difflib
import json
import os
import re
import sys
import threading
import time
import unicodedata

import requests
from ytmusicapi import YTMusic

CARD_LIST = "https://hitster.jumboplay.com/hitster-assets/gameset_database.json"
SETS = [s.strip() for s in os.environ.get("SETS", "aaaa0044,aaaa0045").split(",") if s.strip()]
OUT = "out"
UA = {"User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36",
      "Accept-Language": "en;q=0.9"}
SPOTIFY_ID = re.compile(r"(?:^|[/:])([0-9A-Za-z]{22})(?:$|\?)")
WRONG_VERSION = re.compile(r"\b(live|karaoke|kar|covers?|covered|remix|instrumental|tribute|sped up|slowed|nightcore|8d|"
                           r"reaction|demo|acoustic|akustisk|medley|re-?recorded|session|rehearsal|made famous|"
                           r"in the style of|originally performed|backing track|lullaby|8.?bit|workout|christmas version|"
                           r"classic version|piano version|sing king|tutorial|mashup|konsert|allsång)\b", re.I)
# Cards where the search picked a live recording or missed the artist's own upload. Checked by hand.
FIXES = {
    "aaaa0044": {"70": ["2GogVZiVFxM", "pTLecrGrWY4"]},
    "aaaa0045": {"10": ["0dzxcnJH-9I", "X886R5ef_Ok"],
                 "127": ["asbqaAAp7KA", "FHP_hcvbY9c", "2KgMTRdoNak"],
                 "304": ["Np6x8ZffjjA", "i3MXiTeH_Pg"]},
}
local = threading.local()


def get(url, tries=4, **kw):
    for i in range(tries):
        try:
            r = requests.get(url, headers=UA, timeout=25, **kw)
            if r.status_code not in (429, 500, 502, 503, 504):
                return r
        except requests.RequestException as e:
            r = e
        time.sleep(1.5 * (i + 1) ** 2)
    return r


def find_sets(node, sku=None, name=None, found=None):
    """Finds the card lists wherever they sit in the file."""
    if found is None:
        found = {}
    if isinstance(node, dict):
        sku = node.get("sku") or node.get("SKU") or sku
        name = node.get("gameset_name") or node.get("name") or name
        for v in node.values():
            find_sets(v, sku, name, found)
    elif isinstance(node, list):
        cards = {}
        for c in node:
            if not isinstance(c, dict):
                continue
            number = next((int(v) for k, v in c.items() if "number" in k.lower() and str(v).isdigit()), None)
            track = next((m.group(1) for v in c.values() if isinstance(v, str) for m in [SPOTIFY_ID.search(v)] if m), None)
            if number is not None:
                cards[number] = track
        if cards:
            found.setdefault(sku, {"name": name, "cards": {}, "sample": node[0]})["cards"].update(cards)
        else:
            for v in node:
                find_sets(v, sku, name, found)
    return found


def song_info(track):
    """Title, artist, length and release year for a track."""
    r = get(f"https://open.spotify.com/embed/track/{track}")
    if isinstance(r, requests.Response) and r.ok:
        m = re.search(r'<script id="__NEXT_DATA__"[^>]*>(.*?)</script>', r.text, re.S)
        if m:
            try:
                e = json.loads(m.group(1))["props"]["pageProps"]["state"]["data"]["entity"]
                return {"title": e.get("name") or e.get("title"),
                        "artist": ", ".join(a["name"] for a in e.get("artists") or []),
                        "seconds": round((e.get("duration") or 0) / 1000),
                        "year": ((e.get("releaseDate") or {}).get("isoString") or "")[:4]}
            except (KeyError, TypeError, ValueError):
                pass
    r = get(f"https://open.spotify.com/oembed?url=https://open.spotify.com/track/{track}")
    if isinstance(r, requests.Response) and r.ok:
        return {"title": r.json().get("title"), "artist": "", "seconds": 0, "year": ""}
    return None


def plain(s):
    s = unicodedata.normalize("NFKD", s or "").encode("ascii", "ignore").decode().lower()
    s = re.sub(r"\s[-–]\s.*(remaster|version|mix|edit|mono|stereo|single|from|feat|bonus).*$", "", s)
    s = re.sub(r"[\(\[].*?[\)\]]", " ", s)
    s = re.sub(r"\b(feat|ft)\b.*$", " ", s)
    return re.sub(r"[^a-z0-9]+", " ", s).strip()


def like(a, b):
    a, b = plain(a), plain(b)
    if not a or not b:
        return 0.0
    if a in b or b in a:
        return 0.95 if a != b else 1.0
    return difflib.SequenceMatcher(None, a, b).ratio()


def yt():
    if not hasattr(local, "yt"):
        local.yt = YTMusic(language="en", location="SE")
    return local.yt


def search(query, kind):
    for i in range(4):
        try:
            return yt().search(query, filter=kind, limit=8) or []
        except Exception as e:  # network hiccups and layout surprises alike
            err = e
            time.sleep(1.5 * (i + 1))
    print("search failed", query, repr(err)[:150])
    return []


def score(song, item, kind):
    artists = " ".join(a.get("name", "") for a in item.get("artists") or [])
    title = item.get("title", "")
    lead = song["artist"].split(",")[0]
    t = max(like(song["title"], title), like(song["title"], title.split(" - ", 1)[-1]))
    a = max(like(lead, artists), 0.95 if plain(lead) and plain(lead) in plain(title) else 0) if lead else 0.6
    secs = item.get("duration_seconds") or 0
    if song["seconds"] and secs:
        off = abs(secs - song["seconds"])
        d = 1 if off <= 4 else max(0, 1 - (off - 4) / (40 if kind == "songs" else 90))
    else:
        d = 0.5
    s = 0.45 * t + 0.35 * a + 0.2 * d
    found = {w.lower() for w in WRONG_VERSION.findall(f"{title} | {artists}")}
    if found - {w.lower() for w in WRONG_VERSION.findall(f'{song["title"]} | {song["artist"]}')}:
        s -= 0.35
    return round(s, 3)


def can_embed(video):
    r = get(f"https://www.youtube.com/oembed?format=json&url=https://www.youtube.com/watch?v={video}", tries=3)
    return r.status_code if isinstance(r, requests.Response) else 0


def match(number, track):
    row = {"card": number, "track": track}
    song = song_info(track) if track else None
    if not song or not song["title"]:
        return {**row, "error": "no title"}
    row.update(song)
    lead = song["artist"].split(",")[0]
    title = re.sub(r"\s[-–]\s.*(remaster|version|mono|stereo).*$", "", song["title"], flags=re.I)
    query = f"{lead} {title}".strip()
    picks = {}
    for kind in ("songs", "videos"):
        for item in search(query, kind):
            v = item.get("videoId")
            if v and v not in picks:
                picks[v] = {"id": v, "kind": kind, "score": score(song, item, kind), "title": item.get("title"),
                            "artist": ", ".join(a.get("name", "") for a in item.get("artists") or []),
                            "seconds": item.get("duration_seconds")}
    songs = sorted((p for p in picks.values() if p["kind"] == "songs"), key=lambda p: -p["score"])
    videos = sorted((p for p in picks.values() if p["kind"] == "videos"), key=lambda p: -p["score"])
    # The album recording first, then the music video, then the runners-up.
    order = [p for pair in zip(songs[:3] + [None] * 3, videos[:3] + [None] * 3) for p in pair if p]
    if songs and videos and videos[0]["score"] > songs[0]["score"] + 0.03:
        order.sort(key=lambda p: -p["score"])
    keep = []
    for p in order:
        # A backup has to be the same recording; the first video may be a slightly worse match.
        if len(keep) == 3 or p["score"] < (0.88 if keep else 0.62):
            continue
        p["embed"] = can_embed(p["id"])
        if p["embed"] == 200:
            keep.append(p)
    row["picks"] = keep
    row["rejected"] = [p for p in order if p not in keep][:4]
    return row


def main():
    os.makedirs(OUT, exist_ok=True)
    r = get(CARD_LIST)
    print("card list:", getattr(r, "status_code", r), len(getattr(r, "content", b"")))
    data = r.json()
    found = find_sets(data)
    listing = [{"sku": k, "name": v["name"], "cards": len(v["cards"]), "with_track": sum(1 for t in v["cards"].values() if t),
                "sample": v["sample"]} for k, v in found.items()]
    json.dump({"top_level": list(data)[:20] if isinstance(data, dict) else "list", "sets": listing},
              open(f"{OUT}/sets.json", "w"), ensure_ascii=False, indent=1)
    cards_out, check = {}, {}
    for sku in SETS:
        if sku not in found:
            print("missing set", sku)
            continue
        cards = found[sku]["cards"]
        print(sku, found[sku]["name"], len(cards), "cards")
        with cf.ThreadPoolExecutor(8) as pool:
            rows = list(pool.map(lambda c: match(*c), sorted(cards.items())))
        check[sku] = rows
        cards_out[sku] = {str(x["card"]): [p["id"] for p in x["picks"]] for x in rows if x.get("picks")}
        cards_out[sku].update(FIXES.get(sku, {}))
        weak = [x for x in rows if not x.get("picks") or x["picks"][0]["score"] < 0.95]
        print(sku, "matched", len(cards_out[sku]), "of", len(cards), "| to check by eye:", len(weak))
        for x in weak[:60]:
            best = (x.get("picks") or [{}])[0]
            print("  ", x["card"], x.get("artist"), "-", x.get("title"), "=>", best.get("artist"), "-", best.get("title"), best.get("score"))
    json.dump(cards_out, open(f"{OUT}/cards.json", "w"), separators=(",", ":"))
    json.dump(check, open(f"{OUT}/check.json", "w"), ensure_ascii=False, indent=0)


if __name__ == "__main__":
    sys.exit(main())
