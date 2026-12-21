import { useState } from 'react';
import { Alert, Button, Confirm, Empty, Input, Load, PageHead, Select } from '../components/ui';
import { api } from '../lib/api';
import ResultCardImport from '../components/ResultCardImport';
import { GRADES, gradeText } from '../lib/format';
import { useSession } from '../lib/session';
import { useApi } from '../lib/useApi';

const BLANK = { courseId: '', grade: '', term: '' };

export default function Transcript() {
  const { notify } = useSession();
  const entries = useApi('/transcript');
  const courses = useApi('/courses?limit=200');
  const [form, setForm] = useState(BLANK);
  const [errors, setErrors] = useState({});
  const [failure, setFailure] = useState('');
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState(null);

  const set = (name) => (e) => { setForm({ ...form, [name]: e.target.value }); setErrors({ ...errors, [name]: undefined }); };
  const existing = entries.data?.find((e) => e.courseId === Number(form.courseId));

  async function save(e) {
    e.preventDefault();
    const found = {};
    if (!form.courseId) found.courseId = 'Choose a course.';
    if (!form.grade) found.grade = 'Choose a grade.';
    if (form.term.trim().length < 2) found.term = 'Enter the term, like Fall 2025.';
    setErrors(found);
    setFailure('');
    if (Object.keys(found).length) return;
    setBusy(true);
    try {
      const entry = await api.put('/transcript', { ...form, courseId: Number(form.courseId) });
      notify(`${entry.course.code} saved with grade ${gradeText(entry.grade)}.`);
      setForm({ ...BLANK, term: form.term }); // the next course is usually from the same term
      entries.reload();
    } catch (err) { setErrors(err.fields); setFailure(err.message); }
    setBusy(false);
  }

  async function remove() {
    try { await api.del(`/transcript/${removing.id}`); notify(`${removing.course.code} removed.`); entries.reload(); } catch (err) { notify(err.message); }
    setRemoving(null);
  }

  return (
    <>
      <PageHead title="Transcript">Record every course you have completed. Your grades decide which prerequisites you meet, and your advisor sees this list when reviewing a plan.</PageHead>
      <ResultCardImport onSaved={entries.reload} />
      <form onSubmit={save} noValidate className="card mb-5" aria-label="Add one course by hand">
        <h2 className="mb-4">Or add one course by hand</h2>
        <Alert className="mb-4">{failure}</Alert>
        <div className="grid gap-4 md:grid-cols-[minmax(0,2fr)_110px_minmax(0,1fr)_auto] md:items-start">
          <Select label="Course" value={form.courseId} onChange={set('courseId')} error={errors.courseId} disabled={!courses.data}>
            <option value="">{courses.data ? 'Choose a course' : 'Loading courses'}</option>
            {courses.data?.map((c) => <option key={c.id} value={c.id}>{c.code} {c.title}</option>)}
          </Select>
          <Select label="Grade" value={form.grade} onChange={set('grade')} error={errors.grade}><option value="">–</option>{GRADES.map((g) => <option key={g} value={g}>{g === 'P' ? 'Pass' : g}</option>)}</Select>
          <Input label="Term taken" placeholder="Fall 2025" value={form.term} onChange={set('term')} error={errors.term} maxLength={30} />
          <Button type="submit" busy={busy} className="md:mt-6.5">{existing ? 'Update grade' : 'Add course'}</Button>
        </div>
        {existing && <p className="mt-3 text-sm text-muted">{existing.course.code} is already recorded with {gradeText(existing.grade)}. Saving replaces that grade.</p>}
      </form>
      <Load query={entries}>{(list) => {
        if (!list.length) return <Empty title="No courses recorded yet">If this is your first semester, leave it empty. Otherwise fill it in from your result card above.</Empty>;
        const passed = list.filter((e) => e.grade !== 'F');
        return (
          <section className="card">
            <p className="mb-3">{passed.length} courses passed, {passed.reduce((s, e) => s + e.course.creditHours, 0)} credit hours.</p>
            <div className="overflow-x-auto">
              <table className="data">
                <thead><tr><th>Course</th><th className="hidden sm:table-cell">Term</th><th>Credits</th><th>Grade</th><th><span className="sr-only">Actions</span></th></tr></thead>
                <tbody>{list.map((e) => (
                  <tr key={e.id}>
                    <td><strong>{e.course.code}</strong> {e.course.title}<span className="block text-sm text-muted sm:hidden">{e.term}</span></td>
                    <td className="hidden whitespace-nowrap sm:table-cell">{e.term}</td><td>{e.course.creditHours}</td>
                    <td className={`font-semibold ${e.grade === 'F' ? 'text-bad' : ''}`}>{gradeText(e.grade)}</td>
                    <td className="text-right whitespace-nowrap">
                      <button type="button" className="link min-h-9 px-2" aria-label={`Edit ${e.course.code}`} onClick={() => { setForm({ courseId: String(e.courseId), grade: e.grade, term: e.term }); window.scrollTo({ top: 0 }); }}>Edit</button>
                      <button type="button" className="link min-h-9 px-2" aria-label={`Remove ${e.course.code}`} onClick={() => setRemoving(e)}>Remove</button>
                    </td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          </section>
        );
      }}</Load>
      {removing && <Confirm title={`Remove ${removing.course.code}?`} confirmLabel="Remove course" onConfirm={remove} onClose={() => setRemoving(null)}>Courses that need {removing.course.code} will become unavailable to you.</Confirm>}
    </>
  );
}
