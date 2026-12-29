# Solution & approach — Letter Board

> **Spoilers.** Try [README.md](README.md) first. Reference code: [`solution/`](solution/).

## The approach, step by step

The path for 60 minutes, with the question that leads to each idea. "Red tests" is how many still fail after each fix,
so you can compare. If you are stuck, read only as far as the step you are at. The general method is in
[MASTER-SOLUTION.md](../MASTER-SOLUTION.md).

1. **Look around and fix three small bugs (minutes 0 to 10).** Read `tiles.py` first, the other files import it. Run the
   54 tests: 31 are red, and 20 of them only miss `best_board()`. *Ask yourself about every wrong number: which question
   would this be the right answer to?* 3 for `ac` is not the number of letters, it is the place of `c` in the alphabet.
   Red tests: 31, 27, 23, 20.
2. **Write the simple search (10 to 25).** First show that "longest word first" is wrong, four words are enough for
   that. So try everything: take a word or skip it, and remember the best board. Say that this gets slow for long lists.
   Red: 10.
3. **Rows (25 to 30).** One more line in the search. Careful: 0 rows is a real limit. Red: 5.
4. **Measure before you improve (30 to 35).** Print the best board every time it gets better. On most of the big lists
   it is there almost at once, and the rest of the time goes into *proving* that nothing is better. So a faster loop
   does not help. The proof has to get shorter.
5. **Three questions, one for each kind of list (35 to 55).** *Which words are the same for me?* Those with the same
   letters, so keep one of them (red: 4). *Have I been here before?* What can still go up depends only on the letters
   that are free. So decide letter by letter, and remember the answer for each set of free letters (red: 2). *Can this
   still get better?* Work out the highest number that is possible from here. Once you have reached it, stop (red: 0).
6. **Wrap up (55 to 60).** Run the hidden checks (`node scripts/check.mjs 9` in the root folder of this repo). Say for
   which lists your search would still be slow.

## TL;DR

* **Bug 1 (`can_spell`):** it compares each letter only with the next one, so `cocoa` and `toast` pass. Fix: compare the
  number of different letters with the length. One line in `tiles.py`, but it turns tests red in four files.
* **Bug 2 (`tile_count`):** `mask.bit_length()` is the position of the last letter, not the number of letters. It is right for
  `ab` and wrong for `ac`. Fix: count the set bits.
* **Bug 3 (`parse_words`):** repeats are removed before spaces and capitals are, so `jug` and `Jug` both survive. Fix:
  normalise first, compare second.
* **Part 2:** backtracking. Take or skip every word and remember the best board. 16 lines, always correct, exponential.
* **Part 3:** on the big lists a good board is *found* almost at once. The time goes into *proving* that nothing is better.
  Three ideas shorten the proof, and each list needs a different one. Flood: words with the same letters are one word.
  Stingy: branch on the lowest free letter and remember the answer for every set of free letters. Dense: stop at a
  ceiling, an upper bound that can really be reached. Result: about 0.02 to 0.3 s per list, where the limit is 10 s.

## How the code fits together

```mermaid
flowchart LR
    File[words/cafe.txt] --> Wordlist[wordlist.py parse_words]
    Wordlist --> Solver[solver.py best_board]
    Solver --> Board[board.py Board]
    Tiles[tiles.py letter sets] --> Wordlist
    Tiles --> Solver
    Tiles --> Board
```

`tiles.py` is the foundation. It turns a word into a set of letters, stored as an integer with one bit per letter, and answers
two questions for the other modules: "can this word be spelled?" and "how many tiles is that?".

## Step 0 — Orient before you touch anything (first 5 minutes)

1. **Read the test names.** `test_a_word_whose_letter_comes_back_later_cannot_be_spelled` is already a bug report.
2. **Read `tiles.py` first** (48 lines), because the other modules import it. Then read `check_choice` in `helpers.py`: it says
   what an answer of `best_board` has to satisfy, and that any best board is accepted.
3. **Run the suite once and group the failures** by the last line of each traceback, instead of reading 31 tracebacks:

```text
 20  NotImplementedError: best_board() is not implemented yet
  2  AssertionError: True is not false : 'cocoa' needs a tile twice
  2  AssertionError: ValueError not raised : adding 'cocoa'
  1  AssertionError: 14 != 12 : usable words in words/cafe.txt
  1  AssertionError: 2 != 1 : tiles for the letter b
  1  AssertionError: 20 != 6 : tiles used by tea and fog
  1  AssertionError: 3 != 2 : tiles for the letters a and c
  1  AssertionError: words: got ['tea', 'chai', 'tea', 'tea'], expected ['tea', 'chai']
  1  AssertionError: words: got ['tea', 'cocoa'], expected ['tea']
  1  AssertionError: words: got ['tea', 'tea', 'tea'], expected ['tea']
```

The run itself ends with `Ran 54 tests in 0.443s` and `FAILED (failures=11, errors=20)`, on Python 3.9 as well. The 20
errors are one missing function: park them. The 11 failures sort by cause, not by file:

| What the messages say | Tests | Where to look |
|---|---|---|
| `cocoa` gets through | 5, in four files | whatever decides that a word can be spelled |
| wrong number of tiles | 3, in `test_tiles.py` and `test_board.py` | `tile_count` |
| repeats survive | 2, in `test_wordlist.py` | `parse_words` |
| 14 usable words instead of 12 | 1 | unclear, maybe more than one cause |

## Part 1 — Debugging (target: 10 minutes)

Fix one cause, run everything, then read the new count **and** the messages that are left.

### Bug 1 — only neighbouring letters are compared

* **Symptom.** `True is not false : 'cocoa' needs a tile twice`, and `cocoa` gets through in four more tests.
* **Hypothesis.** `latte` and `coffee` are refused (that test is green), `cocoa` is not: its double letters are not neighbours.
* **Confirm** in a shell: `[can_spell(w) for w in ('latte', 'cocoa', 'toast')]` gives `[False, True, True]`.
* **Root cause and fix** (`letterboard/tiles.py`). `zip(word, word[1:])` yields only pairs of neighbours.

```diff
-    return all(letter != following for letter, following in zip(word, word[1:]))
+    return len(set(word)) == len(word)
```

* **Result.** `failures=11 → 7, errors=20`. Four tests are green, and two that are still red have a **new message**:

| Test | Before | After |
|---|---|---|
| `test_a_refused_word_leaves_the_board_as_it_was` | `ValueError not raised : adding 'cocoa'` | `14 != 5 : tiles used by blend` |
| `test_the_cafe_list_has_twelve_usable_words` | `14 != 12 : usable words in words/cafe.txt` | `13 != 12 : usable words in words/cafe.txt` |

* **Lesson.** Each of these two tests had two causes, and the first one was hiding the second. The count alone does not show
  that. And fix the root: an extra check in `Board.add` turns exactly one test green (`failures=11 → 10`).

### Bug 2 — the position of the last letter instead of the number of letters

* **Symptom.** `20 != 6 : tiles used by tea and fog`, `3 != 2 : tiles for the letters a and c`, and the message that has just
  appeared, `14 != 5 : tiles used by blend`.
* **Hypothesis.** The wrong numbers mean something. `t` is the 20th letter, `c` the 3rd, `n` the 14th: this is the position of the
  last letter in the alphabet.
* **Confirm** by looking at a mask: `bin(mask_of('ac'))` is `'0b101'`, two bits are set, and `tile_count` says 3.
* **Root cause and fix** (`letterboard/tiles.py`). `bit_length()` is the number of binary digits. It is right only if every digit
  is a 1, which is why the test with `ab` and the whole alphabet is green.

```diff
-    return mask.bit_length()
+    return bin(mask).count("1")
```

* **Result.** `failures=7 → 3, errors=20`. (`int.bit_count()` does the same, but it needs Python 3.10.)
* **Lesson.** When a number is wrong, ask which question it would be the right answer to.

### Bug 3 — repeats are removed too early

* **Symptom.** `words: got ['tea', 'chai', 'tea', 'tea'], expected ['tea', 'chai']`, and `13 != 12` for the cafe list.
* **Hypothesis.** An exact repeat is dropped (that test is green), a repeat with capitals or spaces is not. So the comparison
  sees the raw line.
* **Confirm:** `parse_words('jug\nJug\n  jug\njug\n').words` gives `['jug', 'jug', 'jug']`. Only the last line was dropped.
* **Root cause and fix** (`letterboard/wordlist.py`). `dict.fromkeys` runs before `strip().lower()`.

```diff
-    lines = (line.split("#", 1)[0] for line in text.splitlines())
+    lines = (line.split("#", 1)[0].strip().lower() for line in text.splitlines())
     words: List[str] = []
     skipped: List[str] = []
-    for line in dict.fromkeys(lines):
-        word = line.strip().lower()
+    for word in dict.fromkeys(lines):
         if not word:
```

* **Result.** `failures=3 → 0, errors=20`. Part 1 is done.
* **Lesson.** Normalise once, at the border, and compare only normalised values.

**Why this order?** `can_spell` has the most symptoms in the most files. `tile_count` first also works (11 → 8 → 3 → 0), but then
the board test above goes from its first message straight to green, and you never learn that it had two causes.

## Part 2 — Build `best_board()` (target: 15 minutes)

**Requirements in my own words.** A choice is legal if every word passes `can_spell` and no letter is used twice. Return a legal
choice with the most tiles, in list order, with the words as they are written. Ties do not matter, so I need no tie-break rule.
`[]` if nothing can go up. Do not change the input.

**Longest word first is wrong**, and it is worth showing that before writing code: in `crumpet, blend, craft, smoky` it takes
`crumpet` (7 tiles), and then nothing else fits. The best board has 15 tiles. On the cafe list it reaches 12 of 22.

**The code** *(Part 2 version; Part 3 replaces it, so it is not in `solution/`):* take or skip every word, never go back in the list.

```python
def best_board(words: Sequence[str], max_words: Optional[int] = None) -> List[str]:
    usable = [(word, mask_of(word)) for word in words if can_spell(word)]
    best: List[str] = []
    best_tiles = 0

    def extend(start: int, used: int, chosen: List[str]) -> None:
        nonlocal best, best_tiles
        if tile_count(used) > best_tiles:
            best, best_tiles = chosen, tile_count(used)
        for index in range(start, len(usable)):
            word, mask = usable[index]
            if not mask & used:
                extend(index + 1, used | mask, chosen + [word])

    extend(0, 0, [])
    return best
```

* **List order comes for free**, because `extend` only adds words that are later in the list.
* **Masks are computed once.** `clash(a, b)` would rebuild both masks on every call, and this is the hottest line of the program.
* **The recursion is as deep as the board has words**, at most 26. A version that recurses once per list entry ("with this
  word", "without this word") hits Python's recursion limit on the big lists.

**Complexity.** The search visits every legal board exactly once and scans the rest of the list each time: exponential in the
worst case, instant for 12 words, hopeless for 6,000. Say so now. It is still a good answer for Part 2.

**Result.** `FAILED (failures=10)` after about 50 s: five tests need `max_words`, and the five big lists are killed after 10 seconds
each. `test_solver.py` is green, including the comparison with brute force. **One test I would add**, because no shipped
test connects the solver with the board:

```python
def test_the_chosen_words_really_fit_on_a_board(self):
    board = Board()
    for word in best_board(load_words(CAFE_LIST).words):
        board.add(word)
    self.assertEqual(board.tiles_used, 22)
```

## Part 3 — Rows, and big lists (target: 35 minutes)

**Rows.** A `ValueError` for a negative number at the top, and one line in `extend` before the loop:
`if len(chosen) == max_words: return`. `None` never equals a length, so "no limit" needs no extra case. Do not write
`if max_words:`, because `0` is a real limit. **Result:** `failures=10 → 5`, only the big lists are left.

### Measure first: what is the time spent on?

I printed the best number of tiles whenever it improved, and stopped the search after 10 seconds (with one word per letter
set, except for the flood):

| List | Last improvement | After that |
|---|---|---|
| dense | 25 tiles after about 0.03 s | nothing |
| dense, 3 rows | 21 tiles after about 0.03 s | nothing |
| stingy | 15 tiles after about 0.04 s | nothing |
| stingy, 4 rows | 14 tiles after about 0.01 s | nothing |
| flood, all words | 18 tiles after less than 0.01 s | nothing, although the best board has 23 |

On the dense and the stingy list the search has the best board almost at once. The rest of the time goes into **proving** that no
board is better. A faster loop or a better first guess does not help. The proof has to get shorter.

### Idea 1 (flood): the same letters are the same word

The flood has 10,000 words but only 80 letter sets. Two words with the same letters clash with each other and with exactly
the same other words, so one of them is enough: go through the list once and keep the first word of each letter set in a
dictionary. That takes the number of legal boards from about 2,000,000,000 to about 1,100.

**Result:** with this change in the skip-or-take search `failures=5 → 4`, and the flood takes about 0.04 s. The other lists do not
move. The dense list still has 5,800 letter sets, and the stingy list has only 402 but about 50 million legal boards.

### Idea 2 (stingy): decide letter by letter, and never decide the same thing twice

After `sep` and `ilh`, or after `lip` and `seh`, the same letters are left, and what can still go up depends **only on the free
letters** (and the rows left). So the answer for a set of free letters can be stored and used again.

That pays off only if many paths meet in the same state. With "word 217, take or skip" they rarely do, because the position in the
list is part of the state. So ask a different question: what happens to the **lowest free letter**? Either one of its words goes up,
or its tile stays in the box. In both cases the letter is dealt with, and the state is just the set of letters that are still
free. Only the words whose *lowest* letter it is have to be tried: a word that also contains a lower letter does not fit
any more.

The stingy list has 50 million legal boards, but the search meets only about 11,000 different states. **Result:** `failures=4 → 2`,
about 0.3 s for each stingy test.

### Idea 3 (dense): a ceiling that can be reached

The dense list has too many states for the memo. It has something else: a board on which nothing is left to improve. If a
choice uses all free letters of a state, no other choice can beat it, so stop there. In general, no choice in a state can use
more tiles than its **ceiling**, `min(free letters, rows left x longest word)`. This is an upper bound, so stopping at it never
loses a better board. The details decide whether it is ever *reached*:

* **Count only letters that some word uses.** The dense list has no `q`. With all 26 letters free at the start, the ceiling is one
  too high in every state that still contains the `q`, so it is never reached, and the search tries everything.
* **Respect the rows.** 3 rows and words of at most 7 letters make 21 tiles. Without the second half of the `min`, the
  search with 3 rows hopes for 25 and never stops, although there are *fewer* boards to look at.
* **Try long words first**, so that the ceiling is reached early.
* The same argument saves the last branch: if the lowest letter stays in the box, at most `free letters - 1` tiles are possible.

**Result:** with the first half of the `min` `failures=2 → 1`, with both halves `OK`, in about 3 s for the whole suite.

### The reference implementation

The body of `best_board` and the new helper in `letterboard/solver.py`:

```python
    if max_words is not None and max_words < 0:
        raise ValueError(f"max_words must not be negative, got {max_words}")

    # Words with the same letters are interchangeable: remember where each letter set comes first.
    position_of: Dict[int, int] = {}
    for position, word in enumerate(words):
        if can_spell(word):
            position_of.setdefault(mask_of(word), position)

    rows = len(position_of) if max_words is None else max_words
    chosen = _most_tiles(position_of, rows)
    return [words[position] for position in sorted(position_of[mask] for mask in chosen)]


def _most_tiles(masks: Iterable[int], rows: int) -> Tuple[int, ...]:
    """Up to ``rows`` of ``masks`` that share no letter and have the most letters together."""
    by_lowest: Dict[int, List[Tuple[int, int]]] = defaultdict(list)
    usable = longest = 0
    for mask in sorted(masks, key=tile_count, reverse=True):
        by_lowest[mask & -mask].append((mask, tile_count(mask)))
        usable |= mask
        longest = max(longest, tile_count(mask))
    memo: Dict[Tuple[int, int], Choice] = {}

    def solve(free: int, rows: int) -> Choice:
        """The best choice of at most ``rows`` words that only use ``free`` letters."""
        letters_left = tile_count(free)
        rows = min(rows, letters_left)  # every word takes at least one letter
        if rows == 0:
            return 0, ()
        state = (free, rows)  # how the other letters were used does not matter
        if state in memo:
            return memo[state]

        ceiling = min(letters_left, rows * longest)  # no choice can use more tiles than this
        best: Choice = (0, ())
        # The lowest free letter is used by one of its words, or its tile stays in the box.
        lowest = free & -free
        for mask, size in by_lowest[lowest]:
            if best[0] == ceiling:
                break
            if mask & free == mask:
                tiles, others = solve(free ^ mask, rows - 1)
                if tiles + size > best[0]:
                    best = (tiles + size, (mask,) + others)
        if best[0] < min(ceiling, letters_left - 1):
            best = max(best, solve(free ^ lowest, rows))
        memo[state] = best
        return best

    # A letter that no word uses would only lift the ceiling out of reach, so it is not free.
    return solve(usable, rows)[1]
```

`mask & -mask` is the lowest set bit, and `mask & free == mask` means "all my letters are free". `rows = min(rows, letters_left)`
makes all states equal in which the rows do not matter, so `max_words=None` costs nothing extra. The positions are sorted
at the end, because the search finds the words in the order of their letters.

### Each idea is needed, measured

Seconds per list, about, in a child process that is killed after 10 s. (These are not near misses: with a limit of 60 s only the
second and the third search finish one more list, stingy with 4 rows, after about 40 s.)

| Search | flood | dense | dense, 3 rows | stingy | stingy, 4 rows |
|---|---|---|---|---|---|
| skip or take each word | > 10 | > 10 | > 10 | > 10 | > 10 |
| ... with one word per letter set | 0.04 | > 10 | > 10 | > 10 | > 10 |
| ... that also stops at 26 tiles | 0.04 | > 10 | > 10 | > 10 | > 10 |
| lowest free letter and memo, no ceiling | 0.07 | > 10 | > 10 | 0.3 | 0.4 |
| ... ceiling with all 26 letters | 0.05 | > 10 | 0.03 | 0.2 | 0.3 |
| ... ceiling without the rows | 0.06 | 0.04 | > 10 | 0.3 | 0.3 |
| reference | 0.05 | 0.03 | 0.02 | 0.3 | 0.3 |

Merging is the one idea that the finished search could live without, because the memo absorbs the repeats: with every word in
the lists it needs about 0.8 s for the flood and 2 to 3 s for stingy.

**Complexity.** `O(states x words per lowest letter)` time and `O(states)` memory. There are at most 2^26 letter sets, whatever the
length of the list, but that says little. What counts is how many states a list really reaches: 5,782 for the flood, 63 for
dense, 11,479 for stingy (13,721 with 4 rows).

**Are the expected numbers right?** The constants in `test_big_lists.py` come from two exact algorithms that share no idea: the
reference, and a table of all letter sets that can be reached word by word (flood 23, stingy 15, stingy with 4 rows 14). That
table explodes on the dense list, but there the ceiling is the proof: 25 different letters occur, 3 rows x 7 letters are 21, and
legal boards with 25 and 21 tiles exist.

**Where it is still slow:** lists in the middle, with too many letters for a small memo and a best board far below the ceiling. For
700 random words with three consonants and one or two vowels (25 letters occur, the best board has 20 tiles), the reference needs
10 to 20 s and 600,000 states. Say this before the interviewer finds it.

## Using the AI assistant on this problem

The assistant knows the textbook version ("longest concatenation of words with unique characters") and writes it in seconds. It does
not know your lists. Let it type, and keep the measuring and the question "why is this exact?" for yourself.

| Step | Delegate | Do yourself |
|---|---|---|
| Orientation | summarise `helpers.py`: what must an answer of `best_board` satisfy? | group the failures by cause, choose the order |
| Bugs 1 to 3 | explain what `bit_length` or `dict.fromkeys` returns for one input | the hypothesis, the one-line check, where the fix belongs |
| Part 2 | the backtracking skeleton, once you have described it | the counterexample for longest-first, the edge cases |
| Part 3 | the print of every improvement; the rewrite to "lowest free letter" | what the state is, why the ceiling is an upper bound |
| Review | "find an input where this bound is too low" | accept a shortcut only with a reason in one sentence |

```text
BAD     fix the failing tests
BETTER  Here are the grouped failure messages and tiles.py. Do not edit anything. Which messages can come from
        can_spell, which from tile_count, and which test can have two causes at once?

BAD     write best_board
BETTER  Write best_board(words) with backtracking: go through the list once, take or skip each word, letters as bit
        masks computed once, keep the best choice. Return words in list order. No sorting, no caching yet.

BAD     make it faster
BETTER  On this list the best board (25 tiles) is found after 0.03 s, and then the search runs on for minutes. Do not
        make the loop faster. Which upper bound would let it stop, and is it reached if no word contains a q?

BAD     add memoization
BETTER  I branch on the lowest free letter: one of its words, or nobody uses it. Which values does the best remaining
        choice depend on? Give me the smallest memo key, with and without a row limit, and say why it is enough.

BAD     is this correct?
BETTER  This line stops the search when tiles + rows_left * average_length <= best. Give me at most five words for
        which it returns a worse board than brute force, or prove that there are none.
```

**AI traps.** I applied each one to a copy of the finished solution and ran the suite.

| Trap | What the suite says | How to catch it |
|---|---|---|
| Longest word first | 11 red: `best_board found 7 tiles, the best board has 19, for ['crumpet', 'smoky', 'whip', 'craft', 'blend']` | ask for a counterexample before you accept a greedy rule |
| The same rule, once from every word, best result | 2 red: `best_board found 22 tiles, the best board has 25, for 200 words` | trying it more often is no proof. Compare with an exact search |
| Memo key without the rows (`state = free`) | 2 red: `5 words were chosen, for 3,000 words with max_words=4` | list everything the answer depends on, compare it with the key |
| A memo that outlives the call (a dictionary at module level) | 3 red: `best_board found 11 tiles, the best board has 12, for ['j', 'lot', ...] with max_words=4` | call the function with two different lists in a row |
| A bound that is not one: rows left x **average** length | 3 red: `best_board found 10 tiles, the best board has 12, for ['crumpet', ...] with max_words=2` | "can a board ever beat this number?" needs the answer "never" |
| A true bound that is never reached: all 26 letters free at the start | 1 red: `no answer within 10 s for 6,000 words` | compare the first ceiling (26) with the letters in the list (25) |
| Branching on words, with merged letter sets, long words first and the same ceiling | 2 red, both stingy: `no answer within 10 s for 3,000 words` | count how often the search meets the same free letters |
| Returning the merged letters instead of a word | 16 red: `'aelst' was chosen but is not in the list` | keep the position of the first word next to the mask |
| Recursion over the list ("with this word", "without") | 5 errors: `RecursionError: maximum recursion depth exceeded` | ask for the recursion depth, not only for the running time |
| A table over all sets of the letters that occur | 3 or 4 red, depending on the machine, and the suite takes several minutes: the cafe list alone has 25 letters | multiply before you run: 33 million sets x words per letter |
| **Green:** skip or take with one word per letter set, give up after 5 seconds, return the best board so far | all 54 green, after about 25 s. Hidden checks: 3 of 6 red | see below |

**The green trap.** Because the best board is found early on these lists, a search with a time limit passes the whole suite. It
is still wrong: it returns what it has *seen*, not what it has *proved*. The hidden checks (`node scripts/check.mjs 9`) have a list
that shows it. Its 800 longest words need two of the five vowels each, and the best board needs three shorter words that need
only one. The search with the time limit finds 16 or 17 tiles, whether it starts with the long words, the short words or in list
order: `best_board found 16 tiles, the best board has 18, for 3,000 words`. A search with all three ideas that stops after 100,000
steps passes the suite as well and fails there with the same message. The rule for the review: every line that ends the search
early needs a reason why nothing better is lost, and "it takes too long" is not a reason.

**If the assistant is weak, chat-only or forbidden,** nothing above needs it. The bugs are three one-line checks in a shell, and the
Part 2 search is 16 lines. For Part 3, print the improvements, write "state = free letters, rows left" on paper, and add one idea
at a time, with `-k flood`, `-k stingy` and `-k dense` as signals.

## What to say out loud

1. "31 red: 20 are one missing function, I park them. `cocoa` shows up in four files, so I start with `can_spell`."
2. "The count went from 11 to 7, and two tests changed their message. They had a second cause that was hidden until now."
3. "Longest word first is tempting, but with `crumpet` up nothing else fits. So I search, and I compare with brute force."
4. "Before I optimize, I want to know where the time goes. The best board is there after 0.03 seconds. The rest is proof."
5. "What can still go up depends only on the free letters and the rows left. That is my memo key, so I branch on letters."
6. "This ceiling is never too low, so I lose nothing. And it can be reached, because I count only letters that occur."
7. "The assistant suggests to stop after five seconds. The tests would be green, but the answer would be a guess, so no."
8. "Lists in the middle are still slow, 10 seconds or more for 700 words. With more time I would look for a tighter ceiling."

## Likely follow-ups from the interviewer

* **Which list is still too slow, and what would you try?** The 700-word list above, and a tighter ceiling. Pretend that only the
  ten letters that the words need most can run out: no real board uses more tiles than that allows, and here it allows 20,
  because of the five vowels. A second solver with this ceiling asks "is there a board with N tiles?", from the ceiling downwards,
  starts with the rarest letter and remembers dead ends. It needs about 0.03 s for the 700 words. It is not better everywhere:
  for all 1,092 words with one letter from a-l and two from m-z it needs about 45 s, the reference 2 s. After that, an integer
  programming solver, or a good board with a stated gap.
* **Is there a tighter ceiling for the stingy list?** Yes. Every word has a vowel, and no word has more than three tiles per vowel.
  With five vowels, 15 tiles is the maximum, and no search is needed to prove it. In general: give every letter a price so
  that no word has more tiles than its letters cost. The sum of all prices is an upper bound.
* **Two tiles for each letter?** The state becomes a count per letter, and `can_spell` allows a letter twice. Two things get harder.
  Two anagrams can be up together now, so merging has to keep two words per letter set. And the free letters no longer tell whether
  a word is already up, so decide both tiles of the lowest letter in one step. Ask first whether a word may go up twice.
* **Words with a price?** Merging must keep the most expensive word of each letter set. Branching and memo stay. The ceiling and
  the `letters_left - 1` shortcut are wrong now, because one letter can be worth more than another. Rows left x highest price is
  a correct ceiling.
* **The best board with the fewest words?** Compare `(tiles, -words)` instead of tiles. The memo stays correct. The early stop does
  not: a choice at the ceiling can still have too many words.
* **Show a board at once and improve it?** Report every improvement together with the ceiling. If they are equal, the board is
  proved to be the best one. If not, say "at most N more tiles are possible".
* **How do you test a time limit without flaky tests?** The search runs in a child process that is killed, the lists are seeded, and
  the reference has a margin of more than 20. Counting calls is more stable, but it ties the tests to one design.

## Self-check rubric

| Area | What good looks like | Done |
|---|---|---|
| Problem solving | Showed that longest-first fails before coding; named the state and the reason why paths meet in it | [ ] |
| Debugging | Grouped 11 failures into three causes; noticed the two messages that changed (11 → 7 → 3 → 0) | [ ] |
| Code quality | One rule for spelling; masks computed once; no special case for `None`; words returned as they are written | [ ] |
| Verification | Compared with brute force; measured where the time goes before optimizing; ran the hidden checks | [ ] |
| Reasoning | Can say in one sentence why each early stop loses nothing, and which list needs which idea | [ ] |
| AI collaboration | Asked for bounds and memo keys with reasons; rejected at least one shortcut without a proof | [ ] |

## Reference solution map

| File in `solution/` | What changed compared with `starter/` |
|---|---|
| `letterboard/tiles.py` | `can_spell` counts different letters (bug 1); `tile_count` counts set bits (bug 2) |
| `letterboard/wordlist.py` | normalises each line before repeats are removed (bug 3) |
| `letterboard/solver.py` | `best_board` implemented; the search is in the new helper `_most_tiles` |
| `letterboard/board.py`, `__init__.py`, `words/`, `tests/` | identical to the starter |
