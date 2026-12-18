"""Refresh attributed Ujire headline links from RSS and public newspaper listings."""
import json
import subprocess
import re
from datetime import datetime, timezone, timedelta
from email.utils import parsedate_to_datetime
from html import unescape
from pathlib import Path
from unicodedata import normalize
from urllib.parse import urlencode
from urllib.request import Request, urlopen
from xml.etree import ElementTree

SOURCES = {
    "Suddi Bidugade": "belthangady.suddinews.com",
    "Suddi Udaya": "suddiudaya.com",
}
DAILIES = {
    "Udayavani": "udayavani.com",
    "Vijaya Karnataka": "vijaykarnataka.com",
    "Vijayavani": "www.vijayavani.net",
}
OUTPUT = Path(__file__).with_name("news.json")
UJIRE = "ಉಜಿರೆ"
LOCATION = re.compile(r"(?<![\w\u0c80-\u0cff])(?:ಉಜಿರೆ|ಉಜಿರೇ|ujire\b)", re.I)


def is_local(title, description):
    # A newsroom dateline may introduce a story about another town.
    lead = normalize("NFC", unescape(re.sub(r"<[^>]*>", " ", description))).strip()
    lead = re.sub(r"^(?:ಉಜಿರೆ|ಉಜಿರೇ|ujire)(?:\s*,[^:]{0,24})?\s*[:：-]\s*", "", lead, flags=re.I)
    return bool(LOCATION.search(normalize("NFC", title)) or
                LOCATION.search(lead[:180]))


def headlines(host):
    request = Request("https://" + host + "/feed/?" + urlencode({"s": UJIRE}), headers={
        "User-Agent": "NammaUjire/1.0 (+http://nammaujire.com/)"
    })
    with urlopen(request, timeout=25) as response:
        tree = ElementTree.fromstring(response.read(2_000_000))
    items = tree.findall("./channel/item")
    if not items:
        raise ValueError("Empty feed")
    seen = set()
    for item in items:
        url = item.findtext("link", "").strip()
        title = " ".join(item.findtext("title", "").split())
        if not url.startswith("https://" + host + "/") or not title or url in seen:
            continue
        if not is_local(title, item.findtext("description") or ""):
            continue
        try:
            date = parsedate_to_datetime(item.findtext("pubDate", ""))
        except (TypeError, ValueError):
            continue
        seen.add(url)
        label = title[:80].rsplit(" ", 1)[0] + "…" if len(title) > 80 else title
        yield {"title": label, "url": url, "date": date.astimezone(timezone.utc).isoformat(), "location": "Ujire"}


def regional(data):
    try:
        raw = subprocess.check_output(
            ["node", str(OUTPUT.with_name("dailies.cjs"))], timeout=145)
        feeds = json.loads(raw)
    except (OSError, subprocess.SubprocessError, ValueError) as exc:
        print(f"::warning::Regional sources unavailable ({type(exc).__name__})")
        feeds = {}
    host = DAILIES["Vijaya Karnataka"]
    try:
        url = "https://" + host + "/staticsitemap/vk/news/sitemap-48hours.xml"
        with urlopen(url, timeout=12) as response:
            root = ElementTree.fromstring(response.read(3_000_000))
        for entry in root.findall("{*}url"):
            title = entry.findtext(".//{*}title") or ""
            date = entry.findtext(".//{*}publication_date")
            link = entry.findtext("{*}loc") or ""
            if date and "/articleshow/" in link and is_local(title, ""):
                feeds.setdefault(host, []).append(dict(title=title, date=date, url=link))
    except (OSError, ElementTree.ParseError) as error:
        print(f"::warning::News sitemap unavailable ({type(error).__name__})")
    now = datetime.now(timezone.utc)
    for name, host in DAILIES.items():
        previous = data.get(name, {})
        links = {}
        for story in previous.get("items", []) + feeds.get(host, []):
            title = " ".join(unescape(story["title"]).split("|")[0].split())
            url = story["url"]
            if not url.startswith("https://" + host + "/") or not is_local(title, ""):
                continue
            try:
                date = datetime.fromisoformat(story["date"].replace("Z", "+00:00")).astimezone(timezone.utc)
            except ValueError:
                continue
            if now - timedelta(days=90) <= date <= now:
                links[url] = dict(title=title[:160], url=url, location="Ujire", date=date.isoformat())
        checked = now.isoformat() if host in feeds else previous.get("checked")
        data[name] = {"checked": checked, "items": sorted(
            links.values(), key=lambda item: item["date"], reverse=True)[:10]}
        print(name, len(links))
    return len(feeds)


def refresh():
    data = json.loads(OUTPUT.read_text(encoding="utf-8")) if OUTPUT.exists() else {}
    successes = regional(data)
    for source, host in SOURCES.items():
        if source in data:
            data[source]["items"] = [
                story for story in data[source]["items"] if story.get("location") == "Ujire"
            ]
        try:
            stories = sorted(headlines(host), key=lambda story: story["date"], reverse=True)
        except Exception as error:
            print(f"::warning::{source} retained previous links ({type(error).__name__})")
            continue
        data[source] = {"checked": datetime.now(timezone.utc).isoformat(), "items": stories[:10]}
        successes += 1
        print(source, len(stories))
    if not successes:
        raise SystemExit("All feeds unavailable")
    OUTPUT.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    refresh()

