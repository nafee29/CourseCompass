import { Link } from 'react-router-dom';
import { Alert, ButtonLink, Load, PageHead, Status } from '../components/ui';
import Timetable from '../components/Timetable';
import { byUsefulness, date, plural } from '../lib/format';
import { useSession } from '../lib/session';
import { useApi } from '../lib/useApi';
import { fixed, transcriptCgpa } from '../lib/grading';

const ORDER = { APPROVED: 0, SUBMITTED: 1, REJECTED: 2, DRAFT: 3 };

// What each heading of the scheme asks for, and how much of it is done.
function requirements(courses) {
  const groups = new Map();
  for (const c of courses) {
    if (c.group.requiredCount === 0) continue;
    const g = groups.get(c.group.id) || { name: c.group.name, rule: c.group.requiredCount, total: 0, passed: 0 };
    g.total += 1;
    if (c.status === 'PASSED') g.passed += 1;
    groups.set(c.group.id, g);
  }
  return [...groups.values()]
    .map((g) => ({ ...g, needed: g.rule ?? g.total, done: Math.min(g.passed, g.rule ?? g.total) }))
    .sort((a, b) => Number(a.done >= a.needed) - Number(b.done >= b.needed)); // unfinished first
}

// On the blue hero card, so its button uses the on-accent style.
function NextStep({ plan, courses }) {
  const go = (to, label) => <ButtonLink variant="onAccent" to={to} className="mt-4">{label}</ButtonLink>;
  if (plan?.status === 'APPROVED') return <p>Your plan is approved and your seats are reserved. There is nothing left to do this term.</p>;
  if (plan?.status === 'SUBMITTED') return <p>{plan.advisor.name} has your plan. Seats are reserved when it is approved.</p>;
  if (plan?.status === 'REJECTED') return <><p>{plan.approvals[0]?.advisor.name} returned your plan: “{plan.approvals[0]?.remarks}”</p>{go(`/builder/${plan.id}`, 'Revise the plan')}</>;
  if (plan) return <><p>“{plan.name}” is still a draft. Finish it and send it to your advisor.</p>{go(`/builder/${plan.id}`, 'Continue the plan')}</>;
  if (!courses.some((c) => c.grade)) return <><p>Record the courses you have completed. CourseCompass uses them to work out what you can take.</p>{go('/transcript', 'Fill in your transcript')}</>;
  const open = courses.filter((c) => c.status === 'ELIGIBLE' && c.sections && c.stillNeeded !== 0).length;
  return <><p>You can take {plural(open, 'course')} that {open === 1 ? 'counts' : 'count'} towards your degree this term. Build a plan from them, or let CourseCompass suggest one.</p>{go('/builder', 'Start a plan')}</>;
}

// "Spring 2026" -> a number that sorts semesters in the order they happened.
const termOrder = (term) => {
  const m = /(Spring|Summer|Fall)\s+(\d{4})/i.exec(term || '');
  return m ? Number(m[2]) * 3 + ['spring', 'summer', 'fall'].indexOf(m[1].toLowerCase()) : -1;
};

// CGPA from the transcript, shown on its own so it stands out, with the latest semester's GPA.
function CgpaCard() {
  const transcript = useApi('/transcript');
  if (!transcript.data) return <section className="card h-[212px] animate-pulse" aria-label="Loading" />;
  const entries = transcript.data;
  const record = transcriptCgpa(entries);
  const latestTerm = entries.filter((e) => e.grade !== 'P').map((e) => e.term).sort((a, b) => termOrder(b) - termOrder(a))[0];
  const latest = latestTerm && transcriptCgpa(entries.filter((e) => e.term === latestTerm));
  return (
    <section className="card h-full" aria-labelledby="cgpa">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="cgpa">CGPA</h2>
        <Link to={record.credits ? '/calculators?tab=cgpa' : '/transcript'} className="link text-sm">{record.credits ? 'Plan your next CGPA' : 'Add your result card'}</Link>
      </div>
      {record.credits ? (
        <>
          <p className="mt-3 flex items-baseline gap-2"><span className="text-[3.5rem] leading-none font-bold tracking-[-0.03em] text-accent-ink tabular-nums">{fixed(record.gpa)}</span><span className="text-muted">out of 4.00</span></p>
          <div className="mt-4 h-2 overflow-hidden rounded-full bg-panel" role="meter" aria-label="CGPA out of 4" aria-valuemin={0} aria-valuemax={4} aria-valuenow={Number(record.gpa.toFixed(2))}>
            <span className="block h-full rounded-full bg-accent" style={{ width: `${(record.gpa / 4) * 100}%` }} />
          </div>
          <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
            <div><dt className="text-muted">Credit hours</dt><dd className="text-lg font-semibold tabular-nums">{record.credits}</dd></div>
            {latest?.credits > 0 && <div><dt className="text-muted">{latestTerm} GPA</dt><dd className="text-lg font-semibold tabular-nums">{fixed(latest.gpa)}</dd></div>}
          </dl>
        </>
      ) : <p className="mt-3 text-muted">Your CGPA appears here once your transcript has graded courses. Upload your result card on the Transcript page to fill it in.</p>}
    </section>
  );
}

function WorthTaking({ courses }) {
  const list = courses.filter((c) => c.status === 'ELIGIBLE' && c.sections > 0 && c.stillNeeded !== 0).sort(byUsefulness).slice(0, 6);
  if (!list.length) return null;
  return (
    <section className="card">
      <h2>Worth taking first</h2>
      <table className="data">
        <thead><tr><th>Course</th><th className="hidden sm:table-cell">Requirement</th><th>Credits</th><th>Opens up</th></tr></thead>
        <tbody>{list.map((c) => <tr key={c.id}><td><strong>{c.code}</strong> {c.title}</td><td className="hidden sm:table-cell">{c.group.name}</td><td>{c.creditHours}</td><td>{c.unlocks ? plural(c.unlocks, 'course') : 'None'}</td></tr>)}</tbody>
      </table>
    </section>
  );
}

export default function Overview() {
  const { user, term } = useSession();
  const eligibility = useApi(term && `/eligibility?termId=${term.id}`);
  const plans = useApi('/plans');
  if (!term) return <><PageHead title={`Hello, ${user.name.split(' ')[0]}`} /><Alert tone="info">No term has been set up yet. The department will publish one before registration.</Alert></>;

  return (
    <>
      <PageHead title={`Hello, ${user.name.split(' ')[0]}`}>
        Registration for {term.name} {term.isOpen ? `is open until ${date(term.registrationClose)}` : new Date(term.registrationOpen) > new Date() ? `opens on ${date(term.registrationOpen)}` : `closed on ${date(term.registrationClose)}`}. Plans need {term.minCredits} to {term.maxCredits} credit hours.
      </PageHead>
      <Load query={plans}>{(allPlans) => (
        <Load query={eligibility}>{(courses) => {
          const plan = allPlans.filter((p) => p.termId === term.id).sort((a, b) => ORDER[a.status] - ORDER[b.status])[0];
          const rows = requirements(courses);
          const needed = rows.reduce((n, g) => n + g.needed, 0);
          const done = rows.reduce((n, g) => n + g.done, 0);
          const credits = courses.filter((c) => c.status === 'PASSED').reduce((n, c) => n + c.creditHours, 0);
          return (
            // Narrow screens stack: progress, CGPA, the rest, requirements. Wide screens put CGPA beside
            // progress and requirements beside the rest.
            <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
                <section className="hero min-w-0 xl:col-start-1 xl:row-start-1 xl:self-stretch" aria-labelledby="progress">
                  <div className="grid gap-x-10 gap-y-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
                    <div>
                      <h2 id="progress" className="text-white">Degree progress</h2>
                      <p className="mt-4 flex flex-wrap items-baseline gap-x-2.5"><span className="text-[3.25rem] leading-none font-bold tracking-[-0.03em] tabular-nums">{done}</span><span className="text-lg text-on-accent-muted">of {needed} required courses passed</span></p>
                      <div className="meter mt-5" role="progressbar" aria-label="Required courses passed" aria-valuemin={0} aria-valuemax={needed} aria-valuenow={done}><span style={{ width: `${needed ? (done / needed) * 100 : 0}%` }} /></div>
                      <p className="mt-2.5 text-sm text-on-accent-muted">{credits} credit hours passed so far.</p>
                    </div>
                    <div className="md:border-l md:border-white/25 md:pl-10">
                      <div className="mb-2 flex flex-wrap items-center gap-3"><h2 className="text-white">{plan ? <Link to={`/plans/${plan.id}`} className="underline decoration-white/40 underline-offset-4 hover:decoration-white">{plan.name}</Link> : 'Next step'}</h2>{plan && <Status value={plan.status} />}</div>
                      <div className="max-w-[60ch] text-[#f3f6ff]"><NextStep plan={plan} courses={courses} /></div>
                    </div>
                  </div>
                </section>
                <div className="xl:col-start-2 xl:row-start-1 xl:self-stretch"><CgpaCard /></div>
                <div className="min-w-0 space-y-5 empty:hidden xl:col-start-1 xl:row-start-2">
                  {!plan && courses.some((c) => c.grade) && <WorthTaking courses={courses} />}
                  {plan?.items.length > 0 && <section className="card"><Timetable sections={plan.items.map((i) => i.section)} /></section>}
                </div>
              <section className="card xl:col-start-2 xl:row-start-2">
                <h2>Degree requirements</h2>
                <table className="data">
                  <thead><tr><th>Requirement</th><th className="text-right">Courses passed</th></tr></thead>
                  <tbody>{rows.map((g) => (
                    <tr key={g.name}><td>{g.name}</td><td className={`text-right whitespace-nowrap ${g.done >= g.needed ? 'font-semibold text-good' : ''}`}>{g.done >= g.needed ? 'Complete' : `${g.done} of ${g.needed}`}</td></tr>
                  ))}</tbody>
                </table>
              </section>
            </div>
          );
        }}</Load>
      )}</Load>
    </>
  );
}
