# Solution & approach — Meal-Kit Line Bot

> Spoilers. Try [README.md](README.md) first. Reference code: [./solution/](solution/)

## The approach, step by step

The path for 60 minutes, with the question that leads to each idea. "Red tests" is how many still fail after each fix,
so you can compare. If you are stuck, read only as far as the step you are at. The general method is in
[MASTER-SOLUTION.md](../MASTER-SOLUTION.md).

1. **Look around (minutes 0 to 5).** Read all 209 lines and write down the rules of the line: a slot keeps its number,
   and an item is packed once or is still there. Run the 51 tests: 29 are red, and 8 of them are bugs.
2. **Fix four bugs, the line before the finder (5 to 15).** You can judge the finder only if the line packs correctly.
   Pack one box by hand and print what the line shows afterwards. *Ask yourself: what does this code do with a 0, with
   an empty slot, with a number of two digits?* Red tests: 29, 27, 26, 24, 21. On the way a green test turns red. Do not
   undo your fix: the test was green by luck, and now it shows the next bug.
3. **The shift (15 to 25).** "Is the line stuck?" and "find a box" are the same question, so let one search answer both.
   Red: 17, 11.
4. **A first plan, then measure (25 to 35).** Take what the finder finds until nothing is left. That gives 34.4 of 40
   boxes on average, about 86%, and the tests want 97%.
5. **Find a better rule (35 to 50).** Play the small bench from the README by hand. *Ask yourself: which item is the
   hardest to place?* One that fits into only one kind of box: if its partners are used up elsewhere, it is lost. So
   count how many items of each value are left and how many kinds of box can use them, and always pack the most urgent
   kind first. Red: 2 with `planBoxes`, 0 with `runPlannedShift`.
6. **Add some insurance and wrap up (50 to 60).** Make the plan several times with slightly changed scores and keep the
   best one. The number of rounds and the random seed are fixed, so everybody gets the same plan. Promise a valid plan
   that is close to the best one. Do not promise the best one.

## TL;DR

* **Bug 1, slot 0 counts as missing** (`src/line.js`, `#itemAt`): `if (!slot)` is also true for slot `0`, so no box that uses
  the first slot of a lane can be packed. In one test it hides Bug 2.
* **Bug 2, an emptied slot disappears** (`src/line.js`, `#refill`): with an empty queue, `splice(slot, 1, ...next)` removes the
  slot, the lane gets shorter and all later slots change their number.
* **Bug 3, numbers sorted as text** (`src/finder.js`, `lightestFirst`): `.sort()` without a comparator puts 11 before 8, and
  the two-pointer search walks past boxes.
* **Bug 4, a position instead of a slot** (`src/finder.js`, `findBox`): mains are numbered after the empty slots were removed.
  Fixing Bug 2 brings the first real empty slots, and a green test turns red.
* **Part 2:** `isStuck()` asks `findBox`; `runShift` packs what `findBox` returns until it returns `null`.
* **Part 3:** slots do not matter, only how many items of each value are left. List the *kinds* of box (combinations of
  points), always pack the kind whose items are hardest to place, and repeat with slightly shaken scores from a seeded
  generator, at most 50 times.
* **Average score on the 24 test benches:** first fit 85.8%, fewest options first 92.4%, the reference rule once 98.5%, with
  restarts 100% (40 of 40 boxes on every bench). The bar is 97%.
* **Complexity:** `findBox` and `isStuck` O(n²) for n slots per lane; one planning pass O(n·K) for K kinds of box.

## How the code fits together

```mermaid
flowchart LR
  T[test files] --> B[bot.js]
  D[demo.js] --> B
  B -->|view, pack, target| L[line.js]
  B -->|findBox| F[finder.js]
  L -->|isStuck| F
  B -->|createRandom| S[seeded.js]
  T -->|lines and benches| S
```

The line owns the state and the rules. The finder and the planner work on a snapshot, a plain object, so you can test them
without a line; all they hand back are slot numbers. A plan stays valid while you pack it: its boxes share no slot, and a
refill only touches the three slots that were just used.

## Step 0 — Orient before you touch anything (first 5 minutes)

Read all 209 lines: `src/line.js` (the rules), `src/finder.js` (one search), `src/bot.js` (three stubs), `src/seeded.js` (test
data), then the test *names*. Write down the invariants: (1) a lane always has `visible` slots, and a slot keeps its number
for the whole shift; (2) `findBox` answers in slot numbers of the view it was given; (3) an item is packed once or still
there. Then run the suite. The part that matters (`node --test --test-reporter=spec "test/*.test.js"`, trimmed):

```text
✖ finds a box among items with one and two digits (0.3336ms)
✖ finds a box among items with two and three digits (0.1472ms)
✖ empty slots count when a box is described by slot numbers (0.2318ms)
✖ agrees with trying every combination on 400 random views (1.2461ms)
✖ the boxes that are found can be packed until a short line is empty (0.7831ms)
✖ the first slot of a lane can be packed like any other (0.2777ms)
✖ a lane hands out its items in delivery order until it runs out (0.2517ms)
✖ a slot whose lane has run out stays empty and the other slots keep their numbers (0.2629ms)
ℹ tests 51
ℹ pass 22
ℹ fail 29
```

* These 8 are the bugs: 4 are about finding a box, 3 about the engine, and one plays both together.
* The other 21 are the backlog: 10 in Part 2, 11 in Part 3. Almost all say `... is not implemented`; two of them pack a box by
  hand first and trip over Bug 1 before they reach the stub.

Plan: engine first, because the finder's answers can only be judged by packing them; then the finder; then the bot.

## Part 1 — Debugging (~15 min)

For each bug: **reproduce → one hypothesis → smallest check → one fix → re-run everything → compare names and messages.** The
diffs below show less context than `git diff` prints.

### Bug 1 — slot 0 counts as missing

**Symptom.** Three tests stop with `the box names no main slot`, although the box is `{ main: 0, side: 0, dessert: 0 }`. It is
the loudest message and it names its function, so it goes first.

**Hypothesis.** Something treats slot number 0 like "no slot". **Confirm** with two valid boxes on the line that the tests use:
`pack({ main: 1, side: 1, dessert: 1 })` returns `{ main: 4, side: 8, dessert: 8 }`, while
`pack({ main: 2, side: 1, dessert: 0 })`, also 20 points, throws `the box names no dessert slot`. Only the 0 is new.

**Root cause and fix.** `!slot` is true for `undefined` and for `0`:

```diff
@@ -87,7 +87,7 @@ export class Line {
   #itemAt(lane, slot) {
-    if (!slot) throw new LineError(`the box names no ${lane} slot`);
+    if (slot === undefined) throw new LineError(`the box names no ${lane} slot`);
     const points = Number.isInteger(slot) ? this.#slots[lane][slot] : undefined;
```

**Result.** Part 1 goes from 8 to 6 red, the whole suite to 24 pass / 27 fail. Two of the three tests are green. The third one,
`a lane hands out its items in delivery order until it runs out`, is still red but says something new (Bug 2). **Lesson.** An
index may be 0, so never test it for truthiness.

### Bug 2 — an emptied slot disappears

**Symptom.** `after the last box the line shows "main | side | dessert", expected "main - | side - | dessert -"`, and in the
neighbouring test `"main 9 7 | side 6 5 9 | dessert 5 4"` instead of `"main 9 - 7 | side 6 5 9 | dessert 5 - 4"`.

**Hypothesis.** Refills are right while the queue has items (that test is green), so the case "queue is empty" is not.
**Confirm** in a REPL: `const slots = [9, 4, 7]; slots.splice(1, 1, ...[]); slots` gives `[ 9, 7 ]`.

**Root cause and fix.** `splice` replaces one item by the items in `next`. If there are none, the slot is gone. The comment on
`Line` promises the opposite: "A slot keeps its number for the whole shift".

```diff
@@ -95,7 +95,6 @@ export class Line {
   #refill(lane, slot) {
-    const next = this.#queues[lane].splice(0, 1);
-    this.#slots[lane].splice(slot, 1, ...next);
+    this.#slots[lane][slot] = this.#queues[lane].shift() ?? null;
   }
```

**Result.** 5 red in Part 1, 25 pass / 26 fail overall. Read the names, not the count: two tests turned green, and
`the boxes that are found can be packed until a short line is empty` is red **again**. It was red in the starter (Bug 1), green
after the first fix, and now says `main slot 0 is empty`. You did not break it. It was green by luck, because a line without
empty slots never asked the finder to count them. That is Bug 4. **Lesson.** A test that turns red after a correct fix is often
the next bug. Read its message before you undo anything.

### Bug 3 — numbers sorted as text

**Symptom.** `10 + 9 + 11 = 30, slots found: got null, expected 0 1 1` and the same with 100 + 90 + 110. With one-digit items
only, every test finds its box, so different numbers of digits are the common factor.

**Hypothesis and check.** The items are sorted as text. `[[8, 0], [11, 1]].sort()` gives `[ [ 11, 1 ], [ 8, 0 ] ]`.

**Root cause and fix.** Without a comparator, `sort` compares strings, and `'11,1' < '8,0'`. `findPair` moves its two pointers
on the assumption that the lists ascend, so it skips the answer.

```diff
@@ -3,7 +3,7 @@ function lightestFirst(slots) {
     .filter(([points]) => points !== null)
-    .sort();
+    .sort((a, b) => a[0] - b[0]);
 }
```

**Result.** 3 red in Part 1, 27 pass / 24 fail overall. The random test got further: view 5 (`found nothing, but there is a
box`) is fine, view 11 now says `main slot 2 holds no item`, which is Bug 4 again. **Lesson.** When a two-pointer search misses
something, print the list it walks before you doubt the pointers.

### Bug 4 — a position instead of a slot

**Symptom.** `main slots 0 and 1 are empty, slots found: got 0 1 1, expected 2 1 1`. The cases with an empty side or dessert
slot in the same test pass, so only the main lane is wrong.

**Hypothesis and check.** The answer is a position in a list without the empty slots.
`[...[null, null, 5].filter((points) => points !== null).entries()]` gives `[ [ 0, 5 ] ]`, but the item is in slot 2.

**Root cause and fix.** `filter` makes a new array and `entries()` numbers that one. `lightestFirst` shows the right order of
steps: it pairs every item with its slot first and filters afterwards.

```diff
@@ -26,8 +26,8 @@ function findPair(sides, desserts, points) {
-  const mains = view.main.filter((points) => points !== null);
-  for (const [main, points] of mains.entries()) {
+  for (const [main, points] of view.main.entries()) {
+    if (points === null) continue;
     const pair = findPair(sides, desserts, target - points);
```

**Result.** Part 1 is green (28 of 28), the whole suite is at 30 pass / 21 fail. **Lesson.** Number first, filter afterwards.

The whole path, from real runs. Other orders end in the same place: I also ran 3, 4, 1, 2 (8, 6, 4, 2, 0 red) and 2, 1, 4, 3
(8, 7, 5, 3, 0 red).

| After fixing | Red in Part 1 | Whole suite | What changed |
|---|---|---|---|
| nothing | 8 | 22 pass / 29 fail | |
| Bug 1 | 6 | 24 / 27 | one test now shows Bug 2 |
| Bugs 1 + 2 | 5 | 25 / 26 | one green test turns red and shows Bug 4 |
| Bugs 1 + 2 + 3 | 3 | 27 / 24 | the random test now shows Bug 4 |
| Bugs 1 + 2 + 3 + 4 | 0 | 30 / 21 | only missing features are left |

## Part 2 — Features (~10 min)

**In your own words.** `isStuck()` says whether the visible items hold no box. `runShift` packs until that is the case and
returns how many boxes *it* packed; of the line it uses only the public API.

* **One search, not two.** `isStuck()` is one line, `return findBox(this.view(), this.#target) === null;`, so the two can never
  disagree. `finder.js` imports nothing, so there is no import cycle.
* **A fresh view for every box.** Each `pack` changes the line, so a view is stale after one box.
* **Count in the bot.** `line.packed` may already contain boxes from before this call.
* **No `try/catch`.** If `pack` refuses a box from `findBox`, finder and engine disagree. That has to be loud.
* **It always ends.** Every box takes an item out of each lane, so a shift cannot be longer than the shortest lane.

```js
export function runShift(line) {
  for (let boxes = 0; ; boxes++) {
    const box = findBox(line.view(), line.target);
    if (!box) return boxes;
    line.pack(box);
  }
}
```

**Complexity.** `findBox` sorts two lanes once and walks two pointers per main: O(n²) for n slots per lane, against O(n³) for
three loops. A stuck line with 2,500 slots per lane took about 0.1 s here; three loops, timed on 250 slots and scaled up,
would need more than a minute. A whole shift costs O(boxes · n²). **Result:** 34 pass / 17 fail after `isStuck`, 40 / 11 after
`runShift`.

**One test I would add.** The given tests stay green if the bot swallows errors, so I would pin that down. This one passes on
the solution and fails on a bot with a `try/catch` (`a shift on a jammed line: expected a LineError, got no error`):

```js
test('an error from the line reaches the caller of a shift', () => {
  const line = makeLine(20, 2, [9, 4], [6, 8], [5, 8]);
  line.pack = () => {
    throw new LineError('the belt is jammed');
  };
  checkRefused(() => runShift(line), 'a shift on a jammed line');
});
```

## Part 3 — Plan the big bench (~30 min)

### Why the obvious version is not enough

The obvious version calls `findBox` again and again on a copy of the view. It is valid and quick to write, and the tests say
`34.4 of 40 boxes on average, 85.9%, expected at least 97%`. Before you polish anything, measure a few ideas on the same 24
benches. I did (scratch scripts, real modules):

| Strategy | Average | Worst bench | Perfect benches |
|---|---|---|---|
| Loop over `findBox`, if the finder sorts the mains as well | 77.9% | 27 | 0 of 24 |
| Heaviest items first | 78.3% | 28 | 0 |
| First fit, slots in order | 85.8% | 31 | 0 |
| Loop over `findBox` | 85.9% | 32 | 0 |
| Fewest options first, one pass | 92.4% | 34 | 2 |
| First fit, best of 1,000 shuffled orders | 94.8% | 37 | 1 |
| Fewest options first, then repair (reopen one or two boxes to win one more) | 95.7% | 37 | 5 |
| Urgency rule (below), one pass | 98.5% | 38 | 17 |
| **Reference: urgency rule with restarts** | **100%** | **40** | **24** |

Three lessons are in the table. The first box found depends on how the finder walks, so its score is luck: 31.2 or 34.4 boxes.
Raw compute does not save a weak rule: the 1,000 shuffles take about 70 times as long as the reference and stay below the
bar. And no plan has 39 boxes: 40 boxes hold 40 · 90 points, so if 39 are packed, the last three items have exactly 90 points
and are a box too. A planted bench gives 40 boxes or at most 38.

### The insight

1. **Slots do not matter.** Two items with the same points are interchangeable. The 40 slots per lane allow 64,000
   combinations of slots, but the 24 benches have only 241 to 440 *kinds* of box (combinations of points that reach the
   target). Work on kinds and on the number of items left per value; hand out slots at the very end.
2. **Serve the hardest item first.** On a planted bench every item is needed, so an item that fits into one kind only must get
   that box or it is lost. "Fewest options first" is that rule. The reference refines it: an item is *urgent* if many copies
   are left for few kinds, so its urgency is `left / uses`, and a kind is as urgent as its three items together. That way the
   partners count as well.
3. **Repeat, but bounded and reproducible.** One wrong early choice cannot be repaired later, so plan again with scores that are
   shaken by up to 20% and keep the best plan. A fixed number of passes and a seeded generator give every machine the same plan.

The small bench from the README shows why rule 2 works. The box that spoils everything gets the lowest score:

| Kind of box | Kinds that use each item | Urgency | |
|---|---|---|---|
| 5 + 8 + 7 | 1, 1, 3 | 1 + 1 + 1/3 = 2.33 | in the perfect plan |
| 8 + 7 + 5 | 2, 2, 1 | 1/2 + 1/2 + 1 = 2.00 | in the perfect plan |
| 6 + 5 + 9 | 2, 2, 1 | 1/2 + 1/2 + 1 = 2.00 | in the perfect plan |
| 8 + 5 + 7 | 2, 2, 3 | 1/2 + 1/2 + 1/3 = 1.33 | what `findBox` takes first |
| 6 + 7 + 7 | 2, 2, 3 | 1/2 + 1/2 + 1/3 = 1.33 | |

### The code

`groupByPoints` turns a lane into *groups*, one per value: `{ slots, left, uses }`. `listKinds` looks up the dessert for every
pair of a main and a side value, and returns each kind as an array of its three groups. The rest is the rule itself
(`solution/src/bot.js`):

```js
function pickUrgent(kinds, random) {
  for (const kind of kinds) for (const group of kind) group.uses = 0;
  for (const kind of kinds) for (const group of kind) group.uses++;
  let best;
  let bestScore = 0;
  for (const kind of kinds) {
    const urgency = kind.reduce((sum, group) => sum + group.left / group.uses, 0);
    const score = urgency * (1 + SHAKE * random());
    if (score > bestScore) [best, bestScore] = [kind, score];
  }
  return best;
}

/** One pass over the bench: packs the most urgent kind again and again until none is left. */
function planOnce(kinds, random) {
  for (const kind of kinds) for (const group of kind) group.left = group.slots.length;
  const plan = [];
  let open = kinds;
  while (open.length > 0) {
    const kind = pickUrgent(open, random);
    plan.push(kind);
    for (const group of kind) group.left--;
    open = open.filter((other) => other.every((group) => group.left > 0));
  }
  return plan;
}
```

```js
export function planBoxes(view, target) {
  const kinds = listKinds(view, target);
  const limit = Math.min(...LANES.map((lane) => view[lane].filter((item) => item !== null).length));
  const random = createRandom(1);
  let best = [];
  for (let pass = 0; pass < MAX_PASSES && best.length < limit; pass++) {
    const plan = planOnce(kinds, random);
    if (plan.length > best.length) best = plan;
  }
  return best.map((kind) => {
    const [main, side, dessert] = kind.map((group) => group.slots.pop());
    return { main, side, dessert };
  });
}
```

* `limit` is the proof that a plan is perfect: nobody can pack more boxes than the shortest lane has items. Stop there.
* `MAX_PASSES` is for benches where no perfect plan exists. Without it the loop never ends there (see the traps).
* `random` is created inside `planBoxes`. A generator shared by all calls would make a plan depend on earlier calls.
* `slots.pop()` hands out every slot once, so two boxes cannot share one.

`runPlannedShift` plans the view, packs the whole plan and plans again until a plan is empty. Then the view has no box and the
line is stuck. The README leaves open how much of a plan to pack, see the follow-ups. With `planBoxes` the suite is at 49 pass
/ 2 fail, with `runPlannedShift` at 51 / 0.

### Cost, and what you can promise

**Complexity.** Listing the kinds costs O(V²) for V different values per lane. A pass packs at most n boxes and scans the open
kinds for each: O(n·K). The 24 benches needed one pass (21 benches), two (1) or three (2), and about 3 ms each; on seeds 1 to
1,000 it was never more than six passes. The tests allow 5 s for all 24.

**Do you need the restarts?** Not to pass: one pass of the urgency rule scores 98.5% and all 51 tests are green. They are cheap
insurance (17 perfect benches become 24). The other way round works too: the plain "fewest options" rule fails with one pass
and reaches 100% with 60 seeded restarts. So does a depth-first search with undo, stopped after 20,000 states.

**What is honest to say.** "Does this bench have a perfect plan?" is known as numerical 3-dimensional matching and is
NP-complete, so do not promise the best plan for every bench. Promise a valid plan, near the best, within a fixed budget, and
a proof when it reaches `limit`. On random benches the reference does miss boxes: on the first one in the tests it plans 38,
and with a larger budget pass 238 finds 39.

## Using the AI assistant on this problem

Treat the assistant as a fast junior pair: it drafts, you decide, the tests and the scores referee.

| Step | Delegate | Do yourself |
|---|---|---|
| Orient | "Which code paths see slot 0, an empty slot, an empty queue?" | Reading 209 lines; writing down the invariants |
| Debug | A scratch file that packs by hand; a second opinion on your hypothesis | The hypothesis; one fix at a time; re-reading names |
| Part 2 | The loop, with the contract pasted | What to count, what to do with errors, the cost of `isStuck` |
| Part 3, ideas | Three rules for the next box, each with its cost | Playing the small bench by hand; choosing by measured score |
| Part 3, code | One helper at a time | Budget, seed, stop condition; checking for slots used twice |
| Measure | A table of averages and worst cases per rule | Deciding what "good enough" means and when to stop |

Bad prompt → better prompt:

```text
BAD     Fix the failing tests.
BETTER  Read line.js and finder.js (pasted). A slot number may be 0 and a slot may be empty (null). List every expression that
        treats one of these wrongly, with the line. Do not change code yet.

BAD     findBox is broken.
BETTER  findBox({ main: [10, 1], side: [8, 9], dessert: [8, 11] }, 30) returns null, but 10 + 9 + 11 = 30. In which order does
        lightestFirst return [8, 0] and [11, 1], and why? Explain first, then show a one-line change.

BAD     Make planBoxes score higher.
BETTER  40 items per lane, 1 to 60 points, target 90, best score 40. First fit gets 34.3 on average, worst 31. Suggest three
        rules for choosing the next box and the cost of each per box. No code yet, I will measure them with npm run demo.

BAD     Add random restarts.
BETTER  Add restarts around planOnce. The same view must give the same plan, so use createRandom(1), created inside planBoxes.
        Stop after 50 passes, or when the plan has as many boxes as the shortest lane has items. No clock. Show the diff only.
```

**AI traps on this problem.** I applied each one to a copy of the finished solution and ran the whole suite:

| Trap | Red of 51 | A real message, or the damage that no test shows |
|---|---|---|
| `.sort((a, b) => a[0] > b[0])`: the comparator returns a boolean | 4 | `5 + 1 + 2 = 8, slots found: got null, expected 0 1 2` |
| `isStuck` with three nested loops | 1 | `isStuck() was stopped after 3 seconds, 0 of 2 calls had returned` |
| `isStuck` counts an empty slot as 0 points | 1 | `stuck with 9 and 11 but no dessert left: got false, expected true` |
| `runShift` returns `line.packed` (the same in `runPlannedShift`: 1 red) | 1 | `boxes returned when one box was packed before the shift: got 2, expected 1` |
| `planBoxes` loops over `findBox` | 5 | `34.4 of 40 boxes on average, 85.9%, expected at least 97%` |
| The same loop, but it empties slots in the view it was given | 6 | `the view after planning: got main - - - \| side - - 1 \| dessert - - 2, ...` |
| One box per main, used sides and desserts are not remembered | 9 | `bench 1, box 3: side slot 5 is used twice` |
| Exhaustive search | 6 | `planBoxes() was stopped after 5 seconds, 0 of 27 calls had returned` |
| Restarts with `Math.random` | 1 | `bench 1 got another plan the second time` |
| Restarts until the plan is perfect, no cap | 3 | `planBoxes() was stopped after 2 seconds, 0 of 1 calls had returned` |
| Restarts for 20 ms instead of a number of passes | **0** | Of 100 random benches, 3 to 10 plans changed in size between a quiet and a busy run |
| `MAX_PASSES = 3`, because three passes solve all 24 test seeds | **0** | Tuned to the exam: of seeds 1 to 1,000, 12 no longer get a perfect plan |
| `try/catch` around `line.pack` in `runShift` | **0** | With Bug 4 put back, `ended after 33 boxes with one more in ...` replaces the real error |

The last three keep the whole suite green, so no test will save you. Catch them by asking of every draft: does the result
depend on the machine, on these 24 seeds, or on an error that nobody will see?

**If the assistant is weak or forbidden:** (1) pack by hand in a scratch file, print `view()` after every step and read the
one-line messages, that is enough for all four bugs; (2) write the slow, obvious version first and keep its score; (3) play the
small bench on paper and ask which item to serve first, which is the whole idea of Part 3; (4) if time runs out, one pass of
"fewest options first" plus your measured numbers is a respectable place to stop.

## What to say out loud

* "The line owns the rules, the finder reads a snapshot. I fix the engine first and judge the finder by packing its boxes."
* "The message says the box names no slot, but the box names slot 0. I suspect a truthiness check and test it with two packs."
* "My fix is right, but another test is red: `main slot 0 is empty`. The old engine never showed an empty slot to the finder."
* "`isStuck` and `findBox` ask the same question, so there is one search. It costs n squared, three loops would be n cubed."
* "Looping over `findBox` gives 34 of 40. Before I optimize, I want the scores of three rules on the same benches."
* "Only values matter, not slots. The item with the fewest options per copy goes first."
* "Restarts are fine if they are seeded and counted. With a clock the plan would depend on the machine."
* "I do not claim the best plan, the exact problem is NP-complete. If the plan is as long as the shortest lane, it is proven."

## Likely follow-ups from the interviewer

* **One lane holds many more items?** Then "fewest options first" is misled: an item that nobody needs still looks urgent. With
  `main 5 6 | side 7 8 | dessert 8 7 7` and target 20 the plain rule always serves the dessert of 8 first and ends with one
  box, with all 60 restarts; the reference finds both. More robust: count only lanes without spare items as urgent.
* **Is a planned shift better with hidden refills, and how much of a plan should you pack?** Twenty seeds, as in the demo, say
  no: 33.05 boxes for `runShift`, 31.50 for whole plans. That sample is too small. Seeds 1 to 1,000 give 30.73 and 32.81, and
  33.93 if you pack only the first box before you plan again (seeds 1 to 200: 30.89, 33.12 and 33.88), because every refill is
  information that the old plan did not have. The reference keeps whole plans: it is simple and plans about 10 times per shift
  instead of 35. On a bench nothing is refilled, so both pack 40 of 40, with 2 plans instead of 41. If you want both, pack
  until a refill arrives and then plan again: also 33.93 boxes, and still 2 plans per bench.
* **A box may miss the target by up to 2 points?** `findPair` returns as soon as `Math.abs(sum - points) <= 2` and moves its
  pointers as before; I compared that with brute force on 20,000 random cases and found no difference. The planner lists up
  to five desserts per main and side. The argument about 39 boxes no longer holds.
* **5,000 slots per lane, or a fourth lane?** The planner cares about different values, not slots: 5,000 slots with 1 to 60
  points took 1 to 2 s and were planned perfectly, 800 slots with 1 to 1,200 points took about a minute. K grows with V² and
  every box scans all open kinds; update only the kinds that share an item with the last box. A fourth lane means V³.
* **When is a plan provably the best?** When it has as many boxes as the shortest lane has items. You can tighten that by not
  counting items that fit into no kind, but on the three random benches of the tests this changes nothing: every item fits.

## Self-check rubric

| | Area | Strong signal | Weak signal |
|---|---|---|---|
| [ ] | Problem solving | Plays the small bench by hand; reduces slots to values; compares rules by score | Polishes first fit; jumps to an exact search |
| [ ] | Debugging | Four causes, one fix at a time; explains why a green test turned red | Reverts a correct fix because another test turned red |
| [ ] | Code quality | One search for `findBox` and `isStuck`; small helpers; no engine rules in the bot | A second box check in the bot; flags and `try/catch` |
| [ ] | Verification | Checks plans for reused slots; more seeds than the tests; notices changing results | Trusts one lucky run or a green suite |
| [ ] | Communication | States cost, budget and what is not guaranteed | "It should be optimal" |
| [ ] | AI collaboration | Small prompts with contract and numbers; rejects unseeded or uncapped drafts | "Make it score higher", pastes the result |

## Reference solution map

| File in `solution/` | Versus `starter/` | What changed |
|---|---|---|
| `src/line.js` | 5 lines added, 4 removed | Bugs 1 and 2; `isStuck` through `findBox` |
| `src/finder.js` | 3 lines added, 3 removed | Bugs 3 and 4 |
| `src/bot.js` | 20 → 105 lines | `runShift`, `planBoxes` with four helpers, `runPlannedShift` |
| `src/seeded.js`, `demo.js`, `package.json` | identical | |
| `test/` (6 files) | identical | |
