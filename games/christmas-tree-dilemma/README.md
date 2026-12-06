# Christmas Tree Dilemma
by Eloise Catherin

Drag the Christmas tree home on your sled, and decorate it to look like the picture.

## Play
Open `index.html` in this folder, or the landing page at the top of the project, in a browser.

## How it works
- A new game shows you the goal: a decorated tree. Each new game makes a different design. It stays in the corner while you play.
- Each level you pull the tree home on your sled. Jump over snowmen, piles of presents and rolling snowballs, duck under flying snowballs, and watch out for ice. Hot cocoa gives you energy.
- At the end of the level you open a present with a decoration inside. Tap the spot on the tree where it goes (or use the arrow keys and Enter).
  - Right spot: it goes on the tree.
  - Wrong spot: you lose it for this round, and the right spot is shown. That spot comes up again in a later level.
- The star is always the last decoration. Fill all 12 spots to win, and the tree lights up.
- Progress is saved, so "Continue" picks up where you left off.

## Controls
- Jump: Space / ↑ · Duck: ↓ · Run faster: → · Pause: P · Sound: M · Music: N
- Phone: tap the right side to jump, hold the left side to duck. Tap the tree to place decorations.

## Tweaking
At the top of `game.js`: `SETTINGS` (energy, damage, jump), `DECOR_TYPES` and `SLOTS` (the decorations and where they go), and `levelConfig(n)` (how levels get harder).

## Checking levels
`node tests/check.js` plays sample levels automatically and reports whether each can be finished.
