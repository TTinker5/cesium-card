# Browser tests

These open the real app in Chrome at desktop and iPhone sizes. Every web service is faked (`mock.mjs`), so results repeat and no real service is called.

Needs Node 22 and Google Chrome. If Chrome isn't at `/usr/bin/google-chrome`, set `CHROME` to its path. Build the app first.

```
cd tests/browser
npm install
node flow.mjs               # asks questions, edits steps, undo, share links. Each line should start with "ok"
node globe.mjs               # opening globe: fast time, sunlight, tap a satellite, ask, start over
node ideas.mjs               # suggestions fit the map, water rises in steps, phone panel drags and taps (about 5 minutes)
node search.mjs              # place search keeps working when its main service is down
node zoom.mjs                # the + and - buttons on phones
node ground.mjs              # the view never ends up underground
node ai.mjs                  # asking Claude: the answer opens, failures explain themselves (no key needed)
node simple.mjs phone         # the everyday path: one address, summary, sharing, Cancel, Back, tap sizes, 200% text; also small, side, desk
node hood.mjs phone           # the four neighborhood questions; "desk va" runs them on a coast with full crash records
node launches.mjs            # launch questions answer for the place asked about and admit what is not known
node monkey.mjs 11 phone    # random use for a few minutes. Use a new number for a new run, and phone or desk
```

A run without a graphics card draws slowly, so allow several minutes. The faked phone checks layout and touch, not real iPhone memory or speed. "unmocked" lines are services the fake doesn't cover, not failures.
