# Ticket routing

*Support wiki, exported when the old routing service was switched off. Last edited by the support tools team.*

The routing service gives every new support ticket to a queue. It is a small program (Python 3, standard library only) that
reads `rules.json` once and answers three questions for a ticket: which queue gets it, which rule decided that, and how urgent
is it (the score).

## The ticket

| Field | Example | Meaning |
|---|---|---|
| `id` | `"T-10233"` | number of the ticket |
| `subject` | `"Refund for order 48213"` | subject line, as the customer wrote it |
| `product` | `"storefront"` | product that the ticket is about |
| `channel` | `"email"` | `email`, `web`, `chat` or `phone` |
| `plan` | `"team"` | `free`, `team`, `business` or `enterprise` |
| `from` | `"user17@example.com"` | address of the sender |
| `tags` | `["vip"]` | labels from the help desk, often none |
| `waitHours` | `7` | full hours since the ticket was opened |

## Rules

`rules.json` is a list. Every rule has an `id`, a `name`, the `queue` that it fills, its conditions in `when`, and the two
numbers for the score (`score` and `hourly`). A new rule gets the next free id and is put into the file where it belongs.

| Condition | Holds if |
|---|---|
| `products` | the product of the ticket is in the list |
| `channels` | the channel is in the list |
| `plans` | the plan is in the list |
| `domains` | the domain of the sender, the part after the `@`, is in the list |
| `tags` | the ticket has at least one of the tags |
| `subject` | the pattern (a regular expression) matches the subject; upper and lower case are the same |
| `minWaitHours` | the ticket has waited at least that many hours |

The conditions are checked in the order of this table. A rule can leave out any of them, and it applies to a ticket if all
of its conditions hold.

Rules are checked in the order of the file. The first rule that applies decides. If no rule applies, the ticket goes to the
queue `triage`, without a rule and with score 0.

## Score

The score is `score` plus `hourly` for every hour that the ticket has waited. Scores are rounded to whole numbers.

## Pilots

A rule with `percent` is a pilot: it takes only that share of the tickets that meet its conditions. The choice depends on the
rule and the ticket, so the same ticket always gets the same answer. The ticket is in the pilot if

```python
int(md5(rule_id + ":" + ticket_id).hexdigest(), 16) % 100 < percent
```

This is checked last. For a ticket outside the pilot the rule does not apply, and the next rule is checked. `"percent": 0`
pauses a pilot without deleting it.

## What the recordings add

Found while the service was ported to Node, by comparing the port with 197 recorded decisions. This page did not say it
before, or not clearly enough.

* **Order:** the order of the file really means the order of the lines. The ids say nothing about it, 58 comes before 12.
* **Empty lists:** a condition with an empty list (`"tags": []`) restricts nothing, as if it were not there. It does not mean
  "a ticket without tags".
* **Patterns:** a pattern has to match at the start of the subject. `refund` takes "Refunds for March", but not
  "Re: Refund for order 48213". To look anywhere, a pattern starts with `.*`.
* **Rounding:** a score that is half-way between two whole numbers goes to the even one: 44.5 becomes 44, 45.5 becomes 46.
