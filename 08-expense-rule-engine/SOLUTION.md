# Solution & approach — 08 Expense Rule Engine

> **Spoilers.** Try [README.md](README.md) first. Reference code: [`solution/`](solution/).

## The approach, step by step

The path for 75 minutes, with the question that leads to each idea. "Red tests" is how many still fail after each fix,
so you can compare. If you are stuck, read only as far as the step you are at. The general method is in
[MASTER-SOLUTION.md](../MASTER-SOLUTION.md).

1. **Ask before you build (minutes 0 to 5).** Is exactly 75 over the limit? What is a trip? Does the first violation end
   the check? Every answer changes the design. Then run the 48 tests: 36 are red. 6 of them are wrong results, the other
   30 ask for things that do not exist yet.
2. **Fix the three bugs (5 to 10).** "Over 75" means more than 75, that is the first one. For the other two *ask
   yourself: where does the data come in?* Clean up text and money there, once, and every rule behind it gets them
   right. Red tests: 36, 35, 32, 30.
3. **Turn the rules into objects (10 to 25).** *Ask yourself: what will they ask me to add next?* More rules. So the
   engine must not know any of them by name. It asks every rule and collects the answers.
4. **Rules about a whole trip (25 to 40).** *Ask yourself: what does this rule have to see?* One expense, or all
   expenses of the trip. Let each rule say which of the two it needs, and let the engine hand it over.
5. **Rules made of rules (40 to 55).** "All of them", "one of them" and "not" are rules too, and their parts are rules
   again. The explanation follows the same tree.
6. **Rules from a config (55 to 70).** A dictionary leads from the name of a type to the function that builds such a
   rule. Report every mistake while you build the rules, not while you use them. Sort the output in one fixed order, so
   it never depends on the order of the input.
7. **Test the design (70 to 75).** Add a new kind of rule. If you have to open the engine for that, the design is not
   finished.

## TL;DR

* **Bug A (boundary):** `check_expense` flags a restaurant expense at `amount >= 75.0`; the policy says *over* 75.
* **Bug B (category):** the loader keeps `"Restaurant "` as typed, so it never matches `"restaurant"` and `summarize` splits
  one category into several. Normalize **once, where data enters**.
* **Bug C (money):** `float` runs from the model to the summary (`0.1 + 0.2` is `0.30000000000000004`). Parse the *text* into
  `Decimal` at the boundary, quantized to cents, and refuse anything that would need rounding.
* **Design:** a rule is any object with `rule_id`, `scope` (`"expense"` or `"trip"`) and `evaluate(ctx)`. The engine groups
  by trip, builds one `Context` per trip or per expense, stamps `trip_id` and sorts; it never names a concrete rule.
* **Composites are rules over rules:** `AllOf`/`AnyOf`/`Not` return a violation whose `reasons` are their children's
  violations; `explain` prints that tree.
* **Extensibility:** `RuleRegistry` maps a config `type` to a factory; one wrapper applies `severity` to every rule type;
  the output order is a total order.
* **Cost:** `O(R · N)` rule evaluations plus an `O(V log V)` sort; the weak spot is follow-up 1.

## How the code fits together

```mermaid
flowchart LR
    Rows[raw rows] --> Loader[loader.py]
    Loader --> Expenses[Expense in models.py]
    Config[JSON config] --> Registry[registry.py]
    Registry --> Rules[rules.py leaf and composite rules]
    Rules --> Engine[engine.py]
    Expenses --> Engine
    Engine --> Violations[Violation list]
    Violations --> Report[report.py summarize and explain]
    Expenses --> Report
```

`models.py` is the data model (and home of `to_money` and `normalize_category`); the rest is logic. `rules.py` holds the
rule contract and every built-in rule, `engine.py` (53 lines) alone knows about trips and ordering, `registry.py` turns
config into rules, and `policy.py` is today's three-rule policy written as config. The tests import only the package root.

## Step 0 — Orient before you touch anything (first 5 minutes)

Read the test names first (they are the spec; `helpers.py` has a cents-based oracle and seeded generators, so "exact" has
a definition), then the ~140 lines of code, then run the suite and read the *shape* of the failures, not just the count:

```text
> python -m unittest discover -s tests -v
test_alcohol_is_never_reimbursable (test_iteration1_expense_rules.CheckExpenseTests.test_alcohol_is_never_reimbursable) ... ok
test_category_matching_ignores_case_and_whitespace (test_iteration1_expense_rules.CheckExpenseTests.test_category_matching_ignores_case_and_whitespace) ... FAIL
...
ERROR: test_engine_agrees_with_the_policy_on_random_expenses (test_iteration1_expense_rules.RuleEngineTests.test_engine_agrees_with_the_policy_on_random_expenses)
...
AttributeError: module 'expenses' has no attribute 'Engine'
...
----------------------------------------------------------------------
Ran 48 tests in 0.029s

FAILED (failures=6, errors=30)
```

(Abridged. Timing varies; Python 3.9 prints test names as `(module.Class)`.)

A `FAIL` is existing code behaving wrongly: 6, all in `test_iteration1_expense_rules.py`. An `ERROR` is an
`AttributeError` for an API that does not exist yet: 5 more in iteration 1 (`Engine`, `MaxAmount`) and all 7 + 9 + 9 tests of
iterations 2–4. **Leave the 30 errors alone** and attack the 6; the 12 passing tests guard what must survive.

## Questions to ask the interviewer before coding

The README leaves these open on purpose; each answer changes a line of design. Ask, or state your assumption:

| Ask | The reference solution assumes |
|---|---|
| One currency? | One; `Decimal` with two places (multi-currency is a follow-up) |
| Is "over 75" strict? | Strictly over fires, for every limit and cap |
| A third decimal, `-5`, `1e3`, `nan`: reject or round? | Reject with `ValueError("row N: invalid amount ...")`; never round silently |
| What is a trip? May `trip_id` be missing? | Same `trip_id` is one trip; required, like `id` |
| "Weekend" in which time zone? | Saturday or Sunday of `incurred_on` as given; no time zone |
| Does a violation stop processing? | No: collect everything, the caller decides |
| Per expense or per trip? | Trip rules fire once per trip with `expense_id=None` |
| What is a `warning`? Output order? Config errors? | A label that sorts after errors; one documented total order; `ValueError` at `build_engine` |

## Iteration 1a — triage: three symptoms, three causes (target: 10 minutes)

The six `FAIL`s: test name, then its `AssertionError` line (from the run above, regrouped by cause):

```text
test_restaurant_expense_at_the_limit_is_allowed
AssertionError: got 1 items, expected 0; first extra item: ('restaurant_limit', 'e1') : a restaurant expense of exactly 75.00 is within the limit
test_category_matching_ignores_case_and_whitespace
AssertionError: got 0 items, expected 1; first extra item: ('restaurant_limit', 'e1') : category='Restaurant'
test_summary_groups_categories_case_insensitively
AssertionError: {'Restaurant': 10.0, 'restaurant ': 10.0, 'RESTAURANT': 10.0} != {'restaurant': Decimal('30.00')}
test_amounts_are_parsed_exactly
AssertionError: 33.33 != Decimal('33.33')
test_summary_total_is_exact_to_the_cent
AssertionError: 0.30000000000000004 != Decimal('0.30')
test_check_expense_agrees_with_the_policy_on_random_expenses
AssertionError: got 1 items, expected 2; first difference at position 0: 'single_expense_limit' != 'no_alcohol' : case=0 category='Alcohol ' amount=670.86
```

Method: fix **one** cause, re-run **everything**, and be able to say why the count dropped.

### Bug A — a boundary written as `>=`

* **Symptom and confirm:** the first test: exactly 75.00 is flagged. Call `check_expense` on a 75.00 restaurant expense:
  `[Violation(rule_id='restaurant_limit', expense_id='e1', message='restaurant expense 75.00 exceeds 75.00')]`. The message
  contradicts itself, which is free evidence.
* **Root cause and fix** (`expenses/rules.py`):

```diff
-    if expense.category == "restaurant" and expense.amount >= RESTAURANT_LIMIT:
+    if expense.category == "restaurant" and expense.amount > RESTAURANT_LIMIT:
```

* **Lesson:** test every limit at `limit - 0.01`, `limit` and `limit + 0.01` (the tests do: `BOUNDARY_CENTS` in `helpers.py`).
  **Re-run:** `failures=6 → 5`.

### Bug B — category compared as typed

* **Symptom and confirm:** tests 2 and 3, and the random one (it uses `'Alcohol '`). `summarize` over rows `"Restaurant"` and
  `"restaurant "` returns `{'Restaurant': 10.0, 'restaurant ': 10.0}`: nothing normalizes the text, the checks compare with
  `== "restaurant"` and the summary groups by the raw string.
* **Where to fix:** where data enters. A fix inside `check_expense` leaves the summary split; a fix inside `summarize` leaves
  the rules blind. In `expenses/loader.py` (`_text` already strips):

```diff
-        category=str(row["category"]),
+        category=_text(row, "category").lower(),
```

* **Re-run:** `failures=5 → 2`. Three tests turned green: both category tests **and** the random policy test, which mixes
  boundary amounts with category spellings and needs A *and* B. Bugs mask each other; keep re-running.

### Bug C — money is a `float`

* **Symptom:** tests 4 and 5. **Hypothesis:** binary floats cannot hold `0.1`. By hand: `0.1 + 0.2` is
  `0.30000000000000004`, and `45.70 + 32.07 + 22.23` is `100.00000000000001`, so a trip of three receipts adding up to
  exactly 100.00 would be flagged against a 100.00 cap in iteration 2. Dormant today, live tomorrow.
* **Root cause:** one idea in four files: `amount: float`, `float(raw_amount)`, `0.0` accumulators, `75.0`/`500.0` limits.
  Change the type along the whole path:

```diff
--- a/expenses/models.py
+++ b/expenses/models.py
-    amount: float
+    amount: Decimal
--- a/expenses/loader.py
+++ b/expenses/loader.py
-    amount = float(raw_amount)
-    if not math.isfinite(amount):
-        raise ValueError(f"row {number}: invalid amount {raw_amount!r}")
+    amount = Decimal(raw_amount).quantize(CENT)
--- a/expenses/rules.py
+++ b/expenses/rules.py
-RESTAURANT_LIMIT = 75.0
-SINGLE_EXPENSE_LIMIT = 500.0
+RESTAURANT_LIMIT = Decimal("75.00")
+SINGLE_EXPENSE_LIMIT = Decimal("500.00")
```

  (Plus the imports, `CENT = Decimal("0.01")`, and in `report.py` every `0.0` accumulator becomes `ZERO = Decimal("0.00")`.
  The loader's regex already allows at most two decimals, so the `isfinite` guard goes.)
* **Traps:** `round(total, 2)` in `summarize` leaves a float; `Decimal(float(raw_amount))` converts the binary
  *approximation*; converting the model but not `summarize` mixes types (all three are in the AI-traps table below).
* **Re-run:** `failures=2 → 0`. The suite now reads `FAILED (errors=30)`: every red test left is a missing API.

Counts after each fix, whole suite: `failures=6` → A → `5` → B → `2` → C → `0`, with `errors=30` throughout.

## Iteration 1b — rules as data (target: 15 minutes)

**Restated:** `Engine(rules).evaluate(expenses)`, `MaxAmount(category or None, limit)`, `ForbiddenCategory(category)`; the
three old functions keep their signatures; `Decimal` everywhere.

* *A rule is an object with `rule_id` and `evaluate`.* No base class (iteration 4 needs rules defined outside the package);
  a `Protocol` documents the contract.
* *Normalize at every boundary.* Rows enter through the loader and rule arguments through constructors, and both use the
  same functions from `models.py`, so a CSV cell and a config string are parsed alike and `MaxAmount("Restaurant ", "75")`
  meets a loaded `"RESTAURANT"`. A blank category raises at construction: a rule that can never match is worse than an error.

```python
def to_money(value: Any) -> Decimal:
    """Read an amount such as "12.5" or 33.33 as an exact two-decimal Decimal.

    Going through str() reads a float as written instead of as its binary expansion,
    and anything that would need rounding (a third decimal, an exponent) is refused.
    """
    text = str(value).strip()
    if not _AMOUNT.fullmatch(text):
        raise ValueError(f"invalid amount {value!r}")
    return Decimal(text).quantize(CENT)
```

`MaxAmount` runs its category through `normalize_category` and its limit through `to_money` in `__init__`, and fires only
when `expense.amount > self.limit`; its message names the amount, the limit and, when it has one, the category.

**Edge cases to test:** `"75"` and `"75.00"` are the same limit; `None` means every category; the three neighbours of each
limit. `check_expense` becomes `Engine([...three rules...]).evaluate([expense])`; messages name the amount and the limit.

## Iteration 2 — trip-level rules (target: 15 minutes)

**Restated:** `MaxTripTotal` and `MaxPerCategoryPerTrip` need *every* expense of a trip, fire at most once per trip, strictly
over the limit, with `expense_id=None`; every violation the engine returns carries its `trip_id`.

**Decide before you prompt: where does "group-level" live?**

| Option | Idea | Verdict |
|---|---|---|
| A. Second hierarchy | A `TripRule` next to `ExpenseRule`; the engine checks `isinstance` | The engine names rule kinds; each new kind is a new branch |
| B. `scope` + `Context` | A rule declares its `scope`; the engine builds the context it asks for | **Chosen:** the engine knows two scopes, never a rule |
| C. Pre-aggregation | The engine computes totals per trip and category and hands them in | The engine must know what rules want to sum |

```python
@dataclass(frozen=True)
class Context:
    """What a rule is shown: one trip, and (for expense-scope rules) one of its expenses."""

    trip_id: str
    expenses: Tuple[Expense, ...]
    expense: Optional[Expense] = None
```

The engine, minus imports and two helpers: `_group_by_trip` buckets expenses by `trip_id` in first-seen order, and `_stamp`
fills in `trip_id` on top-level violations only (nested `reasons` keep `None`):

```python
class Engine:
    """Runs rules over expenses; knows nothing about any particular rule."""

    def __init__(self, rules: Iterable[Rule]) -> None:
        self.rules = tuple(rules)
        for rule in self.rules:
            check_scope(rule)

    def evaluate(self, expenses: Iterable[Expense]) -> List[Violation]:
        """Violations ordered by severity, trip, trip-level before expense-level, then ids."""
        found: List[Violation] = []
        for trip_id, trip_expenses in _group_by_trip(expenses).items():
            for rule in self.rules:
                for ctx in _contexts(rule, trip_id, trip_expenses):
                    found.extend(_stamp(rule.evaluate(ctx), trip_id))
        return sorted(found, key=_order)


def _contexts(rule: Rule, trip_id: str, expenses: Tuple[Expense, ...]) -> List[Context]:
    if rule.scope == TRIP:
        return [Context(trip_id, expenses)]
    return [Context(trip_id, expenses, expense) for expense in expenses]
```

* That single `if rule.scope == TRIP` is the whole extension point. A trip rule is a few lines: sum `ctx.expenses` from
  `Decimal("0.00")` and return `[]` unless the total is strictly over the limit. Cost: `O(R · N)` evaluations overall.
* **Edge cases:** three receipts adding up to exactly 100.00 against a 100.00 cap are allowed (floats say
  `100.00000000000001`); two trips interleaved in one list; an empty list gives `[]`.

## Iteration 3 — composites and explanations (target: 15 minutes)

**Restated:** "restaurant over 75.00 *on a weekend*" is `AllOf(MaxAmount("restaurant", "75.00"), OnWeekend())`. The composites
nest to any depth, their violation carries `reasons`, `explain` prints the tree, and an empty composite is an error.

A composite is a rule whose children are rules (same three members), so the engine runs it like any other. Two decisions
to say out loud. **Scope:** trip-scope only if *every* child is; otherwise each child sees the same `Context`, so a trip-level
child can sit beside `OnWeekend()`. **Reasons:** `AllOf` keeps all of its children's violations, `AnyOf` only those that
fired (so it must not short-circuit), `Not` has nothing to explain.

```python
def _composite_scope(rules: Tuple[Rule, ...]) -> str:
    scopes = {check_scope(rule) for rule in rules}
    return TRIP if scopes == {TRIP} else EXPENSE


class AllOf:
    """Fires when every child fires; its reasons are all of the children's violations."""

    def __init__(self, *rules: Rule, rule_id: str = "all_of") -> None:
        if not rules:
            raise ValueError("all_of needs at least one rule")
        self.rules = tuple(rules)
        self.rule_id = rule_id
        self.scope = _composite_scope(self.rules)

    def evaluate(self, ctx: Context) -> List[Violation]:
        reasons: List[Violation] = []
        for rule in self.rules:
            found = rule.evaluate(ctx)
            if not found:
                return []
            reasons.extend(found)
        return _composite_violation(self, ctx, "all conditions hold", reasons)
```

`AnyOf` differs in one loop: it visits **every** child (`reasons.extend(rule.evaluate(ctx))`) and fires if `reasons` is not
empty. `_composite_violation` builds the `Violation` with the context's expense id (`None` at trip scope) and
`reasons=tuple(reasons)`. `Not` fires when its child does not and says `condition <child id> does not hold` with no reasons
(the README leaves this open; the tests do not pin it). For `AnyOf(AllOf(MaxAmount("restaurant", "75.00"), OnWeekend(),
rule_id="weekend_restaurant_spend"), ForbiddenCategory("alcohol"), rule_id="policy")` and an 80.00 restaurant expense on
Saturday 2026-01-03, `explain` prints exactly the README example (real output):

```text
policy: at least one condition holds
  - weekend_restaurant_spend: all conditions hold
    - max_amount: amount 80.00 exceeds 75.00 for category restaurant
    - on_weekend: incurred on a weekend (2026-01-03)
```

* **"How is a nested composite evaluated?"** `AllOf` walks its children in order and stops at the first that does not fire;
  `AnyOf` asks all of them; `Not` asks its child and inverts; each level is one recursive call, and `explain` walks the same
  tree parent-first. A composite costs the sum of its children; a trip-scope child inside an expense-scope composite is
  recomputed per expense (follow-up 1).
* **Edge cases:** a truth table (both, either, neither) per composite; `Not(Not(x))`; `AllOf()` raises `ValueError`; a
  composite of trip-scope rules is judged once per trip (`expense_id=None`).

## Iteration 4 — registry, config, severity, order (target: 20 minutes)

**Restated:** JSON-like configs build an engine; a rule type defined *outside the package* can be registered and used, also
inside composites; `severity` works for every type; bad configs fail early with helpful messages; output order is
deterministic.

* *Registry = a dict of factories* (`type` to `factory(config)`). `default_registry()` returns a **new** one per call, refuses
  duplicates, and resolves composite children through the same registry, so registered types nest.
* *Severity is orthogonal to rule logic.* If every factory had to understand `severity`, types written later would break;
  `build` wraps whatever the factory returned in `WithSeverity`: one place, every type.
* *Config is data, not code.* The registry is an allow-list of names: no `eval`, no `importlib`, no `getattr` on user input.
* *Validate at build time:* `build_engine` raises `ValueError`; `evaluate` never fails because of config.

```python
class RuleRegistry:
    ...

    def build(self, config: Any) -> Rule:
        ...
        factory = self._factories.get(type_name)
        if factory is None:
            known = ", ".join(sorted(self._factories))
            raise ValueError(f"unknown rule type {type_name!r}; known types: {known}")
        rule = factory(config)
        if config.get("severity") is None:
            return rule
        return WithSeverity(rule, config["severity"])


class WithSeverity:
    """Re-labels the violations of any rule, so severity never needs a per-rule parameter."""

    def __init__(self, rule: Rule, severity: str) -> None:
        self.rule = rule
        self.severity = check_severity(severity)
        self.rule_id = rule.rule_id
        self.scope = check_scope(rule)

    def evaluate(self, ctx: Context) -> List[Violation]:
        return [replace(found, severity=self.severity) for found in self.rule.evaluate(ctx)]
```

Config errors, from real runs (all raised by `build_engine`, none by `evaluate`):

```text
ValueError: unknown rule type 'max_amnt'; known types: all_of, any_of, forbidden_category, max_amount, max_per_category_per_trip, max_trip_total, not, on_weekend
ValueError: rule type 'max_amount' needs 'limit'
ValueError: severity must be one of error, warning, got 'fatal'
ValueError: all_of needs at least one rule
```

**Deterministic order** is one sort key, `_order` in `engine.py`: `SEVERITIES.index(severity)` (errors first), `trip_id or ""`,
`expense_id is not None` (trip-level first), `expense_id or ""`, `rule_id`, `message`. The `or ""` matters: `expense_id` is
`None` for trip rules, and the obvious key `(trip_id, expense_id, rule_id)` raises
`TypeError: '<' not supported between instances of 'NoneType' and 'str'`.

### The proof of openness: a rule the engine has never heard of

The iteration-4 tests define `WeekendSpend` *outside* the package. It follows only the contract (no base class, no `kind`):

```python
class WeekendSpend:
    # a rule type the engine has never heard of: it only follows the rule contract
    scope = "trip"
    ...
    def evaluate(self, ctx):
        weekend = [e.amount for e in ctx.expenses if e.incurred_on.weekday() >= 5]
        total = sum(weekend, Decimal("0.00"))
        if total <= self.limit:
            return []
        return [ex.Violation(self.rule_id, None, f"weekend spend {total} exceeds {self.limit}")]
```

The tests then register it (`registry = ex.default_registry()`, `registry.register("weekend_spend", weekend_spend_factory)`)
and use it from a config, also inside composites. **What does a giant ladder do with it?** To check that the tests really
demand an open design, the "natural" alternative was written and run against them (it is not in this repo): an `Engine`
whose `_check(rule, trip_id, members, expense)` has one `if kind == ...` branch per rule type, plus a `_trip_level(rule)`
helper that lists the trip-level kinds:

```python
def _check(rule, trip_id, members, expense):
    kind = rule.kind
    ...
    if kind == "max_amount":
        ...
    elif kind == "on_weekend":
        ...
    else:
        raise ValueError(f"unknown rule kind {kind!r}")
```

It passes all of iterations 1–3 and 5 of the 9 iteration-4 tests: **44 of 48 pass** (`Ran 48 tests`, `FAILED (failures=1,
errors=3)`). The four that fail:

| Test (all in `RegistryTests`) | Real failure message |
|---|---|
| `test_new_rule_type_can_be_registered_without_touching_the_engine` | `AttributeError: 'WeekendSpend' object has no attribute 'kind'` |
| `test_registered_rule_types_nest_inside_composites` | the same `AttributeError` |
| `test_severity_comes_from_the_config_and_defaults_to_error` | the same `AttributeError` |
| `test_engine_rejects_rules_with_an_unknown_scope` | `AssertionError: ValueError not raised` |

The ladder *works*, and the interviewer's question is "what do you edit to add the next rule type?": here, the engine; in
the reference, nothing, you register a factory. (A ladder with a polymorphic fallback would pass these tests too; the
review table below is how you tell the difference.) **Tests worth adding** (the provided suite has none of them):
`Not(Not(x))`; severity on a composite (the reference relabels only the top-level violation, not its nested `reasons`); two
rules sharing an `id`; a misspelled config key such as `severty` (the last two pin down what follow-up 4 leaves open).

## Design review: could this be a PR?

The tests only partly capture design quality. Walk your own diff through this table before you say "done":

| PR comment you would leave | In the reference solution |
|---|---|
| The engine names a concrete rule, or has an `isinstance`/`kind` ladder | `engine.py` takes only `Rule`, `Context`, `TRIP` and `check_scope` from `rules.py`; its one rule-related branch is `rule.scope == TRIP` |
| `float` money, or `round()` sprinkled around | `Decimal` from `to_money`; the word `float` appears once, in a docstring |
| `.lower()` in five places | One `normalize_category`, used by the loader and the rule constructors |
| Global mutable state | `default_registry()` builds a new registry per call; rules keep no state between calls |
| Config errors surface late, or as a `KeyError` | `ValueError` from `build_engine` naming the type or the key |
| Output depends on input or dict order | `_order` is a total order, tested with 40 seeded shuffles |
| `Violation` is a bare string | Frozen dataclass: `rule_id`, `expense_id`, `message`, `severity`, `trip_id`, `reasons` |
| Plugin discovery, a DSL, async, a database | None: the engine is 53 lines, the whole package 580 |

## Using the AI assistant on this problem

| Step | Good things to delegate | Keep for yourself |
|---|---|---|
| Orient | "Which line most likely causes each failing test? Do not edit." (then verify) | Which test to take first; the hypothesis |
| Bugs (1a) | Explaining one failing test; `Decimal` plumbing *after* you chose "parse from text" | What "over" means; where normalization lives |
| Design (1b–2) | Constructors, messages, tests; the engine loop once you chose `scope` + `Context` | What a rule is; comparing two designs before any code |
| Composites, registry (3–4) | Truth tables, the `explain` walker, registry boilerplate, error wording | Evaluation order, composite scope, allow-list vs dynamic import, where severity lives |
| Review | "Which of these smells are in this diff?" (after you read it) | Accept or reject; fix one-liners by hand |

### Prompts that work (and the weak versions to avoid)

```text
Orientation
✗ "Explain this repo."
✓ "Here are the four source files and the names of the six FAIL tests. For each, name the line most likely responsible
   and why. Do not edit anything."

A bug
✗ "Fix the failing tests."
✓ "test_restaurant_expense_at_the_limit_is_allowed fails (got 1 items, expected 0). Here is check_expense. What does
   'over 75' mean at exactly 75.00 and which line contradicts it? Smallest fix; do not touch the tests."

Money
✗ "Fix the float problem."
✓ "Make money a Decimal along the whole path (model, loader, summarize, limits): parse the validated string and quantize
   to 0.01, never Decimal(float). List every file you will touch before editing."

Design (the prompt that matters most)
✗ "Add trip rules."
✓ "A trip rule must see all expenses of a trip. Compare (a) a TripRule base class with isinstance in the engine and (b) a
   scope attribute plus a Context object: show the engine loop for each. Which lets a rule written outside the package
   work without editing the engine? No code beyond the loops."

Composites and registry
✗ "Add AllOf, AnyOf, Not and make it configurable from JSON."
✓ "AllOf/AnyOf/Not wrap rules: same evaluate(ctx), trip scope only if every child is; AnyOf must not short-circuit.
   Registry: config 'type' -> factory(config); no eval, no importlib, no module-level state; severity applied in one
   place, after the factory; config errors are ValueError at build_engine time."

Review
✓ "Review this diff for: an engine that names a concrete rule, isinstance/kind ladders, global state, float money,
   normalization in several places, output order that depends on input order. Quote the line for every smell."
   (then write and run your own extra tests; do not trust unrun ones)
```

### AI traps specific to this problem

Rows 1–7 were reproduced on this repo's tests (the starter for money, a naive baseline for the ladder, deliberately broken
copies of the solution for the rest); the last row is review-level:

| Trap | How it shows up | How you catch it |
|---|---|---|
| `round(x, 2)`, `Decimal(float(x))`, or converting only half the path | `0.3 != Decimal('0.30')`; `Decimal('33.329999999999998...') != Decimal('33.33')`; `TypeError ... 'float' and 'decimal.Decimal'` | Run the tests; check the *type* along the whole path |
| A giant `if kind == ...` ladder in the engine | 44 of 48 tests pass; the four extensibility tests fail | Ask "what do I edit to add a rule type?" |
| Trip rules evaluated once per expense | `MaxTripTotal` fires once per expense of the trip; 10 tests fail | Read the engine loop: scope decides how many contexts exist |
| `AnyOf` that stops at the first child that fires | `reasons` lacks the later children that fired (1 test fails) | `explain` output is missing a child |
| Sort key `(trip_id, expense_id, rule_id)` | `TypeError: '<' not supported between instances of 'NoneType' and 'str'` (4 tests); `or ""` keys without severity and level: the determinism test fails | A run that mixes trip and expense violations, inputs shuffled |
| One module-level registry shared by all callers | `ValueError: rule type 'weekend_spend' is already registered`: 3 tests fail in the suite (run alone, two pass and `test_registries_are_independent_and_reject_duplicates` still fails) | Run the whole suite; ask who owns the state |
| `.lower()` without `.strip()`, or no normalization | `"restaurant "` still misses, or the summary splits (7 tests fail either way) | The random policy test and the summary test |
| Tests edited to expect buggy numbers; config by `eval`/`importlib`; plugin discovery, a DSL, async | Green but nothing fixed, or *Feature Marathon* | `tests/` stays byte-identical; the registry is an allow-list; the ground rules |

**If the assistant is weak or restricted** (chat-only, refuses to point at bugs, wrong code on easy problems): everything above
is a few hundred lines you can write by hand. Keep narrating, use the assistant for boilerplate, truth tables and review
questions, and do not burn time arguing with it. The weak patterns interviewers name: *AI Showcase* (performing prompts),
*Feature Marathon* (an iteration 5 nobody asked for), *Hands-Off* (accepting code you cannot explain).

## What to say out loud

* *"Six failures in existing code, thirty errors for APIs that don't exist yet. I fix the six, re-running after each."*
* *"The message says '75.00 exceeds 75.00', so the comparison is `>=` where the policy says over."*
* *"Category and money are about where data enters: normalize once in the loader; money is a `Decimal` parsed from text."*
* *"A trip rule needs the whole trip: a second hierarchy, or a `scope` plus a `Context`? The engine should know scopes only."*
* *"I'll write the engine loop myself, it's short; I'll ask the assistant for truth-table tests."*
* *"`AllOf` stops at the first child that doesn't fire; `AnyOf` visits every child: its reasons are those that fired."*
* *"That `if kind == ...` ladder passes today's tests, but adding a rule type means editing the engine."*
* *"Severity lives in one wrapper in the registry, so a rule type written next year gets it too."*
* *"Output order is a total order, so it never depends on input order. Assumptions: one currency, strictly-over limits."*

## Likely follow-ups from the interviewer

1. **A trip-scope rule inside an expense-scope composite recomputes the trip total for every expense.** Worst case
   `O(Σ trip_size²)`. Memoize per `(rule, trip)` inside one `evaluate` call; measure first, trips are usually small.
2. **Multiple currencies.** A `Money(amount, currency)` value, explicit conversion at one boundary, limits per region.
   `to_money` and the loader are the only parsers, so start there; never add amounts of different currencies.
3. **"Which policy version flagged this expense in March?"** Store the versioned, immutable config with each run's output;
   `Violation.rule_id` links back, the version belongs to the run.
4. **Non-engineers edit the config: how do you make that safe?** A missing key already fails at `build_engine`, but a typo
   such as `"severty"` and two rules sharing an `id` are silently accepted (checked). Add strict-key and unique-id checks
   (trade-off: forward-compatible configs) and dry-run a candidate policy on last month's expenses, diffing the violations.
5. **How do you test composites?** A truth table over every combination of inputs, checked against an oracle: the same
   condition written as a plain Python expression (`test_composites_nest_to_any_depth` does this), plus stub rules that
   always or never fire when you need to isolate the combinator itself.
6. **100,000 trips?** The engine is linear in expenses times rules and trips are independent: partition by `trip_id`, stream
   the loader, keep rules pure so partitions need no coordination.

## Self-check rubric

| Area | You did well if… |
|---|---|
| Problem solving | You separated the 6 `FAIL`s from the 30 `ERROR`s, fixed causes not symptoms, noticed that bugs mask each other, and chose the engine design by comparing two options |
| Code quality | Most rows of the design-review table are ✓ for your code: one normalization point, `Decimal` at the boundary, no `kind` ladder, no global state, early config validation |
| Verification | You re-ran after every fix (`6 → 5 → 2 → 0`), never edited an existing test, and wrote a test of your own (a boundary, a truth table, a shuffle) |
| Communication | You asked at least four of the questions above before iteration 2, stated assumptions, and explained `AllOf` versus `AnyOf` without reading the code |
| AI collaboration | Scoped prompts; you compared designs before generating; you caught at least one bad suggestion; you could rewrite any line by hand |
| Time | 1a ≤ 10 min, 1b ≤ 15, iteration 2 ≤ 15, iteration 3 ≤ 15, iteration 4 ≤ 20; you stopped at "good enough" instead of starting an iteration 5 |

## Reference solution map

| File in `solution/` | Change vs `starter/` |
|---|---|
| `expenses/models.py` | `Decimal` money via `to_money`, `normalize_category`, `check_severity`; `Violation` gains `severity`, `trip_id`, `reasons` (bugs B and C) |
| `expenses/loader.py` | Amounts through `to_money`, categories through `normalize_category` (bugs B and C) |
| `expenses/rules.py` | Hard-coded checks replaced by the rule contract, `Context`, five leaf rules, `AllOf`/`AnyOf`/`Not`, `WithSeverity`; limits strictly over (bug A) |
| `expenses/engine.py` | New: `Engine` (grouping by trip, scopes, stamping, ordering) |
| `expenses/registry.py` | New: `RuleRegistry`, `default_registry`, `build_engine` |
| `expenses/policy.py` | New: today's policy as config; `check_expense` delegates to the engine |
| `expenses/report.py` | `Decimal` totals; new `explain` |
| `expenses/__init__.py` | Exports the 18 public names |
| `tests/` | Identical to `starter/tests/` |
