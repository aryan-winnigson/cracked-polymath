#!/usr/bin/env python3
"""Fetch ratings and counts for the accounts in data/accounts.json into data/live.json.

Runs daily in GitHub Actions. LeetCode only works from here (its API refuses
browsers on other sites); the page also fetches the others live.
"""
import json, math, os, time, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
UA = {"User-Agent": "polymath-2027-tracker (github actions)", "Accept": "application/json"}


def get(url, data=None, headers=None):
    req = urllib.request.Request(url, data=data, headers={**UA, **(headers or {})})
    with urllib.request.urlopen(req, timeout=20) as r:
        return json.load(r)


def main():
    acc = json.load(open(os.path.join(ROOT, "data/accounts.json")))
    out = {}
    def safe(name, fn):
        try:
            fn()
        except Exception as e:  # keep going: one platform down shouldn't block the rest
            print(f"{name}: {e}")
    if acc.get("chesscom"):
        def f():
            d = get(f"https://api.chess.com/pub/player/{acc['chesscom'].lower()}/stats")
            for k in ("chess_blitz", "chess_rapid", "chess_bullet", "chess_daily"):
                if k in d and "last" in d[k]:
                    out[f"chesscom:{k}"] = d[k]["last"]["rating"]
        safe("chesscom", f)
    if acc.get("lichess"):
        def f():
            d = get(f"https://lichess.org/api/user/{acc['lichess']}")
            for k in ("blitz", "rapid", "bullet", "classical", "puzzle"):
                p = d.get("perfs", {}).get(k)
                if p and p.get("games", 1):
                    out[f"lichess:{k}"] = p["rating"]
        safe("lichess", f)
    if acc.get("ogs"):
        def f():
            d = get(f"https://online-go.com/api/v1/players?username={acc['ogs']}")
            r = d["results"][0]["ratings"]["overall"]["rating"]
            out["ogs:rank"] = round(math.log(r / 525) * 23.15 - 29, 1)
            out["ogs:rating"] = round(r)
        safe("ogs", f)
    if acc.get("leetcode"):
        def f():
            q = {"query": "query($u:String!){matchedUser(username:$u){submitStatsGlobal{acSubmissionNum{difficulty count}}}}", "variables": {"u": acc["leetcode"]}}
            d = get("https://leetcode.com/graphql", json.dumps(q).encode(), {"Content-Type": "application/json", "Referer": "https://leetcode.com"})
            for row in d["data"]["matchedUser"]["submitStatsGlobal"]["acSubmissionNum"]:
                key = {"All": "solved", "Easy": "easy", "Medium": "medium", "Hard": "hard"}[row["difficulty"]]
                out[f"leetcode:{key}"] = row["count"]
        safe("leetcode", f)
    if acc.get("github"):
        def f():
            d = get(f"https://api.github.com/users/{acc['github']}")
            out["github:public_repos"] = d["public_repos"]
            out["github:followers"] = d["followers"]
        safe("github", f)
    if acc.get("codeforces"):
        def f():
            d = get(f"https://codeforces.com/api/user.info?handles={acc['codeforces']}")["result"][0]
            if "rating" in d:
                out["codeforces:rating"], out["codeforces:max"] = d["rating"], d["maxRating"]
        safe("codeforces", f)
    json.dump({"fetched": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), "values": out}, open(os.path.join(ROOT, "data/live.json"), "w"), indent=1)
    print(out)


if __name__ == "__main__":
    main()
