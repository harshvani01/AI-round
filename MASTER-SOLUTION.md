# Master solution: how to approach any of these questions

Every `SOLUTION.md` in this repo explains one exercise. This page explains what all of them have in common: what to do
first, what to do next, and how to get from "I have no idea" to a plan. Read it before your first exercise, and come
back when you are stuck.

* [The approach on one page](#the-approach-on-one-page)
* [The six steps in detail](#the-six-steps-in-detail)
* [One question worked through, from start to finish](#one-question-worked-through-from-start-to-finish)
* [How to find the idea](#how-to-find-the-idea)
* [When you are stuck](#when-you-are-stuck)
* [When the round looks different](#when-the-round-looks-different)
* [How to use the solutions](#how-to-use-the-solutions)
* [The 15 exercises: the question that opens each one](#the-15-exercises-the-question-that-opens-each-one) (hints)

Only the last section contains hints for the exercises. [PLAYBOOK.md](PLAYBOOK.md) goes deeper into prompts, checking AI
output, what to say, and has checklists and a practice plan.

## The approach on one page

| Step | Minutes of 60 | What you do | Go on when |
|---|---|---|---|
| **1. Understand** | 0 to 2 | Read the task and say it back in your own words. Ask about what is open. | You can say what goes in and what comes out, with one example |
| **2. Look around** | 2 to 5 | Files, names of the tests, run the tests, sort the failures into groups. | Every red test belongs to a group that has a name |
| **3. Fix the bugs** | 5 to 20 | One at a time: guess the cause, check the guess, fix it, run everything. | Only missing features are red |
| **4. Build the feature** | 20 to 45 | Plan it in words, then write the simplest version that is right. | The tests of the feature are green |
| **5. Make it fast or safe** | 45 to 55 | Measure, find the work that is done too often, change the idea. | The big test is green and you can say why |
| **6. Wrap up** | 55 to 60 | Run everything, read your own diff, say what you did not check. | |

Three rules hold in every step:

1. **You think, the assistant types.** Say the cause or the idea first. Then ask for that one thing.
2. **One change, then run all tests.** Compare the *names* of the red tests, not only how many there are.
3. **Say what you are doing.** The interviewer can only score what they hear and see.

You are usually not expected to finish every part. A clean step 4 is worth more than a rushed step 5.

## The six steps in detail

### Step 1: understand the question

* Read the task to the end before you open a file.
* Write down three lines: what goes in, what comes out, one example with real numbers.
* Mark the words that decide something: "at least", "up to", "at the same time", "every", "first". Bugs and odd cases
  live there.
* Ask what the text leaves open. The most useful question is **"how big does the data get?"**, because it decides step
  5.

### Step 2: look around

1. Find out which file holds the data, which holds the logic, and which files are tests.
2. Read the *names* of the tests. They tell you what should be true.
3. Run all tests once, before you change anything.
4. Sort the failures by message. "Not implemented" and "unknown argument" are missing features: leave them for later.
   Wrong values and crashes are bugs: start there.
5. Read the code behind the wrong values, the data first and then the logic.

If the assistant lists the functions for you, check its answer against the code.

### Step 3: fix the bugs, one at a time

The same five moves for every bug:

1. **See it.** Run the one test. What did it get, what did it expect?
2. **Guess.** One sentence: "I think ... because ...". If you cannot say it, read more code. Do not prompt yet.
3. **Check the guess** before you change anything. Print one value, or call the function by hand with the smallest input
   you can think of.
4. **Fix the cause**, at the place where the value goes wrong and not where it shows up. Most of these fixes are one to
   three lines.
5. **Run everything.** Which tests are green now? Did another test change its message? Is something new red?

A new red test does not mean that your fix is wrong. One bug often hides another one, and your fix has only uncovered
it.

**In which order?** First the bug that others depend on (the data, a function that everybody calls). Then the quick
ones. Last the ones that need thinking.

### Step 4: build the feature

1. Say the rule in your own words and list the odd cases: empty, zero, one, equal values, the same thing twice.
2. Ask where it belongs. Often one place already decides something like it.
3. Write the simplest version that is right, even if it is slow. You need it anyway: in step 5 it checks the fast one.
4. Run the tests. Then add one test of your own, for the odd case that worries you most.
5. Say what it costs: "for every minute I look at every rental".

### Step 5: make it fast or safe

1. Measure with the big input: how long does it take, or how many calls does it make?
2. Say in one sentence which work is done too often.
3. Find the idea with the questions in [How to find the idea](#how-to-find-the-idea).
4. Write it, run all tests, and compare it with the simple version on many small random inputs.
5. Say the new cost, and why the answer cannot change.

"Safe" is the same step for questions about many things at once or things that fail: what do two requests share, and who
cleans up after an error?

### Step 6: wrap up

Run everything once more and read your diff as if somebody else had written it. Then say three things: what was wrong
and what you changed, how you checked it, and what you did *not* check or would do next.

### What to give the assistant, and what to keep

The prompts are for the small question in the next section. Each of them asks for one thing that you can check in a
minute.

| Step | Give to the assistant | Keep for yourself |
|---|---|---|
| 1 and 2 | "List the functions in `rentals.py` and what each one returns. Do not suggest changes." | Reading the test names, sorting the failures |
| 3 | "This test fails with `225 != 75`. Here is `price`. Which line can cause that? Do not change anything." | The guess and the check. If the fix is one line, type it yourself |
| 4 | "Write `most_out(rentals)` with a plain loop over the 1,440 minutes of the day. Use `is_out`. Return only the function." | The rule, the odd cases, and where the code belongs |
| 5 | "Write a script that compares `most_out` with this slow version on 1,000 small random days and prints the first difference." | The idea, the new cost, and why the answer cannot change |
| 6 | "Here is my diff. Which input breaks it?" | Reading every line, and the summary |

Read what comes back before you run it. If you cannot explain a line, do not keep it.

## One question worked through, from start to finish

This small question was written for this page, the idea behind it is a classic. It has the usual three parts and is
about half the size of a real round. To follow along, put the two files into an empty folder and run
`python -m unittest`.

> A bike rental shop wants to know how busy it is. `rentals.py` works out the prices and which bikes are out.
>
> **Part 1.** Two complaints: "I had the bike for 45 minutes and paid for 45, but the first 30 are free." And: "The bike
> came back at 10:45, it is 10:45 now, and the screen still says that it is out."
>
> **Part 2.** Write `most_out(rentals)`: the highest number of bikes that were out at the same time on that day.
>
> **Part 3.** The city wants this number for all shops together, with 200,000 rentals a day.

`rentals.py`:

```python
"""Bike rentals of one day. Times are whole minutes since midnight.

A bike is out from `start` up to, but not including, `end`.
"""
from typing import NamedTuple


class Rental(NamedTuple):
    bike: str
    start: int
    end: int


def price(rental):
    """Cents to pay: the first 30 minutes are free, every minute after them costs 5 cents."""
    minutes = rental.end - rental.start
    if minutes <= 30:
        return 0
    return minutes * 5


def is_out(rental, minute):
    """True if the bike is out at this minute."""
    return rental.start <= minute <= rental.end


def most_out(rentals):
    """The highest number of bikes that are out at the same time."""
    raise NotImplementedError
```

`test_rentals.py`:

```python
import unittest

from rentals import Rental, is_out, most_out, price


class PriceTests(unittest.TestCase):
    def test_half_an_hour_is_free(self):
        self.assertEqual(price(Rental("7", 600, 630)), 0)

    def test_only_the_minutes_after_the_first_30_cost_money(self):
        self.assertEqual(price(Rental("7", 600, 645)), 75)


class OutTests(unittest.TestCase):
    def test_a_bike_is_out_from_its_first_minute(self):
        self.assertTrue(is_out(Rental("7", 600, 645), 600))

    def test_a_bike_is_back_at_its_end_minute(self):
        self.assertFalse(is_out(Rental("7", 600, 645), 645))


class MostOutTests(unittest.TestCase):
    def test_counts_the_rentals_that_overlap(self):
        day = [Rental("1", 540, 600), Rental("2", 560, 700), Rental("3", 590, 620), Rental("4", 650, 660)]
        self.assertEqual(most_out(day), 3)

    def test_a_bike_that_goes_out_again_at_once_counts_once(self):
        self.assertEqual(most_out([Rental("1", 540, 600), Rental("1", 600, 660)]), 1)

    def test_a_day_without_rentals(self):
        self.assertEqual(most_out([]), 0)
```

### Step 1: understand (2 minutes)

* **Think.** In: a list of rentals with a start and an end. Out: one number. Example: one bike from 9:00 to 10:00 and
  one from 9:30 to 11:00 give 2. The words that decide are "at the same time".
* **Ask.** "If one bike comes back at 10:00 and another one leaves at 10:00, do they count together?" The top of the
  file answers it: the end does not count.
* **Ask.** "How many rentals are in one call?" Part 3 says 200,000. Keep that in mind, but do not start there.

### Step 2: look around (3 minutes)

The run ends with `Ran 7 tests` and `FAILED (failures=2, errors=3)`. Sorted by message:

| Group | Tests | What to do |
|---|---|---|
| `NotImplementedError` | 3 | the missing `most_out`, leave it |
| `225 != 75` | 1 | the first complaint |
| `True is not false` | 1 | the second complaint |

* **Say.** "7 tests, 5 are red. Three are a function that does not exist yet. Two are wrong values, and I start with
  those."

### Step 3: fix the two bugs (5 minutes)

**Bug 1.** *See it:* 225 cents where 75 are expected. *Guess:* 225 is 45 x 5, so the free minutes are paid as well.
*Check:* the last line of `price` multiplies all minutes. *Fix:*

```diff
-    return minutes * 5
+    return (minutes - 30) * 5
```

*Run everything:* 5 red tests become 4.

**Bug 2.** *See it:* `is_out` says `True` for minute 645, the minute in which the bike comes back. *Guess:* the end
counts although the top of the file says that it does not. *Check:* the second comparison is `<=`. *Fix:*

```diff
-    return rental.start <= minute <= rental.end
+    return rental.start <= minute < rental.end
```

*Run everything:* 4 become 3, and those are the missing function.

**Why the bugs come first.** With bug 2 still in the code, the finished feature fails with `2 != 1` for the bike that
goes out again at once. You would look for the mistake in your new function, and it is not there.

### Step 4: build the feature, the simple way (8 minutes)

* **Think.** What would I do by hand? Go through the day minute by minute, count the bikes that are out, remember the
  highest number.
* **Odd cases.** No rentals at all. A bike that comes back and leaves again in the same minute.
* **Prompt, or just type it.** *"Write `most_out(rentals)` with a plain loop over the 1,440 minutes of the day. Use
  `is_out`. Return only the function."*

```python
def most_out(rentals):
    """The highest number of bikes that are out at the same time."""
    most = 0
    for minute in range(24 * 60):
        out = sum(1 for rental in rentals if is_out(rental, minute))
        most = max(most, out)
    return most
```

All 7 tests are green. **Say.** "This is right, and it looks at every rental 1,440 times. That will be too slow for
200,000, so I measure it."

### Step 5: make it fast (10 minutes)

**Measure.** On my machine:

| Rentals | Simple version | Fast version (below) |
|---|---|---|
| 1,000 | 0.2 s | 0.001 s |
| 10,000 | 1.8 s | 0.005 s |
| 200,000 | 36 s | 0.1 s |

**Which work is done too often?** "For every minute I ask about every rental, although almost nothing changes from one
minute to the next."

**Find the idea.** So the next question is: *when does the number change at all?* Only when a bike leaves (one more) or
comes back (one less). I do not need the minutes in between. I walk through these moments in order and keep a running
count.

```python
from collections import Counter


def most_out(rentals):
    """The highest number of bikes that are out at the same time."""
    change = Counter()
    for rental in rentals:
        change[rental.start] += 1
        change[rental.end] -= 1
    most = out = 0
    for minute in sorted(change):
        out += change[minute]
        most = max(most, out)
    return most
```

**Why the answer cannot change.** Between two such moments the number stays the same, so the highest number appears at
one of them. **New cost:** each rental is touched once, plus sorting the moments.

**Check it against the simple version**, which is slow and obviously right:

```python
import random

from rentals import Rental, is_out, most_out


def most_out_simple(rentals):
    return max(sum(is_out(rental, minute) for rental in rentals) for minute in range(24 * 60))


for seed in range(1000):
    rng = random.Random(seed)
    starts = [rng.randint(0, 10) for _ in range(rng.randint(0, 3))]
    day = [Rental(str(bike), start, start + rng.randint(1, 5)) for bike, start in enumerate(starts)]
    assert most_out(day) == most_out_simple(day), f"{most_out(day)} != {most_out_simple(day)} for {day}"
print("1000 random days, no difference")
```

**This check is not decoration.** Here is a version that an assistant could easily give you. It looks almost the same:

```python
    events = []
    for rental in rentals:
        events.append((rental.start, 1))
        events.append((rental.end, -1))
    events.sort(key=lambda event: event[0])
    most = out = 0
    for _, step in events:
        out += step
        most = max(most, out)
    return most
```

All 7 tests are green with it. The comparison finds the mistake at once:

```text
AssertionError: 2 != 1 for [Rental(bike='0', start=9, end=11), Rental(bike='1', start=5, end=7), Rental(bike='2', start=4, end=5)]
```

One bike leaves in minute 5 and another one comes back in minute 5. This version may count the one that leaves first,
and then both are "out". Green tests are not a proof. A second way to get the same answer is much stronger.

### Step 6: wrap up (2 minutes)

* "Two small bugs: the free minutes were charged as well, and a bike still counted as out in the minute it came back."
* "The new function walks through the moments at which a bike leaves or comes back. 200,000 rentals take about 0.1
  seconds instead of 36."
* "I compared it with the simple version on 1,000 random days. I did not check rentals that go over midnight, because
  the file says one day."

## How to find the idea

Ideas come from questions. Pick the table that fits your step and read the left column until something sounds familiar.

### For a bug: what do you see?

| What you see | Ask yourself | It is often |
|---|---|---|
| Wrong only for one exact value | Does the limit itself count or not? | `<` and `<=` mixed up, an end that should not count |
| Right from one side, wrong from the other | Is this rule true in both directions? | a link stored once, a check made once |
| The first time is right, the second one is wrong | What is left over from the first time? | a cache, a shared list, a counter that is never reset |
| The answer is right, the next request is wrong | Who writes it down? | a change that is never saved |
| Everything stops after one error | Who gives this back if it fails? | clean-up that runs only on success |
| Right here, wrong there | Where is it *still* right? Follow it step by step | a renamed field, a lost value, a copy |
| `"21"` instead of 3, or 10 before 9 | Is this number a text? | values from an address, sorting without a rule |
| One day off, but only for some people | Is this a day or a moment? | time zones |
| The same code gives another result elsewhere | What does this very line do *there*? | another language or version: empty lists, rounding, order |

### For a feature: what does the task say?

| The task says | Think of |
|---|---|
| "shortest", "fewest steps" | Search in rings (breadth-first). Then ask: *what do I have to know at a place to decide what is possible from there?* All of that is the state |
| "the best choice", "as many as possible" | Try all choices first: right, but slow. Then do not try the same thing twice, and stop when it cannot get better |
| "the top 5" | A sort key, and a rule for ties |
| "more rules will follow" | A rule is an object, and the engine only loops over rules |
| "at the same moment", "two users" | The check and the change belong into one block. Clean up even if it fails |
| "expires after", "within 48 hours" | Store the time and compare it with now. No timers |
| people type names or texts | Text stays text until the moment it goes to the page, and is made safe there, once |

### For speed: four questions

1. **What is expensive here, and how often do I do it?** Count it: calls to the database, entries you look at,
   comparisons.
2. **Do I do the same work twice?** Then remember the result, throw out duplicates, or sort once.
3. **Do I look at things that cannot matter?** Then start from the small side, or keep a list per group.
4. **Can I stop earlier?** Only with a reason why nothing better can follow. "It takes too long" is not a reason.

## When you are stuck

1. **Make the example smaller** until you can do it by hand, on paper. Then write down what your hand did. That is often
   the solution.
2. **Write the slow version.** It is nearly always possible, it turns tests green, and it shows you which work is done
   too often.
3. **Write two lists:** what I know for sure, and what I only believe. Check the first line of the second list.
4. **No new fact for 10 to 15 minutes?** Say so, park it and take the next red test. The next fix often brings the
   missing piece.
5. **Ask a precise question:** "I have two ideas. A is simple and slow, B needs an index. I would start with A. Is that
   fine?"

What does not help is writing "it still fails" to the assistant again and again. If two prompts did not work, you do not
know the cause yet: go back to move 3 of step 3 and check your guess.

## When the round looks different

The six steps stay the same. This is what changes:

| You get | What changes | Practise with |
|---|---|---|
| Pull requests to review | At first you do not write code. For each one: what does it promise, which tests did it change, what does the code *around* it do? Then try one small story per rule with two users or two calls. Report what you have seen happen, and approve what is fine | [11](11-review-ai-pull-requests/README.md) |
| A bug hunt without AI | Sort the failures by kind. Use the debugger, and stop at the *first* moment at which something is wrong | [13](13-template-engine-bug-squash/README.md) |
| A web app with a page and a server | Follow one value from the input field to the database and back. Fix it at the first place where it is wrong | [14](14-tool-library-fullstack/README.md) |
| An agent that calls tools | Write down what every request must look like. Then four jobs in this order: may this call run, run it, report the result, know when to stop | [12](12-agent-tool-loop/README.md) |
| A file with expected results | Sort the differences into groups before you read single cases. One guess per group, checked against *all* cases | [15](15-rules-engine-parity/README.md) |
| An online test with a list of tickets | Quick ones first, every green test counts. Move on after about eight minutes without progress | [03](03-car-rental-api/README.md) |

## How to use the solutions

1. **Do the exercise first**, with a timer and without looking. Start with 01. The [README](README.md#the-exercises) has
   the order after that.
2. **Stuck?** Open the `SOLUTION.md`. Its first section is "The approach, step by step". Read it only as far as the step
   you are at, then close it and go on.
3. **Finished?** Read the rest and compare it with your code. Fill in the self-check table at the end.
4. **A week later** do it again with the assistant switched off. If you can explain every step now, you have got it.

## The 15 exercises: the question that opens each one

**These are hints.** Each question is the one that leads to the main idea of its exercise. If you do not want any help,
stop here.

| # | What it is | The question that opens it | Solution |
|---|---|---|---|
| 01 | Suggest new friends | Who can have a friend in common with me at all? | [approach](01-friend-recommendation/SOLUTION.md#the-approach-step-by-step) |
| 02 | The shortest way through a maze with keys and doors | What do I have to know to decide what is possible from here? | [approach](02-maze-keys-and-gates/SOLUTION.md#the-approach-step-by-step) |
| 03 | A small API with six tickets | When do two bookings *not* touch each other? | [approach](03-car-rental-api/SOLUTION.md#the-approach-step-by-step) |
| 04 | Send slowly, and try again when it fails | What happens to half a token? | [approach](04-rate-limiter-retry-client/SOLUTION.md#the-approach-step-by-step) |
| 05 | A cache that forgets old entries | Which entry has to go next, and can I find it without searching? | [approach](05-lru-cache-progressive/SOLUTION.md#the-approach-step-by-step) |
| 06 | Reports from log files | What is done again and again for the same data? | [approach](06-log-analytics-code-comprehension/SOLUTION.md#the-approach-step-by-step) |
| 07 | Jobs that must keep their order | Who gives this back if the job fails? | [approach](07-keyed-executor-concurrency/SOLUTION.md#the-approach-step-by-step) |
| 08 | Rules for expenses, and more rules every week | What will they ask me to add next? | [approach](08-expense-rule-engine/SOLUTION.md#the-approach-step-by-step) |
| 09 | Words that share no letters | Have I been here before, and can it still get better? | [approach](09-letter-board/SOLUTION.md#the-approach-step-by-step) |
| 10 | As many complete boxes as possible | Which item is the hardest to place? | [approach](10-meal-kit-line-bot/SOLUTION.md#the-approach-step-by-step) |
| 11 | Review four pull requests | Which rule could this break, and what is the smallest story that shows it? | [approach](11-review-ai-pull-requests/SOLUTION.md#the-approach-step-by-step) |
| 12 | A model that calls tools | What has to happen in order, and what does not? | [approach](12-agent-tool-loop/SOLUTION.md#the-approach-step-by-step) |
| 13 | Bugs in a library, without AI | When is this rule broken for the first time? | [approach](13-template-engine-bug-squash/SOLUTION.md#the-approach-step-by-step) |
| 14 | A web app with five tickets and a feature | Where is the value still right? | [approach](14-tool-library-fullstack/SOLUTION.md#the-approach-step-by-step) |
| 15 | Make a port agree with the old system | What would this very line do in Python? | [approach](15-rules-engine-parity/SOLUTION.md#the-approach-step-by-step) |
