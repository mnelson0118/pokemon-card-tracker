"""Fetch daily TCGPlayer market prices from TCGCSV and write one compact JSON file.

Prices are keyed by TCGPlayer product ID, the number in every card link, so each
card gets its own price. TCGCSV asks for one sync a day, a custom User-Agent and
a short pause between requests, and it doesn't allow calls from a web page.

Output, in the given folder:
  prices.json  {"updated": "...", "prices": {"<productId>": {"<printing>": market, ...}}}
  sets.json    {"<set name>": [productId, ...]}
"""
import json
import sys
import time
import urllib.error
import urllib.request

BASE = "https://tcgcsv.com"
CATEGORIES = {3: "Pokemon", 85: "Pokemon Japan"}
HEADERS = {"User-Agent": "PokedexCardTracker/1.0"}


def get(path):
    for attempt in range(4):
        try:
            req = urllib.request.Request(BASE + path, headers=HEADERS)
            with urllib.request.urlopen(req, timeout=30) as res:
                return res.read().decode("utf-8")
        except (urllib.error.URLError, TimeoutError):
            if attempt == 3:
                raise
            time.sleep(5 * (attempt + 1))


def main(out_dir):
    updated = get("/last-updated.txt").strip()
    prices = {}
    sets = {}
    for category, name in CATEGORIES.items():
        groups = json.loads(get(f"/tcgplayer/{category}/groups"))["results"]
        before = len(prices)
        for group in groups:
            time.sleep(0.12)
            rows = json.loads(get(f"/tcgplayer/{category}/{group['groupId']}/prices"))["results"]
            if rows:
                sets.setdefault(group["name"], []).extend(sorted({row["productId"] for row in rows}))
            for row in rows:
                if row.get("marketPrice") is not None:
                    prices.setdefault(str(row["productId"]), {})[row["subTypeName"]] = row["marketPrice"]
        found = len(prices) - before
        print(f"{name}: {len(groups)} sets, {found} priced products")
        # Never replace a good file with a broken one
        if found < 1000:
            sys.exit(f"Too few prices for {name}; keeping yesterday's file")
    for name, data in (("prices.json", {"updated": updated, "prices": prices}), ("sets.json", sets)):
        with open(f"{out_dir}/{name}", "w", encoding="utf-8") as f:
            json.dump(data, f, separators=(",", ":"), ensure_ascii=False)


if __name__ == "__main__":
    main(sys.argv[1])
