import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeftRight, Trash2 } from 'lucide-react';
import { Alert, Button, ButtonLink, Confirm, Input, Load, PageHead, Select, Skeleton, TermSelect } from '../components/ui';
import CoursePicker, { TeacherSections } from '../components/CoursePicker';
import Suggestions from '../components/Suggestions';
import Timetable from '../components/Timetable';
import { api } from '../lib/api';
import { plural, sectionsClash, slipStyle } from '../lib/format';
import { useSession } from '../lib/session';
import { useApi } from '../lib/useApi';

const PANELS = { plan: 'Plan', add: 'Add courses', suggest: 'Suggest' };

// Places the courses a student is studying this term (from their result card) on the timetable:
// one class per course, without clashes where possible. Classes of the student's own programme
// come first (BCS for FA24-BCS-...), then the class that teaches most of these courses, so a
// whole semester usually lands in one class such as BCS-5A. The student can switch any of them.
function placeStudying(studying, term, sections, regNo) {
  const wanted = [...new Set(studying.filter((s) => s.term === term.name).map((s) => s.courseId))];
  if (!wanted.length) return { sections: [], missing: [] };
  const programme = regNo?.split('-')[1];
  const offers = new Map();
  for (const s of sections) if (wanted.includes(s.courseId)) offers.set(s.name, (offers.get(s.name) || 0) + 1);
  const rank = (s) => [s.name.startsWith(`${programme}-`) ? 0 : 1, -offers.get(s.name), s.capacity - s.enrolledCount > 0 ? 0 : 1, s.name];
  const byRank = (a, b) => {
    const x = rank(a);
    const y = rank(b);
    const i = x.findIndex((v, k) => v !== y[k]);
    if (i < 0) return 0;
    return typeof x[i] === 'string' ? x[i].localeCompare(y[i]) : x[i] - y[i];
  };
  const options = wanted.map((courseId) => sections.filter((s) => s.courseId === courseId).sort(byRank));
  const missing = studying.filter((s) => s.term === term.name && !sections.some((x) => x.courseId === s.courseId)).map((s) => s.course.code);
  const order = options.filter((o) => o.length).sort((a, b) => a.length - b.length);

  let steps = 0;
  const placed = [];
  const search = (i) => {
    if (i === order.length) return true;
    for (const s of order[i]) {
      if (++steps > 20000) return false;
      if (placed.some((p) => sectionsClash(p, s))) continue;
      placed.push(s);
      if (search(i + 1)) return true;
      placed.pop();
    }
    return false;
  };
  if (!search(0)) { placed.length = 0; for (const o of order) placed.push(o.find((s) => !placed.some((p) => sectionsClash(p, s))) || o[0]); }
  return { sections: wanted.map((id) => placed.find((s) => s.courseId === id)).filter(Boolean), missing };
}

// Asks the server to check the plan whenever the chosen sections change.
function useCheck(termId, sectionIds) {
  const [state, setState] = useState({ key: null });
  const key = sectionIds.join();
  useEffect(() => {
    if (!key) return undefined;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      api.post('/plans/validate', { termId, sectionIds: key.split(',').map(Number) }, controller.signal)
        .then((check) => setState({ key, check }), (error) => { if (error.name !== 'AbortError') setState({ key, error }); });
    }, 150);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [termId, key]);
  return key && state.key === key ? state : {};
}

function Editor({ term, plan, courses, sections, studying }) {
  const navigate = useNavigate();
  const { notify, user } = useSession();
  const advisors = useApi('/advisors');
  const [auto] = useState(() => (plan ? null : placeStudying(studying || [], term, sections, user.regNo)));
  const [changing, setChanging] = useState(null); // course id whose teacher is being changed
  const initial = plan?.items.map((i) => i.section) || auto.sections;
  const [chosen, setChosen] = useState(initial);
  const [name, setName] = useState(plan?.name || 'My plan');
  const [saved, setSaved] = useState({ name: plan?.name, ids: plan ? initial.map((s) => s.id).join() : '' });
  const [advisorId, setAdvisorId] = useState(plan?.advisorId || '');
  const [panel, setPanel] = useState(initial.length ? 'plan' : 'add');
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState('');
  const [failure, setFailure] = useState(null);
  const [confirming, setConfirming] = useState(false);

  const ids = chosen.map((s) => s.id);
  const dirty = saved.name !== name || saved.ids !== ids.join();
  const { check, error: checkError } = useCheck(term.id, ids);
  const credits = chosen.reduce((sum, s) => sum + s.course.creditHours, 0);
  const flagged = new Set(check?.issues.flatMap((i) => i.sectionIds));

  useEffect(() => {
    if (!dirty || !ids.length) return undefined;
    const warn = (e) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty, ids.length]);

  const add = (section) => { setChosen([...chosen, section]); setFailure(null); notify(`${section.course.code} ${section.name} added.`); };
  const remove = (section) => { setChosen(chosen.filter((s) => s !== section)); setFailure(null); };
  const swap = (old, next) => { setChosen(chosen.map((s) => (s === old ? next : s))); setChanging(null); setFailure(null); notify(`${next.course.code} is now with ${next.instructor}, class ${next.name}.`); };
  const replaceAll = useCallback((list) => { setChosen(list); setFailure(null); }, []);

  async function persist() {
    if (name.trim().length < 2) throw new Error('Give the plan a name of at least 2 characters.');
    const result = plan ? await api.put(`/plans/${plan.id}`, { name, sectionIds: ids }) : await api.post('/plans', { termId: term.id, name, sectionIds: ids });
    setSaved({ name, ids: ids.join() });
    return result;
  }
  async function save() {
    setBusy('save');
    setFailure(null);
    try {
      const result = await persist();
      notify('Draft saved.');
      if (!plan) navigate(`/builder/${result.id}`, { replace: true });
    } catch (err) { setFailure(err); }
    setBusy('');
  }
  async function submit() {
    setBusy('submit');
    setFailure(null);
    let target = plan?.id;
    try {
      if (dirty || !plan || plan.status === 'REJECTED') target = (await persist()).id;
      await api.post(`/plans/${target}/submit`, { advisorId: Number(advisorId) });
      notify('Plan sent to your advisor.');
      navigate(`/plans/${target}`);
      return;
    } catch (err) {
      setFailure(err);
      // The draft was created even though submitting failed, so keep editing that draft.
      if (!plan && target) { notify(`Saved as a draft, but not submitted. ${err.message}`); navigate(`/builder/${target}`, { replace: true }); }
    }
    setBusy('');
  }

  const blockers = check?.issues.length || 0;
  return (
    <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
      <div className="card order-2 min-w-0 xl:order-1"><Timetable sections={chosen} preview={preview} /></div>
      <div className="order-1 xl:order-2">
        <div className="card">
          <div role="group" aria-label="Panel" className="tabs mb-5 grid grid-cols-3">
            {Object.entries(PANELS).map(([key, label]) => <button key={key} type="button" aria-pressed={panel === key} onClick={() => setPanel(key)} className="press !px-1 text-sm">{label}{key === 'plan' && chosen.length > 0 && ` (${chosen.length})`}</button>)}
          </div>

          {panel === 'add' && <CoursePicker courses={courses} sections={sections} chosen={chosen} onAdd={add} onPreview={setPreview} />}
          {/* Kept mounted so suggestions survive a look at the plan */}
          <div hidden={panel !== 'suggest'}><Suggestions term={term} courses={courses} current={chosen.length} onUse={replaceAll} /></div>

          {panel === 'plan' && (
            <>
              {auto?.sections.length > 0 && (
                <Alert tone="info" className="mb-4">
                  {plural(auto.sections.length, 'course')} you are studying in {term.name} {auto.sections.length === 1 ? 'is' : 'are'} on the timetable, from your result card. Use <strong>Change</strong> to pick another teacher, and add the rest yourself.
                  {auto.missing.length > 0 && <span className="mt-1 block">{auto.missing.join(', ')} {auto.missing.length === 1 ? 'has' : 'have'} no class in this timetable.</span>}
                </Alert>
              )}
              <Input label="Plan name" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
              {!chosen.length ? <p className="mt-4">Nothing in this plan yet. <button type="button" className="link" onClick={() => setPanel('add')}>Add courses</button> yourself, or <button type="button" className="link" onClick={() => setPanel('suggest')}>get a suggestion</button>.</p> : (
                <ul className="mt-3">
                  {chosen.map((s, i) => (
                    <li key={s.id} className="border-b border-line py-2">
                      <div className="flex items-center gap-3">
                        <span className="size-5 shrink-0 rounded-md" style={slipStyle(i)} aria-hidden />
                        <span className={`min-w-0 flex-1 ${flagged.has(s.id) ? 'text-bad' : ''}`}><strong>{s.course.code}</strong><span className="block truncate text-sm" title={`${s.instructor}, class ${s.name}`}>{s.instructor} · {s.name}</span></span>
                        <span className="text-muted tabular-nums">{s.course.creditHours} cr</span>
                        <button type="button" aria-expanded={changing === s.courseId} className="press flex min-h-9 items-center gap-1.5 rounded-full border border-edge px-3 text-sm hover:bg-panel" aria-label={`Change teacher or class for ${s.course.code}`} onClick={() => setChanging(changing === s.courseId ? null : s.courseId)}><ArrowLeftRight size={15} aria-hidden />Change</button>
                        <button type="button" className="press grid size-10 place-items-center rounded-full text-muted hover:bg-bad-soft hover:text-bad" aria-label={`Remove ${s.course.code} section ${s.name}`} onClick={() => remove(s)}><Trash2 size={18} aria-hidden /></button>
                      </div>
                      {changing === s.courseId && (
                        <div className="mt-2 rounded-ctl border border-line pt-3">
                          <TeacherSections course={s.course} current={s} sections={sections.filter((x) => x.courseId === s.courseId)} chosen={chosen} onAdd={(next) => swap(s, next)} onPreview={setPreview} />
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}

          {(panel === 'plan' || chosen.length > 0) && (
            <div className={panel === 'plan' ? 'mt-4' : 'mt-5 border-t border-line pt-4'}>
              <p className="text-lg font-semibold tabular-nums">{credits} credit hours <span className="text-[0.9375rem] font-normal text-muted">of {term.minCredits} to {term.maxCredits}</span></p>
              <div aria-live="polite" className="mt-2">
                {checkError && <Alert>{checkError.message}</Alert>}
                {chosen.length > 0 && !check && !checkError && <p className="text-muted">Checking the plan…</p>}
                {check?.valid && <Alert tone="good">No clashes, and every prerequisite is met.</Alert>}
                {blockers > 0 && <Alert><p>{plural(blockers, 'problem')} to fix before submitting</p><ul className="mt-1.5 list-disc space-y-1 pl-4.5 font-normal">{check.issues.map((i) => <li key={i.message}>{i.message}</li>)}</ul></Alert>}
              </div>
            </div>
          )}

          {panel === 'plan' && (
            <div className="mt-5 space-y-3">
              <Select label="Advisor" value={advisorId} onChange={(e) => setAdvisorId(e.target.value)}><option value="">Choose an advisor</option>{advisors.data?.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</Select>
              {!term.isOpen && <Alert tone="warn">Registration for {term.name} is not open, so plans can be saved but not submitted.</Alert>}
              {failure && <Alert>{failure.message}{failure.issues?.length > 0 && <ul className="mt-1.5 list-disc pl-4.5 font-normal">{failure.issues.map((i) => <li key={i.message}>{i.message}</li>)}</ul>}</Alert>}
              <div className="flex gap-3">
                <Button variant="plain" className="flex-1" busy={busy === 'save'} disabled={!!busy || (!dirty && !!plan)} onClick={save}>{dirty || !plan ? 'Save draft' : 'Saved'}</Button>
                <Button className="flex-1" disabled={!!busy || !check?.valid || !advisorId || !term.isOpen} onClick={() => setConfirming(true)}>Submit</Button>
              </div>
              {check?.valid && !advisorId && <p className="text-sm text-muted">Choose an advisor to submit this plan.</p>}
            </div>
          )}
        </div>
      </div>
      {confirming && (
        <Confirm variant="primary" title="Submit this plan?" confirmLabel="Submit plan" busy={busy === 'submit'} onClose={() => setConfirming(false)} onConfirm={async () => { await submit(); setConfirming(false); }}>
          {advisors.data?.find((a) => a.id === Number(advisorId))?.name} will review {plural(chosen.length, 'course')} and {credits} credit hours. You can withdraw the plan until a decision is made.
        </Confirm>
      )}
    </div>
  );
}

export default function Builder() {
  const { id } = useParams();
  const { term: currentTerm } = useSession();
  const planQuery = useApi(id ? `/plans/${id}` : null);
  const plan = id ? planQuery.data : null;
  const term = id ? plan && { ...plan.term, isOpen: new Date(plan.term.registrationOpen) <= new Date() && new Date() <= new Date(plan.term.registrationClose) } : currentTerm;
  const courses = useApi(term && `/eligibility?termId=${term.id}`);
  const sections = useApi(term && `/sections?termId=${term.id}`);
  const studying = useApi(id ? null : '/studying'); // courses from the result card's current semester

  if (id && planQuery.error) return <Alert>{planQuery.error.message}</Alert>;
  if (plan && !['DRAFT', 'REJECTED'].includes(plan.status)) {
    return <><PageHead title={plan.name} /><Alert tone="info">{plan.status === 'SUBMITTED' ? 'This plan is with your advisor. Withdraw it if you want to change it.' : 'This plan is approved and cannot be changed.'}</Alert><ButtonLink to={`/plans/${plan.id}`} className="mt-4">View the plan</ButtonLink></>;
  }
  return (
    <>
      <PageHead title="Plan builder" action={!id && <TermSelect />}>{term ? `${term.name}. Pick sections yourself or start from a suggestion.` : ''}</PageHead>
      {plan?.status === 'REJECTED' && <Alert tone="warn" className="mb-6">{plan.approvals[0]?.advisor.name} returned this plan: “{plan.approvals[0]?.remarks}”</Alert>}
      {!term ? (id ? <Skeleton rows={8} /> : <Alert tone="info">No term has been set up yet.</Alert>) : (
        <Load query={courses} rows={8}>{(c) => <Load query={sections} rows={8}>{(s) => (id ? <Editor key={`${term.id}-${id}`} term={term} plan={plan} courses={c} sections={s} />
          : <Load query={studying} rows={8}>{(now) => <Editor key={`${term.id}-new`} term={term} plan={plan} courses={c} sections={s} studying={now} />}</Load>)}</Load>}</Load>
      )}
    </>
  );
}
