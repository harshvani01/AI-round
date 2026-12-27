# 13 · Template Engine Bug Squash

> **Modeled on:** Stripe's "bug squash" (or "bug bash") round as candidates report it: you clone an open-source library
> in your language, several tests fail because somebody planted bugs, you have about an hour, Google and the docs are
> fine, **AI assistants are not allowed**, and the interviewers want to see you use a debugger. The library here is our
> own, written for this exercise · **Language:** Python 3.9+ · **Difficulty:** Medium-Hard · **Time box:** 60 min ·
> **Skills:** reading unfamiliar code, triage, hypotheses, debugger, minimal fixes

## Scenario

A web shop renders its invoices, stock lists and newsletters with `inkwell`, a small template engine without
dependencies. You did not write it, its author has left, and since the last refactoring the test suite is red. Support
has opened these tickets:

1. *"An invoice asks for 10.00 too much. The prices of the items on it are right."*
2. *"The error message sent me to line 9 of my template. Line 9 is fine."*
3. *"The stock list says 'in stock' for a lamp that we cannot sell."*
4. *"My page starts with a grey row. My colleague opens the same page and gets a white one."*
5. *"The page says that Ada's project is owned by nobody. It worked before I listed her team above it."*
6. *"`'loop' is not defined`, it says. In the middle of a loop?"*

Several tickets can have one cause, and one document can suffer from several causes. The library has about 870 lines in
nine files: too much to read line by line in an hour, and you do not have to. This round is about finding your way.

## The repo you are given

```
starter/
├── inkwell/
│   ├── __init__.py          # the public names and a short example
│   ├── environment.py       # ENTRY POINT: Environment, Template, DictLoader, FolderLoader
│   ├── lexer.py             # template source -> tokens (text, output, tag)
│   ├── parser.py            # tokens -> tree of nodes
│   ├── nodes.py             # the nodes, and how each of them is rendered
│   ├── expressions.py       # the language inside {{ }} and {% %}: scanner, parser, evaluation
│   ├── runtime.py           # variables, loop state, the context of one render
│   ├── filters.py           # built-in filters and HTML escaping
│   └── errors.py            # TemplateError and its subclasses
└── tests/
    ├── helpers.py           # assertRenders, assertErrorAt: failures that fit on one line
    ├── templates/           # invoice.html, stock.txt, newsletter.txt, parts/footer.txt
    ├── test_documents.py    # complete documents, rendered from tests/templates
    ├── test_environment.py  # loaders, include, rendering more than once
    ├── test_errors.py       # template name and line number of errors
    ├── test_expressions.py  # operators and lookups
    ├── test_layout.py       # comments, raw blocks, whitespace control
    ├── test_output.py       # escaping and filters
    └── test_tags.py         # if, for, set, cycle
```

## Set up and run the tests

From the `starter/` folder (no dependencies to install):

```powershell
python -m unittest discover -s tests -v                         # everything
python -m unittest discover -s tests -k same_text_twice         # one test, by a part of its name
python -m pdb -m unittest discover -s tests -k same_text_twice  # the same test in the debugger
```

If `python` is not on your PATH use `python3`, `py -3`, or `uv run python ...`. The debugger of your editor is fine too.
Leaving pdb in the middle of a test takes two `q`: the first one shows up as an ERROR of that test, `bdb.BdbQuit`, which
you can ignore; the second one ends pdb.

**Where you start: 55 tests, 18 failing** (`FAILED (failures=13, errors=5)`). The 37 green tests are your safety net:
they have to stay green.

## Your task

There is nothing to build. The task is "make the suite green", and the parts below are how to spend the hour.
**Finding the cause and showing how you found it counts more than speed.** One bug that you can explain beats two lucky edits.

### Part 1 — Triage (5 min)

Run the suite once, before you open the library. For every failing test note the last line of its output in a few words,
then sort the 18 tests into groups that could share one cause. Say which group you take first, and why.

### Part 2 — Fix as many bugs as you can (45 min)

Take one group at a time:

1. Say your hypothesis before you look for proof.
2. Confirm or reject it with the debugger. A breakpoint and two printed values are often enough.
3. Change as little as possible, in the place where the cause is.
4. Run the **whole** suite. Write down the new count and every message that changed: a test that is still red, but for
   another reason, is progress.

If a bug resists for 15 minutes, write down what you know, park it and take the next group.

### Part 3 — Wrap-up (10 min)

Per fix, three sentences: the **cause**, the **evidence**, and why the change is **minimal**. A worked example, from
another library:

> *Cause:* `truncate` cuts after 20 bytes, not after 20 characters. *Evidence:* at a breakpoint in `truncate` the
> length of "Zoë" was 4. *Minimal:* one line, the text is now cut before it is encoded; no caller changes.

For a bug you did not fix, say what you have ruled out and where you would look next.

### What the library promises

This is the specification. The tests check nothing that is not written here.

| You write | You get |
|---|---|
| `{{ value }}` | `str(value)`, HTML-escaped unless it went through `safe` or the environment has `autoescape=False`; `none` prints nothing |
| `or`, `and`, `not`, `== != < <= > >= in`, `+ -`, `* / %`, `-x`, `( )` | operators from weak to strong; operators of the same strength are applied from left to right. A single step gives what Python gives (`9 / 2` is `4.5`, `9 / 3` is `3.0`), but comparisons do not chain: `3 > 2 > 1` means `(3 > 2) > 1`, which is `False`. `and` and `or` stop early |
| `user.name`, `rows[0]`, `row["first name"]` | a mapping key or list item, otherwise an attribute |
| `{{ name\|trim\|join(", ") }}` | filters run from left to right and belong to the value right before them. Built in: `default(x)` (stands in for a missing variable and for `none`), `join(sep)`, `length`, `lower`, `money` (cents as `1,234.50`), `replace(old, new)`, `safe`, `trim`, `upper`. `Environment(filters={"name": function})` adds your own, called as `function(value, *arguments)`; a filter may render templates itself |
| `{% if a %} {% elif b %} {% else %} {% endif %}` | the first branch whose condition is true |
| `{% for x in xs %} {% else %} {% endfor %}` | `x`, `loop.index` (from 1), `loop.first` and `loop.last` exist only inside the loop. An outer variable or loop of the same name is hidden meanwhile and back afterwards. `else` is for an empty `xs` |
| `{% set x = value %}` | sets a variable; set inside a loop, it is still there after the loop |
| `{% include "name" %}` | another template, rendered with the current variables; what it sets does not leak out |
| `{% cycle "odd" "even" %}` | the next value each time this tag is reached, also across includes; every tag has a count of its own. Every call of `render()` starts with the first value, even while another render is still running |
| `{# note #}`, `{% raw %} {% endraw %}` | nothing; the text between the tags as it is |
| `{{- -}}`, `{%- -%}`, `{#- -#}` | a dash removes all whitespace and line breaks on its side of the markup |

* `Environment(loader)` takes a `DictLoader({name: source})` or a `FolderLoader(path)`. `get_template(name)` loads and
  parses each template only once. An unknown name, or one that leads out of the folder, raises `TemplateNotFound` with
  the name in its message. `from_string(source, name)` parses a template that is not cached.
* Errors are subclasses of `TemplateError`: `TemplateSyntaxError`, `UndefinedError` (there is no silent empty text for an
  unknown name), `TemplateRuntimeError` (a division by zero, for example). `str(error)` is `template:line: message`, and
  the parts are in `error.template`, `error.line` and `error.message`.
* The **line** of an error is the one in the template file on which the failing output or tag starts. A block that is still
  open at the end of the template is reported at its opening tag. A tag that does not fit the innermost open block, such as
  `{% endfor %}` while an `if` is open, is reported at its own line.

```python
env = Environment(DictLoader({"team.txt": "{% for p in team %}{{ loop.index }}. {{ p|upper }} {% endfor %}by {{ p }}"}))
env.get_template("team.txt").render(team=["Ada", "Ben"], p="Zoe")  # '1. ADA 2. BEN by Zoe'
```

## Ground rules

* **Switch your AI assistant off**, inline completion included. The round this is modeled on does not allow it.
* Google, the Python docs and Stack Overflow are fine. Say out loud what you look up.
* Use a debugger at least once per bug, even where `print` would do. That is the skill you practise here.
* Do not edit the tests, the templates or the public API. Adding a test of your own is welcome.
* Fix causes, not symptoms, and do not rewrite modules: the ideal answer to this exercise is a short diff.

## What the interviewer is watching

* **Triage:** do you look at all failures first and group them, or dive into the first traceback?
* **Navigation:** can you follow one template from `render()` to the output without reading every file?
* **Hypotheses:** do you say what you expect to see before you press Enter in the debugger?
* **Evidence:** can you show the wrong value at the moment it goes wrong, not only the wrong result at the end?
* **Restraint:** is the change small, in the right place, and does the rest of the suite stay green?
* **Calm:** do you park a bug that resists, and can you still explain it at the end?

## Stretch questions

1. The suite was green last month. How do you find the commit that broke it without reading any code?
2. The web server renders with eight threads that share one `Environment`. What could go wrong, before and after your fixes?
3. How would you test a library like this against mistakes that nobody has thought of yet?
4. Users want the column in error messages, not only the line. What changes, and where?
5. Templates stay in the cache forever. When does that hurt, and what would you do?
6. From next month on, customers may write their own templates. What do you have to lock down?

<details>
<summary>Hints (spoilers)</summary>

* Hint 1: Candidates report two to four planted bugs. Group the failures by *kind* (a position, a number, an unknown
  name, a second time that differs from the first), then compare each red test with its green neighbours.
* Hint 2: Error messages are measurements too. If a message points at an innocent line, repair the instrument first.
* Hint 3: The docstrings say what must always be true. Turn such a sentence into the condition of a breakpoint
  (`b file:line, condition`) and the debugger stops at the first moment when it is not.

</details>

> Stuck or done? The full approach is in [SOLUTION.md](SOLUTION.md).
