# CourseCompass

Academic planning and course registration that knows your prerequisites. Students see what they can
take next, build a **clash-free** timetable or let CourseCompass suggest one, and send it to an
advisor. No plan is final until an advisor approves it, and approval reserves the seats.

CSC336 Web Technologies lab semester project, COMSATS University Islamabad.
By Nafay Anjum ([@nafee29](https://github.com/nafee29)) and Sidra Tul Muntaha ([@sidra-16](https://github.com/sidra-16)).

**Live site:** https://coursecompass-alpha.vercel.app

![Student home page with degree progress, CGPA and the courses worth taking first](docs/images/overview.png)

## What it does

1. A student uploads their CU Online result card (PDF). CourseCompass reads the courses, grades and
   semesters, and the student checks them before anything is saved.
2. It works out which courses the student may take, from the prerequisite rules and their grades.
3. The student picks a course, then a teacher who actually teaches it, then a class. Timings come
   from the department's real Fall 2026 timetable.
4. Clashes, missing prerequisites and wrong credit totals are explained in words, and the plan
   cannot be submitted until they are fixed.
5. **Suggest** builds complete plans around a free day, start and finish times and a credit target, best first.
6. An advisor approves or rejects the plan with remarks. Approval reserves the seats, and a class
   can never be overbooked, even when several advisors approve at the same moment.
7. Administrators manage courses, rules, sections, terms and accounts, and see where demand is
   higher than supply.
8. Calculators work out internal marks, semester GPA and CGPA, and teacher names link to their
   reviews on [CUI Rank](https://cuirank.me).

## Screenshots

| | |
| --- | --- |
| **Result card import**<br>![Courses and grades read from a result card](docs/images/result-card.png) | **Suggested plans**<br>![Plan builder with suggested plans and Friday kept free](docs/images/suggestions.png) |
| **Clashes explained**<br>![Overlapping classes marked in red with the reason](docs/images/clash.png) | **Choice of teacher**<br>![Teachers who offer a course, with their classes and seats](docs/images/teacher-choice.png) |
| **Submitted plan**<br>![Weekly timetable waiting for an advisor](docs/images/plan.png) | **Advisor review**<br>![Advisor view with the timetable, transcript and decision](docs/images/advisor-review.png) |
| **Demand reports**<br>![Administrator report of seat shortages](docs/images/reports.png) | **Calculators**<br>![Semester GPA calculator](docs/images/calculators.png) |

Light and dark themes, on computers and phones:

![Home page in the dark theme](docs/images/dark-theme.png)

The student in these screenshots is invented.

## Built with

| Part | Tools |
| --- | --- |
| Client | React 19, React Router 7, Tailwind CSS 4, Vite 8 |
| Server | Node.js, Express, Zod, JWT, bcrypt, Helmet |
| Database | PostgreSQL 17 with Prisma 6 |
| Result card reading | pdfjs |
| Tests | Jest and Supertest |

## Install

Needs [Node.js](https://nodejs.org) **20.19 or newer** and Git. PostgreSQL does not have to be
installed: a copy comes with the npm packages and runs on port 5433.

```
git clone https://github.com/nafee29/CourseCompass.git
cd CourseCompass
npm run setup
```

Setup needs the internet. It installs the packages, creates the database and loads the courses, the
timetable and the staff accounts. It is needed only once.

## Run it

```
npm run dev
```

Open http://localhost:5173. Press Ctrl+C to stop.

**In VS Code:** open the `CourseCompass` folder, go to Run and Debug (Ctrl+Shift+D), pick
**Start CourseCompass** and press the green button. Terminal > Run Task… also lists *reset data*,
*run tests* and *first-time setup*.

To use your own PostgreSQL, change `DATABASE_URL` in `server/.env`.

## Accounts

| Email | Role |
| --- | --- |
| `admin@coursecompass.test` | Administrator: rules, sections, terms, accounts and reports |
| `advisor@coursecompass.test` | Advisor (Dr. Salman Raza) |
| `advisor2@coursecompass.test` | Advisor (Dr. Nida Farhan) |

On your own computer their password is `DEMO_PASSWORD` in [server/prisma/seed.js](server/prisma/seed.js);
it does not work on the live site. There are no
student accounts: a student registers on the sign-in page with a registration number such as `FA24-BCS-001`.

## Try it

1. **Import a result card.** Register with your own registration number. In CU Online open *Result
   Card*, press Ctrl+P, choose *Save as PDF*, and drop the file on *Transcript*. A card with another
   registration number is refused. Without a card, add courses one by one.
2. **Choose a teacher.** In *Plan builder* open a course such as HUM121. Only the teachers who
   teach it are listed, each with their classes, times and rooms.
3. **See a blocked course.** Tick *Show courses I cannot take yet* and add CSC334. If you have not
   passed CSC323, the plan says it is needed first and *Submit* stays off.
4. **Make a clash.** Add a class marked *Clashes with…*. Both turn red and the overlap is named.
5. **Get a suggestion.** Under *Suggest* choose a free day and a start time, then pick a plan.
6. **Submit it.** Choose an advisor, press *Submit*, then hold *Hold to submit plan* for about a second.
7. **Approve it.** Sign in as that advisor, open the plan and hold *Hold to approve and reserve seats*.
8. **Try a circular rule.** As the administrator open CSC241 and require CSC337. The circle is
   spelled out and nothing is saved.

## Commands

| Command | What it does |
| --- | --- |
| `npm run setup` | First time only: packages, database, courses and timetable |
| `npm run dev` | Database, API (port 4000) and client (port 5173), restarting on changes |
| `npm start` | Build the client and serve everything from http://localhost:4000 |
| `npm test` | Run the 54 tests in a separate test database |
| `npm run seed` | **Deletes all data**, including students, and reloads the starting data |

## Planning rules

Every plan is checked by the same code when it is previewed, submitted and approved.

| Rule | How it works |
| --- | --- |
| Prerequisites | All groups must be met (AND); any one course with a good enough grade meets a group (OR) |
| Take together | Some courses may be taken in the same term as the course that needs them |
| Clashes | Two classes clash when they overlap on the same day; 10:00 to 11:00 follows 9:00 to 10:00 without a clash |
| Credits | 12 to 18 credit hours, set per term by the administrator |
| Seats | The class size printed in the timetable; the rows are locked while a plan is approved |
| Circular rules | A prerequisite that would lead back to its own course is refused, and the circle is shown |

Suggestions come from a branch-and-bound search that favours required courses and courses that open
up later ones. It stops after 2.5 seconds. More in [docs/DOCUMENTATION.md](docs/DOCUMENTATION.md).

## Where the data comes from

- **Courses:** 125 courses with credit hours and prerequisites, from the BCS scheme of studies.
- **Timetable:** 243 sections from the department's *Computer Science Time Table, Fall 2026* PDF, with
  teachers, days, times, rooms and class sizes. To load a new one, run
  `python server/prisma/timetable/parse_timetable.py "<pdf>" server/prisma/timetable/timetable.json`
  (needs `pip install pymupdf`), then `npm run seed`.
- **Teacher reviews:** links to CUI Rank, a student-run site. Refresh the list with
  `node server/scripts/fetch-cuirank.js`.
- **Grading:** COMSATS weightings, as on comsatsplus.com.
- **Set by us:** registration dates, credit limits, the two advisor accounts, and two `DEM` courses
  that demonstrate "either/or" and "take together" rules.

## Deploying on Vercel

1. Import the repository in Vercel. `vercel.json` holds all the settings.
2. In the project's **Storage** tab create a **Neon** Postgres database, connect it, and redeploy.
3. Every push to `main` deploys again and applies new migrations. The first deploy also loads the
   starting data.
4. In **Settings > Environment Variables** add `STAFF_PASSWORD` with a private password for the staff
   accounts, then redeploy. The password in the code never works on a deployed site: until
   `STAFF_PASSWORD` is set, the staff accounts there are locked.

## Known limitations

- Only the BCS scheme is loaded. Courses outside it, online-only courses and final-year projects are left out.
- Transcripts come from the student, so the advisor compares them with the official record.
- Only the latest grade of each course is kept.
- Double-booked teachers and rooms are not checked, and there are no waiting lists or email messages.
- The suggestion search has a time limit, so it may stop before trying every combination.

## Project structure

```
client/src/pages        one file per screen          server/src/engine       algorithms, no database or HTTP
client/src/components   shared interface parts       server/src/services     transactions and business rules
client/src/lib          API client, session          server/src/controllers  HTTP handlers
client/src/index.css    all colours and fonts        server/prisma           schema, migrations, seed
docs/                   documentation, Postman       server/tests            unit and API tests
```

## Documentation

| Document | Contents |
| --- | --- |
| [docs/DOCUMENTATION.md](docs/DOCUMENTATION.md) | Architecture, ER diagram, algorithms, security, design decisions and testing |
| [docs/CourseCompass.postman_collection.json](docs/CourseCompass.postman_collection.json) | API requests to try in Postman |
| [docs/Course_Compass_Guide.docx](docs/Course_Compass_Guide.docx) | Guide to the project and its main features |
| [CSC336_ProjectProposal_Team12_CourseCompass.pdf](CSC336_ProjectProposal_Team12_CourseCompass.pdf) | The original project proposal |

## Contributors

| | Name | GitHub |
| --- | --- | --- |
| <img src="https://github.com/nafee29.png?size=80" width="40" alt=""> | Nafay Anjum | [@nafee29](https://github.com/nafee29) |
| <img src="https://github.com/sidra-16.png?size=80" width="40" alt=""> | Sidra Tul Muntaha | [@sidra-16](https://github.com/sidra-16) |
