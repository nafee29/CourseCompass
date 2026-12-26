# CourseCompass documentation

## 1. Architecture

```mermaid
flowchart LR
  B["React client<br/>pages, components, lib"] -- "JSON over fetch<br/>/api/v1, Bearer token" --> R["Express routes<br/>auth, role, Zod"]
  R --> C[Controllers] --> S["Services<br/>transactions, rules"]
  S --> E["Engine<br/>pure functions"]
  S --> P[Prisma] --> D[(PostgreSQL)]
```

A request passes through `helmet`, `cors`, JSON parsing, `requireAuth` (verifies the JWT and that the
account is still active), `requireRole`, `validate` (Zod) and then a controller. Every error ends in
one handler, `middleware/errors.js`.

Responses have one shape: `{ success: true, data, meta? }` or `{ success: false, error, details? }`.
Status codes: 400 invalid input, 401 not signed in, 403 wrong role, 404 not found, 409 conflict with
the current state, 422 understood but against the academic rules.

## 2. Modules

| Module | Server | Client |
|---|---|---|
| Accounts and roles | `authController`, `middleware/auth` | `pages/Auth`, `pages/Users`, `lib/session` |
| Catalogue and rules | `catalogueController`, `engine/graph` | `pages/Courses` |
| Terms and sections | `catalogueController`, `services/conflicts` | `pages/Terms`, `pages/Sections` |
| Transcript and eligibility | `studentController`, `services/rules`, `engine/eligibility` | `pages/Transcript`, `pages/Eligible` |
| Planning | `services/planRules`, `services/planService`, `engine/generator` | `pages/Builder`, `components/Timetable`, `CoursePicker`, `Suggestions` |
| Approval | `staffController`, `services/planService` | `pages/Reviews`, `pages/Plans` |
| Reports | `staffController` | `pages/Reports` |

### Requirements covered

| Requirement | Where it is met |
|---|---|
| FR1 accounts, roles | bcrypt hashes, JWT, role check on every route |
| Extra: CUI Rank review links | `lib/teacherReviews.js`, `scripts/fetch-cuirank.js` |
| Extra: internal marks, GPA and CGPA calculators; CGPA on the home page | `client/src/lib/grading.js`, `pages/Calculators.jsx` |
| Extra: transcript from a CU Online result card PDF | `lib/resultCard.js` (reads it with pdfjs), `lib/courseMatch.js`, `components/ResultCardImport.jsx` |
| FR2 catalogue, AND/OR rules, terms, sections | admin pages |
| FR3 no circular prerequisites | `engine/graph.js`, inside the saving transaction |
| FR4 eligible courses from the transcript | `engine/eligibility.js` |
| FR5 clash detection with a reason | `engine/clash.js`, `services/planRules.js` |
| FR6 generated and ranked plans | `engine/generator.js` |
| FR7 submit, approve, reject with remarks | `services/planService.js` |
| FR8 seats never exceeded | row locks in `decidePlan`, plus a database CHECK |
| FR9 demand reports | `/reports/demand` |
| NFR1 to NFR5 | responsive layout; section 5 (security); Zod and form checks; 2.5 s search limit; transactions and `plan_status_history` |

## 3. Database

```mermaid
erDiagram
  users ||--o{ completed_courses : records
  users ||--o{ plans : "owns (student)"
  users |o--o{ plans : "reviews (advisor)"
  users ||--o{ approvals : decides
  users ||--o{ plan_status_history : changes
  course_groups ||--o{ courses : contains
  courses ||--o{ prerequisites : "has rule"
  courses ||--o{ prerequisites : "is required by"
  courses ||--o{ completed_courses : "passed as"
  courses ||--o{ sections : "offered as"
  terms ||--o{ sections : schedules
  terms ||--o{ plans : "planned for"
  sections ||--o{ section_slots : "meets at"
  sections ||--o{ section_conflicts : "clashes with"
  plans ||--o{ plan_items : contains
  sections ||--o{ plan_items : "chosen in"
  plans ||--o{ approvals : receives
  plans ||--o{ plan_status_history : logs
  users { int id PK
    string email UK
    string password_hash
    enum role
    string reg_no UK
    boolean active }
  course_groups { int id PK
    string name UK
    int required_count "null = all" }
  courses { int id PK
    string code UK
    int credit_hours
    int group_id FK }
  prerequisites { int course_id FK
    int prereq_course_id FK
    int group_no "same number = OR"
    string min_grade
    boolean concurrent }
  terms { int id PK
    datetime registration_open
    datetime registration_close
    int min_credits
    int max_credits }
  sections { int id PK
    int course_id FK
    int term_id FK
    int capacity
    int enrolled_count }
  section_slots { int section_id FK
    int day "1 = Monday"
    int start_time "minutes after midnight"
    int end_time }
  section_conflicts { int section_a_id PK
    int section_b_id PK }
  completed_courses { int student_id FK
    int course_id FK
    string grade }
  plans { int id PK
    int student_id FK
    int term_id FK
    int advisor_id FK
    enum status }
  plan_items { int plan_id FK
    int section_id FK }
  approvals { int plan_id FK
    int advisor_id FK
    enum decision
    string remarks }
  plan_status_history { int plan_id FK
    enum from_status
    enum to_status
    int changed_by FK }
```

Rules the database enforces itself, so a bug in the code cannot break them
(end of `prisma/migrations/0001_init/migration.sql`): `0 <= enrolled_count <= capacity`; a slot ends
after it starts; a course is not its own prerequisite; and a partial unique index allows one
SUBMITTED or APPROVED plan per student and term.

**Added to the proposal's design:** `course_groups` (counts degree progress and limits electives),
`section_conflicts` (clash map), `plan_status_history` (who changed what), `plans.advisor_id`,
`prerequisites.concurrent` (courses taken together), `studying_courses` (the current semester from the
result card), `sections.lab_instructor` and revoking an approval.

### Plan states

```mermaid
stateDiagram-v2
  [*] --> DRAFT
  DRAFT --> SUBMITTED : submit, all rules checked
  SUBMITTED --> DRAFT : withdraw
  SUBMITTED --> APPROVED : approve, seats reserved
  SUBMITTED --> REJECTED : reject with remarks
  REJECTED --> DRAFT : revise
  APPROVED --> REJECTED : revoke, seats released
```

## 4. Algorithms

**Circular prerequisites** (`engine/graph.js`). Courses are nodes, prerequisites are directed edges.
Before a rule is saved, a depth-first search looks for a path back to the course and returns that path
for the message. Cost O(V + E). It runs inside a transaction that holds an advisory lock: otherwise two
administrators saving A→B and B→A together would each see a graph without a cycle.

**Eligibility** (`engine/eligibility.js`). A rule is a list of groups. All groups must hold (AND); one
course with a good enough grade satisfies a group (OR). A group that only a `concurrent` course can
satisfy gives "take together with".

**Clashes** (`engine/clash.js`). Two slots clash when they are on the same day and
`a.start < b.end && b.start < a.end`. Times are minutes, and a class ending at 10:00 does not clash
with one starting at 10:00. Clashing pairs are stored whenever a section is saved, so the generator
looks them up instead of comparing times again and again.

**Plan generator** (`engine/generator.js`). Choosing sections under these rules is a constraint
problem that grows exponentially, so it uses backtracking with *branch and bound*:

1. Candidates are eligible courses with a free seat, sorted by worth per credit.
2. For each course it tries every section, then skipping the course.
3. A branch is cut when it clashes, exceeds the credit ceiling, cannot reach the minimum, or when
   even its best possible finish cannot beat the fifth-best plan so far. That best finish is a
   *fractional knapsack* estimate. It never underestimates, so no better plan is lost.
4. Score = worth of the courses (mandatory, opens up later courses, early in the degree) minus
   penalties (outside preferred hours, on the free day, idle gaps).
5. It stops after 2.5 seconds and reports `complete: false`. The interface only says "no valid plan
   exists" when the search finished.

A test compares it with a brute-force search on 150 random cases.

**Approval without overselling** (`services/planService.js`). Checking and then updating is a race:
two advisors could both see one free seat. So one transaction locks the plan row, then locks its
sections with `SELECT … FOR UPDATE` in id order, checks every rule again and adds one to each section.
A second approval waits, then sees the new count. Always locking in id order prevents deadlocks.
A test sends 10 approvals at once for 3 seats and exactly 3 succeed.

**Grading** (`client/src/lib/grading.js`, the same rules as comsatsplus.com/calculator). Theory: quizzes 15%,
assignments 10%, midterm 25%, final 50%. Lab: assignments 25%, midterm 25%, final 50%. A course with a lab is
75% theory and 25% lab at 4 credit hours, 67/33 at 3, otherwise half each. Grades: A from 85 (4.00), A- 80
(3.66), B+ 75 (3.33), B 71 (3.00), B- 68 (2.66), C+ 64 (2.33), C 61 (2.00), C- 58 (1.66), D+ 54 (1.33), D 50
(1.00), F below 50. GPA and CGPA are credit-weighted averages of grade points; Pass courses carry no credit.
New CGPA = (previous credits x CGPA + semester credits x GPA) / all credits.

## 5. Security

- Passwords are hashed with bcrypt. Sign-in attempts are limited to 30 failures in 15 minutes.
- Public registration always creates a student. Only an administrator creates staff accounts.
- The role is checked on the server for every request, and another student's plan answers 404.
- Deactivating an account takes effect on the next request, not when the token expires.
- Zod validates every body, query and id. Prisma sends parameters separately, which prevents SQL injection; React escapes output.
- Secrets live in `server/.env`, which is created on setup and never committed.
- No password is in the source code. The seeded staff accounts use the private setting `STAFF_PASSWORD` (random in `server/.env`, or an environment variable on a deployed site), applied by `server/scripts/staff-passwords.js`. Without it they are locked.
- **Result card import.** `POST /transcript/import` takes the PDF as the raw body (at most 5 MB, must start with
  `%PDF-`, at most 20 pages), reads its text with pdfjs with scripting off, and only previews; nothing is saved.
  A card whose registration number differs from the signed-in student's is refused (409). The student then
  confirms rows and `POST /transcript/import/save` stores them in one transaction. Non-credit courses graded
  *Pass* are stored as `P`, which meets a "D or better" rule only.
  Courses of the card's current semester (no grade) are stored in `studying_courses` and replace the previous
  list; a new plan for the term with the same name starts with them placed (`placeStudying` in `Builder.jsx`).

## 6. Design justification

| Decision | Alternative rejected | Why, and what it costs |
|---|---|---|
| PostgreSQL | MongoDB | Seats, plans and rules are relational and need transactions, row locks and constraints. Cost: migrations |
| Bundled PostgreSQL for development | Everyone installs it, or Docker | One command on any team member's laptop. Cost: a larger install, and not meant for production |
| Prisma, with raw SQL for locks | Only raw SQL | Readable queries and migrations. Prisma has no `FOR UPDATE`, so two small raw queries remain |
| Pessimistic row locks | Optimistic versioning and retry | Popular sections are exactly where conflicts are common, so waiting is simpler than retrying. Cost: approvals for the same section queue up |
| Branch and bound | Greedy choice; a constraint solver library | Greedy can miss a valid plan. A library would hide the part this project is about. Cost: needs a time limit |
| Stored clash map | Compare times on each request | Fast for the generator. Cost: must be rebuilt when a section changes, in the same transaction |
| One `checkPlan` for preview, submission and approval | Rules repeated per screen | The three can never disagree. Cost: one server request per change in the builder |
| JWT in `sessionStorage` | `localStorage`; cookie | Gone when the tab closes, which suits shared lab computers, and needs no CSRF protection. Cost: readable by injected scripts, so the content security policy matters |
| React state and context | Redux | Only the session and term are shared. Cost: no shared cache between pages |
| Drafts may contain problems | Refuse to save them | Students can keep unfinished work. Rules apply at submission |

**Interface.** White rounded cards on a grey canvas, a pill-shaped page menu at the top and a slim
settings rail (theme, help, sign out) at the left. Each overview page has one blue card that says
where things stand: degree progress for students, the waiting queue for advisors, shortages for
administrators. On the timetable each course keeps its own soft colour; red is kept for problems and
always comes with words. There is a light and a dark theme; the first visit follows the computer's
setting. All colours are variables at the top of `client/src/index.css`, so the dark theme only
swaps values.

**Motion** is short (under half a second) and only marks a real change: the page menu's dark pill
slides to the new page, the dark theme opens as a circle from the toggle, dialogs fade in, and a
class fades into or out of its timetable slot. All of it is switched off when the computer asks for
reduced motion.

**Hold to confirm.** Submitting a plan, approving, rejecting, revoking, withdrawing and every delete
or deactivate need the button to be held for about a second (mouse, touch, or Space/Enter), with a
fill showing progress. A quick click does nothing, so these steps cannot happen by accident. A
screen reader's click confirms at once, because those users cannot hold; the dialog text still
explains what will happen.

## 7. Testing

`npm test` runs 54 tests: the engine and the PDF and name readers alone, and the API against a real PostgreSQL test database,
including simultaneous approvals, submissions and rule changes.

## 8. Limits and assumptions

- Transcripts come from the student: imported from a result card PDF or typed in. They can be edited, so the advisor compares them with the official record.
- Sections, teachers, times and rooms come from the department's Fall 2026 timetable PDF (see the README). Credit limits are set per term. The generator's weights are our own judgement (`WEIGHTS` in `generator.js`)
- Grades are assumed to run A to D with plus and minus, F being a fail. Only the latest grade per course is kept.
- Instructor and room double-booking is not checked, and there are no waiting lists or email messages.
