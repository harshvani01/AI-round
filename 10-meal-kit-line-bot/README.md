# 10 · Meal-Kit Line Bot

> **Modeled on:** Meta's AI-enabled coding round, reported card-game family (fix a failing test, write the bot that
> plays, then make it score well on a large board); the rules of this game are our own ·
> **Language:** Node 22+ (zero dependencies) · **Difficulty:** Medium–Hard · **Time box:** 60 min ·
> **Skills:** debugging from failing tests, sorting and index pitfalls in JavaScript, two-pointer search, invariants of
> a small game engine, greedy heuristics, bounded and reproducible search, measuring instead of guessing

## Scenario

A packing line fills meal-kit boxes. Three lanes, `main`, `side` and `dessert`, show a few items each, and every item is
worth a whole number of points. A box takes exactly one item from each lane, and the three items must have exactly
`target` points together. Packing a box frees one slot per lane, and each of these slots is refilled from the hidden
queue of its own lane. The shift ends when no box can be made from the visible items. The score is the number of boxes.

The line itself exists, but the packers complain about it. The bot that should run it does not exist yet. You repair
the line, write the bot, and then teach it to plan a large bench, where grabbing the first box you see wastes too many
items. An AI assistant is built into your editor.

## The repo you are given

```
starter/
├── package.json                  # ES modules, no dependencies; npm scripts per part, npm run demo
├── demo.js                       # prints the scores of the bots on seeded lines and benches
├── src/
│   ├── line.js                   # THE ENGINE: class Line (slots, queues, pack, score), LineError
│   ├── finder.js                 # findBox(view, target): the slots of one box, or null
│   ├── bot.js                    # stubs for Parts 2 and 3: runShift, planBoxes, runPlannedShift
│   └── seeded.js                 # seeded random generator, builds random lines and planted benches
└── test/
    ├── helpers.js                # short failure messages, brute-force checks, time limits
    ├── worker.js                 # runs planners in a thread that can be stopped
    ├── part1-line.test.js        # Part 1: the engine                             (18 tests)
    ├── part1-finder.test.js      # Part 1: finding one box                        (10 tests)
    ├── part2-shift.test.js       # Part 2: isStuck and runShift                   (10 tests)
    └── part3-plan.test.js        # Part 3: planBoxes and runPlannedShift          (13 tests)
```

`src/` is about 210 lines: read all of it before you prompt anything.

## Set up and run the tests

From the `starter/` folder (nothing to install, Node 22 or newer):

```powershell
node --test "test/*.test.js"
```

Variations: `npm run test:part1` (also `:part2`, `:part3`) runs one part; `node --test --test-name-pattern "queue"
"test/*.test.js"` runs the tests whose name matches; `npm run demo` prints the scores of whatever works already.

**Where you start: 51 tests, 29 failing** (Part 1: 8 of 28, Part 2: 10 of 10, Part 3: 11 of 13).

Failure messages are one line. They write a view as `main 9 4 | side - 8 | dessert 6 8` (`-` is an empty slot) and a box
as its slot numbers in the same order, `0 1 1`. The planners and the wide `isStuck` test run in a worker thread that is
stopped at a limit, so an endless search costs you a few seconds, not the whole run.

## Your task

In a real round the parts are revealed one at a time. Earlier parts must stay green while you work on later ones.

### Part 1 — Make the line and the finder correct (~15 min)

The packers report:

* "The line refuses a box although its three items have exactly the target."
* "When a lane runs low, the slot numbers on the display do not match the trays any more."
* "The finder says that there is no box, but I can see one."
* "The finder sends me to the wrong slot."

Make `test/part1-*.test.js` pass completely without editing it. The causes are independent of each other and not all in
one file, and fixing one can change which tests fail: re-run after every fix. Fix causes, not symptoms. The contract:

* `new Line({ target, visible, lanes })`: `lanes` holds the points of every item per lane, in delivery order. The first
  `visible` items of a lane fill its slots 0 to `visible - 1`, the others wait in its queue. `target`, `visible` and all
  points must be positive whole numbers and all three lanes must be arrays, otherwise `LineError`. Your arrays stay
  unchanged.
* `line.view()` returns `{ main, side, dessert }`: new arrays with the points per slot, `null` for an empty slot. A
  caller may do anything with them without changing the line, and a later `pack` does not change them.
* `line.pack({ main, side, dessert })` takes three slot numbers, packs these items and returns their points in the same
  shape. Every used slot gets the next item of its own lane's queue; if the queue is empty, the slot stays empty. Slots
  never change their numbers. A missing box or slot, a slot that is not a whole number, does not exist or is empty, and
  a total that is not `target` all give a `LineError`, and the line stays as it was.
* `line.packed` counts the boxes packed so far, `line.target` is the target; both are read-only.
* `findBox(view, target)` returns the slot numbers `{ main, side, dessert }` of one box, or `null` if the view holds
  none. If there are several boxes, any of them will do. The view is not changed.

### Part 2 — Run a whole shift (~10 min)

* `line.isStuck()` is `true` exactly when no box can be made from the items that are visible now. Items in the queues do
  not count. It is asked often, so it has to be fast on a wide line: with 2,500 slots per lane it is stopped after 3 s.
* `runShift(line)` packs boxes until the line is stuck, however many refills that takes, and returns the number of boxes
  that *this call* has packed. Of the line it may use only the public API (`target`, `packed`, `view()`, `pack()` and
  `isStuck()`); your own functions, such as `findBox`, are fine. Which box you take when there are several is up to you.

```js
const lanes = { main: [9, 4, 7], side: [6, 8], dessert: [5, 8, 6] };
const line = new Line({ target: 20, visible: 2, lanes });
line.view();                                  // { main: [9, 4], side: [6, 8], dessert: [5, 8] }
line.pack({ main: 0, side: 0, dessert: 0 });  // 9 + 6 + 5 = 20, returns { main: 9, side: 6, dessert: 5 }
line.view();                                  // { main: [7, 4], side: [null, 8], dessert: [6, 8] }
line.pack({ main: 1, side: 1, dessert: 1 });  // 4 + 8 + 8 = 20
line.view();                                  // { main: [7, null], side: [null, null], dessert: [6, null] }
line.isStuck();                               // true, so a shift on this line packs 2 boxes
```

When `test/part2-shift.test.js` is green, add one test of your own: which mistake would the given ones still miss?

### Part 3 — Plan the big bench (~30 min)

A *bench* is a line that shows all its items at once: no queues, no refills. Now it pays to look at everything first.

* `planBoxes(view, target)` returns an array of boxes, `{ main, side, dessert }` slot numbers, as many as you can find.
  Every box has exactly `target` points, no slot is used twice, and empty slots of the view are left alone. No box
  possible means an empty array. The view is not changed, and the same view always gets the same plan.
* `runPlannedShift(line)` plans the visible items, packs boxes from the plan and plans again when refills have changed
  the picture, until the line is stuck. How much of a plan you pack before you plan again is your decision. As with
  `runShift`, the result is the number of boxes of this call, and only the public API of the line may be used.

A small bench shows the problem. With target 20 and the view `main 8 5 6 | side 5 7 8 | dessert 7 5 9`, the box 8 + 5 + 7
is fine, but nothing that is left after it has 20 points. The best plan has three boxes: 8 + 7 + 5, 5 + 8 + 7 and
6 + 5 + 9.

The tests use 24 *planted* benches (`buildPlantedBench`, seeds 1 to 24: 40 slots per lane, items of 1 to 60 points,
target 90). Each is made of 40 valid boxes that were taken apart and shuffled, so the best possible score is known:

| What is measured | What is asked for |
|---|---|
| The small bench above, also with empty slots in between | all three boxes |
| Average over the 24 planted benches | at least 97% of the 40 possible boxes |
| Worst planted bench, for `planBoxes` and for `runPlannedShift` | at least 37 boxes |
| Three benches of random items, one slot of each empty, best score unknown | a valid plan with at least 30 boxes |
| Time | a group of benches is stopped after 5 s, a small bench after 2 s. A planned shift usually plans a bench twice (the second plan finds nothing left), so 5 s for 24 benches means about 100 ms per plan, or about 5 ms if you plan again after every single box |

Packing the first box you find, again and again, gets about 31 to 34 of 40, depending on how your finder walks through
the slots. Expect to need two ideas, a better rule for the next box and something for the cases in which it was wrong. A
perfect plan for every bench is not required. Be ready to say how hard the exact problem is, what you promise instead,
and what your planner costs.

## Ground rules

* The AI assistant is allowed and expected, as in the real round. You own every line you keep: be able to explain it.
* Run the tests after every small change, not only at the end. Do not edit existing tests (adding your own is welcome).
* Keep the public API. Standard library only. The same input must give the same result tomorrow and on another machine.
* Where the spec is silent, ask or write your assumption down.

## What the interviewer is watching

* **Problem solving:** do you play a small example by hand before you code? Do you see what matters on a big bench and
  what does not? Do you compare two or three ideas before you pick one?
* **Debugging method:** reproduce, hypothesize, confirm, fix the cause. Do you re-read the failing names and messages
  after each fix, or only the count?
* **Code quality:** one place that knows how to find a box, small functions, no copy of the engine's rules in the bot.
* **Verification:** do you measure the score of an idea before you polish it? Do you check a plan for slots that are
  used twice? Do you notice when a result changes from run to run?
* **Communication:** plan before prompting, narrate what you keep and reject, be honest about what is not optimal.
* **AI collaboration:** small prompts with the contract, the numbers and the failing output, never "make it score higher".

## Stretch questions

1. One lane holds many more items than the other two. What does that do to the rule that picks your next box?
2. Is a planned shift better than a simple one on lines with hidden refills, and is it better to pack the whole plan or
   only its first box before you plan again? How many seeds do you need to be sure?
3. A box may now miss the target by up to 2 points. What changes in the finder and in the planner?
4. The bench grows to 5,000 slots per lane, or to a fourth lane. What does your planner cost, and what breaks first?
5. When can a planner stop early because its plan is provably the best one?

<details>
<summary>Hints (spoilers)</summary>

* Hint 1: Take one failing test at a time and pack by hand in a scratch file, printing `view()` after every step. If one
  test turns green and red again while you fix things, it is telling you about the next cause.
* Hint 2: `isStuck` and `findBox` answer the same question. Count the steps that your answer needs for 2,500 slots.
* Hint 3: On a big bench two items with the same points are interchangeable, so forget the slots. Which item has the
  fewest boxes left that can use it? A second attempt helps only if it decides differently: what may vary between
  attempts, and what has to stay fixed so that you get the same plan tomorrow?

</details>

> Stuck or done? The full approach is in [SOLUTION.md](SOLUTION.md).
