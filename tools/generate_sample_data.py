"""Generate the team's SYNTHETIC sample data (fictional people) for all five markets.

    python tools/generate_sample_data.py          # writes stubs/creators.csv and stubs/posts.csv

- 120 creators (24 per market: GB, BR, AE, IN, JP). In every market 8 creators each fail ONE
  planted brief rule (so the creator agent can be tested), the other 16 are eligible.
- 150 posts. Every creator has at least one post; ~80% of posts have usage permission.
- Each market has its own winning content pattern, so content insights differ by market:
    GB myth vs fact · BR morning routine · AE skin diary · IN texture close-up · JP ingredient explainer
- Every row has data_source = "synthetic (team-generated)". Replace with the organisers' data pack
  when it arrives; nothing here is real.
Seeded: the same file comes out every run.
"""
from __future__ import annotations

import csv
import random
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "stubs"
SEED = 2027
PER_MARKET = 24
N_POSTS = 150

NAMES = {
    "GB": ["Amelia Clarke", "Olivia Hughes", "Isla Bennett", "Grace Turner", "Freya Collins", "Poppy Walsh", "Evie Morgan",
           "Ruby Harper", "Sophie Doyle", "Hannah Price", "Lucy Barnes", "Chloe Ward", "Ella Fletcher", "Maya Ellis",
           "Zara Khan", "Leah Okafor", "Imogen Reid", "Alice Pryce", "Holly Grant", "Jess Moore", "Nia Edwards",
           "Priya Shah", "Tom Ashby", "Kemi Adeyemi"],
    "BR": ["Ana Souza", "Beatriz Lima", "Camila Rocha", "Larissa Alves", "Juliana Costa", "Mariana Dias", "Fernanda Melo",
           "Gabriela Nunes", "Rafaela Pires", "Isabela Moraes", "Letícia Barros", "Carolina Teixeira", "Bianca Ramos",
           "Natália Freitas", "Luana Cardoso", "Thaís Monteiro", "Aline Vieira", "Renata Campos", "Paula Duarte",
           "Yasmin Correia", "Lucas Azevedo", "Clara Batista", "Bruna Farias", "Sofia Martins"],
    "AE": ["Mariam Al Hammadi", "Noora Al Mansoori", "Fatima Al Shamsi", "Hessa Al Ketbi", "Aisha Al Zaabi", "Layla Haddad",
           "Rania Saleh", "Dana Khoury", "Salma Nasser", "Yasmin Farouk", "Reem Al Marzouqi", "Amira Youssef",
           "Lina Aziz", "Hala Barakat", "Sara Al Nuaimi", "Mira Kapoor", "Joanna Pereira", "Nadia Rahman",
           "Zainab Hussain", "Leen Abdallah", "Omar Al Suwaidi", "Hind Al Qasimi", "Farah Darwish", "Maha Al Ali"],
    "IN": ["Ananya Rao", "Kavya Menon", "Rhea Kapoor", "Meghna Iyer", "Sana Qureshi", "Ishita Bose", "Tara Singh",
           "Priya Nair", "Diya Shah", "Neha Joshi", "Aisha Khan", "Zoya Mirza", "Pooja Das", "Mira Pillai",
           "Riya Malhotra", "Nandini Reddy", "Aditi Kulkarni", "Shreya Ghosh", "Tanvi Desai", "Simran Kaur",
           "Arjun Mehta", "Lavanya Krishnan", "Fatima Sheikh", "Kriti Bhatt"],
    "JP": ["Yui Tanaka", "Sakura Suzuki", "Hina Watanabe", "Aoi Takahashi", "Rin Ito", "Mei Yamamoto", "Koharu Nakamura",
           "Mio Kobayashi", "Yuna Kato", "Saki Yoshida", "Akari Yamada", "Nanami Sasaki", "Riko Yamaguchi",
           "Haruka Matsumoto", "Emi Inoue", "Kaede Kimura", "Ayaka Hayashi", "Miyu Shimizu", "Natsuki Mori",
           "Kana Ikeda", "Ren Hashimoto", "Chihiro Abe", "Yuki Ishikawa", "Momoka Ogawa"],
}
PLATFORMS = {"GB": ["tiktok", "reels"], "BR": ["reels", "tiktok"], "AE": ["reels", "shorts"],
             "IN": ["shorts", "reels"], "JP": ["tiktok", "reels"]}
LANGS = {"GB": ["en-GB"], "BR": ["pt-BR"], "AE": ["ar-AE", "en-AE"], "IN": ["en-IN", "hi-IN", "hinglish"], "JP": ["ja-JP"]}
HOOKS = ["texture close-up", "morning routine", "myth vs fact", "ingredient explainer", "skin diary"]
FORMATS = ["talking head", "voice-over b-roll", "tutorial", "day in life"]
SOUNDS = ["original audio", "trending soft beat", "asmr"]
CTAS = ["save for later", "link in bio", "comment your skin type", "none"]
WINNING = {  # market -> (hook, format, sound, best length s) that over-perform
    "GB": ("myth vs fact", "talking head", "original audio", 15),
    "BR": ("morning routine", "day in life", "trending soft beat", 15),
    "AE": ("skin diary", "voice-over b-roll", "asmr", 15),
    "IN": ("texture close-up", "tutorial", "original audio", 15),
    "JP": ("ingredient explainer", "voice-over b-roll", "asmr", 8),
}
# one planted failure per creator for the first 8 in each market (rule id -> how to break it)
FAILURES = ["consent_valid_window", "home_audience_50", "age_18_plus", "no_competitor_exclusivity",
            "no_undisclosed_paid", "skincare_niche", "brand_safety_low", "authentic_engagement"]


def creators(rng: random.Random) -> list[dict]:
    rows = []
    for m, names in NAMES.items():
        for i, name in enumerate(names[:PER_MARKET], start=1):
            r = {"creator_id": f"{m}-C{i:02d}", "name": name, "market": m,
                 "age": rng.randint(20, 36), "niche": "skincare", "brand_safety": "low",
                 "home_market_share": round(rng.uniform(0.58, 0.9), 2),
                 "consent_valid_until": rng.choice(["2027-03-31", "2027-04-30", "2027-06-30", "2027-09-30"]),
                 "consent_scope": f"{m};organic+paid", "competitor_exclusivity": False, "undisclosed_paid_12m": False,
                 "followers": rng.choice([rng.randint(40_000, 200_000), rng.randint(200_000, 900_000)]),
                 "engagement_rate": round(rng.uniform(0.028, 0.095), 3),
                 "suspected_fake_followers_pct": round(rng.uniform(0.01, 0.08), 2),
                 "planted_failure": "", "data_source": "synthetic (team-generated)"}
            # spread the 8 planted failures across positions 3, 6, 9 ... so they are not all at the top
            slot = (i * 5) % PER_MARKET
            if slot < len(FAILURES):
                f = FAILURES[slot]
                r["planted_failure"] = f
                if f == "consent_valid_window":
                    r["consent_valid_until"] = "2027-02-28"
                elif f == "home_audience_50":
                    r["home_market_share"] = round(rng.uniform(0.3, 0.48), 2)
                elif f == "age_18_plus":
                    r["age"] = 17
                elif f == "no_competitor_exclusivity":
                    r["competitor_exclusivity"] = True
                elif f == "no_undisclosed_paid":
                    r["undisclosed_paid_12m"] = True
                elif f == "skincare_niche":
                    r["niche"] = rng.choice(["fashion", "travel", "fitness"])
                elif f == "brand_safety_low":
                    r["brand_safety"] = rng.choice(["medium", "high"])
                elif f == "authentic_engagement":
                    r["suspected_fake_followers_pct"] = round(rng.uniform(0.25, 0.4), 2)
                    r["engagement_rate"] = round(rng.uniform(0.11, 0.15), 3)
            rows.append(r)
    return rows


def posts(rng: random.Random, creator_rows: list[dict]) -> list[dict]:
    order = list(creator_rows) + rng.sample(creator_rows, N_POSTS - len(creator_rows))
    rows = []
    for n, c in enumerate(order, start=1):
        m = c["market"]
        w_hook, w_fmt, w_sound, w_len = WINNING[m]
        hook = w_hook if rng.random() < 0.3 else rng.choice(HOOKS)
        fmt = w_fmt if rng.random() < 0.3 else rng.choice(FORMATS)
        sound = w_sound if rng.random() < 0.3 else rng.choice(SOUNDS)
        length = rng.choice([8, 15, 15, 30])
        lift = (1.6 if hook == w_hook else 1.0) * (1.2 if fmt == w_fmt else 1.0) * \
               (1.15 if sound == w_sound else 1.0) * (1.15 if length == w_len else 0.95)
        views = rng.randint(15_000, 280_000)
        rows.append({
            "post_id": f"P{n:04d}", "creator_id": c["creator_id"], "market": m,
            "platform": rng.choice(PLATFORMS[m]), "length_s": length, "hook": hook, "format": fmt, "sound": sound,
            "cta": rng.choice(CTAS), "language": rng.choice(LANGS[m]), "views": views,
            "saves": int(views * rng.uniform(0.004, 0.009) * lift),
            "shares": int(views * rng.uniform(0.001, 0.004) * lift),
            "comments": int(views * rng.uniform(0.002, 0.006)),
            "completion_rate": round(min(0.95, rng.uniform(0.25, 0.5) * (lift ** 0.5)), 2),
            "usage_permitted": rng.random() > 0.2,
            "data_source": "synthetic (team-generated)",
        })
    return rows


def write(path: Path, rows: list[dict]) -> None:
    with path.open("w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0]))
        w.writeheader()
        w.writerows(rows)


if __name__ == "__main__":
    rng = random.Random(SEED)
    c = creators(rng)
    p = posts(rng, c)
    write(OUT / "creators.csv", c)
    write(OUT / "posts.csv", p)
    print(f"wrote {len(c)} creators and {len(p)} posts to {OUT}")
