# CourseCompass

Intelligent, prerequisite-aware academic planning and course registration.
CSC336 Web Technologies, Lab Semester Project, Team 12.

**Live site:** https://coursecompass-alpha.vercel.app

Students record the courses they have passed and see what they can take next. They build a
clash-free timetable or let CourseCompass suggest one, then send it to an advisor. Approval
reserves the seats. Administrators manage the catalogue and see where demand is higher than supply.

## Run it

You need [Node.js](https://nodejs.org) 20.19 or newer. PostgreSQL does not have to be installed:
a copy comes with the npm packages and runs on port 5433.

```
npm run setup     first time only: installs packages, creates the database and loads the courses and timetable
npm run dev       then open http://localhost:5173
```

| Command | What it does |
|---|---|
| `npm run dev` | Database, API (port 4000) and Vite client (port 5173), restarting on changes |
| `npm start` | Builds the client and serves everything from http://localhost:4000 |
| `npm test` | Runs the Jest suite in a separate test database |
| `npm run seed` | **Deletes all data** (including registered students) and reloads the courses, timetable and staff accounts |

Close the app with Ctrl+C. To use your own PostgreSQL, change `DATABASE_URL` in `server/.env`.

### In VS Code

Open the `CourseCompass` folder (File > Open Folder). VS Code offers the recommended extensions
(Prisma, Tailwind CSS, Oxc, Mermaid preview); they help with editing and are not needed to run the app.

- **Start:** Run and Debug view (Ctrl+Shift+D), pick **Start CourseCompass**, press the green play button (or F5).
  It runs `npm run dev` in a terminal and opens http://localhost:5173 when the site is ready.
- **Stop:** the red square on the debug toolbar (Shift+F5), or Ctrl+C in that terminal.
- **Other jobs:** Terminal > Run Task… lists *reset data*, *run tests* and *first-time setup*.
- Or type the commands above in the terminal (Ctrl+`).

## Accounts

`npm run seed` creates staff accounts only. Their password is `DEMO_PASSWORD` in [server/prisma/seed.js](server/prisma/seed.js).

| Email | Role |
|---|---|
| `admin@coursecompass.test` | Administrator: rules, sections, terms, accounts and reports |
| `advisor@coursecompass.test` | Advisor (Dr. Salman Raza) |
| `advisor2@coursecompass.test` | Advisor (Dr. Nida Farhan) |

There are no student accounts. A student registers on the sign-in page with a registration number such as
`FA24-BCS-001`, then fills in the *Transcript* page from their CU Online result card PDF (or course by course).

## Demo script

1. **Register and import.** Create a student account with your own registration number. In CU Online open *Result Card*, press Ctrl+P and *Save as PDF*, then drop the file on *Transcript*. Every graded course is listed for checking; *Save* records them. Courses outside the BCS scheme are skipped, and a card with another registration number is refused. Current-semester courses (no grade yet) stay off the transcript; ticked ones are placed on the timetable when the student opens *Plan builder*, one class each without clashes (their own programme's class first), and **Change** next to each course switches its teacher or class.
2. **Teacher choice.** In *Plan builder* open a course, for example HUM121. Only the teachers who teach it are listed; pick one to see their classes, times and rooms, then add one.
3. **Blocked course.** Tick *Show courses I cannot take yet* and add CSC334. The plan says it needs CSC323 first, and *Submit* stays off.
4. **Clash.** Open another course; classes that overlap your plan say *Clashes with…*. Add one and both turn red with the overlap named.
5. **Generated plan.** Under *Suggest* choose a free day and a start time, then pick a suggestion.
6. **Submission.** Under *Plan* choose an advisor, press *Submit*, then press and hold *Hold to submit plan* for about a second.
7. **Decision.** Sign in as that advisor, open the plan and hold *Hold to approve and reserve seats*. The seats are taken from the class.
8. **Circular rule.** As the administrator open CSC241, require CSC337 and save. The circle is spelled out and nothing is saved.
9. **Reviews and calculators.** In the teacher list of any course, **Read reviews … on CUI Rank** opens that teacher's own page on cuirank.me. *Calculators* works out internal marks, semester GPA and CGPA (COMSATS weightings, as on comsatsplus.com); the home page shows the CGPA from the transcript.
10. **Demand.** *Reports* shows seats reserved and requested for every class.

## Where the data comes from

- **Courses:** 125 courses with credit hours, requirement groups and prerequisites, from the BCS scheme of studies.
- **Timetable:** the department's *Computer Science Time Table, Fall 2026* PDF: every class (BCS, BSE, BAI, BDS and BCT batches), its teacher and lab teacher, days, times and rooms, and the class size printed on it, which is used as the seat limit. [server/prisma/timetable/parse_timetable.py](server/prisma/timetable/parse_timetable.py) turns the PDF into `timetable.json`; the seed matches each course to the catalogue by title, which also corrects two code typos in the PDF. Courses outside the BCS scheme, online-only courses and final-year projects (no weekly times) are left out; `npm run seed` lists them.
- **Set by us:** the registration dates (open now, editable on *Terms*), the 12 to 18 credit limits, the two advisor accounts, and two `DEM` courses that show "either/or" and "take together" rules.
- **Teacher reviews:** links go to CUI Rank, a student-run review site for COMSATS Islamabad. `server/prisma/timetable/cuirank-professors.json` holds its list of teacher pages; refresh it with `node server/scripts/fetch-cuirank.js`. Names are matched word by word (titles ignored, small spelling differences allowed); a teacher with no clear match gets a search link instead.
- **New timetable:** run `python server/prisma/timetable/parse_timetable.py "<pdf>" server/prisma/timetable/timetable.json` (needs `pip install pymupdf`), then `npm run seed`.

## Deploying on Vercel

1. Import the GitHub repository in Vercel. `vercel.json` sets everything: `scripts/vercel-build.js` builds it, `api/index.js` runs the Express API as one serverless function, and `client/dist` is served as the site.
2. In the project's **Storage** tab create a **Neon** Postgres database and connect it to the project, then **Redeploy**.
3. Each deploy applies new migrations; the first one also loads the courses, the Fall 2026 timetable and the staff accounts (same password as above, so treat the live site as a demo).

No secrets need typing: on Vercel the sign-in token key is derived from the private database address unless `JWT_SECRET` is set.

## Structure

```
client/src/pages        one file per screen          server/src/engine       algorithms, no database or HTTP
client/src/components   shared interface parts       server/src/services     transactions and business rules
client/src/lib          API client, session          server/src/controllers  HTTP handlers
client/src/index.css    all colours and fonts        server/prisma           schema, migration, seed
docs/                   documentation, Postman       server/tests            unit and API tests
```

Architecture, ER diagram, algorithms and design decisions: [docs/DOCUMENTATION.md](docs/DOCUMENTATION.md).
API requests to try: import [docs/CourseCompass.postman_collection.json](docs/CourseCompass.postman_collection.json) into Postman.
