# Christmas Tree Dilemma
by Eloise Catherin

Pull the Christmas tree to the sleigh, fly the sleigh to grab a present, and decorate the tree to look exactly like the picture.

## Play
Open `index.html` in this folder, or the landing page at the top of the project, in a browser.

## How it works
- A new game shows you the goal: a tree with 30 decorations (a different design every game). It stays in the corner while you play.
- Every level has two parts (80 levels, getting harder and harder):
  1. **On the ground:** pull the tree on your sled.
     - 🔴 Red baubles take all your energy. 🔵 Blue baubles take half.
     - Piles of Christmas tree leaves take half.
     - Some baubles hang at head height: duck under them.
     - Jump up the advent calendars; they wobble side to side.
  2. **In the air:** hop in the sleigh (you and the tree) and fly. Grab the 🎁 present on the way. Miss it and you try the flight again.
- Only the kid's body gets hurt: the sled, the sleigh and the tree can touch baubles and leaves safely.
- ⭐ Stars and 💧 water drops give energy. Every 5 (mixed) gives a ❤️, which saves you once (up to 3).
- Open the present and put the decoration in the right spot (tap it, or arrows + Enter). Right spot: it goes on. Wrong spot: you lose it this round, the right spot is shown, and it comes back later.
- There are 12 kinds of decoration, including six colours of bauble, so look closely. The star always comes last.
- Fill all 30 spots to win. If the tree isn't finished after level 80, you keep going on bonus levels.
- Progress is saved, so "Continue" picks up where you left off.

## Music
A synth voice sings "Oh Christmas trees, oh Christmas trees, dodge the bad of Christmas trees..." to the tune of "O Christmas Tree". The words and notes are in `SONG` in `game.js`. Press N to turn it off.

## Controls
- Jump: Space / ↑ · Duck: ↓ · Run faster: → · Fly up: hold Space / ↑ · Pause: P · Sound: M · Music: N
- Phone: tap the right side to jump (or fly up), hold the left side to duck. Tap the tree to place decorations.

## Tweaking
At the top of `game.js`: `SETTINGS`, `DECOR_TYPES` and `SLOTS`, `levelConfig(n)` and `flightConfig(n)`.

## Checking levels
`node tests/check.js` plays sample levels automatically (ground and flight, including grabbing the present) and reports whether each can be finished.
