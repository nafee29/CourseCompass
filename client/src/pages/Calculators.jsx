import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus, Trash2 } from 'lucide-react';
import { Button, Input, PageHead, Select } from '../components/ui';
import {
  GRADE_POINTS, LETTERS, bandOf, cgpaAfter, coursePercent, fixed, gpaOf, labPercent, labShare, letterFor, percentOf, theoryPercent, transcriptCgpa,
} from '../lib/grading';
import { useApi } from '../lib/useApi';

const TABS = { marks: 'Internal marks', gpa: 'GPA', cgpa: 'CGPA' };
let nextId = 1;
const row = () => ({ id: nextId++, obtained: '', total: '' });
const rows = (n) => Array.from({ length: n }, row);
const newCourse = (name = '', credits = 3, hasLab = false) => ({
  id: nextId++, name, credits, hasLab,
  theory: { quizzes: rows(4), assignments: rows(4), mid: row(), final: row() },
  lab: { assignments: rows(4), mid: row(), final: row() },
});
const num = (v) => (v === '' || !Number.isFinite(Number(v)) ? null : Number(v));

// ---- Shared pieces -------------------------------------------------------------------------

function Result({ label, value, children }) {
  return (
    <div className="card lg:sticky lg:top-24" aria-live="polite">
      <p className="text-sm font-semibold text-muted">{label}</p>
      <p className="mt-1 text-[3rem] leading-none font-bold tracking-[-0.03em] tabular-nums">{value}</p>
      <div className="mt-3 space-y-1.5 text-sm text-muted">{children}</div>
    </div>
  );
}

// Your recorded CGPA, from the Transcript page.
function useRecord() {
  const transcript = useApi('/transcript');
  return transcript.data ? transcriptCgpa(transcript.data) : null;
}

function WithRecord({ record, credits, gpa }) {
  if (!record?.credits || gpa == null || !credits) return null;
  return <p>With your transcript ({record.credits} credits, CGPA {fixed(record.gpa)}) your CGPA would become <strong className="text-ink">{fixed(cgpaAfter(record.credits, record.gpa, credits, gpa))}</strong>.</p>;
}

// ---- Internal marks ------------------------------------------------------------------------

function MarkRow({ label, value, onChange, onRemove }) {
  const over = num(value.obtained) != null && num(value.total) != null && num(value.obtained) > num(value.total);
  return (
    <div className="flex items-center gap-2">
      <span className="w-24 shrink-0 text-sm">{label}</span>
      <input type="number" min="0" step="any" inputMode="decimal" aria-label={`${label} marks obtained`} placeholder="Got" value={value.obtained}
        onChange={(e) => onChange({ ...value, obtained: e.target.value })} className={`ctl !min-h-10 w-full min-w-0 ${over ? '!border-bad' : ''}`} />
      <span className="text-muted" aria-hidden>/</span>
      <input type="number" min="0" step="any" inputMode="decimal" aria-label={`${label} total marks`} placeholder="Out of" value={value.total}
        onChange={(e) => onChange({ ...value, total: e.target.value })} className="ctl !min-h-10 w-full min-w-0" />
      {onRemove ? <button type="button" onClick={onRemove} aria-label={`Remove ${label}`} className="press grid size-9 shrink-0 place-items-center rounded-full text-muted hover:bg-bad-soft hover:text-bad"><Trash2 size={16} aria-hidden /></button> : <span className="size-9 shrink-0" />}
    </div>
  );
}

function MarkGroup({ title, weight, list, onChange, label }) {
  return (
    <fieldset className="space-y-2">
      <legend className="mb-1.5 flex w-full items-baseline justify-between gap-2 font-semibold">{title}<span className="text-sm font-normal text-muted">{weight}, {fixed(percentOf(list))}%</span></legend>
      {list.map((r, i) => (
        <MarkRow key={r.id} label={`${label} ${i + 1}`} value={r} onChange={(v) => onChange(list.map((x) => (x.id === r.id ? v : x)))}
          onRemove={list.length > 1 ? () => onChange(list.filter((x) => x.id !== r.id)) : null} />
      ))}
      <button type="button" className="link inline-flex min-h-9 items-center gap-1 text-sm" onClick={() => onChange([...list, row()])}><Plus size={15} aria-hidden />Add {label.toLowerCase()}</button>
    </fieldset>
  );
}

function Exam({ title, weight, value, onChange }) {
  return (
    <fieldset>
      <legend className="mb-1.5 flex w-full items-baseline justify-between gap-2 font-semibold">{title}<span className="text-sm font-normal text-muted">{weight}, {fixed(percentOf([value]))}%</span></legend>
      <MarkRow label={title} value={value} onChange={onChange} />
    </fieldset>
  );
}

// A course counts towards the semester GPA once any of its marks are entered.
const entered = (c) => [c.theory.quizzes, c.theory.assignments, [c.theory.mid, c.theory.final], ...(c.hasLab ? [c.lab.assignments, [c.lab.mid, c.lab.final]] : [])]
  .flat().some((r) => r.obtained !== '' || r.total !== '');

const courseResult = (c) => {
  const theory = theoryPercent(c.theory);
  const percent = coursePercent(c.credits, theory, c.hasLab ? labPercent(c.lab) : null);
  const letter = letterFor(percent);
  return { percent, letter, points: GRADE_POINTS[letter] };
};

function MarksCourse({ course, onChange, onRemove, single }) {
  const set = (patch) => onChange({ ...course, ...patch });
  const setTheory = (patch) => set({ theory: { ...course.theory, ...patch } });
  const setLab = (patch) => set({ lab: { ...course.lab, ...patch } });
  const result = courseResult(course);
  const share = Math.round(labShare(course.credits) * 100);
  return (
    <section className="card" aria-label={course.name || 'Course'}>
      <div className="flex flex-wrap items-end gap-3">
        <Input label="Course" className="min-w-[12rem] flex-1" placeholder="e.g. Web Technologies" value={course.name} onChange={(e) => set({ name: e.target.value })} />
        <Select label="Credit hours" className="w-32" value={course.credits} onChange={(e) => set({ credits: Number(e.target.value) })}>{[1, 2, 3, 4].map((n) => <option key={n} value={n}>{n}</option>)}</Select>
        <label className="flex min-h-11 items-center gap-2.5"><input type="checkbox" className="size-4.5" checked={course.hasLab} onChange={(e) => set({ hasLab: e.target.checked })} />Has a lab</label>
        {!single && <button type="button" onClick={onRemove} aria-label={`Remove ${course.name || 'this course'}`} className="press grid size-11 place-items-center rounded-full text-muted hover:bg-bad-soft hover:text-bad"><Trash2 size={18} aria-hidden /></button>}
      </div>

      <div className={`mt-5 grid gap-6 ${course.hasLab ? 'md:grid-cols-2' : ''}`}>
        <div className="space-y-4">
          <h3>Theory{course.hasLab && <span className="font-normal text-muted"> ({100 - share}% of the course)</span>}</h3>
          <MarkGroup title="Quizzes" weight="15%" label="Quiz" list={course.theory.quizzes} onChange={(quizzes) => setTheory({ quizzes })} />
          <MarkGroup title="Assignments" weight="10%" label="Assignment" list={course.theory.assignments} onChange={(assignments) => setTheory({ assignments })} />
          <Exam title="Midterm" weight="25%" value={course.theory.mid} onChange={(mid) => setTheory({ mid })} />
          <Exam title="Final" weight="50%" value={course.theory.final} onChange={(final) => setTheory({ final })} />
        </div>
        {course.hasLab && (
          <div className="space-y-4 md:border-l md:border-line md:pl-6">
            <h3>Lab <span className="font-normal text-muted">({share}% of the course)</span></h3>
            <MarkGroup title="Lab assignments" weight="25%" label="Lab task" list={course.lab.assignments} onChange={(assignments) => setLab({ assignments })} />
            <Exam title="Lab midterm" weight="25%" value={course.lab.mid} onChange={(mid) => setLab({ mid })} />
            <Exam title="Lab final" weight="50%" value={course.lab.final} onChange={(final) => setLab({ final })} />
          </div>
        )}
      </div>

      <p className="mt-5 flex flex-wrap items-baseline gap-x-4 gap-y-1 border-t border-line pt-4">
        <span><strong className="text-xl tabular-nums">{result.percent.toFixed(1)}</strong><span className="text-muted"> / 100</span></span>
        <span>Grade <strong>{result.letter}</strong> <span className="text-muted">({bandOf(result.letter)})</span></span>
        <span>Grade points <strong className="tabular-nums">{fixed(result.points)}</strong></span>
      </p>
    </section>
  );
}

function MarksCalculator({ studying, record }) {
  const [courses, setCourses] = useState(() => (studying?.length
    ? studying.map((s) => newCourse(`${s.course.code} ${s.course.title}`, s.course.creditHours, s.course.type === 'THEORY_LAB'))
    : [newCourse()]));
  const counted = courses.filter(entered);
  const { credits, gpa } = gpaOf(counted.map((c) => ({ credits: c.credits, points: courseResult(c).points })));
  return (
    <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
      <div className="space-y-5">
        <p className="text-muted">Enter the marks you have, each as obtained out of total. Anything left empty counts as zero, so the result rises as you fill in more.{studying?.length > 0 && ' Your current courses from the result card are already listed.'}</p>
        {courses.map((c) => (
          <MarksCourse key={c.id} course={c} single={courses.length === 1}
            onChange={(next) => setCourses(courses.map((x) => (x.id === c.id ? next : x)))}
            onRemove={() => setCourses(courses.filter((x) => x.id !== c.id))} />
        ))}
        <Button variant="plain" onClick={() => setCourses([...courses, newCourse()])}><Plus size={17} aria-hidden />Add a course</Button>
      </div>
      <Result label="Semester GPA from these marks" value={fixed(gpa)}>
        <p>{counted.length ? `${credits} credit hours across the ${counted.length === 1 ? 'course' : `${counted.length} courses`} with marks entered${counted.length < courses.length ? `; ${courses.length - counted.length} without marks yet ${courses.length - counted.length === 1 ? 'is' : 'are'} left out` : ''}.` : 'Enter some marks to see your GPA.'}</p>
        <WithRecord record={record} credits={credits} gpa={gpa} />
        <p>Theory: quizzes 15%, assignments 10%, midterm 25%, final 50%. Lab: assignments 25%, midterm 25%, final 50%.</p>
      </Result>
    </div>
  );
}

// ---- GPA ---------------------------------------------------------------------------------

const gpaRow = (name = '', credits = 3, grade = '') => ({ id: nextId++, name, credits, grade });

function GpaCalculator({ studying, record }) {
  const [list, setList] = useState(() => (studying?.length ? studying.map((s) => gpaRow(`${s.course.code} ${s.course.title}`, s.course.creditHours)) : [gpaRow(), gpaRow(), gpaRow(), gpaRow()]));
  const set = (id, patch) => setList(list.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const { credits, gpa } = gpaOf(list.filter((r) => r.grade).map((r) => ({ credits: r.credits, points: GRADE_POINTS[r.grade] })));
  return (
    <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
      <section className="card">
        <p className="mb-4 text-muted">Choose the grade you expect in each course. GPA is the average of grade points, weighted by credit hours.</p>
        <ul className="space-y-3">
          {list.map((r, i) => (
            <li key={r.id} className="grid grid-cols-[1fr_1fr_44px] items-end gap-2 sm:grid-cols-[minmax(0,1fr)_90px_120px_44px] sm:gap-3">
              <Input className="col-span-3 sm:col-span-1" label={i === 0 ? 'Course' : undefined} aria-label={i ? `Course ${i + 1}` : undefined} placeholder={`Course ${i + 1}`} value={r.name} onChange={(e) => set(r.id, { name: e.target.value })} />
              <Select label={i === 0 ? 'Credits' : undefined} aria-label={i ? `Credits of course ${i + 1}` : undefined} value={r.credits} onChange={(e) => set(r.id, { credits: Number(e.target.value) })}>{[1, 2, 3, 4].map((n) => <option key={n} value={n}>{n}</option>)}</Select>
              <Select label={i === 0 ? 'Grade' : undefined} aria-label={i ? `Grade of course ${i + 1}` : undefined} value={r.grade} onChange={(e) => set(r.id, { grade: e.target.value })}>
                <option value="">–</option>{LETTERS.map((g) => <option key={g} value={g}>{g} ({fixed(GRADE_POINTS[g])})</option>)}
              </Select>
              <button type="button" disabled={list.length === 1} onClick={() => setList(list.filter((x) => x.id !== r.id))} aria-label={`Remove course ${i + 1}`} className="press grid size-11 place-items-center rounded-full text-muted hover:bg-bad-soft hover:text-bad disabled:invisible"><Trash2 size={18} aria-hidden /></button>
            </li>
          ))}
        </ul>
        <Button variant="plain" className="mt-4" onClick={() => setList([...list, gpaRow()])}><Plus size={17} aria-hidden />Add a course</Button>
      </section>
      <Result label="Semester GPA" value={fixed(gpa)}>
        <p>{credits ? `${credits} credit hours graded.` : 'Choose a grade to see your GPA.'}</p>
        <WithRecord record={record} credits={credits} gpa={gpa} />
      </Result>
    </div>
  );
}

// ---- CGPA --------------------------------------------------------------------------------

function CgpaCalculator({ record }) {
  const [form, setForm] = useState(() => ({
    credits: record?.credits ? String(record.credits) : '', cgpa: record?.gpa != null ? record.gpa.toFixed(2) : '', semCredits: '', semGpa: '',
  }));
  const set = (name) => (e) => setForm({ ...form, [name]: e.target.value });
  const values = { credits: num(form.credits), cgpa: num(form.cgpa), semCredits: num(form.semCredits), semGpa: num(form.semGpa) };
  const problems = {
    cgpa: values.cgpa != null && (values.cgpa < 0 || values.cgpa > 4) && 'Between 0 and 4.',
    semGpa: values.semGpa != null && (values.semGpa < 0 || values.semGpa > 4) && 'Between 0 and 4.',
    credits: values.credits != null && values.credits < 0 && 'Cannot be negative.',
    semCredits: values.semCredits != null && values.semCredits < 0 && 'Cannot be negative.',
  };
  const ready = Object.values(values).every((v) => v != null) && !Object.values(problems).some(Boolean);
  const result = ready ? cgpaAfter(values.credits, values.cgpa, values.semCredits, values.semGpa) : null;
  return (
    <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
      <section className="card">
        <p className="mb-4 text-muted">{record?.credits ? 'Your credits and CGPA so far are filled in from your transcript. Add this semester’s credits and GPA.' : 'Enter your credits and CGPA so far, then this semester’s credits and GPA.'}</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Credit hours so far" type="number" min="0" inputMode="numeric" value={form.credits} onChange={set('credits')} error={problems.credits || undefined} />
          <Input label="CGPA so far" type="number" min="0" max="4" step="0.01" inputMode="decimal" value={form.cgpa} onChange={set('cgpa')} error={problems.cgpa || undefined} />
          <Input label="This semester’s credit hours" type="number" min="0" inputMode="numeric" value={form.semCredits} onChange={set('semCredits')} error={problems.semCredits || undefined} />
          <Input label="This semester’s GPA" type="number" min="0" max="4" step="0.01" inputMode="decimal" value={form.semGpa} onChange={set('semGpa')} error={problems.semGpa || undefined} hint="Work it out on the GPA tab" />
        </div>
      </section>
      <Result label="New CGPA" value={fixed(result)}>
        {ready ? <p className="tabular-nums">({values.credits} × {fixed(values.cgpa)} + {values.semCredits} × {fixed(values.semGpa)}) ÷ {values.credits + values.semCredits} = {fixed(result)}</p>
          : <p>CGPA = (credits so far × CGPA + semester credits × semester GPA) ÷ all credits.</p>}
      </Result>
    </div>
  );
}

// ---- Page --------------------------------------------------------------------------------

export default function Calculators() {
  const [params, setParams] = useSearchParams();
  const tab = TABS[params.get('tab')] ? params.get('tab') : 'marks';
  const record = useRecord();
  const studying = useApi('/studying');
  const ready = record !== null || studying.error;
  return (
    <>
      <PageHead title="Calculators">Internal marks, semester GPA and CGPA, using COMSATS grading: A from 85, A- from 80, B+ from 75, down to D from 50.</PageHead>
      <div role="group" aria-label="Calculator" className="tabs mb-5 inline-grid grid-cols-3">
        {Object.entries(TABS).map(([key, label]) => <button key={key} type="button" aria-pressed={tab === key} onClick={() => setParams({ tab: key }, { replace: true })} className="press px-4">{label}</button>)}
      </div>
      {!ready || (!studying.data && !studying.error) ? <div className="card h-40 animate-pulse" aria-label="Loading" /> : (
        <>
          {tab === 'marks' && <MarksCalculator studying={studying.data} record={record} />}
          {tab === 'gpa' && <GpaCalculator studying={studying.data} record={record} />}
          {tab === 'cgpa' && <CgpaCalculator record={record} />}
        </>
      )}
    </>
  );
}
