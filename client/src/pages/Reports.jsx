import { useState } from 'react';
import { Empty, Load, PageHead, TermSelect } from '../components/ui';
import { plural } from '../lib/format';
import { useSession } from '../lib/session';
import { useApi } from '../lib/useApi';

// Approved seats and waiting plans drawn against capacity, on one scale for the whole table.
function DemandBar({ row, scale }) {
  const width = (n) => `${(n / scale) * 100}%`;
  return (
    <div className="relative h-5 min-w-32" role="img" aria-label={`${row.approved} approved and ${row.waiting} waiting of ${row.capacity} seats`}>
      <div className="absolute inset-y-0 left-0 rounded-full bg-accent-soft" style={{ width: width(row.capacity) }} />
      <div className="absolute inset-y-1 left-0 flex w-full overflow-hidden rounded-full">
        <div className="bg-accent" style={{ width: width(row.approved) }} />
        <div style={{ width: width(row.waiting), background: 'var(--slip-4)' }} />
      </div>
    </div>
  );
}

function DemandTable({ rows, bySection }) {
  const scale = Math.max(1, ...rows.map((r) => Math.max(r.capacity, r.demand)));
  return (
    <div className="overflow-x-auto">
      <table className="data">
        <thead><tr><th>Course</th><th className="hidden w-[34%] lg:table-cell">Demand against seats</th><th className="text-right">Approved</th><th className="text-right">Waiting</th><th className="text-right">Seats</th><th className="text-right">Short by</th></tr></thead>
        <tbody>{rows.map((r) => (
          <tr key={r.id}>
            <td><strong>{r.code}{bySection && ` ${r.name}`}</strong> {r.title}{!bySection && <span className="block text-sm text-muted">{plural(r.sections, 'section')}</span>}</td>
            <td className="hidden lg:table-cell"><DemandBar row={r} scale={scale} /></td>
            <td className="text-right">{r.approved}</td>
            <td className="text-right">{r.waiting}</td>
            <td className="text-right">{r.capacity}</td>
            <td className={`text-right ${r.shortage ? 'font-bold text-bad' : 'text-muted'}`}>{r.shortage || 'None'}</td>
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}

const LEGEND = [['Approved', 'var(--color-accent)'], ['Waiting', 'var(--slip-4)'], ['Seats', 'var(--color-accent-soft)']];

export default function Reports() {
  const { term } = useSession();
  const query = useApi(term && `/reports/demand?termId=${term.id}`);
  const [all, setAll] = useState(false);
  if (!term) return <><PageHead title="Reports" /><Empty title="No terms yet">Create a term and add sections to see demand here.</Empty></>;
  return (
    <>
      <PageHead title="Reports" action={<TermSelect />}>Demand for {term.name}: seats already reserved by approved plans, plus plans waiting for an advisor.</PageHead>
      <Load query={query} rows={8}>{({ courses, sections, statusCounts: s }) => {
        const short = sections.filter((x) => x.shortage > 0).sort((a, b) => b.shortage - a.shortage);
        const wanted = all ? courses : courses.filter((c) => c.demand > 0);
        return (
          <div className="space-y-5">
            <section className="hero" aria-labelledby="term-status">
              <h2 id="term-status" className="text-white">{term.name}</h2>
              <div className="mt-4 grid gap-6 sm:grid-cols-3">
                {[[short.length, short.length === 1 ? 'section will run short of seats' : 'sections will run short of seats'], [s.SUBMITTED, s.SUBMITTED === 1 ? 'plan waiting for an advisor' : 'plans waiting for an advisor'], [s.APPROVED, s.APPROVED === 1 ? 'plan approved' : 'plans approved']].map(([n, label]) => (
                  <p key={label}><span className="block text-[2.75rem] leading-none font-bold tracking-[-0.03em] tabular-nums">{n}</span><span className="mt-1.5 block text-on-accent-muted">{label}</span></p>
                ))}
              </div>
              <p className="mt-5 text-sm text-on-accent-muted">Also {s.REJECTED} rejected and {plural(s.DRAFT, 'draft')} not yet sent.</p>
            </section>
            <section className="card">
              <h2 className="!mb-1">Seat shortages</h2>
              {short.length
                ? <><p className="mb-3 text-muted">If every waiting plan is approved, these sections run out of seats. Raise the capacity or open another section.</p><DemandTable rows={short} bySection /></>
                : <p>Every section has enough seats for the plans submitted so far.</p>}
            </section>
            <section className="card">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
                <h2>Course demand</h2>
                <label className="flex min-h-10 items-center gap-2.5"><input type="checkbox" className="size-4.5" checked={all} onChange={(e) => setAll(e.target.checked)} />Include courses nobody has chosen</label>
              </div>
              <p className="mb-3 hidden flex-wrap gap-x-5 gap-y-1 text-sm lg:flex">
                {LEGEND.map(([label, color]) => <span key={label} className="flex items-center gap-2"><span className="size-3.5 rounded-full" style={{ background: color }} />{label}</span>)}
              </p>
              <p className="mb-3 text-muted">A course is short when one of its sections is, even if its other sections still have seats.</p>
              {wanted.length ? <DemandTable rows={wanted} /> : <Empty title="No demand yet">Figures appear once students submit plans.</Empty>}
            </section>
          </div>
        );
      }}</Load>
    </>
  );
}
