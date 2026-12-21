import { useState } from 'react';
import { Alert, Button, Select } from './ui';
import { api } from '../lib/api';
import { DAYS, plural, time } from '../lib/format';

// Every half hour across the timetable's day, 08:30 to 17:30 (classes start at 08:30, the last ends at 17:30).
const halfHours = (from, to) => Array.from({ length: (to - from) / 30 + 1 }, (_, i) => from + i * 30);
const STARTS = halfHours(510, 1020); // 08:30 to 17:00
const ENDS = halfHours(540, 1050); // 09:00 to 17:30

function facts(plan, prefs) {
  const list = [`${plural(plan.facts.daysOnCampus, 'day')} on campus`];
  if (prefs.earliestStart || prefs.latestEnd) list.push(plan.facts.outsideHours ? `${plural(plan.facts.outsideHours, 'class').replace('classs', 'classes')} outside your hours` : 'all classes within your hours');
  if (prefs.freeDay) list.push(plan.facts.onFreeDay ? `${DAYS[prefs.freeDay]} is not free` : `${DAYS[prefs.freeDay]} is free`);
  if (prefs.compact) list.push(`${Math.round(plan.facts.idleHours * 10) / 10} idle hours a week`);
  return list.join(', ');
}

export default function Suggestions({ term, courses, current, onUse }) {
  const [form, setForm] = useState({ targetCredits: '', earliestStart: '', latestEnd: '', freeDay: '', compact: false });
  const [must, setMust] = useState([]);
  const [result, setResult] = useState(null);
  const [used, setUsed] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (name) => (e) => setForm({ ...form, [name]: e.target.value });
  const options = courses.filter((c) => c.sections && ['ELIGIBLE', 'ELIGIBLE_WITH'].includes(c.status) && c.creditHours > 0 && !must.includes(c.id));
  const number = (v) => (v === '' ? null : Number(v));

  async function generate(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setUsed(null);
    const prefs = { targetCredits: number(form.targetCredits), earliestStart: number(form.earliestStart), latestEnd: number(form.latestEnd), freeDay: number(form.freeDay), compact: form.compact };
    try { setResult({ ...(await api.post('/plans/generate', { termId: term.id, ...prefs, mustInclude: must })), prefs }); } catch (err) { setResult(null); setError(err.message); }
    setBusy(false);
  }

  const credits = Array.from({ length: term.maxCredits - term.minCredits + 1 }, (_, i) => term.maxCredits - i);
  return (
    <div>
      <form onSubmit={generate} className="grid grid-cols-2 gap-x-3 gap-y-3.5">
        <Select label="Up to" value={form.targetCredits} onChange={set('targetCredits')}><option value="">{term.maxCredits} credits</option>{credits.slice(1).map((n) => <option key={n} value={n}>{n} credits</option>)}</Select>
        <Select label="Keep free" value={form.freeDay} onChange={set('freeDay')}><option value="">No preference</option>{[1, 2, 3, 4, 5, 6].map((d) => <option key={d} value={d}>{DAYS[d]}</option>)}</Select>
        <Select label="Not before" value={form.earliestStart} onChange={set('earliestStart')}><option value="">No preference</option>{STARTS.map((t) => <option key={t} value={t}>{time(t)}</option>)}</Select>
        <Select label="Finish by" value={form.latestEnd} onChange={set('latestEnd')}><option value="">No preference</option>{ENDS.map((t) => <option key={t} value={t}>{time(t)}</option>)}</Select>
        <div className="col-span-2">
          <Select label="Must include" value="" onChange={(e) => setMust([...must, Number(e.target.value)])}><option value="">{must.length ? 'Add another course' : 'Any courses'}</option>{options.map((c) => <option key={c.id} value={c.id}>{c.code} {c.title}</option>)}</Select>
          {must.length > 0 && <ul className="mt-2 flex flex-wrap gap-2">{must.map((id) => { const { code } = courses.find((c) => c.id === id); return <li key={id}><button type="button" className="press min-h-9 rounded-full bg-panel px-3 font-semibold hover:bg-bad-soft" aria-label={`Stop requiring ${code}`} onClick={() => setMust(must.filter((m) => m !== id))}>{code} ×</button></li>; })}</ul>}
        </div>
        <label className="col-span-2 flex min-h-9 items-center gap-2.5"><input type="checkbox" className="size-4.5" checked={form.compact} onChange={(e) => setForm({ ...form, compact: e.target.checked })} />Avoid long gaps between classes</label>
        <Button type="submit" busy={busy} className="col-span-2">Suggest plans</Button>
      </form>
      <Alert className="mt-4">{error}</Alert>
      {result && !busy && (result.plans.length ? (
        <>
          <h3 className="mt-5 mb-2">Best matches first</h3>
          <ol className="space-y-2">
            {result.plans.map((p, i) => (
              <li key={p.sections.map((s) => s.id).join()}>
                <button type="button" aria-pressed={used === i} onClick={() => { setUsed(i); onUse(p.sections); }} className={`lift w-full rounded-ctl border-2 bg-panel p-3.5 text-left ${used === i ? 'border-accent-ink bg-accent-soft' : 'border-transparent'}`}>
                  <span className="flex justify-between gap-3 font-semibold"><span>{p.sections.map((s) => s.course.code).sort().join(', ')}</span><span className="shrink-0">{p.credits} cr</span></span>
                  <span className="mt-1 block text-sm text-muted">{facts(p, result.prefs)}</span>
                </button>
              </li>
            ))}
          </ol>
          <p className="mt-3 text-sm text-muted">{result.complete ? 'Every valid combination was considered.' : 'These are the best found in the time allowed. A better one may exist.'}{current > 0 && used === null && ' Choosing one replaces the sections in your plan.'}</p>
        </>
      ) : (
        <Alert tone="warn" className="mt-4">{result.complete ? `No valid plan of ${term.minCredits} or more credit hours exists with these choices. Remove a required course, or check that your transcript is complete.` : 'No plan was found in the time allowed. Require fewer courses and try again.'}</Alert>
      ))}
    </div>
  );
}
