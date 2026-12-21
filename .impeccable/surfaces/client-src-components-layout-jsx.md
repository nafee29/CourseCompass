---
version: 1
slug: "client-src-components-layout-jsx"
primary_target: "client/src/components/Layout.jsx"
related_targets: ["client/src/index.css"]
---

# Surface brief: CourseCompass app shell and pages

Scope: whole client (all roles). Mode: Operate. Audience: students, advisors, admins; demoed live in a viva on a projector.
Job: same features and copy; replace the "department noticeboard" look with the user's reference dashboard (light grey canvas, white rounded cards, pill top nav, icon rail).
Constraints: keep every route, feature, string and rule; status colours keep meaning; reduced motion respected; WCAG AA contrast in both themes.

## Direction contract

THESIS: A calm planning desk where one violet card per overview page says where you stand, and everything else is quiet white cards on grey; refuses the sidebar-of-links admin template.

OWN-WORLD: Grey canvas #EEEEF2, white cards with 22px corners and no borders, near-black active pill, one violet (#5a3ee0) accent field per overview, pastel per-course timetable blocks, Archivo throughout, dark theme that inverts the pill to white.

STORY: A student sees degree progress and the next step, builds a clash-free timetable, and holds a button to submit; an advisor holds to approve; an admin reads shortages.

FIRST VIEWPORT: Top bar of three pills (mark+name, page nav with sliding dark pill, user); slim icon rail at left (theme, help, sign out); greeting heading; violet hero card spanning two thirds with credits passed, a progress bar and the next-step button.

FORM: Reference-dashboard form pinned by the user's clip. seed: none (pinned) "make the course compass one something like that".

FINISH: "unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance"

Motion grammar: sliding nav pill (280ms ease-out-expo), circular theme reveal from the toggle (450ms), dialog fade+scale (160ms), button press scale 0.97, timetable block fade in/out (180ms), card hover lift (160ms). Signature interaction: hold-to-confirm (900ms fill) on approve, submit, reject and every destructive confirm.
