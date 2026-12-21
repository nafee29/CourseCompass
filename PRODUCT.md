# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

React (Vite), Tailwind CSS, React Router, Fetch API; Node.js with Express; PostgreSQL with Prisma ORM; JWT, bcrypt, Zod, Helmet; Jest. Fixed by the submitted project proposal. PostgreSQL runs from an npm package for local development (user's choice).

## Users

- Students (primary): at the start of a semester, working out which courses they may take, which sections fit together, and getting a valid plan approved.
- Academic advisors: reviewing submitted plans during registration weeks, wanting fewer repeated manual eligibility checks.
- Administrators / registrar office: maintaining courses, prerequisites, terms and sections; watching demand and seat shortages.
- Head of Department: uses demand reports to decide on opening extra sections.

## Product Purpose

Encode prerequisite, timetable-clash, credit-limit and seat rules once and apply them automatically. Success: no invalid registration can be submitted, a valid plan is generated whenever one exists, and seats are never over-allocated.

## Positioning

Prerequisites are stored as a directed graph with AND/OR groups, and the same rules drive eligibility, plan generation, approval and reporting.

## Operating Context

COMSATS University Islamabad, Computer Science department. Replaces comparing the scheme of studies, transcript and published timetable by hand, then asking an advisor. The project is demonstrated live and defended in a viva.

## Capabilities and Constraints

- FR1-FR9 and NFR1-NFR5 of the submitted proposal.
- Three roles: student, advisor, administrator.
- Terms carry min/max credits; the sample term uses 12 to 18 (user's choice).
- Must work at mobile and desktop widths.

## Brand Commitments

Name: CourseCompass. No logo or brand assets exist.

## Evidence on Hand

- Course codes, titles, credits and prerequisites from a real scheme of studies.
- No real timetable: sections, rooms, times, instructors and students are invented sample data and must be labelled as such.
- No testimonials, usage numbers or endorsement exist; never imply official COMSATS endorsement.

## Product Principles

1. Always say why: every blocked course, clash or rejected action names its cause.
2. Rules live on the server; the client only previews them.
3. One plan, one status, full history.
4. Sample data is labelled as sample data.
