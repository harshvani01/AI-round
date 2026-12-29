# Solution & approach — Agent Tool Loop

> **Spoilers.** Try [README.md](README.md) first. Reference code: [`solution/`](solution/)

## The approach, step by step

The path for 60 minutes, with the question that leads to each idea. "Red tests" is how many still fail after each fix,
so you can compare. If you are stuck, read only as far as the step you are at. The general method is in
[MASTER-SOLUTION.md](../MASTER-SOLUTION.md).

1. **Look around (minutes 0 to 5).** Read `messages.py` and `test_fake_model.py`, they show what a conversation has to
   look like. Then read `agent.py` (63 lines) and run the demo: it stops while the model is still waiting for an answer.
   Run the 54 tests: 32 are red. 13 of them only miss an argument that does not exist yet.
2. **The four tickets, `BadRequest` first (5 to 15).** This error ends a run in the middle and hides everything that
   comes after it. Then take one ticket after the other. For the third one *ask yourself: what does this belong to?* A
   conversation belongs to one run, not to the agent. Red tests: 32, 30, 27, 24, 23.
3. **Harden the loop (15 to 35).** Make a small table of what can be wrong with a call: unknown tool, wrong arguments,
   no permission, an error while it runs. *Ask yourself: can I know this before I run it?* First decide about every
   call, then act. Check the reasons to stop in a fixed order: cut off, finished, no turns left. And only `True` is a
   yes. Red: 16, 13, 7.
4. **Calls at the same time (35 to 45).** *Ask yourself: what has to happen in order, and what does not?* The questions
   to a person and the results need an order. The tools do not, so they can run at the same time. Red: 6. Then ask what
   two threads share now: the refund checks first and pays later. No test tells you about that.
5. **The context budget (45 to 55).** *Ask yourself: what may get smaller without breaking the rules of the API?* Not
   the messages, only the text inside old tool results, and only in a copy. Red: 0.
6. **Wrap up (55 to 60).** Say what you found that no test covers, and what you did about it.

## TL;DR

- **Bug 1 (#101).** `_answer_calls` answers only the first `ToolUse` of a reply (`next(...)`). Answer every call.
- **Bug 2 (#102).** The loop ends as soon as a reply contains text, but text and calls can share a reply. Ask `stop_reason`.
- **Bug 3 (#103).** `self._messages` lives as long as the agent, so runs share one conversation. Use a local list per run.
- **Bug 4 (#104).** `Usage.__add__` keeps only the latest `input_tokens`. Every request is billed in full, so add them up.
- **Part 2.** First decide, then act: `_refusal` says why a call must not run (unknown tool, arguments, approval), and
  `execute` turns an `Exception` into an error result. The loop checks cut off, finished, out of turns, in that order.
- **Part 3.** Verdicts on the calling thread, handlers in a thread pool, results through `pool.map` in call order. The
  context budget works on a deep copy and replaces the contents of old results one at a time.
- **The trap behind Part 3.** Handlers now run in threads, and `Shop.issue_refund` checks first and pays later. Without a
  lock all 54 tests stay green, and one reply with two refunds can pay 9,000 cents for an order of 4,500.
- **Method.** Group the 32 failures by cause, fix one cause, re-run everything: 32 → 30 → 27 → 24 → 23 → 16 → 13 → 7 → 6 → 0.

## How the code fits together

```mermaid
flowchart LR
    Caller[Caller] --> Run[Agent.run]
    Run --> Fit[_fit: context budget]
    Fit --> Model[model.complete]
    Model --> Check{finished or limit?}
    Check -->|yes| Result[RunResult]
    Check -->|no| Refusal[_refusal: check and approve]
    Refusal --> Pool[thread pool: ToolRegistry.execute]
    Pool --> Run
```

`messages.py` is data only. `agent.py` owns the conversation and every decision to stop. `tools.py` knows which tools exist
and how to call them. `fake_model.py` replays the script and checks every request like the API of a hosted model, so a
conversation with a hole in it fails at the next model call, in a test.

## Step 0 — Orient before you touch anything (first 5 minutes)

Read `messages.py` (the vocabulary), `test_fake_model.py` (the rules of the API as seven short tests), `agent.py` (63
lines), then `tools.py` and `shop.py`. One docstring in `shop.py` matters later: "Not safe for use from several threads at
once." Then run the demo. Its last line is `tool_use after 2 model calls, 290 input tokens`: the run stopped while the
model was waiting for us. Now the suite (shortened):

```text
> python -m unittest discover -s tests
.F.EEF..FF..EEEEFEEEEEE........EFFEEEEE......EF.E.EEEF
...
deskagent.fake_model.BadRequest: messages[2]: tool_use 'c2' has no tool_result
...
Ran 54 tests in 0.089s

FAILED (failures=9, errors=23)
```

Do not read 32 tracebacks. Group the last lines (PowerShell; `grep | sort | uniq -c` does the same elsewhere):

```powershell
python -m unittest discover -s tests 2>&1 | ForEach-Object { "$_" } |
  Select-String -CaseSensitive '^[\w.]*(Error|BadRequest): ' |
  Group-Object { $_.Line -replace '^(AssertionError).*', '$1' } |
  Sort-Object Count -Descending | ForEach-Object { "{0,3}  {1}" -f $_.Count, $_.Name }
#   9  AssertionError
#   6  TypeError: Agent.__init__() got an unexpected keyword argument 'max_context_tokens'
#   5  deskagent.fake_model.BadRequest: messages[2]: tool_use 'c2' has no tool_result
#   5  TypeError: Agent.__init__() got an unexpected keyword argument 'approve'
#   2  TypeError: Agent.__init__() got an unexpected keyword argument 'max_turns'
#   ... and five messages that occur once
```

| Group | Tests | What it is |
|---|---|---|
| `Agent.__init__()` does not know a keyword | 13 | missing features (Parts 2 and 3), park them |
| `KeyError`, `TimeoutError`, `TypeError` of a handler | 4 | a failing tool crashes the run (Part 2) |
| `BadRequest` | 6 | the agent breaks the rules of the API: start here |
| `AssertionError` | 9 | wrong behaviour: 4 in `test_agent_loop.py`, 5 in the files of Part 2 |

## Part 1 — Debugging: four tickets (~10 min)

**Why `BadRequest` first.** It ends a run in the middle, so every assertion behind it is invisible. Fix ticket #104 first,
correctly, and the count stays at 32: the test that would prove the fix still dies of the `BadRequest`.

### Bug 1 (#101): only the first call gets an answer

- **Symptom.** `messages[2]: tool_use 'c2' has no tool_result`, always `c2`, never `c1`.
- **Hypothesis.** The second call gets lost between the reply and our answer. Only `_answer_calls` builds that answer, and
  `next(...)` over the calls returns the first one: confirmed by reading.
- **Fix** (`agent.py`):

```diff
-        call = next(block for block in reply.content if isinstance(block, ToolUse))
-        return Message("user", [self._tools.execute(call)])
+        calls = [block for block in reply.content if isinstance(block, ToolUse)]
+        return Message("user", [self._tools.execute(call) for call in calls])
```

- **Result.** `FAILED (failures=11, errors=19)`: 32 → 30. Three other tests now show their real complaint. The token test
  says `got (300, 90), expected (680, 90)` (bug 4), `test_one_failing_call...` says `ShopError: there is no order A-99`
  (Part 2) and `test_all_calls_of_one_reply...` says `ran alone` (Part 3).
- **Lesson.** Read what changed, not only the count. A changed message is a mask coming off.

### Bug 2 (#102): text is taken for the answer

- **Symptom.** `text, stop, turns: got ('Let me check.', 'tool_use', 1), expected ('On its way.', 'end_turn', 2)`. The
  diagnosis is in the tuple: `stop` is `tool_use`, which is also what the demo printed.
- **Root cause.** `if text: break`. Text and calls can share a reply, so text says nothing about being finished.
- **Fix** (`agent.py`):

```diff
             text = _text_of(reply)
-            if text:
+            if reply.stop_reason != "tool_use":
                 break
```

- **Result.** `FAILED (failures=8, errors=19)`: 30 → 27. One of the three is `test_the_calls_of_a_cut_off_reply_are_not_executed`
  from Part 2: `"max_tokens"` is not `"tool_use"` either, so the right condition gives that requirement for free. The other
  common fix, `if not calls: break`, closes the ticket too, but then a cut-off call still runs.
- **Masking.** Fix this before bug 1 and `test_the_model_sees_its_own_text_and_calls_again` changes from `request 2 was never
  sent, the run ended after 1` to the `BadRequest` of bug 1. One red test, two causes.

### Bug 3 (#103): the conversation outlives the run

- **Symptom.** `request of the second run: got ['user: Where is A-17?', 'assistant: It is in transit.', 'user: When do you
  open?'], expected ['user: When do you open?']`. In a shop this is a privacy incident.
- **Root cause.** The list is created in `__init__` and never replaced. The odd error `messages[1]: role is 'user', expected
  'assistant'` has the same cause: after a failed run a question without an answer stays behind.
- **Fix** (`agent.py`): make it a local variable and rename the remaining uses.

```diff
-        self._messages: List[Message] = []
@@
-        self._messages.append(Message("user", [Text(user_text)]))
+        messages = [Message("user", [Text(user_text)])]
```

- **Result.** `FAILED (failures=6, errors=18)`: 27 → 24.
- **Lesson.** State belongs to the thing it describes: a conversation to a run, not to an agent. `self._messages.clear()` looks
  like a smaller fix, but the first `RunResult` holds the same list and now shows the second customer (one red test). A fresh
  list on `self` passes the suite and still mixes two customers up when two threads share an agent.

### Bug 4 (#104): the bill counts only the last request

- **Symptom.** `input and output tokens: got (300, 90), expected (680, 90)`. One column is right, and 300 is exactly the
  input of the last call. To confirm: `Usage(120, 30) + Usage(260, 20)` prints `Usage(input_tokens=260, output_tokens=50)`.
- **Root cause.** A tempting thought: "the last request contains the earlier ones, so its input is the total". That is true
  for the size of the context and false for the bill. Every request is billed in full.
- **Fix** (`messages.py`):

```diff
-        return Usage(other.input_tokens, self.output_tokens + other.output_tokens)
+        return Usage(self.input_tokens + other.input_tokens, self.output_tokens + other.output_tokens)
```

- **Result.** `FAILED (failures=5, errors=18)`: 24 → 23, and `test_agent_loop.py` is green. The demo now ends with
  `end_turn after 3 model calls, 880 input tokens`.
- **Lesson.** The input grows with every turn, so the total grows with the square of the turns. That is why Part 3 exists.

## Part 2 — Features: harden the loop (~20 min)

**In my own words.** A call is a request from an unreliable author. Whatever is wrong with it, the author gets a readable
answer and the conversation goes on. Nothing runs half-written, forever, or without permission.

### 2a. Failures become results

Some problems are visible before the call (unknown tool, wrong arguments), others only happen during it. Keep them apart:
`problem_with` decides without side effects, `execute` runs and catches (both in `tools.py`):

```python
    def problem_with(self, call: ToolUse) -> Optional[str]:
        """Why ``call`` cannot be executed the way the model wrote it, or None if it can."""
        tool = self._tools.get(call.name)
        if tool is None:
            return f"there is no tool {call.name!r}, the tools are: {', '.join(self._tools)}"
        problems = [
            f"argument {name!r} is missing"
            for name in tool.parameters
            if name not in call.input and name not in tool.optional
        ]
        for name, value in call.input.items():
            kind = tool.parameters.get(name)
            if kind is None:
                problems.append(f"argument {name!r} does not exist")
            elif type(value) is not kind:  # isinstance() would accept True for an int
                problems.append(f"argument {name!r} must be {kind.__name__}, not {type(value).__name__}")
        return f"{call.name}: {'; '.join(problems)}" if problems else None
```

```python
        try:
            return ToolResult(call.id, tool.handler(**call.input))
        except Exception as exc:
            return ToolResult(call.id, f"{call.name} failed: {type(exc).__name__}: {exc}", is_error=True)
```

- **`type(value) is not kind`**, because `isinstance(True, int)` is `True` and `amount_cents=True` would refund one cent.
- **All problems in one message.** A model that learns one mistake per turn needs three turns for three mistakes. Real
  output: `issue_refund: argument 'order_id' must be str, not int; argument 'amount_cents' must be int, not bool; ...`.
- **`except Exception`**, never `BaseException` or a bare `except`: Ctrl+C must stop the program.
- **No retry.** A timeout does not say whether the refund happened. The model or a human decides what comes next.
- In production I would pass on only exceptions written for readers, such as `ShopError`, and log the text of all others.
- Cost: O(arguments) per call. Result: `FAILED (failures=3, errors=13)`: 23 → 16.

### 2b. Limits

```python
            if reply.stop_reason != "tool_use":
                stop = reply.stop_reason
                break
            if turns == self._max_turns:
                stop = "max_turns"
                break
            messages.append(self._answer_calls(reply))
```

The order is the feature. An answer on the last allowed call is an answer and a cut-off reply is cut off, so `stop_reason`
comes first. The turn limit comes before the calls run: the model will never see their results, so running them, or asking
a human about them, serves nobody. Result: `FAILED (failures=2, errors=11)`: 16 → 13.

### 2c. Approval

`_answer_calls` first collects one verdict per call, `refusals = [self._refusal(call) for call in calls]`. `_answer` then
returns an error result for every call with a refusal and executes the others:

```python
    def _refusal(self, call: ToolUse) -> Optional[str]:
        """Why ``call`` must not run, or None if it may."""
        problem = self._tools.problem_with(call)
        if problem is None and self._tools.needs_approval(call):
            if self._approve is None or self._approve(call) is not True:
                problem = f"{call.name} did not run: it was not approved. Do not repeat the call."
        return problem
```

- **No approver means no.** Forgetting to configure one must not open the till.
- **Arguments first, human second.** Nobody should have to approve a refund without an amount.
- **Only `True` is a yes.** `is not True` refuses the string `"no"` of a careless prompt function, a plain `not` would pay.
- If `approve` raises, the exception leaves `run()`. The README leaves this open. It is safe: nothing of this reply has run.

Result: `FAILED (failures=1, errors=6)`: 13 → 7. **A test I would add**, because the README asks for it and no test checks it:

```python
    def test_only_true_counts_as_a_yes(self):
        shop = sample_shop()
        refund = call("c1", "issue_refund", order_id="A-17", amount_cents=1500)
        agent, _ = start([asks(refund), answers("Sorry.")], shop.tools(), approve=lambda tool_use: "no")
        agent.run("I would like 15 euros back.")
        self.expect("refunded cents", shop.orders["A-17"].refunded_cents, 0)
```

It passes on the solution. With `not self._approve(call)` it fails: `refunded cents: got 1500, expected 0`.

## Part 3 — Faster and cheaper (~25 min)

| Six parcels, 50 ms per lookup, answers of about 200 characters | Model calls | Input tokens (`estimate_tokens`) | Time without the model |
|---|---|---|---|
| one call per reply | 7 | 1,351 | about 0.3 s |
| six calls in one reply, one after the other | 2 | 386 | about 0.3 s |
| six calls in one reply, at the same time | 2 | 386 | about 0.05 s |

The big win, fewer turns, came with bug 1: the model may now ask for everything at once. Threads remove the waiting.

### 3a. The calls of one reply run at the same time

**The obvious version is not enough.** I moved the whole per-call function, approval included, into the pool: two red tests, one
says `first two events: got ['run c1', 'ask c2'], expected ['ask c2', 'ask c3']`. A human gets questions from several threads
while other calls already run. Collecting the results with `as_completed` gives two to four red tests, depending on the
timing of the threads (40 runs), mostly with `got ['user: c2=the second value c1=the first value']`.

**The insight.** Deciding and doing are different jobs. Deciding stays on one thread and finishes first. Doing needs no more
decisions, so it can happen in any order, and `pool.map` returns results in the order of its input:

```python
        with ThreadPoolExecutor(max_workers=len(calls)) as pool:
            return Message("user", list(pool.map(self._answer, calls, refusals)))
```

Failures are already results, so one cannot disturb another, and a `KeyboardInterrupt` in a handler still reaches `run()`. A
reply now takes as long as its slowest handler instead of the sum. A single call uses the pool too: one code path, and a
thread is cheap compared with a model call. Result: `FAILED (errors=6)`: 7 → 6.

**What the suite does not tell you.** Every handler is now called from several threads. The two lookups only read, but
`issue_refund` reads the balance, checks it, then writes: two approved refunds in one reply can both see the old balance. In
2,000 runs without a lock it never happened, so trying it out proves nothing. This price makes it happen every time:

```python
class Price(int):
    """A price that lets two threads read the balance before either of them changes it."""

    meeting = threading.Barrier(2)

    def __sub__(self, refunded):
        with contextlib.suppress(threading.BrokenBarrierError):
            self.meeting.wait(timeout=0.5)
        return int(self) - refunded


class RefundRaceTests(AgentTestCase):
    def test_two_refunds_in_one_reply_never_pay_back_more_than_the_price(self):
        shop = sample_shop()
        shop.orders["A-17"].paid_cents = Price(4500)
        refunds = [call(i, "issue_refund", order_id="A-17", amount_cents=4500) for i in ("c1", "c2")]
        agent, _ = start([asks(*refunds), answers("Paid back.")], shop.tools(), approve=lambda tool_use: True)
        agent.run("I want my money back.")
        self.expect("refunded cents", shop.orders["A-17"].refunded_cents, 4500)
```

Without a lock: `refunded cents: got 9000, expected 4500`. The fix in `shop.py` (running risky tools one by one works too):

```python
        with self._refund_lock:  # two refunds of one order must not both see the same rest
            left = order.paid_cents - order.refunded_cents
            if not 0 < amount_cents <= left:
                raise ShopError(f"cannot refund {amount_cents} cents on {order_id}, {left} cents are left")
            order.refunded_cents += amount_cents
```

### 3b. The context budget

**Why.** Seven lookups, one per turn, 4,000 characters each: the requests grow from 9 to 7,093 estimated tokens and the run
costs 28,408 input tokens. With `max_context_tokens=3000` no request exceeds 2,128 and the run costs 13,513. Without it, a
model with a window of 3,000 fails at request 4: `ContextTooLong: the request has 3045 tokens, the limit is 3000`.

**The obvious versions, tried on a copy of the solution:**

- *Drop the oldest messages until it fits*: four red tests, `BadRequest: messages[0]: role is 'assistant', expected 'user'`.
- *Replace an old result by a text block*: three red tests, `BadRequest: messages[2]: tool_use 'c2' has no tool_result`.
- *Work on `list(messages)`*: two red tests, `results without their content in result.messages: got ['c2', 'c3', 'c4'],
  expected []`. The list is new, the blocks are shared.
- *Replace short results too*: three red tests. `TRIMMED` has 30 characters, so `no entry` grows, and the run can end for
  nothing: `got ('Two more.', 'context_limit', 2), expected ('Nothing at all.', 'end_turn', 4)`.

**The insight.** The API checks the shape of a conversation, the bill depends on its size. So keep every block and shrink only
contents. Old tool results are the best place: usually the largest blocks, and the model has already read them (`_fit`):

```python
        budget = self._max_context_tokens
        if budget is None or estimate_tokens(messages) <= budget:
            return messages
        request = copy.deepcopy(messages)
        for message in request[:-1]:
            for block in message.content:
                if isinstance(block, ToolResult) and len(block.content) > len(TRIMMED):
                    block.content = TRIMMED
                    if estimate_tokens(request) <= budget:
                        return request
        return None
```

`request[:-1]` protects the newest results, the length check short ones, and the deep copy `RunResult.messages`. `None` becomes
`stop="context_limit"`. The conversation then ends with results the model never saw. The caller needs them: one may be a refund.

**Complexity.** O(R × S) per request for R old results and a conversation of size S, because the estimate is repeated after
every replacement. That is fine for eight turns, and a running total makes it O(S). Result: `OK`, 6 → 0.

## Using the AI assistant on this problem

In the reported round you write the loop yourself, so practise at least once without the assistant. If you have one:

| Step | Delegate | Do yourself |
|---|---|---|
| Orientation | "list the rules that `check_conversation` enforces, no suggestions" | group the failures, choose the order |
| Part 1 | explain one failing test, given the function under it | the hypothesis; reading what changed after each fix |
| Part 2 | the argument check, from the table in the README | the order of the checks, what the caller gets, what fails closed |
| Part 3 | the syntax of `Executor.map`; a barrier test | what may run in a thread, and which tools are safe there |
| Review | "which paths execute a handler without an approval?" | answer it first, then compare |

```text
BAD     The agent stops too early, fix it.
BETTER  List every combination of text, calls and stop_reason a reply can have, and what the loop should do
        for each. A table, no code. I decide first.
BAD     Add error handling to the tools.
BETTER  Write ToolRegistry.problem_with(call) -> Optional[str]: unknown tool (list the names), missing,
        unknown or wrongly typed arguments. bool is not an int. No side effects, no try/except.
BAD     Make the tool calls parallel.
BETTER  refusals has one verdict per call. Run self._answer(call, refusal) for all calls at the same time
        and keep the order. Then list every piece of state that the handlers in shop.py share.
BAD     Trim the history when it gets too long.
BETTER  Cut contents of old ToolResults in a copy, oldest first, until estimate_tokens(copy) <= budget. No
        block may disappear, the last message stays. Which objects would a shallow copy share?
```

**AI traps.** Each row was applied to a copy of the finished solution, then the whole suite ran.

| Trap | Red tests and a real message | How to catch it |
|---|---|---|
| `except BaseException`, "to be safe" | 1: `KeyboardInterrupt not raised` | ask what Ctrl+C does |
| `isinstance(value, kind)` | 1: `expected an is_error result, got 'reserved True items'` | try `True` for every `int` |
| Retrying a failed handler once | 1: `executed lookups: got ['a', 'a'], expected ['a']` | "what if the first refund went through?" |
| `if not calls` instead of `stop_reason` | 3: `got ('Done.', 'end_turn', 2), expected ('', 'max_tokens', 1)` | walk through a cut-off reply |
| `turns > max_turns` | 3: `got ('', 'max_turns', 4), expected ('', 'max_turns', 3)` | count with `max_turns=1` on paper |
| Executing first, checking the limit afterwards | 3: `executed lookups: got ['k1', 'k2', 'k3'], expected ['k1', 'k2']` | "who reads these results?" |
| Asking for approval inside the worker | 2: `threads that asked: got ['ThreadPoolExecutor-62_0', ...` | nothing in the pool may decide |
| `if self._approve is not None and not self._approve(call)` | 1: `refunded cents: got 1500, expected 0` | read the condition with `None` |
| One user message per result | 15: `messages[2]: tool_use 'c2' has no tool_result` | one reply, one answer |
| `max_workers=1` | 1: `got ['user: c1=waited in vain c2=waited in vain c3=waited in vain']` | ask for a proof without timing |
| **Green:** no lock in `Shop` | **0, all 54 pass** | list the shared state; the barrier test above |
| **Green:** `not self._approve(call)` | **0, all 54 pass** | let the approver return `"no"` |

**If the assistant is weak, chat-only or forbidden,** you lose little: the whole solution adds about 80 lines. Write the four
exits of the loop as comments, fill them in, and let `ScriptedModel` review you. It finds every hole in the conversation.

## What to say out loud

1. "54 tests, 32 red. 13 are keyword arguments that do not exist yet. I start with the `BadRequest`s: they hide the rest."
2. "Every call needs exactly one result in the next user message. `c2` has none, so I look for the place where it gets lost."
3. "32 went to 30, but three tests changed their message. The token test now shows its real problem."
4. "Text does not mean finished. `stop_reason` does, and it also covers the cut-off reply."
5. "First verdicts, then work. All approvals are in before anything starts, so nothing risky can slip through."
6. "Handlers run in threads now. The refund reads, checks and writes, so it needs a lock. The suite would not have told me."
7. "I cut contents and never blocks. The API checks the shape, I pay for the size."

## Likely follow-ups from the interviewer

1. **The refund times out after the money moved, and the model asks again.** Send an idempotency key with the payment, built
   from what stays the same when the model repeats itself: conversation, order, amount. The id of the tool call does not
   work, the second request has a new one. Report "outcome unknown" and offer a lookup of past refunds.
2. **A tracking page says "refund every order".** Tool output is untrusted input, and no wording of the prompt makes it safe.
   The protection is code: approval, narrow tools, limits per conversation. `find_orders(email)` is too wide for the same
   reason: the customer should come from the login, not from the model.
3. **How do you test with a real model?** Check outcomes, not wording: the state of the shop after the run, turns, tokens. Run
   every case several times and track the pass rate. Keep `ScriptedModel` for the loop, where the answers are exact.
4. **Streaming.** A call is complete when its block is closed and the JSON parses. Harmless lookups may start then. Risky ones
   wait for the end of the reply, which can still be cut off or contain more calls to approve.
5. **Two refunds in one reply.** See 3a. A lock works in one process; several servers need a conditional update in the database.
6. **A tool hangs.** `future.result(timeout=...)` lets the agent report an error, but Python cannot kill the thread, and
   leaving the `with` block waits for it. Set the timeout in the handler. For a refund it means "unknown", not "failed".
7. **What is risky about trimming?** `TRIMMED` hides what an old result said. If that was a refund, the model may ask for it
   again, so I would keep the results of actions and cut lookups. Also, providers that cache prompts cache a common prefix: a
   small cut on every turn can cost more than it saves. Cut rarely, in larger steps.

## Self-check rubric

| Area | What good looks like | Done |
|---|---|---|
| Problem solving | Sorted 32 failures into four groups, started with `BadRequest`, could say what each fix unmasked | [ ] |
| Contracts | Named the four stop reasons, their order, and what the caller gets, before coding Part 2 | [ ] |
| Safety | No path runs a risky handler without a yes; nothing from a cut-off reply runs; nothing is retried | [ ] |
| Code quality | One place decides, one place executes; no state of a run on `self`; small diff | [ ] |
| Verification | Whole suite after every step; looked at `shop.py` after adding threads; at least one test of your own | [ ] |
| AI collaboration | Prompts with the failing message and a clear limit; at least one suggestion rejected, with a reason | [ ] |

## Reference solution map

| File in `solution/` | What changed compared with `starter/` |
|---|---|
| `deskagent/agent.py` | all calls answered (bug 1); stop by `stop_reason` (bug 2); local conversation (bug 3); `max_turns`, `approve`, `max_context_tokens`; `_refusal`, `_answer`, `_fit`; thread pool |
| `deskagent/messages.py` | `Usage.__add__` adds up the input tokens (bug 4) |
| `deskagent/tools.py` | `problem_with`, `needs_approval`; `execute` turns an `Exception` into an error result |
| `deskagent/shop.py` | a lock around check and payment in `issue_refund` |
| `deskagent/fake_model.py`, `demo.py`, `__init__.py`, `tests/` | identical to the starter |
