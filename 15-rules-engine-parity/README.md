# 15 · Rules Engine Parity (match the recorded decisions)

> **Modeled on:** "make it agree with the expected output" tasks. Single candidate reports: Cresta gave a feature-flag
> evaluator with 10,000 users and a file of expected decisions for 200 of them, with traps in the data; Zip starts by
> debugging a wrong result in an existing codebase. Domain, rules and data of this exercise are our own ·
> **Language:** Node 22+ (zero dependencies) · **Difficulty:** Hard · **Time box:** 60 min ·
> **Skills:** inferring a specification from data, grouping mismatches, testing hypotheses, reading vague documentation,
> hashing and big numbers, reporting bad data honestly, an index that keeps the order

## Scenario

For years a small Python service decided what happens to every support ticket: which queue gets it, which rule decided that,
and how urgent it is. The service was switched off and its source code is gone. What is left is the rules file, an export of
1,500 tickets, a wiki page, and a recording with 200 of the old decisions.

An AI assistant ported the service to Node, working from the wiki page. The unit tests of the port are green, but the support
teams complain, and the port agrees with only 140 of the 200 recorded decisions. The wiki page contains no mistakes, but it is
vague in several places. Where it is vague, the recording decides. An AI assistant is built into your editor.

## The repo you are given

```
starter/
├── package.json                 # ES modules, no dependencies; npm run parity, npm run test:part1 ...
├── docs/
│   └── wiki-ticket-routing.md   # the wiki page: fields, conditions, score, pilots
├── data/
│   ├── rules.json               # 38 rules, in the order in which the old service read them
│   ├── tickets.json             # 1,500 tickets, one per line
│   └── recorded.json            # 200 old decisions: ticket id, queue, rule id, score
├── src/
│   ├── load.js                  # reads data/, createRuleSet(list)
│   ├── conditions.js            # the conditions of a rule
│   ├── engine.js                # routeTicket, stats; stubs for explainTicket and routeAll
│   ├── parity.js                # parityReport(recorded, tickets, rules)
│   └── cli.js                   # npm run parity
└── test/
    ├── helpers.js               # builds tickets and rules, compares with the recording
    ├── part1-operators.test.js  # the unit tests that came with the port          (14 tests)
    ├── part1-parity.test.js     # recorded decisions by queue, the parity report  (11 tests)
    ├── part2-pilot.test.js      # rules with a percentage                         (6 tests)
    ├── part2-explain.test.js    # explainTicket                                   (6 tests)
    └── part3-batch.test.js      # routeAll                                        (8 tests)
```

`src/` has about 140 lines. Read all of it, and the wiki page, before you prompt anything.

## Set up and run the tests

From the `starter/` folder (nothing to install, Node 22 or newer):

```powershell
node --test "test/*.test.js"
npm run parity                 # matched and mismatched decisions with a sample; node src/cli.js --all prints all of them
```

**Where you start: 45 tests, 26 failing** (Part 1: 8 of 25, Part 2: 11 of 12, Part 3: 7 of 8), and `npm run parity` says
`200 recorded decisions: 140 matched, 60 mismatched`. `npm run test:part1` (also `:part2`, `:part3`) runs one part.

## Your task

### Part 1 — Reach parity (~25 min)

The engine has to give the recorded queue, rule and score for every recorded ticket that can still be reproduced. There are
several independent causes. The wiki page does not describe most of them exactly, but each one shows up in more than half a
dozen recorded tickets. Work with the data: group the mismatches, form a hypothesis about the old service, check it against
the recording, and only then change the code. Fixing one cause can change which tests fail and how many tickets they name.

* `createRuleSet(list)` turns the list from `rules.json` into the `rules` argument of all other functions. It refuses
  duplicate ids, unknown conditions and impossible percentages. The tests never look into the result, so its form is up to
  you.
* `routeTicket(ticket, rules)` returns `{ queue, ruleId, score }`, or `{ queue: 'triage', ruleId: null, score: 0 }` if no rule
  applies.
* Rules with `percent` are pilots, and the port ignores that field so far. That is Part 2. Until then the tests of Part 1 skip
  a ticket when your engine gives it to a pilot. `npm run parity` does not skip anything, it reaches 186 with Part 1 done.

A few records may not be reproducible: some tickets were anonymised after the recording, one of their fields now says
`"[redacted]"`. Report them, do not special-case them. `parityReport(recorded, tickets, rules)` returns
`{ total, matched, mismatches }`, and each mismatch is `{ ticketId, expected, actual }`, in the order of the recording. Add the
missing piece: a mismatch of a ticket with redacted fields also gets a `note`, a short text that names every redacted field.
Other mismatches have no `note`, and a redacted ticket that still gets the recorded decision counts as a match.

### Part 2 — Pilots and explanations (~20 min)

**Pilots.** Implement `percent` as the wiki page describes it. The condition is checked last; for a ticket outside the pilot the
rule does not apply and the next rule is checked. Example: the MD5 digest of `744:T-10233` is
`200a695db05c7f18d8cf03a7d2c6f79e`. As a number that is 42589355909511336564034211398543669150, so the ticket has the number
50 for rule 744. A pilot with 25 percent does not take it, a pilot with 51 percent does. `"percent": 0` takes no ticket.

When this works, every recorded ticket without a redacted field agrees, and the report lists only the redacted ones.

**Explanations.** The teams ask "why did this ticket not go to my queue?". Write `explainTicket(ticket, rules)`. It returns one
entry for every rule that is checked, in that order, and stops at the rule that decides. `failed` is the name of the first
condition that does not hold, in the order of the wiki table, then `percent`; it is `null` for the rule that decides.

```js
// rule 7: { products: ['mobile'] }, rule 3: { tags: ['vip'], minWaitHours: 4 }, rule 5: {}
explainTicket({ product: 'payroll', tags: ['vip'], waitHours: 1, /* ... */ }, rules);
// [ { ruleId: '7', failed: 'products' }, { ruleId: '3', failed: 'minWaitHours' }, { ruleId: '5', failed: null } ]
```

### Part 3 — Batches (~15 min)

A nightly job will route all tickets of a day in one call, and next year's file will have about 400 rules for 40 products.
Write `routeAll(tickets, rules)`. It returns the decisions of `routeTicket` as an array, in the order of the tickets.

* A pattern is compiled at most once per rule. The tests count how often `RegExp` is called for one rule set and one batch.
* `stats.rulesChecked` goes up by one for every rule whose conditions are evaluated for a ticket, in a batch as well. It is
  how the tests measure your work, so keep it honest.
* The limit for 5,000 tickets and 400 rules is 200,000 rule checks. One ticket at a time needs 1,033,959. Most of these rules
  name one or two products, and about one in twenty is not limited to a product.
* The first rule in the order of the file still decides, also between rules for a product and rules for all products.

Before you build anything, say which rules a ticket can skip without being checked, and why the result cannot change.

### When you are done

Run `node scripts/check.mjs 15` in the root folder of this repo (add `--dir <path>` if your copy was not made by `practice.mjs`).
It compares your engine with old decisions that you have not seen: the other 1,300 tickets and a second rules file. An engine
that only fits the 200 records fails there. Do not read the `checks/` folder before, it also contains the old Python source.

## Ground rules

* The AI assistant is allowed and expected. You own every line you keep: be able to explain it.
* Do not edit `data/` or the existing tests (adding your own is welcome). The rules file is what the teams work with, and the
  recording is the truth, even where a decision looks odd.
* No special cases for single tickets or single rules. Standard library only. You do not need Python.
* Write every detail that you find into the wiki page. The next person should not have to guess again.

## What the interviewer is watching

* **Problem solving:** do you group 60 mismatches before you read them one by one? Can you say what would disprove your
  hypothesis?
* **Debugging method:** one cause at a time, `npm run parity` after every change. What do you do when a correct fix makes one
  more test fail?
* **Honesty about data:** do you name the records that cannot match, instead of bending the engine until they do?
* **Verification:** do you check a rule you inferred against all records, not just against the three ids in a message?
* **Code quality:** one place that decides whether a rule applies, used by routing, explaining and batches.
* **AI collaboration:** you ask for a grouping script or a counterexample, not for "200 of 200".

## Stretch questions

1. The old service sent "Downgrade to the free plan" to the outage desk (look at rule 159). What do you do with such a finding?
2. The recording covers 200 tickets. Which rules and conditions does it not cover at all, and how would you find out what the old
   service did there, if it could be switched on for one day?
3. A pilot goes from 25 to 40 percent. Which tickets change their queue? What if the rule gets a new id?
4. The rules file changes while the program runs. What has to be rebuilt, and how do you swap it safely?
5. How would you roll out the port next to the old service, if both could still run?

<details>
<summary>Hints (spoilers)</summary>

* Hint 1: Compare positions in the file, not ids. In one group the port takes the same rule but another score, in one a rule
  further down than the recorded one, in one a rule further up. Each group points at another part of the code.
* Hint 2: The old service was written in Python 3. Take the four or five lines of the port that decide something and ask for
  each: what would the line that looks the same do in Python?
* Hint 3: An MD5 digest has 128 bits. For the batch, collect for every product the rules that can apply to it, in file order,
  and do not forget the rules that are not limited to a product.

</details>

> Stuck or done? The full approach is in [SOLUTION.md](SOLUTION.md).
