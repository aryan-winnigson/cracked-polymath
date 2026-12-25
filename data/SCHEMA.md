# Goal file schema (`data/goals/<id>.json`)

One JSON file per goal. The app expands, schedules and tracks it. Validate with
`python3 tools/validate.py data/goals/<id>.json`.

## The person this is for

- Software engineer with a CSE bachelor's, weak fundamentals; descriptive knowledge of
  how LLMs work; maths is hazy high-school level (calculus half-forgotten).
- Lives in **Kyoto, Japan**. Visits **Uttarakhand, India** once a year for 1–2 months
  (cheap Himalaya: NIM Uttarkashi courses, Bir Billing paragliding, etc.).
- Time: **4 h/day of "mind" work in short blocks (30–45 min) + 1 h/day of "body"** on
  weekdays. Weekends flip: ~2 h mind + a long outdoor block (day hikes, summits,
  courses, ski days).
- Owns only a MacBook Pro (M-series) and an Android phone. **Budget ≤ 10,000 USD/year,
  but minimise**: prefer free resources, simulators, junk/used gear (Hard Off junk
  bins, Yahoo Auctions, Mercari), community spaces (repair cafés, makerspaces, Toastmasters),
  and paths where money goes toward a licence rather than a one-off thrill
  (e.g. skip tandems if a licence course is the plan).
- Wants to be unrecognisably better and think differently, not to hit 0.1% in a year.
- Priorities: AI & robotics and CS (aim: frontier lab) > Mathematics > Writing &
  public speaking > Paragliding > everything else at maintenance pace.

## Top level

```jsonc
{
  "id": "math",                     // slug, same as filename
  "name": "Mathematics",
  "group": "Intellectual",          // "Intellectual" | "Physical" | "Music"
  "glyph": "∑",                     // 1–2 characters shown in the UI
  "comparison": "Compared with adults who study maths after school.",
  "combine": "max",                 // how track levels combine into the goal level: "max" | "mean"
  "summary": "2–3 sentences: the strategy for this goal under the constraints above.",
  "tracks": [
    {
      "id": "main",                 // use "main" when the goal has one track
      "name": "Mathematics",
      "levels": [                   // EXACTLY 7 entries, tier 1..7
        {
          "tier": 1,                // 1=Top 50%, 2=25%, 3=10%, 4=5%, 5=1%, 6=0.1%, 7=0.01%
          "text": "Pass a single-variable calculus final",          // the original definition
          "proof": "Score ≥70% on MIT 18.01SC final exam under 3h timed conditions, self-marked with the official solutions.",
          "workaround": ""          // optional: when the literal thing is impractical/unsafe/expensive,
                                    // what you do instead and why it signals the same competence
        }
      ]
    }
  ],
  "metrics": [                      // optional; only where a number fully defines the level
    {
      "id": "blitz", "track": "chess", "label": "Chess.com blitz", "unit": "elo",
      "source": "chesscom:chess_blitz",   // see sources below, or "manual"
      "thresholds": [650,1000,1500,1750,2150,2550,2900]   // value needed for tier 1..7 (null if the tier isn't numeric)
    }
  ],
  "units": [ /* see below */ ]
}
```

Metric sources: `chesscom:chess_blitz`, `chesscom:chess_rapid`, `chesscom:chess_bullet`,
`lichess:blitz`, `lichess:rapid`, `ogs:rank` (kyu/dan as a number: 30k=-29 … 1k=0, 1d=1 … 9d=9),
`leetcode:solved`, `leetcode:medium`, `leetcode:hard`, `github:public_repos`, `manual`.

## Units = schedulable sessions

The scheduler walks each goal's units **in array order**, skipping units whose tier
the person has already reached. So order them as the real learning path.

```jsonc
{
  "id": "calc-limits-1",            // unique within the goal; lowercase, digits, dashes
  "track": "main",
  "tier": 1,                        // the level this unit builds toward (1..7)
  "mode": "mind",                   // "mind" (desk, 30–60 min) | "body" (training, 45–75 min) | "outing" (weekend, 120–600 min)
  "kind": "learn",                  // "learn" | "practice" | "project" | "test" | "milestone"
  "min": 40,                        // minutes
  "title": "Limits: ε–δ intuition and limit laws",
  "outcome": "Solve 12 limit problems (Stewart 2.2–2.3 odd #1–23) with ≥10 correct, checked against the answer key.",
  "items": [                        // what to use and EXACTLY what to get out of each
    { "type": "video", "title": "3Blue1Brown — Limits, L'Hôpital's rule, and epsilon delta definitions",
      "url": "https://www.youtube.com/watch?v=kfF40MiS7zA",
      "learn": "Why the ε–δ definition is a challenge–response game; how L'Hôpital follows from local linearity." },
    { "type": "problem", "title": "Stewart 2.3: 11, 15, 19, 23", "learn": "Algebraic manipulation before substitution." }
  ],
  "cost": 0,                        // optional USD, spent when this unit is done (gear, fees, courses)
  "months": [1,2,3],                // optional: only schedule in these months
  "where": "any",                   // optional: "any" (default) | "japan" | "india"
  "skipIf": { "metric": "blitz", "gte": 1500 },   // optional: skip if a metric already shows this
  "grants": 1                       // only on kind "milestone": passing it means the tier is reached
}
```

Item `type`: `video`, `book`, `problem`, `topic`, `article`, `course`, `drill`, `tool`, `place`, `kit`, `paper`.

### Generators (to write series compactly)

A unit with `each` expands into one unit per entry. Entries can override any field and
fill placeholders `{n}` (1-based index), `{t}`, `{url}`, `{learn}` (from the entry) in
`id`, `title`, `outcome`, and the items' `title`/`url`/`learn`.

```jsonc
{
  "id": "strang-{n}", "track": "main", "tier": 2, "mode": "mind", "kind": "learn", "min": 45,
  "title": "MIT 18.06 L{n}: {t}",
  "outcome": "Do the lecture's OCW problem set questions 1–3 and check against solutions.",
  "items": [ { "type": "video", "title": "18.06 Lecture {n}: {t}", "url": "{url}", "learn": "{learn}" } ],
  "each": [
    { "t": "The geometry of linear equations", "url": "https://...", "learn": "Row picture vs column picture." },
    { "t": "Elimination with matrices", "learn": "Elimination as left-multiplication by E." }
  ]
}
```

`"repeat": 12` does the same with no entries (only `{n}` is filled).

## Quality bar

- **Every unit is concrete and checkable**: a named chapter/lecture/problem set/drill and a
  pass/fail outcome. No "study X" or "learn about Y".
- `items[].learn` says *precisely* what to extract, not "watch this".
- Only include URLs you are confident are real and stable. Otherwise leave `url` out:
  the title must then be specific enough to search.
- Respect the constraints: cheap, safe, legal, Kyoto/Uttarakhand-aware, seasonal
  (`months`), and clever proxies for things that can't be done literally.
- Milestones (`kind: "milestone"`, `grants`) close each tier with the `proof` test.
