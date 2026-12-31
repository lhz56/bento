# The exam

124 questions about 20 real projects, each with an answer checked in the code. Bento's connector sits it before every update: if the score drops, the update doesn't go out.

```bash
sh get.sh                                              # a fresh copy of each project, to check against
node run.mjs http://localhost:8787/mcp answers.json    # asks everything
python3 grade.py answers.json -v                       # the score, and what it got wrong
```

- `where.txt`: "how are redirects followed?" and the functions that do it. Right means the first place Bento gives; partly means one of its first three.
- `uses.txt`: "who uses X?" Right means exactly as many lines as `grep` finds, all of them real.
- `overview.txt`: what each project is, its language and what it may say it's built with.

The grader shares no code with Bento. 32 of the "where" questions are kept aside and never looked at while improving Bento.

| | 1.3.1 | 1.5.0 |
|---|---|---|
| Where is it handled (first place right) | 27 of 81 | 49 of 81 |
| … in its first three places | 33 of 81 | 66 of 81 |
| Who uses it | 0 of 23 | 23 of 23 |
| What is this project | 15 of 20 | 20 of 20 |
