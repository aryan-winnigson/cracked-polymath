# Polymath 2027

A daily calendar for 2027 covering 27 goals, from AI and mathematics to paragliding and guitar.
Every day is filled with precise, time-blocked sessions. Each session opens into a card listing
what to study, exactly what to get from each resource, a pass/fail outcome, notes and a canvas.
Your level on every goal is shown live, as a percentile on a normal curve.

One page, no backend, no build step for the page itself. Hosted on GitHub Pages:
**https://aryan-winnigson.github.io/cracked-polymath/**

## How the plan works

The plan is never stored. It is worked out fresh on every load from:

1. **Each goal's ordered sessions** (`data/goals/<id>.json`, about 2,600 sessions in all).
2. **What you've done.** Ticking a session done frees its slot.
3. **The level you already have.** Tick "I can do this" on a rung of a goal's ladder, or let
   live data (e.g. chess.com rating) prove it, and every session below that level drops out.
4. **What you've moved by hand.** Drag a session to another day in Week or Month, or use the
   card's +1 day / +1 week / +1 month or date picker. Moved sessions keep that day.

So **a missed session isn't lost**: it stays at the front of its goal's queue and lands on
the next day, marked ↻ carried over. Finishing early pulls the whole goal forward.

How time is shared:
- Each goal has a weight (Goals → goal → "Share of your time").
- AI, CS, maths and writing get the most time.
- Desk, training and outing time are shared out separately.
- The scheduler never runs more than one tier ahead of a track's open work. Tests and
  milestones wait until the material before them has a day.
- Seasonal sessions (ski days, JLPT, Bir Billing) respect their months.
- India-only sessions (NIM course, Bir course, ashram study) happen inside the India dates.
  Every India day uses its own rhythm with a long outing block.
- Big purchases are funded within the budget, everyone's tier 1 first, priority order within
  a tier. Books and exam fees always go ahead. The default cap is $8,000, which leaves headroom
  in a $10,000 year for travel the plan doesn't count.

Days off (Settings, or a day's "Day settings") make the plan flow around them. You can also
cap a single day's minutes, or move a whole day's agenda at once.

## Levels and scores

- Every ladder rung is a checkable level: Top 50% / 25% / 10% / 5% / 1% / 0.1% / 0.01%.
- Your level on a goal is the rung reached, plus progress through the next rung's sessions.
- That level maps to a percentile, and from there to a point on the normal curve.
- **Polymath score** is your mean level across goals, scaled to 1000.
- **Rarity** is how uncommon the whole profile would be if the skills were independent.

Each rung has:
- a **proof**: how you demonstrate it without being enrolled anywhere;
- a **workaround** where the literal thing is impractical, unsafe or expensive. For example,
  rebuilding a junk small engine instead of breaking a car.

## Live data

The page fetches these directly:
- chess.com, Lichess, OGS, GitHub and Codeforces. Set the usernames in Settings.

LeetCode blocks browsers, so `.github/workflows/live.yml` fetches it daily (with everything else)
into `data/live.json`, using the usernames in `data/accounts.json`.

The same workflow also checks the goal files and rebuilds `data/bundle.json` whenever they change.

## Notes and graph

- Every session card has notes (Markdown, with `[[Concept]]` links) and a canvas for drawing ideas
  and arrows between them.
- The **Graph** view links every note, concept and canvas idea, Obsidian-style.
- Ideas with the same name are one node, so what you learn in one goal connects to another.

## Sync and phone

Sync works exactly like the grind tracker: a **secret gist** on your account holds
`polymath-2027.json` (what the page reads back) and `polymath-2027.md` (readable progress).

1. Settings → paste a token that has only the `gist` scope. This is automatic if the grind
   tracker is already set up in the same browser, because both sites share the same origin.
2. Settings → **Show QR code** → scan it with your phone. Then add the page to your home screen.

Two devices merge entry by entry, and the newest change wins. A deletion counts as a change
too, so it survives merging.

## Editing the curriculum

```sh
python3 tools/validate.py data/goals/*.json   # check every goal file against data/SCHEMA.md
python3 tools/build.py                        # rebuild data/bundle.json (the page reads this)
python3 -m http.server 8000                   # then open http://127.0.0.1:8000/
```

You can also add, edit, move or delete goals and sessions in the page. Those changes are stored in
your synced state, so the curriculum files stay untouched.

## Files

```
index.html, styles.css     the page
js/app.js                  views, the session card, events
js/model.js                levels, percentiles, the scheduler
js/store.js                state, merging, gist sync
js/graph.js                knowledge graph and per-session canvas
js/live.js                 live ratings and counts
js/qr.js                   QR encoder (from the grind tracker)
data/goals/*.json          the 27 curricula
data/bundle.json           built from the goal files
data/live.json             daily snapshot from GitHub Actions
tools/                     validate, build, fetch_live, mkicon
```
