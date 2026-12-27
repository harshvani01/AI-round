# AI-Round: practice for AI-assisted coding interviews

Big-tech coding interviews are changing. In a growing number of loops you are handed **a small repo with failing tests, a bug to
fix, a feature to build and a built-in AI assistant**, and you are graded on how you work with it. This repo contains eight
runnable exercises in that format, each with the question and a full write-up of how to approach and solve it.

```powershell
node scripts/practice.mjs          # list the exercises
node scripts/practice.mjs 1        # make a clean, starter-only copy of exercise 01 outside this repo
node scripts/verify.mjs            # (maintainers) check every exercise: starter fails as designed, solution passes
```

* **Question:** `NN-name/README.md` is what the interviewer hands you. **Approach and solution:** `NN-name/SOLUTION.md`.
* **Method that applies to all of them:** [PLAYBOOK.md](PLAYBOOK.md) (the loop, prompting, verifying, narrating, checklists).

## Is this really what they ask?

Yes. The format you described ("here is a repo, there is a bug, fix it with the help of the AI") is real, and it is what Meta, Amazon,
Google and others are now running. The details differ by company and change quickly, so treat this table as a snapshot
(research done in December 2026) and **ask your recruiter which rounds allow AI and which tool you will get**.

| Company | What is reported | How solid |
|---|---|---|
| **Meta** | One onsite coding round is "AI-enabled": about 60 minutes in CoderPad with a built-in assistant (you choose a model). A multi-file project in three parts: fix failing tests, implement a feature, then optimize or extend. Reported problems: maze solver (keys and gates), friend recommendation, word-list solver, a card game summing to 15. No outside AI tools. | Meta's careers page says select roles include an authorized assistant and that candidates are expected to use it (quoted by prep sites). The three-part structure and the problems come from candidate reports. |
| **Amazon** | Software engineer online assessment, about 70 minutes of coding: a data-structures problem plus an AI-assisted debugging task on a small web app (Node/Express, Spring Boot or Django) with tests that give partial credit. The assistant may point at a file without writing the fix. | The official page documents the 70-minute coding section and that browser use is logged. The AI-assisted debugging details come from candidate and prep-site reports. |
| **Google** | Pilot "code comprehension" round: read, debug and optimize an existing codebase with an approved assistant (Gemini). Scored on "AI fluency": prompting, validating output, debugging. | Reported by Business Insider from internal documents; a Google spokesperson confirmed the pilot. |
| **Microsoft** | No company-wide format. Default rule: no outside assistance unless the round says so. Some teams run one AI-allowed round: a repo task or a design/concurrency task (an executor that keeps per-key ordering, a load balancer, a notification system). | Candidate reports and prep guides; confirm per team. |
| **LinkedIn** | "Coding with AI": one problem in incremental parts (LRU-style caches, intervals, graphs) in CoderPad; the optimal solution counts for more than the first working one. | Prep-site and candidate reports. |
| **Canva** | AI-assisted interview with your own tools: an ambiguous, product-like task judged on engineering problem solving, technical depth and ownership, and AI collaboration. | Official (Canva Engineering blog). |
| **Shopify** | Pair programming in your own IDE with your own AI tools, built up in iterations. | Prep-site reports. |
| **CodeSignal / Codility** | Assessment platforms with an embedded assistant; prompts are recorded. A reported template: a small package with a rate limiter and a retry helper, with failing tests. | Vendor feature plus candidate reports. |
| **Others** | Several companies and AI labs still ban AI in live rounds unless told otherwise. | Always ask. |

### What interviewers say they evaluate

* **Problem solving:** reading unfamiliar code, forming hypotheses, choosing and justifying an approach, stating complexity.
* **Code quality and ownership:** could this be submitted as a pull request, and can you explain every line you kept?
* **Verification:** running the tests, adding your own, checking what the AI produced instead of trusting it.
* **Communication:** narrating the plan, the trade-offs, what you rejected and why.
* **AI collaboration ("AI fluency"):** prompting with specific context, validating the output, debugging the result.

Weak patterns that Canva's interviewers describe: **AI Showcase** (performing tool tricks instead of solving the task), **Feature
Marathon** (accepting output quickly to ship more features) and **Hands-Off** (delegating everything and staying passive). More
in [PLAYBOOK.md](PLAYBOOK.md).

## The exercises

Each one is an original project (no real interview question is reproduced) shaped after a reported format. `starter/` is what you
get (tests included, some failing); `solution/` is the fixed project with byte-identical tests.

| # | Exercise | Practises the format of | Language | Level | Time | Skills |
|---|---|---|---|---|---|---|
| 01 | [Friend recommendation](01-friend-recommendation/README.md) | Meta AI-enabled round (fix, build, optimize) | Python | Medium | 60 min | graph traversal, top-k, cost model (round trips) |
| 02 | [Maze with keys and gates](02-maze-keys-and-gates/README.md) | Meta's reported maze-solver family | Python | Hard | 60 min | BFS, state-space search, off-by-one debugging |
| 03 | [Car rental API](03-car-rental-api/README.md) | Amazon AI-assisted debugging assessment | Node 22 + Express | Medium | 60 min | reading routes and services, interval overlap, query parsing |
| 04 | [Rate limiter and retry client](04-rate-limiter-retry-client/README.md) | CodeSignal / Codility assessments | Python | Medium | 60 min | token bucket, backoff, fake clocks, float pitfalls |
| 05 | [LRU cache in parts](05-lru-cache-progressive/README.md) | LinkedIn "Coding with AI" | Node 22 | Medium-Hard | 60 min | linked list + map, TTL, eviction, async single-flight |
| 06 | [Log analytics (code comprehension)](06-log-analytics-code-comprehension/README.md) | Google code-comprehension round | Python | Medium-Hard | 60 min | reading a codebase, percentiles, profiling by counting |
| 07 | [Keyed executor (concurrency)](07-keyed-executor-concurrency/README.md) | Microsoft AI-allowed rounds | Node 22 | Hard | 60 min | async ordering, concurrency limits, error isolation |
| 08 | [Expense rule engine](08-expense-rule-engine/README.md) | Shopify and Canva pair-programming rounds | Python | Medium | 75 min | extensible design, money, changing requirements |

Suggested order: 01, 03, 04, 08 first (more approachable), then 02, 05, 06, 07.

## How to practise

| Mode | How | What it trains |
|---|---|---|
| **A. Real round (AI on)** | `node scripts/practice.mjs 1`, open the copy in your editor with your usual assistant, start a timer, narrate out loud (or record yourself). | The actual format |
| **B. AI off** | Same copy, assistant disabled. | Fundamentals; being able to explain or rewrite any line |
| **C. Chat-only** | The assistant may not edit files or run code; you paste snippets in and out. | The restricted assistants some candidates report |
| **D. Review the AI** | Ask the assistant to solve the whole thing in one shot, then review its patch like a pull request using the "AI traps" table in `SOLUTION.md`. | Verification, the most scored skill |
| **E. Mock interviewer** | A friend reads `README.md` as the interviewer and asks the stretch questions. | Communication and design discussion |

`practice.mjs` copies only `starter/` to `~/ai-round-practice/` (outside this repo, so your assistant cannot read `solution/` or
`SOLUTION.md`), writes the task text next to it without the hints, and creates a local git baseline so `git diff` shows exactly what
you changed. Use `--out <dir>` for another location and `--reset` to start an exercise again. When your timer ends, compare
with `SOLUTION.md` and fill in its self-check table.

## Setup

| Need | For | Version |
|---|---|---|
| Node.js | the scripts and exercises 03, 05, 07 | 22 or newer |
| Python | exercises 01, 02, 04, 06, 08 | 3.9 or newer (`python`, `python3` or `py -3`; the scripts auto-detect it) |
| npm | exercise 03 only (Express), installed by `practice.mjs` | comes with Node |
| git | `practice.mjs` creates a local baseline commit | any |

Python exercises use only the standard library (`unittest`); Node exercises use the built-in `node:test`. Exercise 03 is the only one
with a dependency (Express).

## Repository layout

```text
AI-round/
├── README.md             you are here
├── PLAYBOOK.md           the method: loop, prompting, verifying, narrating, checklists
├── scripts/
│   ├── practice.mjs      create a clean practice copy of an exercise
│   └── verify.mjs        check every exercise (counts, identical tests, links)
└── NN-name/
    ├── README.md         THE QUESTION (what the interviewer hands you)
    ├── SOLUTION.md       THE APPROACH AND SOLUTION (spoilers)
    ├── manifest.json     machine-readable facts used by scripts/verify.mjs
    ├── starter/          the repo you are given (tests included, some failing)
    └── solution/         the fixed project; its tests are byte-identical to starter/
```

### Adding your own exercise

Copy the layout above. `manifest.json` looks like this (the totals are exactly what the test runner prints; `runtime` is `python`
or `node`; `install` is `true` only if `npm ci` is needed):

```json
{
  "slug": "09-my-exercise",
  "title": "My Exercise",
  "runtime": "python",
  "modeledOn": "Some company's AI-enabled round",
  "difficulty": "Medium",
  "timeBoxMinutes": 60,
  "skills": ["graph traversal", "top-k"],
  "starter":  { "total": 30, "failing": 12 },
  "solution": { "total": 30, "failing": 0 },
  "install": false
}
```

Then run `node scripts/verify.mjs 9` (it also warns about comments in `starter/` that give a bug away). Add `--py39` to check Python
exercises on Python 3.9 through [uv](https://docs.astral.sh/uv/).

## Sources

Research for the format table (read in December 2026). Candidate-reported material is labelled as such above and formats change, so
confirm with your recruiter.

* Meta: [what Meta's careers page says (as quoted)](https://copilotinterview.com/blog/does-meta-allow-ai-in-interviews),
  [format and prep](https://copilotinterview.com/blog/meta-ai-enabled-coding-interview),
  [Hello Interview](https://www.hellointerview.com/blog/meta-ai-enabled-coding),
  [AlgoMonster](https://algo.monster/ai-coding-interview/meta),
  [Educative](https://www.educative.io/interview/companies/meta/ai-assisted-coding-interview),
  [Business Insider on the 404 Media report](https://africa.businessinsider.com/news/meta-will-let-some-job-candidates-use-ai-in-their-coding-interviews/y5shk5r)
* Amazon: [official online assessment page](https://atoz.amazon/en-us/jobs/hiring-process/online-assessment/university/software-development-engineer),
  [AlgoMonster](https://algo.monster/ai-coding-interview/amazon),
  [Final Round AI](https://www.finalroundai.com/blog/amazon-online-assessment)
* Google: Business Insider
  [(May 2026)](https://africa.businessinsider.com/news/google-plans-to-let-software-engineers-use-ai-assistants-in-job-interviews/dwks07x) and
  [(October 2026)](https://africa.businessinsider.com/careers/internal-docs-reveal-how-google-is-shaking-up-its-interview-process-with-ai/rym5b8q),
  [AlgoMonster](https://algo.monster/ai-coding-interview/google)
* Microsoft: [PracHub guide](https://prachub.com/resources/microsoft-ai-assisted-coding-interview-guide-2026-tools-rules-and-scoring),
  [Educative](https://www.educative.io/interview/companies/microsoft/ai-assisted-coding-interview)
* LinkedIn and Shopify: [AlgoMonster, LinkedIn](https://algo.monster/ai-coding-interview/linkedin),
  [AlgoMonster, Shopify](https://algo.monster/ai-coding-interview/shopify)
* Canva (official): [Yes, you can use AI in our interviews](https://www.canva.dev/blog/engineering/yes-you-can-use-ai-in-our-interviews/),
  [AI interview success: an interviewer's inside guide](https://www.canva.dev/blog/engineering/ai-interview-success/)
* General: [PracHub AI coding interview guide](https://prachub.com/resources/ai-coding-interview-guide),
  [awesome-ai-engineer-interview](https://github.com/landedjobs/awesome-ai-engineer-interview)

## Disclaimer

The exercises are original and written for practice. They are **not** real interview questions from any company, and the company
names only describe which reported format an exercise practises. Nothing here is affiliated with or endorsed by those companies.

## License

[MIT](LICENSE). Use, change and share the exercises freely; keep the copyright notice.
