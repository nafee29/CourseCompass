import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Alert, Button, ButtonLink, Confirm, Empty, Load, PageHead, Status } from '../components/ui';
import { History, SectionTable } from '../components/PlanParts';
import Timetable from '../components/Timetable';
import { api } from '../lib/api';
import { date } from '../lib/format';
import { useSession } from '../lib/session';
import { useApi } from '../lib/useApi';

export function PlanList() {
  const query = useApi('/plans');
  return (
    <>
      <PageHead title="My plans" action={<ButtonLink to="/builder">New plan</ButtonLink>}>You can keep several drafts, but only one plan per term can be with an advisor or approved.</PageHead>
      <Load query={query}>{(plans) => !plans.length ? <Empty title="No plans yet">Start a plan and it will be kept here, along with every decision your advisor makes.</Empty> : (
        <section className="card"><table className="data">
          <thead><tr><th>Plan</th><th className="hidden sm:table-cell">Courses</th><th>Credits</th><th>Status</th><th className="hidden md:table-cell">Updated</th></tr></thead>
          <tbody>{plans.map((p) => (
            <tr key={p.id}>
              <td><Link className="link" to={`/plans/${p.id}`}>{p.name}</Link><span className="block text-sm text-muted">{p.term.name}</span></td>
              <td className="hidden sm:table-cell">{p.items.map((i) => i.section.course.code).join(', ') || 'None'}</td>
              <td>{p.totalCredits}</td><td><Status value={p.status} /></td><td className="hidden whitespace-nowrap md:table-cell">{date(p.updatedAt)}</td>
            </tr>
          ))}</tbody>
        </table></section>
      )}</Load>
    </>
  );
}

export function PlanDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { notify } = useSession();
  const query = useApi(`/plans/${id}`);
  const [action, setAction] = useState(null); // 'withdraw' | 'delete'
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function run() {
    setBusy(true);
    setError('');
    try {
      if (action === 'delete') { await api.del(`/plans/${id}`); notify('Draft deleted.'); navigate('/plans'); return; }
      await api.post(`/plans/${id}/withdraw`);
      notify('Plan withdrawn. It is a draft again.');
      setAction(null);
      query.reload();
    } catch (err) { setError(err.message); }
    setBusy(false);
  }

  return (
    <Load query={query} rows={8}>{(plan) => {
      const sections = plan.items.map((i) => i.section);
      const decision = plan.approvals[0];
      const editable = ['DRAFT', 'REJECTED'].includes(plan.status);
      const neverSent = plan.history.every((h) => h.toStatus === 'DRAFT');
      return (
        <>
          <PageHead title={plan.name} action={(
            <div className="flex flex-wrap gap-3">
              {plan.status === 'SUBMITTED' && <Button variant="plain" onClick={() => setAction('withdraw')}>Withdraw</Button>}
              {editable && neverSent && <Button variant="danger" onClick={() => setAction('delete')}>Delete draft</Button>}
              {editable && <ButtonLink to={`/builder/${plan.id}`}>{plan.status === 'REJECTED' ? 'Revise plan' : 'Edit plan'}</ButtonLink>}
            </div>
          )}><span className="flex flex-wrap items-center gap-x-3 gap-y-1"><Status value={plan.status} />{plan.term.name}, {plan.totalCredits} credit hours{plan.advisor && `, ${plan.advisor.name}`}</span></PageHead>
          {plan.status === 'REJECTED' && decision && <Alert className="mb-6">{decision.decision === 'REVOKED' ? 'Approval revoked' : 'Returned'} by {decision.advisor.name}: “{decision.remarks}”</Alert>}
          {plan.status === 'APPROVED' && <Alert tone="good" className="mb-6">Your seats are reserved.{decision?.remarks && ` ${decision.advisor.name}: “${decision.remarks}”`}</Alert>}
          {plan.status === 'SUBMITTED' && plan.check && !plan.check.valid && <Alert tone="warn" className="mb-6"><p>Something changed after you submitted. Your advisor cannot approve this plan as it is:</p><ul className="mt-1 list-disc pl-4.5 font-normal">{plan.check.issues.map((i) => <li key={i.message}>{i.message}</li>)}</ul></Alert>}
          <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_330px]">
            <div className="min-w-0 space-y-5">{sections.length ? <><section className="card"><Timetable sections={sections} /></section><section className="card"><SectionTable items={plan.items} /></section></> : <Empty title="This plan is empty">Edit it to add courses.</Empty>}</div>
            <History history={plan.history} />
          </div>
          {action && (
            <Confirm title={action === 'delete' ? 'Delete this draft?' : 'Withdraw this plan?'} confirmLabel={action === 'delete' ? 'Delete draft' : 'Withdraw plan'} variant={action === 'delete' ? 'danger' : 'primary'} busy={busy} error={error} onConfirm={run} onClose={() => { setAction(null); setError(''); }}>
              {action === 'delete' ? 'The draft is removed for good.' : 'It becomes a draft again and leaves your advisor’s list. You can change it and submit it later.'}
            </Confirm>
          )}
        </>
      );
    }}</Load>
  );
}
