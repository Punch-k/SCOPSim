#!/usr/bin/env python3
"""SCOPSim Daily: one supply chain news brief a day, written and published by GitHub Actions.

1. Reads trade-press RSS feeds (ocean, air, trucking, warehousing, procurement).
2. Picks the day's lead story and the other key stories from the last 36 hours.
3. Writes a TL;DR in SCOPSim's voice with Gemini (when the GEMINI_API_KEY secret is set); without a key, or if
   Gemini fails, it publishes a plain headline digest so no day is skipped.
4. Renders static pages into daily/: one page per day, index.html (latest), archive.html, feed.xml, sitemap.xml.

Lives in SCOPSim-source as tools/daily/daily_brief.py; build.mjs copies it to ops/daily_brief.py in the public repo,
where .github/workflows/daily.yml runs it. daily/ belongs to this job: deploy.sh keeps it when it republishes the site.

Standard library only. Summaries are written from each outlet's own headline and feed summary, never the
full article, and every story links to the original.
"""
import html
import json
import os
import re
import sys
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from email.utils import format_datetime, parsedate_to_datetime

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))   # public repo root (script sits in ops/)
DOCS = os.path.join(ROOT, "daily")
DATA = os.path.join(DOCS, "data")
SCOP = "https://punch-k.github.io/SCOPSim/"
SITE = SCOP + "daily/"
PULSE = "https://punch-k.github.io/Portfolio/data/pulse.json"
UA = "Mozilla/5.0 (compatible; SCOPSimDaily/1.0; +https://punch-k.github.io/SCOPSim/daily/)"

FEEDS = [
    ("The Loadstar", "https://theloadstar.com/feed/"),
    ("Splash247", "https://splash247.com/feed/"),
    ("Container News", "https://container-news.com/feed/"),
    ("Seatrade Maritime", "https://www.seatrade-maritime.com/rss.xml"),
    ("Supply Chain Dive", "https://www.supplychaindive.com/feeds/news/"),
    ("FreightWaves", "https://www.freightwaves.com/feed"),
    ("SupplyChainBrain", "https://www.supplychainbrain.com/rss"),
    ("gCaptain", "https://gcaptain.com/feed/"),
    ("Logistics Manager", "https://www.logisticsmanager.com/feed/"),
    ("Hellenic Shipping News", "https://www.hellenicshippingnews.com/feed/"),
    ("Transport Topics", "https://www.ttnews.com/rss.xml"),
]

# What makes a story matter to people who run supply chains (title counts double).
TOPICS = {
    "tariff": 3, "strike": 3, "shortage": 3, "disruption": 3, "congestion": 3, "red sea": 3, "suez": 3, "panama": 3,
    "freight rate": 3, "spot rate": 3, "blank sailing": 3, "lead time": 3, "cyberattack": 3, "port": 2, "container": 2,
    "capacity": 2, "inventory": 2, "canal": 2, "warehouse": 2, "trucking": 2, "air cargo": 2, "supplier": 2, "sourcing": 2,
    "nearshoring": 2, "reshoring": 2, "customs": 2, "sanction": 2, "fuel": 2, "labor": 2, "union": 2, "backlog": 2,
    "bankrupt": 2, "drought": 2, "storm": 2, "hurricane": 2, "typhoon": 2, "recall": 2, "semiconductor": 2, "rates": 1,
    "rail": 1, "demand": 1, "oil": 1, "bunker": 1, "automation": 1, "e-commerce": 1, "retail": 1, "forecast": 1,
    "acquisition": 1, "merger": 1, "layoff": 1, "volume": 1, "imports": 1, "exports": 1,
}
NOISE = ("webinar", "podcast", "sponsored", "award", "appoints", "appointed", "promoted", "people on the move", "obituary", "quiz")
STOP = set("the a an and or of to in on for with at by from as is are be its it this that into over after amid new says said will".split())

THEMES = {  # concept -> (label, SCOPSim link, button)
    "bullwhip": ("The Bullwhip Effect", SCOP + "insights/bullwhip.html", "Read: The Bullwhip Effect"),
    "landed-cost": ("Landed Cost", SCOP + "insights/landed-cost.html", "Read: Landed Cost"),
    "utilization": ("Capacity Utilization", SCOP + "insights/utilization.html", "Read: The 100% Utilization Trap"),
    "inventory": ("Inventory and Safety Stock", SCOP + "play/", "Practise It in SCOPSim"),
    "transport-modes": ("Transport Mode Choice", SCOP + "play/", "Practise It in SCOPSim"),
    "sourcing": ("Sourcing Decisions", SCOP + "sourcing/", "Open Sourcing Studio"),
    "warehousing": ("Warehouse Operations", SCOP + "warehouse/", "Open Warehouse Floor"),
    "demand": ("Demand Signals", SCOP + "relay/", "Play Bullwhip Relay"),
}
THEME_WORDS = {
    "bullwhip": ("demand swing", "overstock", "destock", "restock", "order"), "landed-cost": ("tariff", "duty", "customs", "landed"),
    "utilization": ("capacity", "utilization", "congestion", "backlog"), "inventory": ("inventory", "stock", "shortage"),
    "transport-modes": ("air cargo", "rail", "trucking", "ocean", "freight", "rate"), "sourcing": ("supplier", "sourcing", "nearshoring", "reshoring"),
    "warehousing": ("warehouse", "fulfilment", "fulfillment", "automation"), "demand": ("demand", "retail", "sales", "forecast"),
}
LESSON = {
    "bullwhip": "When one link reacts to a demand swing, every link upstream tends to over-correct. Order against smoothed demand and count stock already on the way.",
    "landed-cost": "The cheapest unit price is not the cheapest supply. Freight, duties and delays all belong in the cost you compare.",
    "utilization": "Running close to full capacity leaves no room for variability, so queues and delays grow fast. Some slack is what keeps service steady.",
    "inventory": "Safety stock is the price of uncertainty. When supply gets less reliable, the stock you need to protect service goes up.",
    "transport-modes": "Faster modes cost more per unit but carry less stock in transit. The right mode depends on how costly it is to run out.",
    "sourcing": "A second source costs money until the day the first one fails. Supplier risk belongs in the sourcing decision, not after it.",
    "warehousing": "Warehouse throughput is set by its slowest step. Fix the constraint first, then speed up the rest.",
    "demand": "Read demand signals for what they are. Reacting to noise as if it were a trend is how small changes turn into big swings.",
}

SYSTEM = """You are the editor of SCOPSim Daily, a free morning briefing for supply chain students and operators, published by SCOPSim, a supply chain operations simulation.
Write in plain, confident US English. Short sentences. No hype, no emojis, no markdown.
Use ONLY facts stated in the candidate stories. Never add numbers, names, dates or claims that are not in them; if a detail is unclear, leave it out.
Write in your own words and never copy more than 6 consecutive words from a source.
Return one JSON object with exactly these keys:
{"headline": str, "dek": str, "tldr": [str, str, str], "lead": {"id": int, "title": str, "what": str, "why": str, "watch": str}, "stories": [{"id": int, "title": str, "summary": str}], "theme": str, "lesson": str}
- headline: the edition title in Title Case, at most 80 characters, about the lead story.
- dek: one sentence, at most 30 words, that sums up the day.
- tldr: exactly 3 bullets, each at most 24 words, on the three most important developments.
- lead: the one story that matters most to people who run supply chains. title in Title Case (your words, at most 90 characters); what = 2-3 sentences on what happened; why = 2-3 sentences on why it matters for cost, service or risk; watch = 1-2 sentences on what to watch next.
- stories: 5 to 7 other stories, different from the lead and from each other, spread across ocean, air, road, warehousing and sourcing where possible. title in Title Case (your words, at most 90 characters); summary = 1-2 sentences, at most 40 words.
- theme: one of bullwhip, landed-cost, utilization, inventory, transport-modes, sourcing, warehousing, demand; the concept the lead story best illustrates.
- lesson: 1-2 sentences, at most 45 words, tying the lead story to that concept as a takeaway a student could test in a simulation.
- Every id must come from the candidate list."""


def log(*a):
    print(*a, file=sys.stderr)


def fetch(url, data=None, headers=None, timeout=30):
    req = urllib.request.Request(url, data=data, headers={"User-Agent": UA, **(headers or {})})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()


def post_json(url, body, headers):
    return json.loads(fetch(url, json.dumps(body).encode(), {"Content-Type": "application/json", **headers}, timeout=120))


def clean(t):
    t = re.sub(r"<[^>]+>", " ", html.unescape(t or ""))
    t = re.sub(r"\s+", " ", html.unescape(t)).strip()
    return re.sub(r"\s*(The post .* appeared first on .*|Continue reading.*|Read more.*)$", "", t)


MINOR = set("a an and as at but by for from in into nor of on or over per the to via vs with".split())


def title_case(t):
    """Title Case that keeps acronyms, mixed case and numbers as written (US, Asia-US, VLSFO, 3%)."""
    out = []
    for i, w in enumerate((t or "").split()):
        core = w.strip("\"'‘’“”(")
        if (core.isupper() and len(core) > 1) or any(ch.isupper() for ch in core[1:]) or any(ch.isdigit() for ch in core):
            out.append(w)
        elif i > 0 and core.lower() in MINOR and not out[-1].endswith(":"):
            out.append(w.lower())
        else:
            j = next((k for k, ch in enumerate(w) if ch.isalpha()), None)
            out.append(w if j is None else w[:j] + w[j].upper() + w[j + 1:])
    return " ".join(out)


def sentences(t, n):
    """Cut at a sentence end when one falls in the second half of the limit, else at a word."""
    t = (t or "").strip()
    if len(t) <= n:
        return t
    cut = t[:n]
    m = max(cut.rfind(". "), cut.rfind("? "), cut.rfind("! "))
    return cut[: m + 1] if m > n * 0.45 else clip(t, n)


def clip(t, n):
    t = (t or "").strip()
    return t if len(t) <= n else t[: n].rsplit(" ", 1)[0].rstrip(",;:-") + "…"


# ---------- 1. feeds ----------
def read_feed(name, url):
    root = ET.fromstring(fetch(url))
    ns = {"a": "http://www.w3.org/2005/Atom", "c": "http://purl.org/rss/1.0/modules/content/"}
    items = root.findall(".//item") or root.findall(".//a:entry", ns)
    out = []
    for it in items[:25]:
        title = clean(it.findtext("title") or it.findtext("a:title", namespaces=ns))
        link = (it.findtext("link") or "").strip()
        if not link:
            el = it.find("a:link", ns)
            link = el.get("href", "") if el is not None else ""
        pub = it.findtext("pubDate") or it.findtext("a:updated", namespaces=ns) or it.findtext("a:published", namespaces=ns)
        summ = clean(it.findtext("description") or it.findtext("a:summary", namespaces=ns) or it.findtext("c:encoded", namespaces=ns))
        if not title or not link.startswith("http"):
            continue
        try:
            ts = parsedate_to_datetime(pub) if pub and not pub[:4].isdigit() else datetime.fromisoformat(pub.replace("Z", "+00:00"))
            ts = ts.astimezone(timezone.utc)
        except Exception:
            continue
        out.append({"source": name, "title": title, "link": link, "date": ts, "summary": clip(summ, 600)})
    return out


def words(t):
    return {w for w in re.findall(r"[a-z0-9]+", t.lower()) if len(w) > 3 and w not in STOP}


def candidates(items, used, now):
    for hours in (36, 72):
        pool = [i for i in items if now - i["date"] <= timedelta(hours=hours) and i["link"] not in used
                and not any(n in i["title"].lower() for n in NOISE)]
        if len(pool) >= 12:
            break
    for i in pool:
        t, s = i["title"].lower(), i["summary"].lower()
        i["score"] = sum(w * (2 * (k in t) + (k in s)) for k, w in TOPICS.items()) + max(0, 36 - (now - i["date"]).total_seconds() / 3600) / 12
        i["words"] = words(i["title"])
    clusters = []  # the same story in several outlets is a bigger story
    for i in sorted(pool, key=lambda x: -x["score"]):
        for c in clusters:
            if len(i["words"] & c[0]["words"]) / max(1, len(i["words"] | c[0]["words"])) >= 0.34:
                c.append(i)
                break
        else:
            clusters.append([i])
    heads = []
    for c in clusters:
        h = c[0]
        h["score"] += 3 * len({x["source"] for x in c[1:]} - {h["source"]})
        h["also"] = sorted({x["source"] for x in c if x["source"] != h["source"]})
        heads.append(h)
    heads.sort(key=lambda x: -x["score"])
    per, out = {}, []
    for h in heads:  # at most 4 per outlet so one feed cannot dominate
        if per.get(h["source"], 0) < 4:
            per[h["source"]] = per.get(h["source"], 0) + 1
            out.append(h)
        if len(out) == 24:
            break
    for n, c in enumerate(out):
        c["id"] = n + 1
    return out


# ---------- 2. writers ----------
def prompt(cands, day):
    rows = [{"id": c["id"], "source": c["source"], "published": c["date"].strftime("%Y-%m-%d %H:%M UTC"),
             "title": c["title"], "summary": c["summary"], "also_reported_by": c.get("also", [])} for c in cands]
    return [{"role": "system", "content": SYSTEM},
            {"role": "user", "content": f"Today is {day:%B %d, %Y}. Candidate stories:\n" + json.dumps(rows, ensure_ascii=False)}]


def gemini(msgs):
    key = os.environ.get("GEMINI_API_KEY")
    if not key:
        raise RuntimeError("no GEMINI_API_KEY")
    hdr = {"x-goog-api-key": key}
    names = [m["name"].split("/", 1)[1] for m in json.loads(fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=200", headers=hdr)).get("models", [])
             if "generateContent" in m.get("supportedGenerationMethods", [])]
    ver = lambda n: float((re.findall(r"\d+(?:\.\d+)?", n) or ["0"])[0])
    flash = [n for n in names if "flash" in n and not re.search(r"lite|image|tts|live|exp|preview|audio", n)] or [n for n in names if "flash" in n]
    model = max(flash, key=ver)
    body = {"systemInstruction": {"parts": [{"text": msgs[0]["content"]}]}, "contents": [{"role": "user", "parts": [{"text": msgs[1]["content"]}]}],
            "generationConfig": {"temperature": 0.3, "maxOutputTokens": 4000, "responseMimeType": "application/json"}}
    r = post_json(f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent", body, hdr)
    return "".join(p.get("text", "") for p in r["candidates"][0]["content"]["parts"]), "Gemini · " + model


def validate(raw, cands):
    o = json.loads(re.sub(r"^```(?:json)?|```$", "", raw.strip()).strip())
    ids = {c["id"] for c in cands}
    lead = o["lead"]
    assert int(lead["id"]) in ids and all(lead.get(k) for k in ("title", "what", "why", "watch"))
    stories, seen = [], {int(lead["id"])}
    for s in o.get("stories", []):
        if int(s["id"]) in ids and int(s["id"]) not in seen and s.get("title") and s.get("summary"):
            seen.add(int(s["id"]))
            stories.append({"id": int(s["id"]), "title": clip(s["title"], 100), "summary": clip(s["summary"], 320)})
    tldr = [clip(t, 200) for t in o.get("tldr", []) if t][:3]
    assert len(stories) >= 4 and len(tldr) == 3 and o.get("headline")
    theme = o.get("theme") if o.get("theme") in THEMES else pick_theme(next(c for c in cands if c["id"] == int(lead["id"])))
    return {"headline": clip(o["headline"], 100), "dek": clip(o.get("dek", ""), 240), "tldr": tldr,
            "lead": {"id": int(lead["id"]), "title": clip(lead["title"], 110), "what": clip(lead["what"], 700), "why": clip(lead["why"], 700), "watch": clip(lead["watch"], 400)},
            "stories": stories[:7], "theme": theme, "lesson": clip(o.get("lesson") or LESSON[theme], 360)}


def pick_theme(c):
    t = (c["title"] + " " + c["summary"]).lower()
    return max(THEMES, key=lambda k: sum(w in t for w in THEME_WORDS[k]))


def digest(cands, scanned):
    """No AI available: a plain digest built from the outlets' own headlines, so the day still publishes."""
    lead, rest = cands[0], cands[1:8]
    theme = pick_theme(lead)
    return {"headline": title_case(clip(lead["title"], 100)), "dek": f"The day's top supply chain stories, picked from {scanned} trade outlets.",
            "tldr": [clip(c["title"], 160) for c in cands[:3]],
            "lead": {"id": lead["id"], "title": title_case(lead["title"]), "what": sentences(lead["summary"], 320), "why": "", "watch": ""},
            "stories": [{"id": c["id"], "title": title_case(c["title"]), "summary": sentences(c["summary"], 220)} for c in rest],
            "theme": theme, "lesson": LESSON[theme]}


def write(cands, day, scanned):
    msgs = prompt(cands, day)
    for writer in (gemini,):
        try:
            raw, by = writer(msgs)
            return validate(raw, cands), by
        except Exception as e:
            log(writer.__name__, "unusable:", str(e)[:300])
    return digest(cands, scanned), "digest"


# ---------- 3. pages ----------
CSS = """*{box-sizing:border-box;margin:0;padding:0}
:root{--ink:#0F172A;--dim:#5B6577;--line:#E5E7EB;--bg:#F6F7F9;--accent:#163C8C;--accent-soft:#EAF0FB}
body{font-family:Inter,system-ui,-apple-system,"Segoe UI",sans-serif;color:var(--ink);background:#fff;-webkit-font-smoothing:antialiased;line-height:1.55}
a{color:inherit}.wrap{max-width:1120px;margin:0 auto;padding:0 24px}
.btn{display:inline-flex;align-items:center;gap:8px;padding:11px 18px;border-radius:4px;font-weight:600;font-size:15px;text-decoration:none;border:1px solid transparent;white-space:nowrap}
.btn-primary{background:var(--accent);color:#fff!important;box-shadow:0 8px 20px -8px rgba(22,60,140,.45)}.btn-ghost{background:#fff;color:var(--ink)!important;border-color:#D0D5DD}
nav.top{position:sticky;top:0;z-index:20;background:rgba(255,255,255,.85);backdrop-filter:blur(10px);border-bottom:1px solid var(--line)}
nav.top .wrap{display:flex;align-items:center;gap:16px;min-height:64px;padding-top:12px;padding-bottom:12px}
nav.top .links{margin-left:auto;display:flex;align-items:center;gap:12px;font-size:14px;color:var(--dim)}nav.top .links a{text-decoration:none}
nav.top .btn{padding:9px 16px;font-size:14px}
.logo-full{display:flex;flex-direction:column;justify-content:center;gap:3px;height:42px;text-decoration:none;color:var(--ink)}
.logo-full .lf-eb{font:600 11px/1 Inter,system-ui,sans-serif;letter-spacing:.08em;text-transform:uppercase;color:var(--dim);white-space:nowrap}
.logo-full .lf-row{display:flex;align-items:center;gap:9px;height:28px;font:700 26px/1 Inter,system-ui,sans-serif;letter-spacing:-.02em;white-space:nowrap}
.logo-full .lf-row img{border-radius:8px;display:block}.logo-full .lf-row b span{color:var(--accent)}.logo-full .lf-row i{font-style:normal;font-weight:400;color:var(--dim)}
.res{padding:40px 0 64px}.res .wrap{max-width:860px}.res a{color:var(--accent)}
.crumb{font-size:13px;color:var(--dim);margin-bottom:6px}.crumb a{text-decoration:none}
.eyebrow{font-size:13px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--accent)}
.res h1{font-family:'Source Serif 4',Georgia,serif;font-size:clamp(30px,4.2vw,42px);line-height:1.12;margin:8px 0 12px;letter-spacing:-.01em}
.res h2{font-family:'Source Serif 4',Georgia,serif;font-size:25px;line-height:1.2;margin:40px 0 10px}
.res h3{font-size:17px;margin:20px 0 6px;line-height:1.35}
.res p,.res li{font-size:16px;color:#334155;line-height:1.7}.res p{margin:0 0 14px}.res ul{margin:0 0 14px 22px}.res li{margin:4px 0}
.meta{font-size:13.5px;color:var(--dim)!important;margin:0 0 18px!important}.lede{font-size:18px!important;color:var(--dim)!important}
.tldr{border:1px solid #BFD3F2;border-left:4px solid var(--accent);background:linear-gradient(#fff,#F4F7FC);border-radius:8px;padding:18px 22px 6px;margin:22px 0 8px}
.tldr .k{font-size:12px;font-weight:800;letter-spacing:.1em;text-transform:uppercase;color:var(--accent);margin-bottom:6px}
.signals{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin:14px 0 6px}
.sig{border:1px solid var(--line);border-radius:8px;padding:12px 14px;background:#fff}.sig span{display:block;font-size:12px;color:var(--dim);font-weight:600}
.sig b{display:block;font-size:22px;letter-spacing:-.02em;margin:2px 0}.sig small{font-size:12px;color:var(--dim)}.up{color:#B45309}.down{color:#0F766E}
.fine{font-size:12.5px!important;color:var(--dim)!important}
.src{font-size:14px!important;color:var(--dim)!important}.src a{font-weight:600;text-decoration:none}
.story{border-top:1px solid var(--line);padding-top:4px}.story h3{margin-top:14px}
.lens{border:1px solid var(--line);border-radius:12px;padding:22px;background:#F8FAFC;margin-top:12px}
.lens .k{font-size:12px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#854D0E;margin-bottom:6px}
.btns{display:flex;gap:10px;flex-wrap:wrap;margin-top:6px}
.past{list-style:none;margin:0!important}.past li{display:flex;gap:12px;border-bottom:1px solid var(--line);padding:8px 0;margin:0!important}
.past time{flex:none;width:110px;font-size:14px;color:var(--dim)}.past a{text-decoration:none;font-weight:600}
.note{margin-top:34px;padding-top:14px;border-top:1px solid var(--line)}
footer.foot{background:#0B1020;color:#CBD5E1;padding:44px 0 22px}
.foot-grid{display:grid;grid-template-columns:1.6fr repeat(4,1fr);gap:28px}
.foot-grid h4{color:#fff;font-size:13px;letter-spacing:.06em;text-transform:uppercase;margin-bottom:10px}
.foot-grid a{display:block;color:#CBD5E1;text-decoration:none;font-size:14px;margin:6px 0}.foot-grid a:hover{color:#FDE047}
.foot-grid a.logo{display:flex;align-items:center;gap:10px;margin:0;font-size:20px;font-weight:800;color:#fff}.foot-grid a.logo span{color:#93B4E6}.foot-grid a.logo img{border-radius:8px}
.foot-brand p{font-size:14px;margin-top:10px;max-width:320px}.foot-brand .fine2{color:#94A3B8}
.foot-bottom{display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;border-top:1px solid var(--ink);margin-top:30px;padding-top:16px;font-size:13px;color:#94A3B8}
@media(max-width:1100px){.logo-full .lf-row i{display:none}}
@media(max-width:900px){.foot-grid{grid-template-columns:1fr 1fr}.foot-brand{grid-column:1/-1}}
@media(max-width:700px){.signals{grid-template-columns:1fr 1fr}nav.top .hide-s{display:none}}
@media(max-width:560px){.wrap{padding:0 16px}.logo-full .lf-eb{font-size:9px;letter-spacing:.04em}nav.top .btn{padding:8px 10px;font-size:13px}.foot-grid{grid-template-columns:1fr}.past time{width:92px}.res{padding-top:28px}}"""

GA = """<script async src="https://www.googletagmanager.com/gtag/js?id=G-KE4GVETS40"></script>
<script defer src="https://punch-k.github.io/SCOPSim/assets/consent.js"></script>
<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('consent','default',{ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied',analytics_storage:'denied',region:['AT','BE','BG','HR','CY','CZ','DK','EE','FI','FR','DE','GR','HU','IE','IT','LV','LT','LU','MT','NL','PL','PT','RO','SK','SI','ES','SE','IS','LI','NO','GB','CH']});gtag('consent','default',{ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied',analytics_storage:'granted'});try{var sc=localStorage.getItem('scopsimConsent');if(sc)gtag('consent','update',{analytics_storage:sc});}catch(e){}gtag('js',new Date());gtag('config','G-KE4GVETS40');</script>"""

NAV = f"""<nav class="top"><div class="wrap">
  <a class="logo-full" href="{SCOP}" title="SCOPSim home"><span class="lf-eb">Operations · Logistics · Strategy</span><span class="lf-row"><img src="{SCOP}assets/logo.svg" width="28" height="28" alt=""><b>SCOP<span>Sim</span></b><i>· run the network.</i></span></a>
  <div class="links"><a class="hide-s" href="{SITE}archive.html">Past briefs</a><a class="btn btn-ghost hide-s" href="{SCOP}play/">Launch simulation</a><a class="btn btn-primary" href="{SCOP}#demo">Book a demo</a></div>
</div></nav>"""

FOOT = f"""<footer class="foot"><div class="wrap">
  <div class="foot-grid">
    <div class="foot-brand"><a class="logo" href="{SCOP}"><img src="{SCOP}assets/logo.svg" width="30" height="30" alt=""><b>SCOP<span>Sim</span></b></a>
      <p>A 12-week supply chain operations simulation for MBA and business students, and for teams that run real supply chains.</p>
      <p class="fine2">Free for students · runs in your browser · installs on Android</p></div>
    <div><h4>Product</h4><a href="{SCOP}play/">Launch simulation</a><a href="{SCOP}#how">How it works</a><a href="{SCOP}#pricing">Plans</a><a href="{SCOP}#faq">FAQ</a></div>
    <div><h4>Read</h4><a href="{SITE}">SCOPSim Daily</a><a href="{SITE}archive.html">Past briefs</a><a href="{SCOP}insights/">Insights</a></div>
    <div><h4>For schools</h4><a href="{SCOP}#schools">Courses and streams</a><a href="{SCOP}#demo">Request a cohort</a><a href="{SITE}feed.xml">RSS feed</a></div>
    <div><h4>Company</h4><a href="{SCOP}#about">About us</a><a href="{SCOP}privacy.html">Privacy policy</a><a href="{SCOP}terms.html">Terms of service</a><a href="#" onclick="scopsimCookies();return false">Cookie settings</a></div>
  </div>
  <div class="foot-bottom"><span>© {datetime.now(timezone.utc).year} SCOPSim. Briefs summarize reporting by the linked outlets; all rights to the original articles stay with them.</span><span>Published every morning</span></div>
</div></footer>"""

E = html.escape


def page(title, desc, canonical, body, extra_head=""):
    return f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{E(title)}</title>
<meta name="description" content="{E(desc)}">
<link rel="canonical" href="{canonical}">
<meta property="og:type" content="article"><meta property="og:title" content="{E(title)}"><meta property="og:description" content="{E(desc)}"><meta property="og:url" content="{canonical}"><meta name="twitter:card" content="summary">
<link rel="icon" type="image/svg+xml" href="{SCOP}assets/logo.svg">
<link rel="alternate" type="application/rss+xml" title="SCOPSim Daily" href="{SITE}feed.xml">
<meta name="theme-color" content="#163C8C">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Source+Serif+4:opsz,wght@8..60,600;8..60,700&display=swap" rel="stylesheet">
{GA}
{extra_head}
<style>{CSS}</style>
</head>
<body>
{NAV}
<main class="res"><div class="wrap">
{body}
</div></main>
{FOOT}
</body>
</html>
"""


def signals_html(pulse):
    if not pulse:
        return ""
    cards = []
    for i in pulse.get("indicators", [])[:4]:
        y = i.get("yoy_pct")
        yo = "" if y is None else f'<small class="{"up" if y > 0 else "down"}">{"▲" if y > 0 else "▼"} {abs(y):.1f}% vs a year ago</small>'
        cards.append(f'<div class="sig"><span>{E(i["label"])}</span><b>{i["value"]:,.{i.get("dec", 0)}f}</b><small>{E(i["unit"])} · {E(i["date"])}</small><br>{yo}</div>')
    return ('<h2>Shipping and Cost Signals</h2><div class="signals">' + "".join(cards) + '</div>'
            '<p class="fine">Canal transits are 7-day averages from IMF PortWatch; Brent and the commodity index come from FRED. Each card shows its latest data date.</p>')


def nice(d):
    return datetime.fromisoformat(d).strftime("%B %d, %Y").replace(" 0", " ")


def render_day(b, recent):
    by_id = {c["id"]: c for c in b["cands"]}
    L, lc = b["brief"]["lead"], by_id[b["brief"]["lead"]["id"]]
    th = THEMES[b["brief"]["theme"]]
    also = f' (also covered by {", ".join(lc.get("also", [])[:3])})' if lc.get("also") else ""
    same = L["title"].strip().lower() == b["brief"]["headline"].strip().lower()
    lead = (f'<h2>The Lead</h2>' if same else f'<h2>The Lead: {E(L["title"])}</h2>') + f'<p>{E(L["what"])}</p>'
    if L["why"]:
        lead += f'<h3>Why It Matters</h3><p>{E(L["why"])}</p>'
    if L["watch"]:
        lead += f'<h3>What to Watch</h3><p>{E(L["watch"])}</p>'
    lead += f'<p class="src">Source: <a href="{E(lc["link"])}" rel="noopener">{E(lc["source"])}: {E(lc["title"])} ↗</a>{E(also)}</p>'
    stories = "".join(f'<div class="story"><h3>{E(s["title"])}</h3><p>{E(s["summary"])} <a class="src" href="{E(by_id[s["id"]]["link"])}" rel="noopener">{E(by_id[s["id"]]["source"])} ↗</a></p></div>'
                      for s in b["brief"]["stories"] if s["id"] in by_id)
    past = "".join(f'<li><time datetime="{r["date"]}">{nice(r["date"])}</time><a href="{SITE}{r["date"]}.html">{E(r["headline"])}</a></li>' for r in recent if r["date"] != b["date"])
    made = ("Written automatically this morning from the headlines and summaries these outlets publish in their feeds. "
            "Facts come only from those summaries; follow the links for the full reporting.") if b["by"] != "digest" else \
           "Today's brief is a headline digest built from the outlets' own feeds; follow the links for the full reporting."
    body = f"""<div class="crumb"><a href="{SCOP}">SCOPSim</a> · <a href="{SCOP}insights/">Insights</a> · <a href="{SITE}">Daily</a></div>
<div class="eyebrow">SCOPSim Daily</div>
<h1>{E(b["brief"]["headline"])}</h1>
<p class="meta">{nice(b["date"])} · {len(b["sources"])} trade outlets scanned · {b.get("weighed", len(b["cands"]))} stories weighed</p>
<p class="lede">{E(b["brief"]["dek"])}</p>
<div class="tldr"><div class="k">TL;DR</div><ul>{"".join(f"<li>{E(t)}</li>" for t in b["brief"]["tldr"])}</ul></div>
{lead}
<h2>Also Today</h2>{stories}
{signals_html(b.get("pulse"))}
<h2>The SCOPSim Lens: {E(th[0])}</h2>
<div class="lens"><div class="k">Takeaway</div><p>{E(b["brief"]["lesson"])}</p><div class="btns"><a class="btn btn-primary" href="{th[1]}">{E(th[2])}</a><a class="btn btn-ghost" href="{SCOP}play/">Launch Simulation</a></div></div>
{f'<h2>Past Briefs</h2><ul class="past">{past}</ul><p><a href="{SITE}archive.html">All past briefs →</a></p>' if past else ""}
<p class="fine note">{made}</p>"""
    ld = {"@context": "https://schema.org", "@type": "NewsArticle", "headline": b["brief"]["headline"][:110], "datePublished": b["date"],
          "description": b["brief"]["dek"], "publisher": {"@type": "Organization", "name": "SCOPSim", "logo": {"@type": "ImageObject", "url": SCOP + "assets/logo.svg"}},
          "mainEntityOfPage": f"{SITE}{b['date']}.html"}
    return body, f'<script type="application/ld+json">{json.dumps(ld)}</script>'


def build_site(briefs):
    os.makedirs(DOCS, exist_ok=True)
    briefs = sorted(briefs, key=lambda x: x["date"], reverse=True)
    recent = [{"date": x["date"], "headline": x["brief"]["headline"]} for x in briefs[:8]]
    for b in briefs:
        body, ld = render_day(b, recent)
        title = f'{b["brief"]["headline"]} · SCOPSim Daily'
        with open(os.path.join(DOCS, f'{b["date"]}.html'), "w", encoding="utf-8", newline="\n") as f:
            f.write(page(title, b["brief"]["dek"], f'{SITE}{b["date"]}.html', body, ld))
    if briefs:
        b = briefs[0]
        body, ld = render_day(b, recent)
        with open(os.path.join(DOCS, "index.html"), "w", encoding="utf-8", newline="\n") as f:
            f.write(page("SCOPSim Daily · Supply Chain News TL;DR", "One supply chain news brief every morning: the lead story, what else moved, and what it means for operators.",
                         f'{SITE}{b["date"]}.html', body, ld))
    rows = "".join(f'<li><time datetime="{b["date"]}">{nice(b["date"])}</time><a href="{SITE}{b["date"]}.html">{E(b["brief"]["headline"])}</a></li>' for b in briefs)
    with open(os.path.join(DOCS, "archive.html"), "w", encoding="utf-8", newline="\n") as f:
        f.write(page("Past Briefs · SCOPSim Daily", "Every SCOPSim Daily supply chain news brief.", SITE + "archive.html",
                     f'<div class="crumb"><a href="{SCOP}">SCOPSim</a> · <a href="{SITE}">Daily</a></div><div class="eyebrow">SCOPSim Daily</div><h1>Past Briefs</h1>'
                     f'<p class="lede">One supply chain news brief every morning.</p><ul class="past">{rows}</ul>'))
    items = "".join(f"<item><title>{E(b['brief']['headline'])}</title><link>{SITE}{b['date']}.html</link><guid>{SITE}{b['date']}.html</guid>"
                    f"<pubDate>{format_datetime(datetime.fromisoformat(b['date']).replace(hour=11, tzinfo=timezone.utc))}</pubDate><description>{E(b['brief']['dek'])}</description></item>" for b in briefs[:30])
    with open(os.path.join(DOCS, "feed.xml"), "w", encoding="utf-8", newline="\n") as f:
        f.write(f'<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>SCOPSim Daily</title><link>{SITE}</link>'
                f'<description>One supply chain news brief every morning.</description>{items}</channel></rss>\n')
    urls = [SITE, SITE + "archive.html"] + [f"{SITE}{b['date']}.html" for b in briefs]
    with open(os.path.join(DOCS, "sitemap.xml"), "w", encoding="utf-8", newline="\n") as f:
        f.write('<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' + "".join(f"<url><loc>{u}</loc></url>" for u in urls) + "</urlset>\n")


def load_briefs():
    os.makedirs(DATA, exist_ok=True)
    out = []
    for fn in sorted(os.listdir(DATA)):
        if re.fullmatch(r"\d{4}-\d{2}-\d{2}\.json", fn):
            b = json.load(open(os.path.join(DATA, fn), encoding="utf-8"))
            for c in b["cands"]:
                c["date"] = datetime.fromisoformat(c["date"])
            out.append(b)
    return out


def main():
    now = datetime.now(timezone.utc)
    day = now.date().isoformat()
    briefs = load_briefs()
    if os.environ.get("RENDER_ONLY") == "1":
        log("render only: re-rendering pages from daily/data")
    elif any(b["date"] == day for b in briefs) and os.environ.get("FORCE") != "1":
        log("brief for", day, "exists; re-rendering pages only")
    else:
        used = {c["link"] for b in briefs if day > b["date"] >= (now.date() - timedelta(days=10)).isoformat() for c in b["cands"]
                if c["id"] in {b["brief"]["lead"]["id"], *[s["id"] for s in b["brief"]["stories"]]}}
        items, sources = [], []
        for name, url in FEEDS:
            try:
                got = read_feed(name, url)
                items += got
                sources.append(name)
                log(f"{name}: {len(got)}")
            except Exception as e:
                log("feed failed", name, str(e)[:120])
        cands = candidates(items, used, now)
        if len(cands) < 6:
            sys.exit(f"only {len(cands)} usable stories; not publishing today")
        brief, by = write(cands, now, len(sources))
        try:
            pulse = json.loads(fetch(PULSE))
        except Exception as e:
            pulse = None
            log("pulse failed", e)
        keep = {brief["lead"]["id"], *[s["id"] for s in brief["stories"]]}
        rec = {"date": day, "by": by, "sources": sources, "weighed": len(cands), "brief": brief, "pulse": pulse,
               "cands": [{k: (v.isoformat() if k == "date" else v) for k, v in c.items() if k not in ("words", "score")} for c in cands if c["id"] in keep]}
        with open(os.path.join(DATA, f"{day}.json"), "w", encoding="utf-8", newline="\n") as f:
            json.dump(rec, f, ensure_ascii=False, indent=1)
        log("written by", by, "|", brief["headline"])
        briefs = [b for b in briefs if b["date"] != day] + [json.loads(json.dumps(rec))]
        for c in briefs[-1]["cands"]:
            c["date"] = datetime.fromisoformat(c["date"])
    build_site(briefs)
    print(f"{len(briefs)} briefs rendered")


if __name__ == "__main__":
    main()
