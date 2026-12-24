"""Builds songs.json for the wheel from tools/songs.txt. Runs in GitHub Actions.

Finds YouTube videos for every song and compares each year with MusicBrainz, the open music database.
Years that differ are listed in years.txt so they can be checked by hand; songs.txt always decides.
"""
import collections
import concurrent.futures as cf
import json
import os
import re
import sys
import time

import requests

import match_cards as mc

MB = {"User-Agent": "latskanner/1.0 ( https://github.com/cfall88/latskanner )"}
# Picked by hand where the search put a live recording, a remake or a long mix first.
FIXES = {
    "Chuck Berry|Johnny B. Goode": ["TReqmJ7iX2M", "Y-9Y4CCIWnM", "CL_c-Nn0uc0"],
    "Boney M.|Ma Baker": ["2GogVZiVFxM", "-G8urYNrDPs", "pTLecrGrWY4"],
    "Soft Cell|Tainted Love": ["22mYcScS_88", "XZVpR3Pk-r8", "jjX3sIjdm30"],
    "Nicole|Ein bißchen Frieden": ["UpiGucQIxnI", "LNrpVRXA4os", "RhUz6iMcRyY", "hp_b-095yPc"],
    "Secret Garden|Nocturne": ["5OYYCXhvrDY", "y5beWOIecS4", "8olVHTGM0WE"],
    "Lill Lindfors & Svante Thuresson|Nygammal vals": ["_9BT930OTb0", "92ea16kplXc", "evEB4bO_M5c", "P3HRr9G9c_s"],
    "George Michael|Careless Whisper": ["gTwn_LoH7ig", "zYkjSbbBpsU", "u8zaaW_AlbE"],
    "Meat Loaf|I'd Do Anything for Love (But I Won't Do That)": ["BPYnpiJlBBY", "ORifARP8PyY", "8mDWI84FlEg"],
    "Ulf Lundell|(Oh la la) Jag vill ha dig": ["q1qFN-qjb8w", "O0TTz98pjyA", "t2WeSFxCo_4"],
    "Jan Johansen|Se på mej": ["9EHg07V48TA", "Hp95B_kHxCg", "gXs4peEN47k"],
    "Orup|Regn hos mig": ["rO-zkd7Zhe4", "mAFwPJkmPa0", "VY81_FkCI4Y"],
    "Olsen Brothers|Fly on the Wings of Love": ["5sTQ3k7fJDU", "hA679ewEcHA", "JF8fkHK0AWs"],
    "Elton John & Dua Lipa|Cold Heart": ["H1pl35KEQoU", "7P6jSZxVTa4", "8_yL7TbcDY0"],
}
PARTS = re.compile(r"\s*(?:&|,| and | och | feat\.? | with )\s*")


def read_list(path="tools/songs.txt"):
    for line in open(path, encoding="utf-8"):
        line = line.strip()
        if line and not line.startswith("#"):
            y, a, t, *f = line.split("|")
            yield {"year": int(y), "artist": a, "title": t, "s": int("s" in f), "seconds": 0}


def rate(song, item, kind):
    """The scoring from the card list, but any of the named artists may match."""
    best = mc.score({**song, "artist": song["artist"].replace(",", " ")}, item, kind)
    for part in PARTS.split(song["artist"]):
        if len(part) > 2:
            best = max(best, mc.score({**song, "artist": part}, item, kind) - .01)
    return round(best, 3)


def videos(song):
    query = f'{song["artist"]} {song["title"]}'
    found = {}
    lists = {k: mc.search(query, k) for k in ("songs", "videos")}
    for item in lists["songs"]:                      # the length of the album recording helps judge the videos
        if item.get("duration_seconds") and rate(song, item, "songs") >= .85:
            song["seconds"] = item["duration_seconds"]
            break
    for kind, items in lists.items():
        for item in items:
            v = item.get("videoId")
            if v and v not in found:
                found[v] = {"id": v, "kind": kind, "score": rate(song, item, kind), "title": item.get("title"),
                            "artist": ", ".join(a.get("name", "") for a in item.get("artists") or []),
                            "seconds": item.get("duration_seconds")}
    s, m = ([p for p in sorted(found.values(), key=lambda p: -p["score"]) if p["kind"] == k][:4] for k in ("songs", "videos"))
    order = [p for pair in zip(s + [None] * 4, m + [None] * 4) for p in pair if p]
    if s and m and m[0]["score"] > s[0]["score"] + .03:
        order.sort(key=lambda p: -p["score"])
    keep = []
    for p in order:
        if len(keep) < 5 and p["score"] >= (.88 if keep else .7) and mc.can_embed(p["id"]) == 200:
            keep.append(p)
    return keep, [p for p in order if p not in keep][:3]


def years_until(song):
    """The release years MusicBrainz knows for this recording, up to and including the year in the list."""
    title = re.sub(r"[\(\[].*?[\)\]]", "", song["title"]).strip(" -") or song["title"].strip("()")
    lead = PARTS.split(song["artist"])[0] if song["artist"] not in ("Earth, Wind & Fire", "Simon & Garfunkel") else song["artist"]
    q = 'recording:"{}" AND artist:"{}" AND firstreleasedate:[1900 TO {}-12-31]'.format(title.replace('"', ""), lead, song["year"])
    for i in range(7):
        try:
            r = requests.get("https://musicbrainz.org/ws/2/recording", params={"query": q, "fmt": "json", "limit": 100}, headers=MB, timeout=30)
            if r.status_code == 200:
                break
        except requests.RequestException:
            pass
        time.sleep(2 + 3 * i)
    else:
        return None
    years = collections.Counter()
    for x in r.json().get("recordings", []):
        name, y = x.get("title", ""), (x.get("first-release-date") or "")[:4]
        if y.isdigit() and mc.like(name, title) >= .9 and not mc.WRONG_VERSION.search(x.get("disambiguation", "")):
            years[int(y)] += 1
    return years


def find_videos():
    songs = list(read_list())
    print(len(songs), "songs,", sum(s["s"] for s in songs), "Swedish")
    with cf.ThreadPoolExecutor(8) as pool:
        for s, (keep, rest) in zip(songs, pool.map(videos, songs)):
            s["picks"], s["rest"] = keep, rest
    out = [{"t": s["title"], "a": s["artist"], "y": s["year"], "s": s["s"],
            "v": FIXES.get(f'{s["artist"]}|{s["title"]}') or [p["id"] for p in s["picks"]]} for s in songs if s["picks"]]
    json.dump(out, open("out/songs.json", "w"), ensure_ascii=False, separators=(",", ":"))
    json.dump(songs, open("out/check.json", "w"), ensure_ascii=False, indent=0)
    print("with video:", len(out))
    for s in songs:
        p = (s["picks"] or [{}])[0]
        if not p or p["score"] < .95:
            print("VIDEO", s["artist"], "-", s["title"], "=>", p.get("artist"), "-", p.get("title"), p.get("score"))


def check_years(part, parts):
    """MusicBrainz takes one question a second, so the list is split over several machines."""
    path = "tools/recheck.txt" if os.path.exists("tools/recheck.txt") else "tools/songs.txt"
    for s in list(read_list(path))[part::parts]:
        found = years_until(s)
        if found is None:
            word = "NOANSWER"
        else:
            word = "EARLIER " if found and min(found) < s["year"] else "OK      " if found else "UNKNOWN "
        print(word, s["year"], "|", dict(sorted((found or {}).items())), "|", s["artist"], "-", s["title"], flush=True)
        time.sleep(1.1)


if __name__ == "__main__":
    os.makedirs("out", exist_ok=True)
    if sys.argv[1] == "videos":
        find_videos()
    else:
        check_years(int(sys.argv[2]), int(sys.argv[3]))
