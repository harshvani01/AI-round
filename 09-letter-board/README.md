# 09 · Letter Board (one tile per letter)

> **Modeled on:** Meta's AI-enabled coding round, the reported word-set family (fix a counting bug → write the solver →
> make it finish on large lists). Candidate reports name "maximum unique characters" among the problems Meta reuses, and
> say the last part uses word lists with thousands of entries · **Language:** Python 3.9+ · **Difficulty:** Medium-Hard ·
> **Time box:** 60 min · **Skills:** bit masks, backtracking, memoization, upper bounds, complexity analysis

## Scenario

A cafe has a letter board next to the counter, and a box with exactly **one tile for each letter A-Z**. Every morning the
staff pick words from a suggestion list and put them all up at the same time. One tile per letter means that no letter may
appear twice on the board, neither inside a word nor in two different words. They want to **use as many tiles as possible**.

A half-finished package, `letterboard`, reads the suggestion lists and keeps track of the board. The staff say it miscounts,
and the part that picks the words has not been written yet.

## The repo you are given

```
starter/
├── letterboard/
│   ├── tiles.py          # LETTER SETS: mask_of, tile_count, can_spell, clash
│   ├── wordlist.py       # INPUT: parse_words and load_words for suggestion files
│   ├── board.py          # STATE: Board (add, remove, free letters, tiles used), TileInUse
│   └── solver.py         # LOGIC: is_valid_board, best_board (stub)
├── words/
│   └── cafe.txt          # a small suggestion list, used by the tests
└── tests/
    ├── helpers.py        # answer checks, a brute-force search, the big lists, a runner with a time limit
    ├── test_tiles.py     # Part 1
    ├── test_wordlist.py  # Part 1
    ├── test_board.py     # Part 1
    ├── test_solver.py    # is_valid_board (Part 1) and best_board (Part 2)
    ├── test_max_words.py # Part 3
    └── test_big_lists.py # Part 3
```

## Set up and run the tests

From the `starter/` folder (no dependencies to install):

```powershell
python -m unittest discover -s tests -v
```

If `python` is not on your PATH use `python3`, `py -3`, or `uv run python -m unittest discover -s tests -v`.

**Where you start: 54 tests, 31 failing** (`FAILED (failures=11, errors=20)`).

## Your task

In a real round you would be given the parts one at a time. Pace yourself the same way.

### Part 1 — Make the existing code correct (~10 min)

The staff have reported three things:

* "With `tea` and `fog` up, the board says that 20 tiles are in use."
* "`cocoa` was accepted, although there is only one `c` in the box."
* "Some words are in the suggestions twice."

Everything in `test_tiles.py`, `test_wordlist.py` and `test_board.py`, and the `is_valid_board` tests in `test_solver.py`,
should pass when you are done. There is more than one root cause, and they are not all in the same file. Fix the causes, not
the symptoms, and run the whole suite after every fix. Do not edit the tests.

### Part 2 — Build `best_board()` (~15 min)

```python
best_board(words: Sequence[str]) -> List[str]
```

Choose words from `words` that can all be up at the same time and that use as many tiles as possible.

* Every chosen word is in `words`, exactly as it is written there, and passes `can_spell`: only lowercase letters a-z, at
  least one, and none of them twice. Other words are ignored. The list can be in any order and can contain repeats and anagrams.
* No two chosen words share a letter.
* No other choice uses more tiles. There can be several best boards: **any** of them is accepted.
* The result is a list in the order of `words`, and `words` itself is not modified. If nothing can go up, it is `[]`.

```text
best_board(["crumpet", "blend", "craft", "smoky"])
-> ["blend", "craft", "smoky"]        # 15 tiles; with the longest word up, nothing else fits and it stays at 7
```

`tests/test_solver.py` should go green, including a randomized comparison with a brute-force search. The signature already
has a second parameter, `max_words`. Leave it alone until Part 3.

### Part 3 — Rows and big lists (~35 min)

**Rows.** A board has a limited number of rows, one word each: `best_board(words, max_words=k)` chooses at most `k` words.
`None` (the default) means no limit, `0` gives `[]`, and a negative number raises `ValueError`. Fewer rows can need completely
different words: in the example above, `max_words=1` gives `["crumpet"]`.

**Big lists.** The head office wants to use the same code for lists with thousands of suggestions. `tests/test_big_lists.py` has
three generated lists. Each one runs in its own process, which is **killed after 10 seconds**. A good solution needs less than
a second for each of them.

| List | Words | What is in it | Best board |
|---|---|---|---|
| anagram flood | 10,000 | anagrams of the same 80 words, again and again | 23 tiles |
| dense | 6,000 | words of four to seven letters, and plenty of them fit together | 25 tiles, 21 with 3 rows |
| stingy | 3,000 | mostly words of three letters with one vowel each, so every board stays small | 15 tiles, 14 with 4 rows |

The three lists are hard for three different reasons, so one trick will not be enough. See how each list is built in
`tests/helpers.py`. Before you change any code, say out loud **what your search spends its time on**, and check it with a print
or a counter. Prints in `best_board` show up in the terminal while a list is running.

A list that is not solved costs 10 seconds, and a full run with a slow solver takes about a minute. Work on one list at a time:

```powershell
python -m unittest discover -s tests -k flood
```

### When you are done

Run `node scripts/check.mjs 9` in the root folder of this repo (add `--dir <path>` if your copy was not made by
`practice.mjs`). It runs your solver on lists that you have not seen, with the same time limit. The tests in `tests/` cannot
always tell a solver that is right from one that was lucky.

## Ground rules

* The AI assistant is allowed and expected, as in the real round. You own every line you keep: be able to explain it.
* Run the tests after every small change, not just at the end.
* Do not edit the existing tests, the lists or the time limit (adding your own tests is encouraged). Keep the public function
  signatures. Standard library only.
* `best_board` has to return the best board for **every** list, not only for the lists in the tests. A search that stops
  after some time or some number of steps and returns the best board it has seen does not count, even if the tests are green.
* Read the code and the tests before you prompt anything.

## What the interviewer is watching

* **Problem solving:** can you say why "longest word first" fails, even if you start once from every word? Do you know what
  your search visits, and roughly how many times?
* **Code quality:** is there one rule for "can be spelled" and one for "share a letter"? Are the edge cases (`[]`, `0`,
  negative, anagrams, repeats) deliberate?
* **Verification:** do you compare with the brute-force search, and do you check a shortcut before you trust it?
* **Reasoning about speed:** do you measure before you optimize? For everything that ends the search early, can you
  explain why no better board is lost?
* **Communication:** do you say your hypothesis before you test it, and what you kept from the AI and why?
* **Time management:** Part 1 is a warm-up. A correct, slow `best_board` is worth more than a fast one that is wrong.

## Stretch questions

1. Which kind of list would still be too slow for your solution? Build one and measure it.
2. The cafe buys a second box, so there are two tiles for each letter. What changes in your code, and what does not?
3. Suppliers pay for some words, so the goal is now the highest total price and not the number of tiles. Which of your
   shortcuts are still correct?
4. Among all best boards, return the one with the fewest words. What does your search have to remember for that?
5. The staff do not want to wait: show a good board at once and improve it while the search is running. How do you tell
   them whether the board on the screen is already the best one?

<details>
<summary>Hints (spoilers)</summary>

* Hint 1: Start with `tiles.py`, because everything else is built on it. After each fix, read the messages of the tests
  that are still red, not only the count. A message that changes is progress.
* Hint 2: Ask three questions about your search. Which words are the same to it? How many tiles can this branch reach at
  most? How often does it arrive at the same free letters?
* Hint 3: Print the best number of tiles whenever it improves, with the time. If the last line comes early, your search is
  not looking for a better board any more, it is proving that there is none. What would make that proof shorter?

</details>

> Stuck or done? The full approach is in [SOLUTION.md](SOLUTION.md).
