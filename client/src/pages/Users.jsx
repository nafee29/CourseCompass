import { useState } from 'react';
import { Alert, Button, Confirm, Input, Load, PageHead, Select } from '../components/ui';
import { api } from '../lib/api';
import { passwordProblem } from '../lib/format';
import { useSession } from '../lib/session';
import { useApi } from '../lib/useApi';

const ROLE = { ADMIN: 'Administrator', ADVISOR: 'Advisor', STUDENT: 'Student' };
const BLANK = { name: '', email: '', role: 'ADVISOR', regNo: '', password: '' };

function validate(form) {
  const found = {};
  if (form.name.trim().length < 2) found.name = 'Enter a name.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) found.email = 'Enter a valid email address.';
  if (form.role === 'STUDENT' && !/^(FA|SP)\d{2}-[A-Z]{3}-\d{3}$/i.test(form.regNo.trim())) found.regNo = 'Use the format FA24-BCS-001.';
  if (passwordProblem(form.password)) found.password = passwordProblem(form.password);
  return found;
}

export default function Users() {
  const { user: me, notify } = useSession();
  const query = useApi('/users');
  const [form, setForm] = useState(null);
  const [errors, setErrors] = useState({});
  const [failure, setFailure] = useState('');
  const [busy, setBusy] = useState(false);
  const [role, setRole] = useState('');
  const [toggling, setToggling] = useState(null);
  const field = (name) => ({
    name, value: form[name], error: errors[name],
    onChange: (e) => { setForm({ ...form, [name]: e.target.value }); setErrors({ ...errors, [name]: undefined }); },
  });

  async function create(e) {
    e.preventDefault();
    const found = validate(form);
    setErrors(found);
    setFailure('');
    if (Object.keys(found).length) return;
    setBusy(true);
    const { regNo: _regNo, ...staff } = form;
    try {
      await api.post('/users', form.role === 'STUDENT' ? form : staff);
      notify(`Account created for ${form.name}.`);
      setForm(null);
      query.reload();
    } catch (err) { setErrors(err.fields || {}); setFailure(err.message); }
    setBusy(false);
  }

  async function toggle(user) {
    try {
      await api.patch(`/users/${user.id}`, { active: !user.active });
      notify(`${user.name} can ${user.active ? 'no longer' : 'now'} sign in.`);
      query.reload();
    } catch (err) { notify(err.message); }
    setToggling(null);
  }

  return (
    <>
      <PageHead title="Users" action={!form && <Button onClick={() => { setForm(BLANK); setErrors({}); setFailure(''); }}>New account</Button>}>Students can register themselves. Create advisor and administrator accounts here.</PageHead>
      {form && (
        <form onSubmit={create} noValidate className="card mb-5 max-w-[640px]">
          <h2 className="mb-4">New account</h2>
          <Alert className="mb-4">{failure}</Alert>
          <div className="grid gap-4 sm:grid-cols-2">
            <Input label="Full name" {...field('name')} />
            <Select label="Role" {...field('role')}>{['ADVISOR', 'ADMIN', 'STUDENT'].map((r) => <option key={r} value={r}>{ROLE[r]}</option>)}</Select>
            <Input label="Email" type="email" autoComplete="off" {...field('email')} />
            {form.role === 'STUDENT' && <Input label="Registration number" {...field('regNo')} />}
            <Input label="First password" type="password" autoComplete="new-password" className="sm:col-span-2" hint="10 or more characters with upper and lower case, a digit and one of ! @ # $ %" {...field('password')} />
          </div>
          <div className="mt-5 flex gap-3"><Button type="submit" busy={busy}>Create account</Button><Button variant="plain" onClick={() => setForm(null)}>Cancel</Button></div>
        </form>
      )}
      <section className="card">
      <Select label="Show" className="mb-4 w-52" value={role} onChange={(e) => setRole(e.target.value)}><option value="">All roles</option>{Object.entries(ROLE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>
      <Load query={query}>{(users) => (
        <div className="overflow-x-auto">
          <table className="data">
            <thead><tr><th>Name</th><th className="hidden sm:table-cell">Email</th><th className="hidden sm:table-cell">Role</th><th><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>{users.filter((u) => !role || u.role === role).map((u) => (
              <tr key={u.id}>
                <td>
                  <strong>{u.name}</strong>{!u.active && <span className="ml-2 rounded-full bg-bad-soft px-2.5 py-0.5 text-sm font-semibold text-bad">Deactivated</span>}
                  <span className="block text-sm text-muted sm:hidden">{ROLE[u.role]}</span>
                  {u.regNo && <span className="block text-sm text-muted">{u.regNo}</span>}
                  <span className="block text-sm break-all sm:hidden">{u.email}</span>
                </td>
                <td className="hidden sm:table-cell">{u.email}</td>
                <td className="hidden sm:table-cell">{ROLE[u.role]}</td>
                <td className="text-right">{u.id !== me.id && <button type="button" className="link min-h-9 px-2" aria-label={`${u.active ? 'Deactivate' : 'Reactivate'} ${u.name}`} onClick={() => (u.active ? setToggling(u) : toggle(u))}>{u.active ? 'Deactivate' : 'Reactivate'}</button>}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}</Load>
      </section>
      {toggling && <Confirm title={`Deactivate ${toggling.name}?`} confirmLabel="Deactivate" onConfirm={() => toggle(toggling)} onClose={() => setToggling(null)}>They are signed out at once and cannot sign in until you reactivate the account. Their plans and decisions are kept.</Confirm>}
    </>
  );
}
