# Browser tests

These open the real app in Chrome at desktop and iPhone sizes. Every web service is faked (`mock.mjs`), so results repeat and no real service is called.

Needs Node 22 and Google Chrome. If Chrome isn't at `/usr/bin/google-chrome`, set `CHROME` to its path. Build the app first.

```
cd tests/browser
npm install
node flow.mjs               # asks questions, edits steps, undo, share links. Each line should start with "ok"
node launch.mjs             # opening replay: tap, ride along, replay, ask mid-ride, start over
node shots.mjs 1,9,30,56    # pictures of the replay at those seconds, saved in out/
node monkey.mjs 11 phone    # random use for a few minutes. Use a new number for a new run, and phone or desk
```

A run without a graphics card draws slowly, so allow several minutes. The faked phone checks layout and touch, not real iPhone memory or speed. "unmocked" lines are services the fake doesn't cover, not failures.
