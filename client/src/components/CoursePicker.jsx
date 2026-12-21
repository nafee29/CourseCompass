import { useState } from 'react';
import { ArrowLeftRight, ExternalLink, Plus } from 'lucide-react';
import { Button, Empty, Input } from './ui';
import { byUsefulness, sectionsClash, slotText } from '../lib/format';

const TAKEABLE = ['ELIGIBLE', 'ELIGIBLE_WITH'];
// Opens the teacher's own page on CUI Rank, the student review site for COMSATS Islamabad.
function ReviewLink({ name, url }) {
  if (name === 'To be announced') return null;
  return url ? (
    <a href={url} target="_blank" rel="noopener noreferrer" className="link mt-2.5 inline-flex items-center gap-1.5 text-sm font-semibold">
      Read reviews of {name} on CUI Rank<ExternalLink size={14} aria-hidden /><span className="sr-only">(opens in a new tab)</span>
    </a>
  ) : (
    <p className="mt-2.5 text-sm text-muted">{name} has no page on CUI Rank yet. <a href="https://www.cuirank.me/search" target="_blank" rel="noopener noreferrer" className="link">Search CUI Rank<span className="sr-only"> (opens in a new tab)</span></a></p>
  );
}

const lab = (s) => (s.labInstructor && s.labInstructor !== s.instructor ? `, lab ${s.labInstructor === 'TA' ? 'by a teaching assistant' : s.labInstructor}` : '');

// After a course is opened: pick one of the teachers who teach it, then one of their sections.
// With `current` (a section already in the plan) it switches that course to another class instead.
export function TeacherSections({ course, sections, chosen, onAdd, onPreview, current }) {
  const teachers = [...new Set(sections.map((s) => s.instructor))].sort((a, b) => (a === 'To be announced') - (b === 'To be announced') || a.localeCompare(b));
  const [teacher, setTeacher] = useState(current?.instructor ?? (teachers.length === 1 ? teachers[0] : null));
  const shown = sections.filter((s) => s.instructor === teacher);
  return (
    <div className="px-2 pb-3">
      <p id={`teachers-${course.id}`} className="mb-2 text-sm font-semibold">{teachers.length === 1 ? 'Taught by' : `Choose a teacher (${teachers.length} teach ${course.code})`}</p>
      <div role="group" aria-labelledby={`teachers-${course.id}`} className="flex flex-wrap gap-1.5">
        {teachers.map((t) => {
          const count = sections.filter((s) => s.instructor === t).length;
          return (
            <button key={t} type="button" aria-pressed={teacher === t} onClick={() => setTeacher(t)}
              className={`press rounded-full border px-3 py-1.5 text-sm transition-colors duration-150 ${teacher === t ? 'border-strong bg-strong text-on-strong' : 'border-edge hover:bg-panel'}`}>
              {t}<span className={teacher === t ? 'opacity-75' : 'text-muted'}> · {count}</span>
            </button>
          );
        })}
      </div>
      {!teacher && <p className="mt-2 text-sm text-muted">Pick a teacher to see their classes and times.</p>}
      {teacher && <ReviewLink name={teacher} url={shown[0]?.reviewUrl} />}
      <ul className="mt-3 space-y-2">
        {shown.map((s) => {
          const clashes = chosen.filter((x) => x !== current && sectionsClash(x, s));
          const left = s.capacity - s.enrolledCount;
          return (
            <li key={s.id} className="block-in flex items-start gap-3 rounded-ctl bg-panel p-3" onMouseEnter={() => onPreview(s)} onMouseLeave={() => onPreview(null)} onFocus={() => onPreview(s)} onBlur={() => onPreview(null)}>
              <div className="min-w-0 flex-1 text-sm">
                <p className="font-semibold">Class {s.name}<span className="font-normal text-muted">{lab(s)}</span>{s.labReviewUrl && s.labInstructor !== s.instructor && <> <a href={s.labReviewUrl} target="_blank" rel="noopener noreferrer" className="link font-normal" aria-label={`Reviews of ${s.labInstructor} on CUI Rank (opens in a new tab)`}>reviews</a></>}</p>
                <p>{s.slots.map((x) => `${slotText(x)}${x.kind === 'LAB' ? ' lab' : ''}`).join(', ')}</p>
                <p className={left < 1 ? 'font-semibold text-bad' : 'text-muted'}>{left < 1 ? 'Full' : `${left} of ${s.capacity} seats left`}</p>
                {clashes.length > 0 && <p className="font-semibold text-bad">Clashes with {clashes.map((x) => x.course.code).join(', ')}</p>}
              </div>
              {current?.id === s.id
                ? <span className="shrink-0 rounded-full bg-accent-soft px-3 py-1.5 text-sm font-semibold text-accent-ink">In your plan</span>
                : <Button small variant="plain" aria-label={`${current ? 'Switch' : 'Add'} ${course.code} to ${s.instructor}, class ${s.name}`} onClick={() => { onAdd(s); onPreview(null); }}>{current ? <ArrowLeftRight size={16} aria-hidden /> : <Plus size={16} aria-hidden />}{current ? 'Switch' : 'Add'}</Button>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

// Browse courses and add sections. Hovering or focusing a section previews it on the timetable.
export default function CoursePicker({ courses, sections, chosen, onAdd, onPreview }) {
  const [search, setSearch] = useState('');
  const [showBlocked, setShowBlocked] = useState(false);
  const [openId, setOpenId] = useState(null);
  const inPlan = new Set(chosen.map((s) => s.courseId));
  const words = search.trim().toLowerCase();
  const list = courses.filter((c) => c.sections && !inPlan.has(c.id) && (showBlocked ? c.status === 'BLOCKED' : TAKEABLE.includes(c.status)) && `${c.code} ${c.title}`.toLowerCase().includes(words))
    .sort(byUsefulness);

  return (
    <div>
      <Input label="Find a course" type="search" placeholder="Code or title" value={search} onChange={(e) => setSearch(e.target.value)} />
      <label className="mt-2 flex min-h-10 items-center gap-2.5"><input type="checkbox" className="size-4.5" checked={showBlocked} onChange={(e) => setShowBlocked(e.target.checked)} />Show courses I cannot take yet</label>
      {!list.length && <div className="mt-3"><Empty title="No courses found">{words ? 'Try another code or title.' : 'Every offered course of this kind is in your plan.'}</Empty></div>}
      <ul className="mt-2 max-h-[560px] overflow-y-auto border-t border-line pr-1">
        {list.map((c) => {
          const open = openId === c.id;
          return (
            <li key={c.id} className="border-b border-line">
              <button type="button" aria-expanded={open} onClick={() => setOpenId(open ? null : c.id)} className="w-full rounded-ctl px-2 py-2.5 text-left transition-colors duration-150 hover:bg-panel">
                <span className="flex justify-between gap-3"><span><strong>{c.code}</strong> {c.title}</span><span className="shrink-0 text-muted">{c.creditHours} cr</span></span>
                {c.needs.length > 0 && <span className={`block text-sm ${c.status === 'BLOCKED' ? 'font-medium text-bad' : 'text-muted'}`}>{c.status === 'BLOCKED' ? 'Needs' : 'Take with'} {c.needs.join(' and ')}</span>}
              </button>
              {open && <TeacherSections course={c} sections={sections.filter((s) => s.courseId === c.id)} chosen={chosen} onAdd={onAdd} onPreview={onPreview} />}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
