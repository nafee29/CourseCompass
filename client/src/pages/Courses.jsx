import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Alert, Button, ButtonLink, Confirm, Empty, Input, Load, PageHead, Select, Skeleton } from '../components/ui';
import { api } from '../lib/api';
import { GRADES, plural } from '../lib/format';
import { useSession } from '../lib/session';
import { useApi } from '../lib/useApi';

const TYPES = { THEORY: 'Theory', LAB: 'Lab', THEORY_LAB: 'Theory with lab' };

// The database stores one row per alternative; rows with the same groupNo belong together.
function toGroups(rows) {
  const groups = new Map();
  for (const r of rows) {
    if (!groups.has(r.groupNo)) groups.set(r.groupNo, []);
    groups.get(r.groupNo).push({ courseId: r.prereqCourseId, code: r.prereq.code, minGrade: r.minGrade, concurrent: r.concurrent });
  }
  return [...groups.values()];
}

const ruleText = (groups) => groups.map((g) => {
  const text = g.map((a) => `${a.code}${a.minGrade !== 'D' ? ` (${a.minGrade} or better)` : ''}${a.concurrent ? ' (or taken together)' : ''}`).join(' or ');
  return g.length > 1 && groups.length > 1 ? `(${text})` : text;
}).join(' and ');

export function CourseList() {
  const groups = useApi('/course-groups');
  const [filter, setFilter] = useState({ search: '', groupId: '', page: 1 });
  const [state, setState] = useState({});
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      const q = new URLSearchParams({ page: filter.page, limit: 20 });
      if (filter.search.trim()) q.set('search', filter.search.trim());
      if (filter.groupId) q.set('groupId', filter.groupId);
      api.getPage(`/courses?${q}`, controller.signal)
        .then(({ data, meta }) => setState({ data, meta }), (error) => { if (error.name !== 'AbortError') setState({ error }); });
    }, 200);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [filter]);
  const { data, meta, error } = state;

  return (
    <>
      <PageHead title="Courses" action={<ButtonLink to="/courses/new">New course</ButtonLink>}>The catalogue and its prerequisite rules. Changes apply to every student’s eligibility at once.</PageHead>
      <section className="card">
      <div className="mb-5 grid gap-4 sm:grid-cols-2 lg:max-w-[720px]">
        <Input label="Search" type="search" placeholder="Code or title" value={filter.search} onChange={(e) => setFilter({ ...filter, search: e.target.value, page: 1 })} />
        <Select label="Requirement" value={filter.groupId} onChange={(e) => setFilter({ ...filter, groupId: e.target.value, page: 1 })}><option value="">All</option>{groups.data?.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</Select>
      </div>
      {error ? <Alert>{error.message}</Alert> : !data ? <Skeleton rows={8} /> : !data.length ? <Empty title="No courses match">Try another code, title or requirement.</Empty> : (
        <>
          <table className="data">
            <thead><tr><th>Course</th><th className="hidden lg:table-cell">Requirement</th><th>Credits</th><th className="hidden sm:table-cell">Prerequisites</th></tr></thead>
            <tbody>{data.map((c) => (
              <tr key={c.id}>
                <td><Link className="link" to={`/courses/${c.id}`}>{c.code}</Link> {c.title}{!c.active && <span className="ml-2 text-sm font-semibold text-bad">Not offered</span>}</td>
                <td className="hidden lg:table-cell">{c.group.name}</td>
                <td>{c.creditHours}</td>
                <td className="hidden sm:table-cell">{c.prerequisites.length ? ruleText(toGroups(c.prerequisites)) : <span className="text-muted">None</span>}</td>
              </tr>
            ))}</tbody>
          </table>
          <nav aria-label="Pages" className="mt-4 flex items-center gap-4">
            <Button small variant="plain" disabled={meta.page <= 1} onClick={() => setFilter({ ...filter, page: meta.page - 1 })}>Previous</Button>
            <span className="tabular-nums">Page {meta.page} of {meta.pages}, {plural(meta.total, 'course')}</span>
            <Button small variant="plain" disabled={meta.page >= meta.pages} onClick={() => setFilter({ ...filter, page: meta.page + 1 })}>Next</Button>
          </nav>
        </>
      )}
      </section>
    </>
  );
}

function CoursePick({ label, courses, hide, onPick }) {
  return (
    <Select label={label} value="" onChange={(e) => onPick(Number(e.target.value))}>
      <option value="">Choose a course</option>
      {courses.filter((c) => !hide.includes(c.id)).map((c) => <option key={c.id} value={c.id}>{c.code} {c.title}</option>)}
    </Select>
  );
}

// Groups combine with AND; the courses inside one group are alternatives (OR).
function RuleEditor({ course, courses }) {
  const { notify } = useSession();
  const [groups, setGroups] = useState(() => toGroups(course.prerequisites));
  const [failure, setFailure] = useState('');
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const change = (next) => { setGroups(next.filter((g) => g.length)); setFailure(''); setDirty(true); };
  const setGroup = (gi, next) => change(groups.map((g, i) => (i === gi ? next : g)));
  const update = (gi, ai, patch) => setGroup(gi, groups[gi].map((a, j) => (j === ai ? { ...a, ...patch } : a)));
  const alternative = (id) => ({ courseId: id, code: courses.find((c) => c.id === id).code, minGrade: 'D', concurrent: false });

  async function save() {
    setBusy(true);
    setFailure('');
    try {
      const body = groups.map((g) => g.map(({ courseId, minGrade, concurrent }) => ({ courseId, minGrade, concurrent })));
      await api.put(`/courses/${course.id}/prerequisites`, { groups: body });
      setDirty(false);
      notify('Prerequisite rule saved.');
    } catch (err) { setFailure(err.message); }
    setBusy(false);
  }

  return (
    <section className="card">
      <h2 className="!mb-0">Prerequisites</h2>
      <p className="mt-1 mb-4">{groups.length ? <>A student needs <strong>{ruleText(groups)}</strong>.</> : 'Any student can take this course.'}</p>
      <ol className="space-y-3">
        {groups.map((group, gi) => (
          <li key={group.map((a) => a.courseId).join()}>
            {gi > 0 && <p className="mb-3 font-semibold">and</p>}
            <div className="rounded-ctl bg-panel p-4">
              <ul className="space-y-3">
                {group.map((a, ai) => (
                  <li key={a.courseId}>
                    {ai > 0 && <p className="mb-2 text-sm font-semibold text-muted">or</p>}
                    <div className="flex flex-wrap items-end gap-x-4 gap-y-2">
                      <strong className="min-h-11 w-20 content-center">{a.code}</strong>
                      <Select label="Minimum grade" className="w-32" value={a.minGrade} onChange={(e) => update(gi, ai, { minGrade: e.target.value })}>{GRADES.filter((g) => g !== 'F' && g !== 'P').map((g) => <option key={g}>{g}</option>)}</Select>
                      <label className="flex min-h-11 items-center gap-2"><input type="checkbox" className="size-4.5" checked={a.concurrent} onChange={(e) => update(gi, ai, { concurrent: e.target.checked })} />May be taken together</label>
                      <button type="button" className="link min-h-11 px-1" aria-label={`Remove ${a.code}`} onClick={() => setGroup(gi, group.filter((_, j) => j !== ai))}>Remove</button>
                    </div>
                  </li>
                ))}
              </ul>
              <div className="mt-4 max-w-sm"><CoursePick label="Or accept instead" courses={courses} hide={[course.id, ...group.map((a) => a.courseId)]} onPick={(id) => setGroup(gi, [...group, alternative(id)])} /></div>
            </div>
          </li>
        ))}
      </ol>
      <div className="mt-4 max-w-sm"><CoursePick label={groups.length ? 'And also require' : 'Require a course'} courses={courses} hide={[course.id, ...groups.flat().map((a) => a.courseId)]} onPick={(id) => change([...groups, [alternative(id)]])} /></div>
      <Alert className="mt-4">{failure}</Alert>
      <Button className="mt-4" busy={busy} disabled={!dirty} onClick={save}>Save rule</Button>
    </section>
  );
}

function CourseForm({ course, groups, onSaved }) {
  const navigate = useNavigate();
  const { notify } = useSession();
  const [form, setForm] = useState(course
    ? { code: course.code, title: course.title, creditHours: course.creditHours, type: course.type, groupId: course.groupId, active: course.active }
    : { code: '', title: '', creditHours: 3, type: 'THEORY', groupId: groups[0]?.id ?? '', active: true });
  const [errors, setErrors] = useState({});
  const [failure, setFailure] = useState('');
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState(false);
  const field = (name) => ({
    name, value: form[name], error: errors[name],
    onChange: (e) => { setForm({ ...form, [name]: e.target.value }); setErrors({ ...errors, [name]: undefined }); },
  });

  async function save(e) {
    e.preventDefault();
    const found = {};
    if (!/^[A-Z]{3}\d{3}$/i.test(form.code.trim())) found.code = 'Use three letters and three digits, like CSC336.';
    if (form.title.trim().length < 2) found.title = 'Enter a course title.';
    if (form.creditHours === '' || form.creditHours < 0 || form.creditHours > 6) found.creditHours = 'Enter 0 to 6 credit hours.';
    setErrors(found);
    setFailure('');
    if (Object.keys(found).length) return;
    setBusy(true);
    const body = { ...form, creditHours: Number(form.creditHours), groupId: Number(form.groupId) };
    try {
      const saved = course ? await api.put(`/courses/${course.id}`, body) : await api.post('/courses', body);
      notify(`${saved.code} saved.`);
      if (course) onSaved();
      else navigate(`/courses/${saved.id}`, { replace: true });
    } catch (err) { setErrors(err.fields || {}); setFailure(err.message); }
    setBusy(false);
  }

  async function remove() {
    try { await api.del(`/courses/${course.id}`); notify(`${course.code} deleted.`); navigate('/courses'); } catch (err) { setFailure(err.message); setRemoving(false); }
  }

  return (
    <form onSubmit={save} noValidate>
      <Alert className="mb-4">{failure}</Alert>
      <div className="grid gap-4 sm:grid-cols-2">
        <Input label="Code" maxLength={6} {...field('code')} />
        <Input label="Credit hours" type="number" min="0" max="6" {...field('creditHours')} />
        <Input label="Title" className="sm:col-span-2" maxLength={120} {...field('title')} />
        <Select label="Type" {...field('type')}>{Object.entries(TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>
        <Select label="Requirement" {...field('groupId')}>{groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</Select>
        <label className="flex min-h-10 items-center gap-2.5 sm:col-span-2"><input type="checkbox" className="size-4.5" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} />Offered to students</label>
      </div>
      <div className="mt-5 flex flex-wrap gap-3">
        <Button type="submit" busy={busy}>{course ? 'Save details' : 'Create course'}</Button>
        {course && <Button variant="danger" onClick={() => setRemoving(true)}>Delete</Button>}
      </div>
      {removing && <Confirm title={`Delete ${course.code}?`} confirmLabel="Delete course" onConfirm={remove} onClose={() => setRemoving(false)}>A course with sections, transcript records or dependent courses cannot be deleted. Untick “Offered to students” instead.</Confirm>}
    </form>
  );
}

export function CourseEdit() {
  const { id } = useParams();
  const isNew = id === 'new';
  const course = useApi(isNew ? null : `/courses/${id}`);
  const groups = useApi('/course-groups');
  const courses = useApi('/courses?limit=200');
  if (isNew) {
    return <><PageHead title="New course">Save the course first, then add its prerequisites.</PageHead><div className="card max-w-[640px]"><Load query={groups}>{(g) => <CourseForm key="new" groups={g} />}</Load></div></>;
  }
  return (
    <Load query={course}>{(c) => (
      <>
        <PageHead title={`${c.code} ${c.title}`} />
        <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-2">
          <div className="card"><h2 className="mb-4">Details</h2><Load query={groups}>{(g) => <CourseForm key={c.id} course={c} groups={g} onSaved={course.reload} />}</Load></div>
          <div className="space-y-5">
            <Load query={courses}>{(all) => <RuleEditor key={c.id} course={c} courses={all} />}</Load>
            {c.unlocks.length > 0 && (
              <section className="card">
                <h2>Needed for</h2>
                <ul>{[...new Map(c.unlocks.map((u) => [u.course.id, u.course])).values()].map((u) => <li key={u.id} className="border-b border-line py-2 last:border-b-0 last:pb-0"><Link className="link" to={`/courses/${u.id}`}>{u.code}</Link> {u.title}</li>)}</ul>
              </section>
            )}
          </div>
        </div>
      </>
    )}</Load>
  );
}
