# Exam Coach

A practice website for the course Data Analytics in Accounting. It has 175 questions and 42 timed practice exams built from the course cases, checks answers automatically, and keeps a scorecard of 22 exam skills that decides which question a student gets next.

- Website: https://exam-coach.exam-coach.workers.dev
- Source: https://github.com/AmirA210703/exam-coach

## The added functionality, and why it improves on the original site

**A skill scorecard that steers practice to what the student cannot do yet.** Every question trains one or two of 22 skills (for example lookups, GROUP BY and HAVING, or reading a dummy variable). The site checks each answer, so it knows which skills a student passes and which they miss. A skill counts as mastered after five passes in a row on five different questions. The Train page then stops sending that skill and sends the weak and untested ones instead, and it says why each question was chosen. A mastered skill returns once after 3, 7 and 14 days, so it does not fade before the exam. The scorecard page shows the student the same picture: one row per skill, with status, recent level and attempts.

Why this is an improvement and not one more feature:

1. **The exam is drawn at random, so the weakest skill decides the result.** A student who is strong in Excel and weak in SQL joins gains nothing from another Excel question, yet a question bank and a "choose one for me" button serve both equally often. On the original site the student has to notice their own weak spots and go looking for them.
2. **Students cannot see their own weak spots by reading answers.** The original site shows a model answer on request. Reading an answer feels like knowing it. The scorecard is built from what the student actually produced: a value, a query result, or an explanation they committed to before the model answer was shown.
3. **It needs something the original site does not have: checked answers.** The scorecard only works because answers are graded. Excel values are compared with keys computed from the data files, SQL queries are run in the browser and their result compared with a reference query, and explain questions are scored against a checklist after the student has answered. This is the part that could not be added to the original site as a small change.
4. **It respects the decision not to track students.** The suggestions list rules out saving progress on a server and estimating unique students. The scorecard is stored in the student's own browser only. There is no account and nothing is sent anywhere; the student can export, import or delete it.

## How the starting materials make this case harder than the previous ones

Earlier cases came with a requirements file that named the deliverable and one data set to produce it from. Here the starting point is a folder of teaching material that was never written as exam questions. It mixes seven file formats (Word, PowerPoint, Excel with and without macros, comma- and pipe-delimited text, and SQLite), and the cases are long, open assignments ("write a memo to Noah") rather than questions that can be answered in one to three minutes, so the first task is deciding what an exam question is. The exam format itself is not in the materials at all; it had to be read from the original site. Answer keys exist for only two of the nine assignments, and one of those is partly ambiguous: "the top five most downloaded tracks" has no unique answer because 256 tracks tie. Every other answer had to be derived from the data and verified. Two databases are too large for a browser (69 MB and 94 MB), which forced a choice between dropping them and building reduced copies that keep the audit tests meaningful. And the materials contain parts marked optional or skipped, so someone has to judge what is in scope. With clear requirements an AI can go straight to building; here most of the work was deciding what to build and checking that it was right.

## What is in the site

| Area | Questions | Based on |
|---|---|---|
| Excel | 74 | PwC film-permit assignment, ETL overview and cases 1-4, IntegrateCo payroll |
| SQL | 69 | Chinook (PwC), CS50 songs and movies, P-card audit case |
| Regression | 32 | Restaurant case |

- **Train**: the scorecard picks the next question and explains the choice.
- **Scorecard**: status of each skill; export, import and reset.
- **Exams**: 30 data manipulation exams (8 minutes, Excel plus SQL on two files) and 12 data interpretation exams (5 minutes, four regression questions), the format of the oral exam.
- **Questions**: the whole bank, with filters.

Not included: the AI tutor of the original site. It needs a paid API key and a server; hints and worked explanations are built into each question instead.

## How answers are kept honest

- Every question was reviewed once against the data by independent checkers that recomputed each number, ran the Excel formulas and tried alternative correct SQL queries. The review found 11 false statements or formulas that did not give the stated answer, two cases where a correct SQL answer would have been marked wrong, and a number of ambiguous prompts; all were corrected.

- `tools/build_keys.py` computes every Excel and regression answer from the data files and writes `public/js/content/keys.js`. It asserts the 20 official PwC answers and the "approximately $266,000" payroll difference from the IntegrateCo case.
- `tools/validate.mjs` runs every SQL reference query on its database, checks that each checker accepts its own answer and rejects a wrong one, and checks that ordered questions have an unambiguous order.
- `tools/build_dbs.py` builds the two reduced databases: movies with at least 25,000 IMDb votes, and all transactions of one P-card holder in ten. Table and column names are unchanged. Chinook and songs are copied as they are.

## Run it

```
npm install
npm run dev        # http://localhost:8787
npm run validate   # content checks
npm test           # engine and answer-checker tests
npm run deploy     # validate, test, then publish public/ to Cloudflare (wrangler deploy)
```

Rebuilding the data needs Python with pandas, openpyxl and statsmodels, and the course materials folder:

```
python tools/build_dbs.py  <materials> public/data
python tools/build_keys.py <materials> public/js/content/keys.js
```

There is no build step: `public/` is plain HTML, CSS and JavaScript modules, plus sql.js (SQLite compiled to WebAssembly) in `public/vendor/`.

## Data files

`public/files/` and `public/data/` contain the course's data files (and the two reduced databases) so that students can download exactly what the questions are about. They are course material, not my work.
