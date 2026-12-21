import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Trash2 } from 'lucide-react';
import { Alert, Button, ButtonLink, Confirm, Empty, Input, Load, PageHead, Select, TermSelect } from '../components/ui';
import { api } from '../lib/api';
import { DAYS, slotText, time, toMinutes } from '../lib/format';
import { useSession } from '../lib/session';
import { useApi } from '../lib/useApi';

export function SectionList() {
  const { term } = useSession();
  const [params, setParams] = useSearchParams();
  const search = params.get('search') || '';
  const query = useApi(term && `/sections?termId=${term.id}`);
  if (!term) return <><PageHead title="Sections" /><Empty title="Create a term first">Sections belong to a term. <Link className="link" to="/terms">Go to terms</Link></Empty></>;
  return (
    <>
      <PageHead title="Sections" action={<div className="flex items-end gap-3"><TermSelect /><ButtonLink to="/sections/new">New section</ButtonLink></div>}>Offered in {term.name}, with weekly times and seats.</PageHead>
      <section className="card">
      <Input label="Search" type="search" className="mb-5 max-w-sm" placeholder="Course, teacher, class or room" value={search} onChange={(e) => setParams(e.target.value ? { search: e.target.value } : {}, { replace: true })} />
      <Load query={query} rows={8}>{(sections) => {
        const words = search.trim().toLowerCase();
        const list = sections.filter((s) => `${s.course.code} ${s.course.title} ${s.name} ${s.instructor} ${s.labInstructor || ''} ${s.room}`.toLowerCase().includes(words));
        return !list.length ? <Empty title="No sections found">{words ? 'Try another search.' : 'Add the first section of this term.'}</Empty> : (
          <table className="data">
            <thead><tr><th>Section</th><th className="hidden md:table-cell">Teacher</th><th className="hidden sm:table-cell">Times</th><th className="text-right">Seats taken</th></tr></thead>
            <tbody>{list.map((s) => (
              <tr key={s.id}>
                <td><Link className="link" to={`/sections/${s.id}`}>{s.course.code} {s.name}</Link> {s.course.title}</td>
                <td className="hidden md:table-cell">{s.instructor}{s.labInstructor && s.labInstructor !== s.instructor && <span className="block text-sm text-muted">Lab: {s.labInstructor}</span>}<span className="block text-sm text-muted">{s.room}</span></td>
                <td className="hidden sm:table-cell">{s.slots.map((x) => <span key={x.id} className="block whitespace-nowrap">{slotText(x)}{x.kind === 'LAB' && ' lab'}</span>)}</td>
                <td className={`text-right whitespace-nowrap ${s.enrolledCount >= s.capacity ? 'font-semibold text-bad' : ''}`}>{s.enrolledCount} of {s.capacity}</td>
              </tr>
            ))}</tbody>
          </table>
        );
      }}</Load>
      </section>
    </>
  );
}

const newSlot = () => ({ key: Math.random(), day: 1, startTime: '08:30', endTime: '10:00', kind: 'LECTURE', room: '' });

function validate(form, slots) {
  const found = {};
  if (!form.courseId) found.courseId = 'Choose a course.';
  if (!form.name.trim()) found.name = 'Enter a section name.';
  if (form.instructor.trim().length < 2) found.instructor = 'Enter the teacher.';
  if (!form.room.trim()) found.room = 'Enter a room.';
  if (!(Number(form.capacity) >= 1)) found.capacity = 'Capacity must be at least 1.';
  if (!slots.length) found.slots = 'Add at least one weekly time.';
  else if (slots.some((s) => !s.startTime || !s.endTime || s.startTime >= s.endTime)) found.slots = 'Every time must have a start and a later end.';
  return found;
}

function SectionForm({ section, courses, term }) {
  const navigate = useNavigate();
  const { notify } = useSession();
  const [form, setForm] = useState(section
    ? { courseId: section.courseId, name: section.name, instructor: section.instructor, labInstructor: section.labInstructor || '', room: section.room, capacity: section.capacity }
    : { courseId: '', name: '', instructor: '', labInstructor: '', room: '', capacity: 50 });
  const [slots, setSlots] = useState(() => (section
    ? section.slots.map((s) => ({ key: s.id, day: s.day, kind: s.kind, startTime: time(s.startTime), endTime: time(s.endTime), room: s.room || '' }))
    : [newSlot()]));
  const [errors, setErrors] = useState({});
  const [failure, setFailure] = useState('');
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState(false);
  const field = (name) => ({
    name, value: form[name], error: errors[name],
    onChange: (e) => { setForm({ ...form, [name]: e.target.value }); setErrors({ ...errors, [name]: undefined }); },
  });
  const setSlot = (key, patch) => setSlots(slots.map((s) => (s.key === key ? { ...s, ...patch } : s)));
  const reserved = section?.enrolledCount || 0;

  async function save(e) {
    e.preventDefault();
    const found = validate(form, slots);
    setErrors(found);
    setFailure('');
    if (Object.keys(found).length) return;
    setBusy(true);
    const body = {
      courseId: Number(form.courseId), termId: section?.termId ?? term.id,
      name: form.name, instructor: form.instructor, labInstructor: form.labInstructor.trim() || null, room: form.room, capacity: Number(form.capacity),
      slots: slots.map((s) => ({ day: Number(s.day), startTime: toMinutes(s.startTime), endTime: toMinutes(s.endTime), kind: s.kind, room: s.room })),
    };
    try {
      const saved = section ? await api.put(`/sections/${section.id}`, body) : await api.post('/sections', body);
      notify(`${saved.course.code} ${saved.name} saved.`);
      navigate(`/sections?search=${saved.course.code}`);
      return;
    } catch (err) { setErrors(err.fields || {}); setFailure(err.message); }
    setBusy(false);
  }

  async function remove() {
    try { await api.del(`/sections/${section.id}`); notify('Section deleted.'); navigate('/sections'); } catch (err) { setFailure(err.message); setRemoving(false); }
  }

  return (
    <form onSubmit={save} noValidate className="card max-w-[860px]">
      <Alert className="mb-5">{failure}</Alert>
      <div className="grid gap-4 sm:grid-cols-6">
        <Select label="Course" className="sm:col-span-4" disabled={!!section} {...field('courseId')}>
          <option value="">Choose a course</option>
          {courses.filter((c) => c.active || c.id === section?.courseId).map((c) => <option key={c.id} value={c.id}>{c.code} {c.title}</option>)}
        </Select>
        <Input label="Section name" className="sm:col-span-2" maxLength={20} {...field('name')} />
        <Input label="Teacher" className="sm:col-span-3" {...field('instructor')} />
        <Input label="Lab teacher" className="sm:col-span-3" hint="Leave empty if there is no lab or the same teacher takes it" {...field('labInstructor')} />
        <Input label="Room" className="sm:col-span-3" maxLength={30} {...field('room')} />
        <Input label="Capacity" type="number" min="1" max="500" className="sm:col-span-3" hint={reserved ? `${reserved} already reserved` : undefined} {...field('capacity')} />
      </div>
      <h2 className="mt-8 mb-1">Weekly times</h2>
      <p className="mb-3 text-muted">{reserved ? 'Students hold seats in this section, so its times can no longer change.' : 'Add a row for every lecture and lab. Leave a row’s room empty to use the section room.'}</p>
      <fieldset disabled={reserved > 0} className="space-y-3">
        <legend className="sr-only">Weekly times</legend>
        {slots.map((s) => (
          <div key={s.key} className="grid grid-cols-2 items-end gap-3 rounded-ctl bg-panel p-3 sm:grid-cols-[1.3fr_1fr_1fr_1fr_1fr_44px]">
            <Select label="Day" value={s.day} onChange={(e) => setSlot(s.key, { day: e.target.value })}>{DAYS.slice(1).map((d, i) => <option key={d} value={i + 1}>{d}</option>)}</Select>
            <Select label="Kind" value={s.kind} onChange={(e) => setSlot(s.key, { kind: e.target.value })}><option value="LECTURE">Lecture</option><option value="LAB">Lab</option></Select>
            <Input label="Starts" type="time" value={s.startTime} onChange={(e) => setSlot(s.key, { startTime: e.target.value })} />
            <Input label="Ends" type="time" value={s.endTime} onChange={(e) => setSlot(s.key, { endTime: e.target.value })} />
            <Input label="Room" maxLength={30} value={s.room} onChange={(e) => setSlot(s.key, { room: e.target.value })} />
            <button type="button" aria-label={`Remove ${DAYS[s.day]} time`} className="grid size-11 place-items-center justify-self-end rounded-ctl text-muted hover:bg-bad-soft hover:text-bad disabled:hidden" onClick={() => setSlots(slots.filter((x) => x.key !== s.key))}><Trash2 size={18} aria-hidden /></button>
          </div>
        ))}
        {errors.slots && <p role="alert" className="font-medium text-bad">{errors.slots}</p>}
        {!reserved && <Button variant="plain" small onClick={() => setSlots([...slots, newSlot()])}>Add a time</Button>}
      </fieldset>
      <div className="mt-7 flex flex-wrap gap-3">
        <Button type="submit" busy={busy}>Save section</Button>
        <ButtonLink variant="plain" to="/sections">Cancel</ButtonLink>
        {section && <Button variant="danger" className="sm:ml-auto" onClick={() => setRemoving(true)}>Delete</Button>}
      </div>
      {removing && <Confirm title="Delete this section?" confirmLabel="Delete section" onConfirm={remove} onClose={() => setRemoving(false)}>A section that is in any student’s plan cannot be deleted.</Confirm>}
    </form>
  );
}

export function SectionEdit() {
  const { id } = useParams();
  const { term } = useSession();
  const courses = useApi('/courses?limit=200');
  const sections = useApi(id !== 'new' && term ? `/sections?termId=${term.id}` : null);
  if (!term) return <Empty title="Create a term first">Sections belong to a term. <Link className="link" to="/terms">Go to terms</Link></Empty>;
  if (id === 'new') return <><PageHead title="New section">{term.name}</PageHead><Load query={courses}>{(c) => <SectionForm courses={c} term={term} />}</Load></>;
  return (
    <Load query={sections}>{(list) => {
      const section = list.find((s) => s.id === Number(id));
      if (!section) return <Empty title="Section not found">It may belong to another term. <Link className="link" to="/sections">Back to sections</Link></Empty>;
      return <><PageHead title={`${section.course.code} ${section.name}`}>{section.course.title}, {term.name}</PageHead><Load query={courses}>{(c) => <SectionForm key={section.id} section={section} courses={c} term={term} />}</Load></>;
    }}</Load>
  );
}
