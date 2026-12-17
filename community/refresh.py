"""Refresh attributed RSS links without downloading article bodies."""
import json
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from pathlib import Path
from urllib.request import Request, urlopen
from xml.etree import ElementTree

SOURCES = {
    "Suddi Bidugade": "belthangady.suddinews.com",
    "Suddi Udaya": "suddiudaya.com",
}
OUTPUT = Path(__file__).with_name("news.json")


def headlines(host):
    request = Request("https://" + host + "/feed/", headers={
        "User-Agent": "NammaUjire/1.0 (+http://nammaujire.com/)"
    })
    with urlopen(request, timeout=25) as response:
        tree = ElementTree.fromstring(response.read(2_000_000))
    seen = set()
    for item in tree.findall("./channel/item"):
        url = item.findtext("link", "").strip()
        title = " ".join(item.findtext("title", "").split())
        if not url.startswith("https://" + host + "/") or not title or url in seen:
            continue
        try:
            date = parsedate_to_datetime(item.findtext("pubDate", ""))
        except (TypeError, ValueError):
            continue
        seen.add(url)
        label = title[:80].rsplit(" ", 1)[0] + "…" if len(title) > 80 else title
        yield {"title": label, "url": url, "date": date.astimezone(timezone.utc).isoformat()}


def refresh():
    data = json.loads(OUTPUT.read_text(encoding="utf-8")) if OUTPUT.exists() else {}
    successes = 0
    for source, host in SOURCES.items():
        try:
            stories = sorted(headlines(host), key=lambda story: story["date"], reverse=True)
            if not stories:
                raise ValueError("Empty feed")
        except Exception as error:
            print(f"::warning::{source} retained previous links ({type(error).__name__})")
            continue
        data[source] = {"checked": datetime.now(timezone.utc).isoformat(), "items": stories[:10]}
        successes += 1
        print(source, len(stories))
    if not successes:
        raise SystemExit("Both feeds unavailable")
    OUTPUT.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    refresh()

