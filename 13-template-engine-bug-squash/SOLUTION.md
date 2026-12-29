# Solution & approach — Template Engine Bug Squash

> **Spoilers.** Try [README.md](README.md) first. Reference code: [`solution/`](solution/).

## The approach, step by step

The path for 60 minutes, with the question that leads to each idea. "Red tests" is how many still fail after each fix,
so you can compare. If you are stuck, read only as far as the step you are at. The general method is in
[MASTER-SOLUTION.md](../MASTER-SOLUTION.md).

1. **Sort, do not read (minutes 0 to 5).** Run the 55 tests and print only the last line of each failure. 18 are red,
   and they are of four kinds: a wrong position, a known name that is unknown, a wrong number, a second time that
   differs. So expect about four bugs.
2. **Line numbers first (5 to 15).** Error messages are your measuring tool, and right now it measures wrong. *Ask
   yourself: when is this rule broken for the first time?* Write the rule as an expression, turn it around, and use it
   as the condition of a breakpoint. Red tests: 18, 14.
3. **The names that disappear (15 to 27).** Shrink the problem to a template of one line. Stop *at* the line that raises
   the error. Afterwards it is too late, because the clean-up has already run. Red: 9.
4. **The wrong numbers (27 to 35).** *Ask yourself: was it read wrongly, or calculated wrongly?* Look at the tree before
   anything is calculated. It is already wrong, so it was read wrongly. Red: 4.
5. **The second render (35 to 50).** *Ask yourself: what is left over from the first one?* The parsed template, and
   everything that is stored on it. Run all tests after your first idea: the obvious one breaks a test that was green.
   Red: 0.
6. **Park it when nothing moves.** No new *fact* for 15 minutes? Write down what you know and take the next group.
7. **Wrap up (50 to 60).** Three sentences for each bug: the cause, how you know, and why the change is small.

## TL;DR

* **Bug 1, `lexer.py`:** `_skip_to` moves the position but does not count the line breaks it passes. Every error below a
  comment, or below blank lines removed by a dash, is reported too high up. Fix: one line.
* **Bug 2, `runtime.py`:** `Scope.local` deletes the names a loop has bound instead of bringing back what they hid. Outer
  variables and the outer `loop` vanish. Fix: two lines.
* **Bug 3, `expressions.py`:** `_chain` parses the right operand with the same precedence, so `10 - 3 - 2` becomes
  `10 - (3 - 2)`. Fix: `+ 1`.
* **Bug 4, `nodes.py`:** the counter of `{% cycle %}` lives on the parsed node, which all renders share. The first render is
  right, the second goes on where the first one stopped. Fix: keep the counter in the `RenderContext`, share it with includes.
* **Masking:** the invoice test meets all four bugs. It stays red until the last fix, with a new message after each one.
* **Method:** group the failures by kind, repair the measuring instrument (line numbers) first, then one hypothesis and one
  breakpoint per group. Failing tests: 18 → 14 → 9 → 4 → 0. The whole diff is 11 lines added and 5 removed.

## How the code fits together

```mermaid
flowchart LR
    Env[Environment, cache] --> Template
    Template -->|parse once| Parser[parser.py]
    Parser --> Lexer[lexer.py]
    Parser --> Expr[expressions.py]
    Parser --> Nodes[node tree, nodes.py]
    Template -->|every render| Context[RenderContext and Scope, runtime.py]
    Context --> Nodes
```

There are two lifetimes. **Per template:** source → tokens → tree, built once and cached. **Per render:** one `RenderContext`
with one `Scope`. Whatever changes while a template is rendered belongs to the second group. Bug 4 breaks that rule.

## Step 0 — Orient before you touch anything

### Reading order for a library you do not know

1. **The public surface.** `__init__.py` has an example of three lines. Run it.
2. **The entry point.** `environment.py`: `get_template` → `Template.__init__` → `TemplateParser(...).parse()`, and `render` →
   `render_all(nodes, context, out)`. Now you know the two halves of the program.
3. **One tiny template, end to end.** The dataclasses print themselves, so you can look at every intermediate form:

```python
from inkwell.lexer import Lexer
from inkwell.parser import TemplateParser

source = "Hi {{ name|upper }}!"
print(*Lexer(source, "x").tokenize(), *TemplateParser(source, "x").parse(), sep="\n")

# Token(kind='text', value='Hi ', line=1)
# Token(kind='output', value='name|upper', line=1)
# Token(kind='text', value='!', line=1)
# Text(line=1, text='Hi ')
# Output(line=1, expression=Filtered(operand=Name(name='name'), name='upper', arguments=()))
# Text(line=1, text='!')
```

4. **Only then the failing area,** and only the functions that the hypothesis is about. `filters.py`, `errors.py` and most of
   `parser.py` can stay closed: about a third of the 870 lines is enough for all four bugs.

### The first run

All outputs are from Python 3.12, started in `starter/` as `python`; paths are shortened and some lines left out. Python 3.9
gives the same counts and messages, and the debugger sessions print the same values.

```text
.FE.....FFFF.F..FF..FF..FF...................EEE...EF..
Ran 55 tests in 0.021s
FAILED (failures=13, errors=5)
```

## Part 1 — Triage (5 min)

Do not read 18 tracebacks. Print the last line of each one (with `grep -E` instead of `Select-String` on Linux and macOS):

```powershell
python -m unittest discover -s tests 2>&1 | Select-String '^(AssertionError|inkwell\.errors)'
```

Sorted by *kind of failure*, with the closest green tests next to them:

| Kind | Red tests | Typical message | Green neighbours |
|---|---|---|---|
| a position | 4 in `test_errors.py` | `was reported at page.html:3, but it is at page.html:6` | below a raw block, below a tag that spans two lines |
| a known name is unknown | 4 in `test_tags.py`, the invoice | `page.html:1: 'loop' is not defined` | a loop variable that hides nothing |
| a number | 4 in `test_expressions.py`, the stock list | `{{ 10 - 3 - 2 }} gave '9', expected '5'` | everything with only `+` and `*` |
| the second time differs | 3 in `test_environment.py` | `the second render gave '1=even 2=odd 3=even '` | the first render of the same template |

One test is left over: `gave '...owner: nobody', expected '...owner: Ada'`. Its template has a loop, then a variable with the
name of the loop variable, then `default('nobody')`. A name that should be known is missing and `default` covers it up, so it
goes to the second group. **Four kinds, so expect about four bugs:** the number of groups is the best free estimate you get.

**The order, and why.** *Positions first:* error messages are the instrument for everything else, and one of them
(`invoice.html:9`) belongs to another group. *Then the crashes:* an exception hides whatever comes after it in the same
test. *Then the numbers. The second render last:* you can only judge it when the first one is right.

## Part 2 — Fix the bugs (45 min)

**Time budget.** Minutes 0–5 triage, 5–15 bug 1, 15–27 bug 2, 27–35 bug 3, 35–50 bug 4 with a second attempt, 50–60 wrap-up.
**Park a bug after 15 minutes** without a new *fact* (not: without a fix). Write down the hypothesis, what is ruled out and the
next step, and take another group. Often the next fix hands you the missing piece, as bug 1 does for bug 2 here.

### Bug 1 — the line counter skips what the lexer throws away

**Symptom.** Before opening any code, compare the four tests with their templates:

| Template of the test | Reported | Real | Line breaks in the comment or in the removed space |
|---|---|---|---|
| comment over four lines | 3 | 6 | 3 |
| blank lines removed by `-%}` | 2 | 5 | 3 |
| comment over two lines, block never closed | 3 | 4 | 1 |
| included template, comment over three lines | 3 | 5 | 2 |

The last column is the difference, every time. Raw blocks and long tags are counted correctly. **Hypothesis:** the lexer counts
the line breaks of what it turns into tokens and forgets those of what it drops.

**Confirm.** The docstring of `Lexer` states a rule: `line` is the line of `pos`. Write it as an expression, negate it and use it
as the condition of a breakpoint at the top of the loop. The debugger then stops at the first moment when the rule is broken:

```text
PS> python -m pdb -m unittest discover -s tests -k below_a_comment
(Pdb) b inkwell/lexer.py:49, self.line != 1 + self.source.count("\n", 0, self.pos)
(Pdb) c
> inkwell/lexer.py(49)tokenize()
-> opener = _OPENER.search(self.source, self.pos)
(Pdb) p self.line, self.source[:self.pos]
(1, '{#\n  Status page.\n  Owner: web team\n#}')
(Pdb) !self.line = 1 + self.source.count("\n", 0, self.pos)
(Pdb) c
.
OK
```

The only thing read so far is the comment, and `line` is still 1. After repairing that one value by hand the test passes, so
nothing else is wrong on this path. The same breakpoint with `-k below_blank_lines` stops at
`(1, "{% set title = 'Status' -%}\n\n\n")`, right after the removed blank lines. Both stops follow a call of `_skip_to`.

**Root cause and fix** (`inkwell/lexer.py`). Two methods move `pos`: `_take` counts line breaks, `_skip_to` does not. That is
harmless for braces, which contain none, but `_skip_to` also passes whole comments and trimmed space.

```diff
     def _skip_to(self, end: int) -> None:
         """Move to ``end``; what lies between is not part of any token."""
+        self.line += self.source.count("\n", self.pos, end)
         self.pos = end
```

**Result.** 18 → 14 (`failures=9, errors=5`). And one message changed: the invoice test now says
`invoice.html:13: 'loop' is not defined` instead of `invoice.html:9`.
**Lesson: repair the instrument first.** Line 9 of the invoice is `{% for item in items %}`, the tag that *creates* `loop`. Had
you believed the message, you would now be asking why `For.render` does not set it (it does). Line 13 uses `loop.index`, and
line 11 has an inner loop over the options. That is almost the diagnosis of bug 2.

### Bug 2 — names that a loop hides do not come back

**Symptom.** `'x'`, `'name'` and `'loop' is not defined`, always *after* a loop that used the same name, plus "nobody".
**Hypothesis:** the end of a loop removes a name that existed before the loop.

**Confirm.** Make it small first, in a `repro.py` next to `inkwell/` (delete it at the end). `-c continue` runs the script and
opens the debugger where it crashes:

```python
from inkwell import Environment
source = "{% for row in rows %}{% for x in row %}{{ x }}{% endfor %}={{ loop.index }} {% endfor %}"
print(Environment().from_string(source, "page.html").render(rows=["abc", "de"]))
```

```text
PS> python -m pdb -c continue repro.py
inkwell.errors.UndefinedError: page.html:1: 'loop' is not defined
Uncaught exception. Entering post mortem debugging
> inkwell/runtime.py(29)lookup()
-> raise UndefinedError(f"'{name}' is not defined")
(Pdb) p name, self._variables
('loop', {'rows': ['abc', 'de']})
```

**Careful, this picture was taken too late.** We are inside the outer loop, so `row` should be there as well. A post-mortem
starts after the exception has left every `with` and `finally` block, and those have already cleaned up. So run it again with a
breakpoint on the `raise` (line 29), and with one in `Scope.local`, the only place that removes names, for the moment when a
loop starts inside another one (line 41):

```text
PS> python -m pdb repro.py
(Pdb) b inkwell/runtime.py:41, 'loop' in self._variables
(Pdb) b inkwell/runtime.py:29
(Pdb) c
> inkwell/runtime.py(41)local()
-> self._variables.update(bindings)
(Pdb) p self._variables['loop'], bindings['loop']
(LoopState(index=1, length=2), LoopState(index=1, length=3))
(Pdb) c
> inkwell/runtime.py(29)lookup()
-> raise UndefinedError(f"'{name}' is not defined")
(Pdb) p name, self._variables
('loop', {'rows': ['abc', 'de'], 'row': 'abc'})
```

First stop: the state of the outer loop (2 rows) is about to be overwritten by that of the inner one (3 letters), and nobody
keeps it. Second stop: `row` is still there, `loop` is gone.

**Root cause and fix** (`inkwell/runtime.py`). Binding a name for a while means *save, set, restore*. The code does *set, delete*.

```diff
         """Bind names for one ``with`` block; after it they mean what they meant before."""
+        hidden = {name: self._variables[name] for name in bindings if name in self._variables}
         self._variables.update(bindings)
         try:
             yield
         finally:
             for name in bindings:
                 self._variables.pop(name, None)
+            self._variables.update(hidden)
```

**Result.** 14 → 9 (`failures=9`, no errors left). The invoice test did not turn green, it moved from ERROR to FAIL:
`the invoice for Ada gave 'Amount due: 108.50', expected 'Amount due: 98.50'`. The crash was hiding a wrong amount.
**Lesson.** A filter like `default` turns a missing variable into plausible text. "nobody" was this bug without its message.

### Bug 3 — operators of the same strength group from the right

**Symptom.** Five tests and the invoice. All of them have `-`, `/` or `%` next to an operator of the same level. Check one by
hand: 9 is `10 - (3 - 2)`, 40.0 is `100 / (5 / 2)`, and 108.50 is `118.50 - (15.00 - 5.00)`. **Hypothesis:** `a - b - c` is read
as `a - (b - c)`. Does the parser build it that way, or is a correct tree evaluated in the wrong order?

**Confirm.** Every node knows its template line, so you can put a breakpoint on **a line of the template**. The amount is on
line 17 of `invoice.html`:

```text
PS> python -m pdb -m unittest discover -s tests -k two_invoices
(Pdb) b inkwell/nodes.py:27, node.line == 17
(Pdb) c
(Pdb) p node.expression.operand
Binary(symbol='-', left=Name(name='subtotal'), right=Binary(symbol='-', left=Name(name='discount'), right=Name(name='deposit')))
```

Nothing has been computed yet and the tree is already wrong, so it is the parser. Stop where it builds a `Binary`:

```text
PS> python -m pdb -m unittest discover -s tests -k two_subtractions
(Pdb) b inkwell/expressions.py:168
(Pdb) c
-> left = Binary(symbol, left, right)
(Pdb) p left, symbol, right, lowest
(Literal(value=3), '-', Literal(value=2), 5)
(Pdb) c
(Pdb) p left, symbol, right, lowest
(Literal(value=10), '-', Binary(symbol='-', left=Literal(value=3), right=Literal(value=2)), 1)
```

**Root cause and fix** (`inkwell/expressions.py`). `3 - 2` is built first, by an inner call with `lowest=5`: the right operand of
the first `-` is parsed by `self._chain(5)`, where `5 >= 5` is true for the next `-`, so the inner call takes the second minus as
well. The right operand may only contain operators that bind *tighter*:

```diff
             symbol = self._advance()
-            right = self._chain(PRECEDENCE[symbol])
+            right = self._chain(PRECEDENCE[symbol] + 1)
             left = Binary(symbol, left, right)
```

**Result.** 9 → 4. The stock list is right as well: it looked like a bug in `if` or `>`, but `5 - 3 - 2 > 0` was read as
`5 - (3 - 2) > 0`. The invoice test goes on to its last message, `the invoice for Ben gave 'even odd even'`.
**Lesson.** `+` and `*` cannot show this mistake, because grouping does not matter for them. Test chains with `-` and `/`.

### Bug 4 — the second render starts where the first one stopped

**Symptom.** The first render is right and the second is not, or a page is wrong on its *first* render because another page has
used the same row template before. **Hypothesis:** something remembers. What survives a call of `render()`? The template cache
and the node tree. `RenderContext` and `Scope` are new every time.

**Confirm.** A breakpoint with `commands` works like a print statement that you do not have to remove. Compare the counter of
the node with the round of the loop:

```text
PS> python -m pdb -m unittest discover -s tests -k same_text_twice
(Pdb) b inkwell/nodes.py:111
(Pdb) commands
(com) silent
(com) p self.turn, context.scope.lookup('loop').index
(com) c
(Pdb) c
(0, 1)
(1, 2)
(2, 3)
(3, 1)
(4, 2)
(5, 3)
```

In the fourth line the loop starts again at 1 and the counter goes on with 3: that is the second render. **Root cause:** `turn`
is a field of the node, the node belongs to the template, and one template serves every render.

**First attempt.** Move the counter into the `RenderContext`, which is new for every render: 4 → 3. But one of these three was
green before: `test_a_cycle_in_an_included_template_goes_on_with_every_include` now fails with
`page.txt gave '1=odd 2=odd 3=odd ', expected '1=odd 2=even 3=odd '`. An include gets a context of its own from `nested()`, with
its own empty counters. The variables must be a copy there, but the counters belong to the whole render. **Fix**
(`inkwell/nodes.py`, then `inkwell/runtime.py`):

```diff
     values: List[Expression]
-    turn: int = 0
 
     def render(self, context: RenderContext, out: List[str]) -> None:
-        value = self.values[self.turn % len(self.values)]
-        self.turn += 1
+        turn = context.turns.get(self, 0)
+        context.turns[self] = turn + 1
+        value = self.values[turn % len(self.values)]
         out.append(context.to_text(value.evaluate(context)))
@@ runtime.py
         self.depth = depth
+        self.turns: Dict[object, int] = {}  # how often this render has reached each cycle tag
@@ runtime.py
-        return RenderContext(self.environment, template, self.scope.copy(), self.depth + 1)
+        child = RenderContext(self.environment, template, self.scope.copy(), self.depth + 1)
+        child.turns = self.turns
+        return child
```

**Result.** `Ran 55 tests`, `OK`, also on Python 3.9. **Lesson.** Run the whole suite after every change: the count went down, and
still the first attempt had broken something.

## Part 3 — Wrap-up: three sentences per bug, and a small diff

| Bug | Cause | Evidence | Why the change is minimal |
|---|---|---|---|
| 1 | `_skip_to` moves `pos` without counting line breaks | a breakpoint on the broken rule stops right after a comment, with `line` still 1 | one line, in the only method that did not follow the rule |
| 2 | a loop deletes the names it has bound | the outer `LoopState` is overwritten and nobody has a copy | save and restore in the one place that binds names for a while |
| 3 | the right operand accepts operators of the same level | `3 - 2` is built first, by a call with `lowest=5` | `+ 1`; grammar and table stay as they are |
| 4 | the counter lives on a shared node | counter 3 in round 1 of the second render | the state moves to the object that already exists once per render |

### What an over-large fix looks like, measured

Each alternative replaced the reference fix in a copy of the solution. Its lines are counted against the code with that one bug.

| Bug | Reference | A larger fix | Its lines | Red tests | What it costs |
|---|---|---|---|---|---|
| 1 | +1 | drop `line`, look positions up in a table of line starts | +8 −5 | 0 | every token needs a second look in review; worth it only if you need columns too |
| 2 | +2 | a stack of frames (`ChainMap`), `set` writes to the lowest one | +5 −5 | 0 | changes the language, see below |
| 3 | +1 −1 | one method per precedence level | +23 −13 | 0 | a rewrite of code that had one wrong argument |
| 4 | +7 −4 | reset all counters in the tree at the start of `render()` | +10 −1 | 2 | included templates and overlapping renders are still wrong |

The stack of frames is the dangerous one: all 55 tests stay green, but `set` on the loop variable no longer changes it.
**A test I would add** passes on the starter and on the solution, and fails with the frames (`gave '1 2 3 ', expected '2 4 6 '`):

```python
def test_set_can_change_the_loop_variable_for_the_rest_of_the_round(self):
    self.assertRenders("{% for x in xs %}{% set x = x * 2 %}{{ x }} {% endfor %}", "2 4 6 ", xs=[1, 2, 3])
```

## No AI here: working with the debugger

* **A failing test:** `python -m pdb -m unittest discover -s tests -k part_of_the_name`, then `b file:line` and `c`. `unittest`
  catches exceptions itself, so there is no post-mortem here. Leaving takes two `q`: the first one aborts the test (it is
  reported as `bdb.BdbQuit`), the second one leaves pdb.
* **A crash:** put the case into a short script and run `python -m pdb -c continue repro.py`.
* **A place you will visit often:** write `breakpoint()` into the code, and search for it before you say that you are done.

| Question | Command |
|---|---|
| Where does this exception come from? | post-mortem, then `w` (stack), `u` and `d` (move), `ll` (source) |
| What did the variables look like at the `raise`? | `b` on the line of the `raise`; a post-mortem is too late for that |
| When is a rule broken for the first time? | `b inkwell/lexer.py:49, <the rule, negated>` |
| What happens on line 17 of the template? | `b inkwell/nodes.py:27, node.line == 17` |
| Which arguments did this call get? Who called it? | `a`, then `w` and `u` |
| What does this function return? | `r`, then `retval` |
| How does a value develop while I step? | `display self.index`, then `n` |
| I want to see values, not to stop | `commands`, `silent`, `p ...`, `c` |
| Only the 40th round is interesting | `ignore 1 39` |
| How do I get to the end of this loop? | `unt 169` (runs until line 169 or later) |
| Would this change help? | `!self.line = 4`, then `c`: try the fix before you write it |

Say what you expect *before* you press Enter: "I expect the counter to be 0 here." When the value is 3 you have learned something.

### If you do this one with AI anyway

Then it is a review exercise. Most of the plausible patches below turn some red tests green. Ask for explanations ("which methods
move `pos`, and which of them count lines? do not edit"), keep hypothesis and evidence for yourself, and run the whole suite on
every patch. Each row replaced the reference fix in a copy of the solution:

| Trap | Red tests, one real message | How to catch it |
|---|---|---|
| Count lines in the comment branch only | 1: `was reported at page.html:2, but it is at page.html:5` | two symptoms, one cause: ask what both paths have in common |
| Left to right only for `-` and `/` | 1: `{{ 7 * 5 % 4 }} gave '7', expected '3'` | the rule is about levels, not about two symbols. A fix for arithmetic only stays green, but prints `True` for `3 > 2 > 1` |
| Unknown names are empty (`.get(name)`) | 11: `TemplateError not raised` | it removes the message, not the cause |
| Each loop gets its own frame | 1: `gave '0', expected '6'` (a total that is set in a loop) | read the docstring of `Scope` before you replace it |
| `None` taken for "no outer variable": always restored from `.get(name)`, or deleted when the saved value is `None` | 1 each: `UndefinedError not raised : 'x' is still known after the loop`, and `page.html:1: 'x' is not defined` | "was the name there?" is a question for `in`, not for the value |
| Switch the template cache off | 5: `the list of loaded files gave 'page.txt page.txt page.txt row.txt ...` | the cache only makes the shared state visible |
| Reset the counters in `render()` | 2: `wishlist.txt gave '1=even 2=odd ', expected '1=odd 2=even '` | what if two renders overlap, or share an included template? |
| Compute the turn from `loop.index` | 2: `mark.txt:1: 'loop' is not defined` | the promise is "each time the tag is reached", not "each round" |
| One count per list of values, `turns[tuple(self.values)]` | 1: `gave 'ab ab ab ', expected 'aa bb aa '` | two identical tags are still two tags |
| **Green suite:** two patches in the lexer, one for comments and one for the dash | 0, but below an `{% endraw %}` tag over two lines an error on line 5 is reported on line 4 | two symptoms with one cause need one fix |
| **Green suite:** recount all line breaks from the start for every token | 0, but 20,000 lines take about 9 s instead of about 0.2 s | what does one token cost? O(n) each, so O(n²) in total |

## What to say out loud

1. "18 of 55 are red. Before I open the library I want the last line of every failure, sorted by kind."
2. "I see four kinds: positions, unknown names, wrong numbers, and a second render that differs. I expect about four causes."
3. "I start with the line numbers. They are my instrument, and one message of another group depends on them."
4. "The docstring says `line` belongs to `pos`. I'll make that the condition of a breakpoint and let the debugger find the spot."
5. "This post-mortem shows no `row` either. It was taken after the `finally` blocks, so I'll stop on the `raise` instead."
6. "The tree is wrong before anything is computed. So it is the parser and not the evaluation."
7. "The count went from 4 to 3, but one of the three was green before. My fix is not finished."
8. "I could rewrite `Scope` with frames. It would change what `set` does in a loop, so I propose the two-line fix."

## Likely follow-ups from the interviewer

* **Which commit broke it?** `git bisect start <bad> <good>`, then
  `git bisect run python -m unittest discover -s tests -k same_text_twice`: about 8 runs for 200 commits. Keep a copy of the
  test outside the repository. In a commit without it, no test matches, and `unittest` exits with 5 on Python 3.12 (bisect
  reads that as bad) but with 0 on 3.9 (good).
* **Eight threads, one `Environment`?** With 8 threads and 4,000 renders of a template with `cycle`, roughly 2,700 to 3,700
  results were wrong on the starter in my runs, and none on the solution, because everything that changes now lives in the
  context of one call. The cache can parse a template twice when two threads miss it together: wasted work, not a wrong result.
* **How do you test against unknown mistakes?** Compare the library with something that is known to be right. For expressions
  that is Python: of 5,000 random ones, 1,781 differ on the starter (the shortest is `9 / 2 * 5`) and none on the solution.
  Leave out chained comparisons: `3 > 2 > 1` is false here and true in Python.
* **Columns in error messages?** Remember the offset at which the current line starts, or look it up in a table of line starts.
  `Token`, `Node` and `TemplateError.locate` carry one more number. For a column *inside* an expression, `_scan` has to keep
  the offset of every part. Now the larger fix of bug 1 is worth its price.
* **A cache that never forgets?** It hurts when template names are generated (memory) or when files change while the process
  runs (old text). Drop the least recently used templates beyond a limit, and compare file times in development.
* **Templates written by customers?** Names with a leading underscore are refused and there is no syntax for calls, so
  `{{ name.__class__ }}` fails. Open doors are `safe`, which lets a customer put scripts on the page (override it with
  `filters={"safe": str}`), and resources: a huge product or nested loops eat memory and time. Render in a process with limits.
* **How do you know that you are done?** The suite is green on two Python versions, each fix has a cause I can show, no
  `breakpoint()` and no `repro.py` is left, and I can explain every line of the diff.

## Self-check rubric

| Area | You did well if… | Done |
|---|---|---|
| Triage and navigation | you grouped the failures by kind first, "nobody" was in the right group, and most of the parser and the filters stayed closed | [ ] |
| Evidence | for each bug you can show the wrong value at the moment it goes wrong | [ ] |
| Verification | you ran the whole suite after every fix and noticed changed messages and newly red tests | [ ] |
| Restraint | your diff has fewer than about 25 changed lines, and you can say what you did not change | [ ] |
| Time | you started the wrap-up with 10 minutes left, even with a red test on the screen | [ ] |

## Reference solution map

| File in `solution/` | Change compared with `starter/` |
|---|---|
| `inkwell/lexer.py` | `_skip_to` counts the line breaks it passes (bug 1) |
| `inkwell/runtime.py` | `Scope.local` brings hidden names back (bug 2); `RenderContext.turns`, shared by `nested()` (bug 4) |
| `inkwell/expressions.py` | `_chain` parses the right operand one level higher (bug 3) |
| `inkwell/nodes.py` | `Cycle` counts in the context and not on itself (bug 4) |
| all other modules, `tests/` | identical to the starter |
