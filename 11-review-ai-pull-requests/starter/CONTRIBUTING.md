# How we review here

A pull request can be merged when all of this is true. "CI is green" is where a review starts, not where it ends.

1. **The description matches the code.** Everything it promises is implemented, everything that changes is mentioned.
2. **Existing tests are the contract.** A pull request may add tests. If it changes or deletes one, the description says
   which promise to our users changes and who agreed to it.
3. **Roles belong to one workspace.** A person can be an admin in one workspace and a stranger in the next. A change of
   role, or a removal, counts from the next request on, in every server process.
4. **No lost updates.** A save based on an old version is a 409. We never answer "saved" for something that was not saved.
5. **Lists are complete.** Whoever follows a list to its end sees every document that did not change in the meantime
   exactly once.
6. **Bad input is a 400.** We never guess what the caller meant.
7. **Answers give nothing away.** An error message contains no internals, and a document that you may not see looks like one
   that does not exist.
8. **No new dependencies** without a decision of the whole team.

For every pull request write: what it changes and why, your verdict (**approve** or **request changes**), the blocking
problems and the non-blocking remarks. A blocking problem names the file and line, the exact situation in which it
happens, what the user would see, and what you suggest instead. A remark that should not stop the merge is marked "nit".
