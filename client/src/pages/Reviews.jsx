import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Alert, Button, ButtonLink, Confirm, Empty, Field, HoldButton, Load, PageHead, Status } from '../components/ui';
import { History, SectionTable } from '../components/PlanParts';
import Timetable from '../components/Timetable';
import { api } from '../lib/api';
import { dateTime, gradeText } from '../lib/format';
import { useSession } from '../lib/session';
import { useApi } from '../lib/useApi';

const VIEWS = { SUBMITTED: 'Waiting', APPROVED: 'Approved', REJECTED: 'Rejected' };
const EMPTY = {
  SUBMITTED: ['Nothing is waiting for you', 'Plans appear here as soon as students submit them.'],
  APPROVED: ['No approved plans', 'Plans you approve are listed here.'],
  REJECTED: ['No rejected plans', 'Plans you return stay here until the student revises them.'],
};
const submittedAt = (plan) => [...plan.history].reverse().find((h) => h.toStatus === 'SUBMITTED')?.changedAt;

export function ReviewList() {
  const query = useApi('/reviews');
  const [view, setView] = useState('SUBMITTED');
  return (
    <>
      <PageHead title="Plan reviews">Prerequisites, clashes, credit limits and seats are checked for you. The longest wait is at the top.</PageHead>
      <Load query={query}>{(plans) => {
        const list = plans.filter((p) => p.status === view);
        const waiting = plans.filter((p) => p.status === 'SUBMITTED');
        return (
          <>
            <section className="hero mb-5" aria-labelledby="queue">
              <div className="flex flex-wrap items-end justify-between gap-6">
                <div>
                  <h2 id="queue" className="text-white">Waiting for your decision</h2>
                  <p className="mt-4 flex flex-wrap items-baseline gap-x-2.5"><span className="text-[3.25rem] leading-none font-bold tracking-[-0.03em] tabular-nums">{waiting.length}</span><span className="text-lg text-on-accent-muted">{waiting.length === 1 ? 'plan' : 'plans'}</span></p>
                  <p className="mt-3 text-on-accent-muted">{waiting.length ? `The longest has waited since ${dateTime(submittedAt(waiting[0]))}.` : 'Nothing is waiting right now.'}</p>
                </div>
                {waiting.length > 0 && <ButtonLink variant="onAccent" to={`/reviews/${waiting[0].id}`}>Review {waiting[0].student.name}</ButtonLink>}
              </div>
            </section>
            <div role="group" aria-label="Show" className="tabs mb-5 w-fit max-w-full">
              {Object.entries(VIEWS).map(([key, label]) => (
                <button key={key} type="button" aria-pressed={view === key} onClick={() => setView(key)} className="press">{label} <span className="font-normal tabular-nums">{plans.filter((p) => p.status === key).length}</span></button>
              ))}
            </div>
            {!list.length ? <Empty title={EMPTY[view][0]}>{EMPTY[view][1]}</Empty> : (
              <section className="card"><table className="data">
                <thead><tr><th>Student</th><th className="hidden md:table-cell">Courses</th><th>Credits</th><th className="hidden sm:table-cell">Submitted</th><th className="hidden lg:table-cell">Term</th></tr></thead>
                <tbody>{list.map((p) => (
                  <tr key={p.id}>
                    <td><Link className="link" to={`/reviews/${p.id}`}>{p.student.name}</Link><span className="block text-sm text-muted">{p.student.regNo}</span></td>
                    <td className="hidden md:table-cell">{p.items.map((i) => i.section.course.code).join(', ')}</td>
                    <td>{p.totalCredits}</td>
                    <td className="hidden whitespace-nowrap sm:table-cell">{dateTime(submittedAt(p))}</td>
                    <td className="hidden lg:table-cell">{p.term.name}</td>
                  </tr>
                ))}</tbody>
              </table></section>
            )}
          </>
        );
      }}</Load>
    </>
  );
}

function Decision({ plan, reload }) {
  const navigate = useNavigate();
  const { notify } = useSession();
  const [remarks, setRemarks] = useState('');
  const [error, setError] = useState('');
  const [failure, setFailure] = useState(null);
  const [busy, setBusy] = useState('');
  const [revoking, setRevoking] = useState(false);

  async function send(kind) {
    if (kind !== 'APPROVED' && remarks.trim().length < 3) {
      setError(kind === 'REJECTED' ? 'Tell the student what to change.' : 'Give a reason for revoking the approval.');
      setRevoking(false);
      return;
    }
    setBusy(kind);
    setFailure(null);
    try {
      if (kind === 'REVOKED') await api.post(`/plans/${plan.id}/revoke`, { remarks });
      else await api.post(`/plans/${plan.id}/decision`, { decision: kind, remarks });
      if (kind === 'APPROVED') notify(`Approved. Seats are reserved for ${plan.student.name}.`);
      else if (kind === 'REJECTED') notify(`Returned to ${plan.student.name}.`);
      else notify('Approval revoked and seats released.');
      navigate('/');
    } catch (err) {
      setFailure(err);
      setRevoking(false);
      setBusy('');
      if (err.status === 409) reload(); // the plan or its seats changed, so show the current state
    }
  }

  if (!['SUBMITTED', 'APPROVED'].includes(plan.status)) return null;
  const waiting = plan.status === 'SUBMITTED';
  return (
    <section className="card">
      <h2 className="mb-3">{waiting ? 'Decision' : 'Revoke approval'}</h2>
      {waiting && (plan.check.valid
        ? <Alert tone="good" className="mb-4">Prerequisites, clashes, credits and seats are all in order.</Alert>
        : <Alert className="mb-4"><p>This plan cannot be approved as it is:</p><ul className="mt-1.5 list-disc space-y-1 pl-4.5 font-normal">{plan.check.issues.map((i) => <li key={i.message}>{i.message}</li>)}</ul></Alert>)}
      <Field label="Remarks for the student" error={error} hint={waiting ? 'Required when you reject a plan.' : 'The student sees this, and the reserved seats are released.'}>
        {(a) => <textarea rows={3} maxLength={1000} className="ctl" {...a} value={remarks} onChange={(e) => { setRemarks(e.target.value); setError(''); }} />}
      </Field>
      {failure && <Alert className="mt-3">{failure.message}</Alert>}
      <div className="mt-4 flex flex-wrap gap-3">
        {waiting ? (
          <>
            <HoldButton className="flex-1 basis-64" busy={busy === 'APPROVED'} disabled={!!busy || !plan.check.valid} onConfirm={() => send('APPROVED')}>Hold to approve and reserve seats</HoldButton>
            <HoldButton variant="danger" busy={busy === 'REJECTED'} disabled={!!busy} canStart={() => { if (remarks.trim().length >= 3) return true; setError('Tell the student what to change.'); return false; }} onConfirm={() => send('REJECTED')}>Hold to reject</HoldButton>
          </>
        ) : <Button variant="danger" onClick={() => setRevoking(true)}>Revoke approval</Button>}
      </div>
      {revoking && (
        <Confirm title="Revoke this approval?" confirmLabel="Revoke approval" busy={busy === 'REVOKED'} onClose={() => setRevoking(false)} onConfirm={() => send('REVOKED')}>
          {plan.student.name} loses the {plan.items.length} reserved seats and has to submit again.
        </Confirm>
      )}
    </section>
  );
}

export function ReviewDetail() {
  const { id } = useParams();
  const query = useApi(`/plans/${id}`);
  return (
    <Load query={query} rows={8}>{(plan) => (
      <>
        <PageHead title={plan.student.name}><span className="flex flex-wrap items-center gap-x-3 gap-y-1"><Status value={plan.status} />{plan.student.regNo}, {plan.term.name}, {plan.totalCredits} credit hours</span></PageHead>
        <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_400px]">
          <div className="min-w-0 space-y-5">
            <section className="card"><Timetable sections={plan.items.map((i) => i.section)} /></section>
            <section className="card"><SectionTable items={plan.items} /></section>
          </div>
          <div className="order-first space-y-5 xl:order-none">
            <Decision plan={plan} reload={query.reload} />
            <section className="card">
              <h2>Transcript</h2>
              {!plan.transcript?.length ? <p className="text-muted">No completed courses recorded.</p> : (
                <div className="max-h-80 overflow-y-auto" tabIndex={0} role="region" aria-label="Transcript">
                  <table className="data">
                    <thead><tr><th>Course</th><th>Term</th><th>Grade</th></tr></thead>
                    <tbody>{plan.transcript.map((e) => <tr key={e.id}><td><strong>{e.course.code}</strong> {e.course.title}</td><td className="whitespace-nowrap">{e.term}</td><td className="font-semibold">{gradeText(e.grade)}</td></tr>)}</tbody>
                  </table>
                </div>
              )}
              <p className="mt-2 text-sm text-muted">Entered by the student. Compare it with the official result card if in doubt.</p>
            </section>
            <History history={plan.history} />
          </div>
        </div>
      </>
    )}</Load>
  );
}
