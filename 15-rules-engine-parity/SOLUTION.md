# Solution & approach — Rules Engine Parity

> Spoilers. Try [README.md](README.md) first. Reference code: [./solution/](solution/)

## The approach, step by step

The path for 60 minutes, with the question that leads to each idea. "Records that agree" is how many of the 200 match
after each fix, so you can compare. If you are stuck, read only as far as the step you are at. The general method is in
[MASTER-SOLUTION.md](../MASTER-SOLUTION.md).

1. **Look around (minutes 0 to 5).** Read the wiki page and mark every word that leaves something open. "Matches" and
   "rounded" are two of them. Then read `load.js`, `conditions.js` and `engine.js`. The port agrees with 140 of the 200
   records. Run the 45 tests: 26 are red.
2. **Sort the 60 differences (5 to 10).** Do not read single tickets. Compare for each one *where in the file* the two
   rules are: the same rule with another score, a later rule, or an earlier rule. So the port calculates something else,
   it misses a rule, or it is too eager.
3. **One guess for each group, checked on all records (10 to 25).** *Ask yourself: what would this very line do in
   Python?* Look at the order of the rules, an empty list, a pattern that "matches", and 44.5 when it is rounded.
   Records that agree: 140, 144, 155, 171, 186. After the first fix one *more* test is red. Keep the fix and look at
   which tickets have changed.
4. **Report what cannot match.** Three records were anonymised after the recording. No engine can get them right, so say
   so instead of bending a rule.
5. **Pilots and explanations (25 to 45).** Check your calculation with a value that you know (`744:T-10233` gives 50).
   The digest is too large for a normal number, so use `BigInt`. Then write *one* function that says which condition
   keeps a ticket out, because routing and explaining both need it. Records that agree: 197.
6. **The batch (45 to 55).** *Ask yourself: which rules can I skip without looking at them, and why does the answer stay
   the same?* Those that name other products. Group the rules by product and keep the order of the file.
7. **Wrap up (55 to 60).** Write what you have learned into the wiki page and run the hidden checks
   (`node scripts/check.mjs 15` in the root folder of this repo).

## TL;DR

The port looks like the Python service line by line, but four lines mean something else in JavaScript. The last column counts the
complete records (197) that go wrong if only this line stays as it was:

| Line in the port | In Python | In JavaScript | Records |
|---|---|---|---|
| rules in an object, keyed by id | a dict keeps the order of the file | keys that look like integers are sorted | 15 |
| "skip the condition if it is not set" | `[]` is false, the condition is skipped | `[]` is true, the condition never holds | 14 |
| the pattern "matches" the subject | `re.match`: only at the start | `RegExp.test`: anywhere | 18 |
| scores are "rounded" | `round(44.5)` is 44, ties go to the even number | `Math.round(44.5)` is 45 | 15 |

* **They hide each other.** The first correct fix raises the agreement from 140 to 144 and makes one more test fail.
* **Three records cannot match:** `T-10112`, `T-10572` and `T-11390` were anonymised after the recording. Report them.
* **Pilots:** an MD5 digest has 128 bits, so the remainder needs `BigInt`. `parseInt` gives plausible but different answers.
* **Batch:** group the rules by product, in file order: 89,399 rule checks instead of 1,033,959 for the batch of the tests.

## How the code fits together

```mermaid
flowchart LR
  F[rules.json] --> L[load.js createRuleSet] --> E[engine.js]
  E --> R[routeTicket] --> C[conditions.js failedCondition]
  E --> X[explainTicket] --> C
  E --> B[routeAll] --> C
  R --> P[parity.js parityReport] --> K[cli.js npm run parity]
  D[recorded.json] --> P
```

One function, `failedCondition(ticket, rule)`, decides if a rule applies, so routing, explaining and batches cannot disagree.

## Step 0 — Orient before you touch anything (first 5 minutes)

Read the wiki page, then `load.js`, `conditions.js` and `engine.js` (about 100 lines), and look into the data. Notice three things:

* The wiki says "matches" and "rounded" and never says how. It does say **Python 3**. "In the order of the file" is clear, so
  check whether the port really does that.
* The ids in `rules.json` are not in ascending order (41, 73, 27, 118 ...), and four rules contain an empty list.
* Three patterns start with `.*`. Nobody writes that if a pattern can match anywhere.

Then run everything. Output of the first run, cut to two of the red tests in Part 1 and the summary:

```text
✖ tickets recorded for refunds, claims and billing get the recorded queue, rule and score
  Error: 8 of 28 tickets differ, for example T-10011, T-10036, T-10047 (T-10011: got logistics/12/28, recorded claims/58/44)
✖ a ticket that gets the recorded rule also gets the recorded score
  Error: 9 of 149 tickets differ, for example T-10127, T-10281, T-10388 (T-10127: got feedback/799/23, recorded feedback/799/22)
ℹ tests 45
ℹ pass 19
ℹ fail 26
```

Eight red tests belong to Part 1, the others are missing features of Parts 2 and 3. All 14 unit tests that came with the port are
green: they use one rule, or the ids 1, 2 and 3 in that order, and subjects that begin with the keyword. Tests written from the
wiki page have the same gaps as the wiki page.

## Part 1 — Debugging (~25 min)

### Group first

Sixty mismatches are too many to read. The useful question is not "which queue" but "where in the file is the rule that the
port took, compared with the recorded one". A throwaway script next to `src/` (let the assistant write it):

```js
import { readFileSync } from 'node:fs';
import { loadRecorded, loadRules, loadTickets } from './src/load.js';
import { parityReport } from './src/parity.js';

const ids = JSON.parse(readFileSync('data/rules.json', 'utf8')).map((rule) => rule.id);
const place = (id) => (id === null ? ids.length : ids.indexOf(id)); // "no rule" comes after the last rule
const groups = {};
for (const { expected, actual } of parityReport(loadRecorded(), loadTickets(), loadRules()).mismatches) {
  const step = place(actual.ruleId) - place(expected.ruleId);
  const kind = step === 0 ? 'same rule, other score' : `port takes ${step > 0 ? 'a later' : 'an earlier'} rule`;
  (groups[kind] ??= []).push(`${expected.ruleId} -> ${actual.ruleId}`);
}
for (const [kind, pairs] of Object.entries(groups)) {
  const count = (pair) => pairs.filter((other) => other === pair).length;
  const sorted = [...new Set(pairs)].sort((a, b) => count(b) - count(a));
  console.log(`${pairs.length} x ${kind}: ${sorted.map((pair) => `${pair} (${count(pair)})`).join(', ')}`);
}
```

Output for the starter, long lines cut:

```text
35 x port takes a later rule: 58 -> 12 (6), 1190 -> 689 (3), 799 -> 655 (3), 133 -> null (3), 291 -> 12 (2), ...
16 x port takes an earlier rule: null -> 291 (3), null -> 1112 (3), 447 -> 291 (2), null -> 731 (2), null -> 344 (2), ...
9 x same rule, other score: 96 -> 96 (4), 799 -> 799 (3), 41 -> 41 (2)
```

The port **misses** a rule, it is **too eager**, or it **calculates** something else. I repair in the order in which the engine works
(which rule first, which conditions, how a pattern matches, then the score), because an early mistake hides everything behind it.

### Bug 1 — the order of the file is lost

**Symptom.** The port takes a later rule although the recorded rule applies as well: 58 -> 12, 1190 -> 689, 799 -> 655, 291 -> 12.

**Hypothesis.** In 18 of the 35 cases the port's rule has the smaller id. The port walks through the ids, not through the file.
**Confirm** without touching the code, first the ids of the file, then the ids of the engine:

```powershell
node -p "JSON.parse(require('fs').readFileSync('data/rules.json', 'utf8')).slice(0, 8).map((rule) => rule.id).join(' ')"
# 41 73 27 118 159 96 207 344
node --input-type=module -e "import { loadRules } from './src/load.js'; console.log(Object.keys(loadRules()).slice(0, 8).join(' '))"
# 12 27 41 58 73 96 118 133
```

**Root cause.** `createRuleSet` puts the rules into a plain object. JavaScript lists keys that look like integers first, in
ascending order, whatever the order of insertion was. A Python dict keeps the order of insertion, so the same code was right
there. A `Map` keeps it too:

```diff
--- src/load.js, createRuleSet
-  const rules = {};
+  const rules = new Map();
-    if (rules[rule.id]) throw new Error(`rule ${rule.id} is defined twice`);
-    rules[rule.id] = rule;
+    if (rules.has(rule.id)) throw new Error(`rule ${rule.id} is defined twice`);
+    rules.set(rule.id, rule);
--- src/engine.js, routeTicket
-  for (const rule of Object.values(rules)) {
+  for (const rule of rules.values()) {
```

**Result.** Agreement 140 -> 144, but the suite goes from 26 to **27 failing**. A new test is red:

```text
✖ tickets recorded for logistics get the recorded queue, rule and score
  Error: 5 of 16 tickets differ, for example T-10566, T-10618, T-10810 (T-10566: got billing/291/49, recorded logistics/12/62)
```

Do not revert. Compare the ticket ids before and after: 12 tickets are repaired, 8 are newly wrong, 9 are still wrong in another
way. `T-10566` ("Re: Invoice 2026-3853 was sent twice") was right by accident: rule 12 has the lowest id, so the port never got
to rule 291, whose pattern it misreads. `T-10011` had the wrong rule, now it has the right rule and a score that is one too high.
**Lesson:** after a fix read which tickets changed, not only how many tests are red.

### Bug 2 — an empty list counts as a condition

**Symptom.** Run the grouping script again: "port takes a later rule" is down to 17, and in 14 of them the recorded rule is 133,
233, 482 or 602. **Hypothesis.** The port can never choose these rules. **Confirm:** print the recorded rules that the port does
not choose for any of the 1,500 tickets, with their conditions:

```text
482 {"tags":[],"subject":"training|onboarding"}
133 {"tags":[],"subject":"api|webhook"}
233 {"plans":[],"subject":"cancel|downgrade"}
602 {"products":[],"tags":["trial"]}
```

All of them have an empty list, and no other rule has one. Does it restrict nothing, or must the ticket have no tags? The recording
decides: five of the eight tickets that rules 133 and 482 took have tags, for example `T-10183`. So it restricts nothing.

**Root cause.** `!rule.when[name]` is the literal translation of Python's `not when.get(name)`, but `[]` is true in JavaScript, and
then `[].includes(...)` is false for every ticket.

```diff
--- src/conditions.js
+/** An empty list restricts nothing, like a condition that is missing. */
+export function isSet(condition) {
+  return Array.isArray(condition) ? condition.length > 0 : Boolean(condition);
+}
-  return CONDITIONS.every(([name, holds]) => !rule.when[name] || holds(ticket, rule.when[name]));
+  return CONDITIONS.every(([name, holds]) => !isSet(rule.when[name]) || holds(ticket, rule.when[name]));
```

**Result.** 144 -> 155, 26 failing. The test for integrations, onboarding and analytics is green. The message for triage gets
*worse*, from 5 to 8 of 37 tickets: rules that could never apply now do, and two of them are too eager. **Lesson:** a condition
that never holds is easy to miss, because nothing looks wrong, something just does not happen. Ask which rules never fire.

### Bug 3 — patterns match in the middle of the subject

**Symptom.** Of the 45 mismatches 28 are now "port takes an earlier rule". In 18 of them the port's rule has a `subject` pattern,
the other ten are pilots (Part 2). `T-10566` begins with "Re: Invoice", `T-10051` is "Date for the onboarding call".

**Hypothesis.** The old service only looked at the start of the subject. **Confirm** on all records: search the pattern in the
subject and count where it is found, for the rule that the old service took and for a rule that only the port took:

```text
{
  'rule of the old service, pattern found at the start': 70,
  'rule that only the port took, pattern found further on': 18
}
```

88 cases, no exception, and it explains the `.*`. To be sure that no other reading fits, I let seven of them compete, everything
else repaired:

| "The pattern matches the subject" means | Records reproduced (of 197) |
|---|---|
| it matches at the start, like `re.match` | **197** |
| `^` is put in front of the pattern text | 190 |
| it matches at the start after "Re: " or "Fwd: " is removed | 188 |
| it matches at the start and ends at a word boundary | 186 |
| it is found anywhere / anywhere as a whole word | 179 / 168 |
| it matches the whole subject | 127 |

**Root cause and fix.** `RegExp.test` searches, `re.match` does not. The group is part of the fix: `^refund|money back|return`
means "`refund` at the start, or `money back` anywhere, or `return` anywhere", which is the 190 in the table.

```diff
--- src/conditions.js (Part 3 moves the expression into the function toRegExp)
-  ['subject', (ticket, pattern) => new RegExp(pattern, 'i').test(ticket.subject)],
+  ['subject', (ticket, pattern) => new RegExp(`^(?:${pattern})`, 'i').test(ticket.subject)],
```

**Result.** 155 -> 171, 23 failing: access and payroll, logistics and triage are green. **Lesson:** test a hypothesis on all
records, also on those that agree already.

### Bug 4 — scores that end in .5

**Symptom.** 15 tickets have the right rule and a score that is one too high, never too low. In the starter only 9 of them were
visible, the others had the wrong rule. **Hypothesis.** Rounding. **Confirm:** calculate the exact value for every recorded
decision and compare it with the recorded score:

```text
x.25: down                  2  for example 50.25 -> 50, 68.25 -> 68
x.5 with even x: down      15  for example 44.5 -> 44, 62.5 -> 62, 32.5 -> 32
x.5 with odd x: up         14  for example 79.5 -> 80, 11.5 -> 12, 129.5 -> 130
x.75: up                    6  for example 70.75 -> 71, 45.75 -> 46, 45.75 -> 46
```

**Root cause.** Python's `round()` sends a tie to the even neighbour, `Math.round` sends it up. The 14 ties that go up matter: if
you only look at the mismatches, "ties go down" fits as well, and it is wrong.

```diff
--- src/engine.js
+/** Same as round() in Python: a value half-way between two whole numbers goes to the even one. */
+function roundHalfEven(value) {
+  const rounded = Math.round(value);
+  const isTie = Math.abs(value % 1) === 0.5;
+  return isTie && rounded % 2 !== 0 ? rounded - 1 : rounded;
+}
-  return Math.round(rule.score + rule.hourly * ticket.waitHours);
+  return roundHalfEven(rule.score + rule.hourly * ticket.waitHours);
```

Comparing with `0.5` is safe: all hourly rates are multiples of 0.25, which a double stores exactly. **Result.** 171 -> 186, 19
failing, only the note is left. **Lesson:** a difference of exactly one in 15 of 197 rows is a rule, not noise.

### The records that cannot match

14 mismatches remain. Eleven involve the pilots 731, 744 and 1112. The last three are "port takes a later rule", and one look at
the tickets explains them: `T-10112` and `T-11390` have the subject `[redacted]`, `T-10572` has the sender `[redacted]`. Rule 118
took `T-10112` because of a subject that nobody has any more. No engine can get that back, so `parityReport` says so in `note`.
It still compares these tickets like all others: the note explains a mismatch, it does not excuse one. The whole path, measured:

| After | `npm run parity` | Suite | Newly green | Newly red |
|---|---|---|---|---|
| nothing | 140 | 19 pass / 26 fail | | |
| + order | 144 | 18 / 27 | | logistics |
| + empty lists | 155 | 19 / 26 | integrations, onboarding and analytics | |
| + patterns | 171 | 22 / 23 | access and payroll, logistics, triage | |
| + rounding | 186 | 26 / 19 | security, refunds, success, the score test | |
| + note | 186 | 27 / 18 | the note test | |
| + `percent` | 197 | 32 / 13 | five pilot tests | |
| + `explainTicket` | 197 | 38 / 7 | six tests | |
| + `routeAll` | 197 | 45 / 0 | seven tests | |

Another order works as well: with patterns first nothing turns red (150, 157, 171, 186), but you cannot know that in advance. I tried
all 24 orders: in the 12 that repair the file order before the patterns, the logistics test turns red for a while.
At the very end, write the findings into `docs/wiki-ticket-routing.md` and run the hidden checks. The reference passes all five.

## Part 2 — Pilots and explanations (~20 min)

**In my words.** A pilot takes the tickets whose stable number (0 to 99, from rule id and ticket id) is below `percent`. It is the last
condition, and 0 percent takes nobody. An explanation lists the checked rules, each with the first condition that failed.

**The decision that matters:** routing and explaining must not have two copies of the conditions. So `ruleApplies` (true or false)
becomes `failedCondition` (a name or `null`), and both features read the same answer:

```js
/** The digest is a 128-bit number, too large for the 53 bits of a JavaScript number. */
function inPilot(ticket, rule) {
  const digest = createHash('md5').update(`${rule.id}:${ticket.id}`).digest('hex');
  return BigInt(`0x${digest}`) % 100n < rule.percent;
}

/** Name of the first condition that keeps the ticket out of the rule, or null if the rule applies. */
export function failedCondition(ticket, rule) {
  for (const [name, holds] of CONDITIONS) {
    if (isSet(rule.when[name]) && !holds(ticket, rule.when[name])) return name;
  }
  return rule.percent === undefined || inPilot(ticket, rule) ? null : 'percent';
}
```

`explainTicket` is then a loop over `rules.values()` that pushes `{ ruleId, failed }` and stops when `failed` is `null`.

* **Why not `parseInt(digest, 16) % 100`?** A double has 53 bits, so up to 75 bits of the digest are lost before the remainder is
  taken. For rule 744 and the 1,500 tickets this version knows only 25 different numbers, all of them multiples of 4. It takes
  416 tickets instead of 382, which looks plausible for 25 percent, but 570 tickets change sides. Without `BigInt` you can
  go through the digits: `rest = (rest * 16 + digit) % 100`.
* **`percent: 0` is a value.** The habit from Bug 2 (`if (rule.percent && ...)`) would switch the check off and give a paused pilot
  every ticket. Compare with `undefined`.
* **Complexity:** one ticket costs O(rules). The digest is calculated last, only for a pilot whose other conditions hold.
* **Test I would add:** raise a pilot from 25 to 40 percent and check that no ticket leaves it. A random choice would fail that.

## Part 3 — Batches (~15 min)

**Measure first.** The batch of the tests (5,000 tickets, 400 rules, 40 products) with several versions, on this machine:

| Version | Rule checks | Time |
|---|---|---|
| one ticket at a time | 1,033,959 | about 0.2 s |
| rules grouped by plan / by channel | 896,932 / 840,516 | about 0.1 s |
| rules grouped by product | **89,399** | about 0.06 s |

The obvious `tickets.map((ticket) => routeTicket(ticket, rules))` gives the right answers and fails only the limit
(`1033959 rule checks, the limit is 200000`). Which field should the index use? The one that excludes the most rules: 378 of the
400 rules name one or two of 40 products, so a ticket can skip nine rules out of ten. Four channels or four plans exclude little.

**The insight.** A rule that names other products cannot apply to this ticket, whatever its other conditions say. Leaving it out
does not change which rule is the first to apply, as long as the others stay in the order of the file:

```js
/** For every product the rules that can apply to it, in the order of the rule set. */
function groupByProduct(rules) {
  const all = [...rules.values()];
  const named = new Set(all.flatMap((rule) => rule.when.products ?? []));
  const rulesFor = (product) =>
    all.filter((rule) => !isSet(rule.when.products) || rule.when.products.includes(product));
  const groups = new Map([...named].map((product) => [product, rulesFor(product)]));
  const others = rulesFor(undefined);
  return (product) => groups.get(product) ?? others;
}

/** Decides many tickets, with the same results as routeTicket. Returns them in the order of the tickets. */
export function routeAll(tickets, rules) {
  const candidatesFor = groupByProduct(rules);
  return tickets.map((ticket) => decide(ticket, candidatesFor(ticket.product)));
}
```

* Every group is the full list with a filter, so the order and the general rules (no `products`, or an empty list) are right by
  construction. `others` serves products that no rule names. `decide` is the former loop of `routeTicket`.
* **Complexity:** building costs O(products x rules), 16,000 filter steps here. A ticket then costs O(its group), usually 36 rules.
* **Alternative:** build the groups in `createRuleSet`. Then `routeTicket` profits as well and they are built once per rules file.
  `explainTicket` still needs the full list, because it names every rule that did not apply.
* On today's file the index saves only a quarter (24,498 checks instead of 33,611), because most of the 38 rules name no product.
* **Patterns** are compiled once. Without that the test counts 5,565 compiled patterns for 30 rules and 300 tickets. It saves little
  time in Node, because V8 keeps recently used patterns itself:

```js
const compiled = new Map();

/** Same as re.match in Python: the pattern has to match at the start of the text. */
function toRegExp(pattern) {
  if (!compiled.has(pattern)) compiled.set(pattern, new RegExp(`^(?:${pattern})`, 'i'));
  return compiled.get(pattern);
}
```

## Using the AI assistant on this problem

| Step | Delegate | Do yourself |
|---|---|---|
| Orient | "Which lines of these three files decide something?" | Reading the wiki page, looking for words that leave room |
| Group | The grouping script | Choosing what to group by |
| Hypothesis | "What does this line do in Python 3?", one line at a time | Saying what would disprove it, checking it on all records |
| Fix | A diff of one to five lines that you described | Comparing the ticket ids before and after |
| Pilot | The digest call and the `BigInt` syntax | Checking one known value (`744:T-10233` is 50) |
| Batch | The filter code | Which field, why the order survives, what happens to general rules |

```text
BAD     Make the parity tests pass.
BETTER  Write a throwaway script that groups the mismatches of parityReport by the position of the two rules in
        data/rules.json: same rule, port's rule earlier, port's rule later. Count each pair of rule ids. No other changes.

BAD     Why is the order wrong?
BETTER  createRuleSet stores rules in an object with keys like "41" and "12". In which order does Object.values return them,
        and what does a Python 3 dict do? Two sentences, then the smallest change that keeps the insertion order.

BAD     Fix the regex.
BETTER  Hypothesis: the old service used re.match. Try to disprove it: find recorded tickets whose rule has a pattern that is
        not at the start of the subject, or tickets where a rule above the recorded one matches at the start.

BAD     Make routeAll fast.
BETTER  Here are the shapes of 400 rules. Compare an index on product, channel and plan by the average number of candidates
        per ticket. The first rule in file order must still win. Name every case in which an index could lose a rule.
```

**AI traps.** I applied every one of these to a copy of the solution and ran the visible suite and the hidden checks:

| Trap | Red tests (of 45) | What you see | How to catch it |
|---|---|---|---|
| A table with the recorded decisions, looked up where rules are checked | **0** | `197 matched`, all green. Hidden checks: 5 of 5 fail, 332 of 1,300 tickets get another rule | Read the diff: no ticket id belongs in the engine |
| "Clean up" `rules.json`: delete the empty lists, put `^(?:...)` around the patterns | **0** | All green. Hidden checks: `105 of 400 tickets differ` with another rules file | `git diff --stat`: nothing in `data/` may change |
| `^` in front of the pattern, no group | 6 | `7 of 197 tickets differ, for example T-10051, T-10618, T-10734` | Test a pattern with two alternatives |
| `Number(value.toFixed(0))` for rounding | 6 | `15 of 197 tickets differ`, the same tickets as before | Try 44.5 and 45.5 before you accept it |
| Sort the rules by id in `createRuleSet`, "for a stable order" | 5 | `15 of 197 tickets differ, for example T-10011, T-10036, T-10047` | Stable is not the same as right: compare with the file |
| `parseInt(digest, 16) % 100` | 3 | `rule 744 and T-1 have the number 88, so 88 percent must not take the ticket` | One known value from the README |
| `if (rule.percent && ...)` | 3 | `tickets out of 200 that 0 percent takes: got 200, expected 0` | Ask what 0 means |
| Rules of the product first, general rules after them | 3 | `303 of 1500 tickets differ` between `routeAll` and `routeTicket` | A general rule between two product rules |
| Only `rule.when.products` decides if a rule is general | 2 | `1867 of 5000 tickets differ` | The empty list again |
| The recorded decisions of the three redacted tickets, built in | 2 | `T-10112, T-10572, T-11390 cannot be reproduced any more, but the report does not list it` | 200 of 200 is the warning sign |
| Flag `y` instead of `^`, with cached patterns | 9 | `Money back should match money back` | A sticky `RegExp` remembers `lastIndex` between calls |

The first two are the dangerous ones: the visible suite cannot see them. Only the hidden checks and a review of the diff can.

**If the assistant is weak or not allowed,** little changes. The grouping script has 18 lines, the four fixes about 20. Write down
what every deciding line means in Python and in JavaScript, and try single expressions in the Node REPL:
`Object.keys({ 41: 1, 12: 1 })`, `Boolean([])`, `/b/.test('ab')`, `Math.round(44.5)`.

## What to say out loud

* "The wiki is vague in the interesting places, so I treat the 200 records as the specification and the wiki as a hint."
* "Before I read single tickets I group the 60 mismatches by where the two rules are in the file. That gives three kinds of error."
* "In these pairs the port's rule always has the smaller id. I check the iteration order before I change anything."
* "Agreement went up and one more test is red. These tickets were right by accident, so I keep the fix."
* "My hypothesis is `re.match`. One old decision with the pattern in the middle would disprove it. 88 cases, no exception."
* "Three tickets were anonymised after the recording. I report them. An engine that matches 200 of 200 would worry me."
* "A rule for other products can never apply, so leaving it out cannot change the first match, as long as I keep the order."

## Likely follow-ups from the interviewer

* **"Downgrade to the free plan" went to the outage desk. What do you do?** The pattern of rule 159 is `outage|down|error 50[0-9]`, and
  "Downgrade" begins with "down". All 11 such tickets in the export go there, so `downgrade` in rule 233 never has an effect.
  Reproduce it, report it, and change the rule in a separate step. If parity and improvements are mixed, nobody can tell them apart.
* **What does the recording not cover?** Rules 27, 523, 903, 1112 and 1153 decide no recorded ticket, and no rule has an empty list for
  `channels` or `domains`. With one day of the old service I would send it synthetic tickets: one for every rule, one for every
  condition that just fails, and ties for every hourly rate.
* **A pilot goes from 25 to 40 percent.** The tickets with the numbers 25 to 39 join, nobody leaves. With a new rule id all numbers
  change, so the pilot suddenly gets different tickets. Do not renumber a running pilot.
* **The rules file changes while the program runs.** Build a complete new rule set and replace one reference. `routeAll` builds its
  groups for every call, so they are never outdated. The pattern cache is keyed by the text: it stays correct, but it only grows.
* **How would you roll the port out?** Run both, act on the old answer, log every difference with the explanation, and group them
  like the 60 mismatches. Switch a queue when it has had no unexplained difference for some days.

## Self-check rubric

| | Area | Strong signal | Weak signal |
|---|---|---|---|
| [ ] | Problem solving | Groups before reading, names what would disprove each hypothesis | Fixes the first ticket of the list |
| [ ] | Debugging | One cause at a time, compares ticket ids after the "worse" result | Reverts the order fix because a test turned red |
| [ ] | Honesty about data | Reports three records, says which rules are not covered | Reaches 200 of 200 |
| [ ] | Code quality | One function decides if a rule applies, findings go into the wiki page | Copies of the conditions in `explainTicket` and `routeAll` |
| [ ] | Verification | Checks hypotheses on matching records too, runs the hidden checks at the end | Trusts green visible tests |
| [ ] | AI collaboration | Asks for scripts, counterexamples and comparisons with Python | "Make parity pass" |

## Reference solution map

| File in `solution/` | What changed compared with `starter/` |
|---|---|
| `src/load.js` | `createRuleSet` returns a `Map` (Bug 1) |
| `src/conditions.js` | `isSet` (Bug 2), `toRegExp` with anchor and cache (Bug 3, Part 3), `inPilot`, `failedCondition` instead of `ruleApplies` |
| `src/engine.js` | `roundHalfEven` (Bug 4), the loop moved into `decide`, `explainTicket`, `groupByProduct`, `routeAll` |
| `src/parity.js` | `note` for tickets with redacted fields |
| `docs/wiki-ticket-routing.md` | new section with the four findings |
| `src/cli.js`, `package.json`, `data/`, `test/` | identical |
