import { useState } from 'react';
import { Alert, Button, Confirm, Empty, Input, PageHead, Skeleton } from '../components/ui';
import { api } from '../lib/api';
import { date } from '../lib/format';
import { useSession } from '../lib/session';

const BLANK = { name: '', registrationOpen: '', registrationClose: '', minCredits: '', maxCredits: '' };
const pad = (n) => String(n).padStart(2, '0');
const dayOf = (value) => { const d = new Date(value); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

function validate(form) {
  const found = {};
  if (form.name.trim().length < 2) found.name = 'Enter a term name.';
  if (!form.registrationOpen) found.registrationOpen = 'Choose the opening date.';
  if (!form.registrationClose) found.registrationClose = 'Choose the closing date.';
  else if (form.registrationClose < form.registrationOpen) found.registrationClose = 'Registration must close after it opens.';
  if (form.minCredits === '') found.minCredits = 'Enter the minimum.';
  if (form.maxCredits === '') found.maxCredits = 'Enter the maximum.';
  else if (Number(form.maxCredits) < Number(form.minCredits)) found.maxCredits = 'The maximum must be at least the minimum.';
  return found;
}

export default function Terms() {
  const { terms, loadTerms, notify } = useSession();
  const [editing, setEditing] = useState(null); // null, 'new' or the term being edited
  const [form, setForm] = useState(BLANK);
  const [errors, setErrors] = useState({});
  const [failure, setFailure] = useState('');
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState(null);
  const field = (name) => ({
    name, value: form[name], error: errors[name],
    onChange: (e) => { setForm({ ...form, [name]: e.target.value }); setErrors({ ...errors, [name]: undefined }); },
  });

  const open = (term) => {
    setEditing(term);
    setErrors({});
    setFailure('');
    setForm(term === 'new' ? BLANK : { ...term, registrationOpen: dayOf(term.registrationOpen), registrationClose: dayOf(term.registrationClose) });
    window.scrollTo({ top: 0 });
  };

  async function save(e) {
    e.preventDefault();
    const found = validate(form);
    setErrors(found);
    setFailure('');
    if (Object.keys(found).length) return;
    setBusy(true);
    // Opens at the start of the first day and closes at the end of the last one.
    const body = {
      name: form.name, minCredits: Number(form.minCredits), maxCredits: Number(form.maxCredits),
      registrationOpen: new Date(`${form.registrationOpen}T00:00:00`), registrationClose: new Date(`${form.registrationClose}T23:59:59`),
    };
    try {
      if (editing === 'new') await api.post('/terms', body);
      else await api.put(`/terms/${editing.id}`, body);
      await loadTerms();
      notify('Term saved.');
      setEditing(null);
    } catch (err) { setErrors(err.fields || {}); setFailure(err.message); }
    setBusy(false);
  }

  async function remove() {
    try { await api.del(`/terms/${removing.id}`); await loadTerms(); notify('Term deleted.'); } catch (err) { notify(err.message); }
    setRemoving(null);
  }

  return (
    <>
      <PageHead title="Terms" action={!editing && <Button onClick={() => open('new')}>New term</Button>}>Each term sets its registration window and the credit hours a plan may have.</PageHead>
      {editing && (
        <form onSubmit={save} noValidate className="card mb-5 max-w-[640px]">
          <h2 className="mb-4">{editing === 'new' ? 'New term' : `Edit ${editing.name}`}</h2>
          <Alert className="mb-4">{failure}</Alert>
          <div className="grid gap-4 sm:grid-cols-2">
            <Input label="Name" className="sm:col-span-2" placeholder="Fall 2027" maxLength={60} {...field('name')} />
            <Input label="Registration opens" type="date" {...field('registrationOpen')} />
            <Input label="Registration closes" type="date" {...field('registrationClose')} />
            <Input label="Minimum credit hours" type="number" min="0" max="30" {...field('minCredits')} />
            <Input label="Maximum credit hours" type="number" min="1" max="30" {...field('maxCredits')} />
          </div>
          <div className="mt-5 flex gap-3"><Button type="submit" busy={busy}>Save term</Button><Button variant="plain" onClick={() => setEditing(null)}>Cancel</Button></div>
        </form>
      )}
      {!terms ? <Skeleton rows={3} /> : !terms.length ? <Empty title="No terms yet">Create the first term, then add sections to it.</Empty> : (
        <div className="card overflow-x-auto">
          <table className="data">
            <thead><tr><th>Term</th><th className="hidden sm:table-cell">Registration</th><th>Credits</th><th className="hidden sm:table-cell">Sections</th><th><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>{terms.map((t) => (
              <tr key={t.id}>
                <td><strong>{t.name}</strong><span className={`block text-sm ${t.isOpen ? 'font-semibold text-good' : 'text-muted'}`}>{t.isOpen ? 'Registration open' : 'Registration closed'}</span></td>
                <td className="hidden sm:table-cell">{date(t.registrationOpen)} to {date(t.registrationClose)}</td>
                <td className="whitespace-nowrap">{t.minCredits} to {t.maxCredits}</td>
                <td className="hidden sm:table-cell">{t.sectionCount}</td>
                <td className="text-right whitespace-nowrap">
                  <button type="button" className="link min-h-9 px-2" aria-label={`Edit ${t.name}`} onClick={() => open(t)}>Edit</button>
                  <button type="button" className="link min-h-9 px-2" aria-label={`Delete ${t.name}`} onClick={() => setRemoving(t)}>Delete</button>
                </td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      {removing && <Confirm title={`Delete ${removing.name}?`} confirmLabel="Delete term" onConfirm={remove} onClose={() => setRemoving(null)}>Only a term without sections or plans can be deleted.</Confirm>}
    </>
  );
}
