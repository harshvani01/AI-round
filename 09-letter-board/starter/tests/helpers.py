"""Checks, a brute-force search, seeded word lists and a runner with a time limit."""
from __future__ import annotations

import json
import random
import string
import subprocess
import sys
from itertools import combinations
from pathlib import Path
from typing import List, Optional, Sequence

from letterboard.solver import best_board

PROJECT = Path(__file__).resolve().parents[1]
CAFE_LIST = PROJECT / "words" / "cafe.txt"
TIME_LIMIT = 10  # seconds for one big list

VOWELS = "aeiou"
CONSONANTS = "bcdfghjklmnprstvwxyz"  # no q
FEW_CONSONANTS = "bcdfghlmnprst"
# Every letter about as often as in English text, the rare ones at least once.
EVERYDAY = "eeeeeeeeeeeettttttttaaaaaaaoooooooiiiiiiinnnnnnssssssrrrrrhhhhhddddllllcccuuummmwwfffggyyppbbvkjxqz"


# -- checks ----------------------------------------------------------------------------
def check_equal(test, got, expected, what: str) -> None:
    """assertEqual with a message that stays on one line."""
    if got != expected:
        test.fail(f"{what}: got {got!r}, expected {expected!r}")


def describe(words: Sequence[str], max_words: Optional[int]) -> str:
    text = str(list(words)) if len(words) <= 12 else f"{len(words):,} words"
    return text if max_words is None else f"{text} with max_words={max_words}"


def check_choice(test, words: Sequence[str], chosen, tiles: int, max_words: Optional[int] = None) -> None:
    """Check an answer of best_board(): a legal choice from ``words`` that uses ``tiles`` tiles."""

    def fail(reason: str) -> None:
        test.fail(f"{reason}, for {describe(words, max_words)}")

    if not isinstance(chosen, list):
        fail(f"best_board returned a {type(chosen).__name__}, expected a list")
    for word in chosen:
        if word not in words:
            fail(f"{word!r} was chosen but is not in the list")
        if not word:
            fail("an empty word was chosen")
        if not all("a" <= letter <= "z" for letter in word):
            fail(f"{word!r} was chosen but there are no tiles for it")
    letters = "".join(chosen)
    if len(set(letters)) != len(letters):
        fail(f"{chosen} needs a tile twice")
    rest = iter(words)
    if not all(word in rest for word in chosen):
        fail(f"{chosen} is not in the order of the list")
    if max_words is not None and len(chosen) > max_words:
        fail(f"{len(chosen)} words were chosen")
    if len(letters) != tiles:
        fail(f"best_board found {len(letters)} tiles, the best board has {tiles}")


def brute_force(words: Sequence[str]) -> List[int]:
    """Try every subset: entry k is the most tiles that at most k of the words can use."""
    most = [0] * (len(words) + 1)
    for size in range(1, len(words) + 1):
        most[size] = most[size - 1]
        for subset in combinations(words, size):
            letters = "".join(subset)
            if len(set(letters)) == len(letters):
                most[size] = max(most[size], len(letters))
    return most


# -- word lists ------------------------------------------------------------------------
def small_random_list(seed: int) -> List[str]:
    """6 to 12 short words.  Most of them can go up but clash, some need a tile twice."""
    rng = random.Random(seed)
    letters = rng.sample(string.ascii_lowercase, rng.randint(6, 24))
    words = ["".join(rng.sample(letters, rng.randint(1, 5))) for _ in range(rng.randint(6, 12))]
    return [word + rng.choice(word) if rng.random() < 0.1 else word for word in words]


def everyday_list(seed: int = 16) -> List[str]:
    """200 words of three to seven letters, with common letters in many of them."""
    rng = random.Random(seed)
    words = []
    for _ in range(200):
        size = rng.randint(3, 7)
        words.append("".join(list(dict.fromkeys(rng.choices(EVERYDAY, k=4 * size)))[:size]))
    return words


def pseudo_word(rng: random.Random, vowels: int, consonants: int, alphabet: str = CONSONANTS) -> str:
    letters = rng.sample(VOWELS, vowels) + rng.sample(alphabet, consonants)
    rng.shuffle(letters)
    return "".join(letters)


def anagram_of(rng: random.Random, word: str) -> str:
    return "".join(rng.sample(word, len(word)))


def anagram_flood(seed: int = 3) -> List[str]:
    """10,000 words of five or six letters, all of them anagrams of only 80 words."""
    rng = random.Random(seed)
    originals = [pseudo_word(rng, *rng.choice([(1, 4), (1, 5), (2, 4)])) for _ in range(80)]
    words = {}
    while len(words) < 10_000:
        words[anagram_of(rng, rng.choice(originals))] = None
    return list(words)


def dense_list(seed: int = 6) -> List[str]:
    """6,000 words of four to seven letters.  Words that fit together are easy to find."""
    rng = random.Random(seed)
    words = {}
    while len(words) < 6_000:
        vowels = rng.randint(1, 2)
        words[pseudo_word(rng, vowels, rng.randint(4, 7) - vowels)] = None
    return list(words)


def stingy_list(seed: int = 1) -> List[str]:
    """3,000 words.  Most have three letters, one of them a vowel, and there are five vowels."""
    rng = random.Random(seed)
    words = {}
    while len(words) < 2_200:
        words[pseudo_word(rng, 1, 2, FEW_CONSONANTS)] = None
    originals = [pseudo_word(rng, 2, 3, FEW_CONSONANTS) for _ in range(12)]
    while len(words) < 3_000:
        words[anagram_of(rng, rng.choice(originals))] = None
    return rng.sample(list(words), len(words))


# -- time limit ------------------------------------------------------------------------
# What the child process runs.  Prints from best_board() go to stderr, so they show up in the
# terminal.  The watchdog ends the process even if the test run itself was killed.
_CHILD = """
import contextlib, faulthandler, json, sys, traceback
faulthandler.dump_traceback_later(float(sys.argv[1]), exit=True)
from letterboard.solver import best_board
words, max_words = json.load(sys.stdin)
try:
    with contextlib.redirect_stdout(sys.stderr):
        answer = json.dumps({"chosen": best_board(words, max_words=max_words)})
except Exception as error:
    traceback.print_exc()
    answer = json.dumps({"error": f"{type(error).__name__}: {error}"})
print(answer)
"""


def best_board_in_time(words: Sequence[str], max_words: Optional[int] = None) -> List[str]:
    """best_board(words, max_words) in a child process that is killed after TIME_LIMIT seconds."""
    best_board([], max_words=max_words)  # an unfinished solver fails here, without a child process
    task = describe(words, max_words)
    try:
        child = subprocess.run(
            [sys.executable, "-B", "-c", _CHILD, str(TIME_LIMIT + 5)],
            input=json.dumps([words, max_words]),
            stdout=subprocess.PIPE,
            text=True,
            cwd=PROJECT,
            timeout=TIME_LIMIT,
        )
    except subprocess.TimeoutExpired:
        raise AssertionError(f"no answer within {TIME_LIMIT} s for {task}") from None
    answer = json.loads(child.stdout) if child.stdout else {"error": "the process ended early"}
    if "error" in answer:
        raise RuntimeError(f"best_board failed on {task}: {answer['error']}")
    return answer["chosen"]
