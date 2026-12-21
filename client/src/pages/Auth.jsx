import { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { BadgeCheck, CalendarCheck, CircleAlert, IdCard, ListChecks, LockKeyhole, Mail, UserRound } from 'lucide-react';
import Logo from '../components/Logo';
import { Alert, Button, ButtonLink } from '../components/ui';
import { api } from '../lib/api';
import { passwordProblem } from '../lib/format';
import { useSession } from '../lib/session';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const REG_NO = /^(FA|SP)\d{2}-[A-Z]{3}-\d{3}$/i;

// What a new student gets, shown beside the registration form.
const FEATURES = [
  [ListChecks, 'Know what you can take', 'Your transcript and the prerequisite rules decide it for you, course by course.'],
  [CalendarCheck, 'A week without clashes', 'Pick sections yourself, or let CourseCompass suggest a timetable that fits.'],
  [BadgeCheck, 'Approved in one place', 'Send the plan to your advisor and follow every decision until your seats are reserved.'],
];

// The page around both forms: a top bar, a heading on one side and the blue form card on the other.
function Frame({ heading, lead, side, swap, switchTo, children }) {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="mx-auto flex w-full max-w-[1180px] items-center justify-between gap-4 px-5 py-4 sm:px-8 sm:py-5">
        <Link to="/login" className="flex items-center gap-2.5 rounded-full font-bold tracking-[-0.01em]"><Logo className="size-9" />CourseCompass</Link>
        <ButtonLink small to={switchTo[0]}>{switchTo[1]}</ButtonLink>
      </header>
      <main className="mx-auto grid w-full max-w-[1180px] flex-1 content-center items-center gap-x-16 gap-y-8 px-5 pt-4 pb-12 sm:px-8 lg:grid-cols-2">
        <section className={swap ? 'lg:order-2' : ''}>
          <h1 className="text-[clamp(2.25rem,5vw,3.5rem)] leading-[1.05] font-bold tracking-[-0.03em]">{heading}</h1>
          <p className="mt-4 max-w-[46ch] text-lg text-muted">{lead}</p>
          {side}
        </section>
        <div className={`w-full lg:max-w-[460px] ${swap ? 'lg:order-1' : 'lg:justify-self-end'}`}>{children}</div>
      </main>
    </div>
  );
}

// The blue card that holds a form.
function FormCard({ title, lead, children, footer }) {
  return (
    <section className="hero shadow-[0_24px_50px_-20px_rgb(20_50_160/0.55)]" aria-labelledby="form-title">
      <h2 id="form-title" className="text-2xl text-white">{title}</h2>
      <p className="mt-1 text-sm text-on-accent-muted">{lead}</p>
      <div className="mt-6">{children}</div>
      <div className="mt-6 text-sm text-on-accent-muted">{footer}</div>
    </section>
  );
}

// A text field drawn for the blue card: icon inside, white text, readable placeholder and error.
function CardInput({ label, icon: Icon, error, hint, ...props }) {
  const id = useId();
  const note = error || hint ? `${id}-note` : undefined;
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-semibold text-white">{label}</label>
      <div className="relative">
        <Icon size={18} className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-white/80" aria-hidden />
        <input
          id={id}
          aria-invalid={!!error}
          aria-describedby={note}
          className={`min-h-12 w-full rounded-ctl border bg-[#15399f] pr-3.5 pl-11 text-white transition-colors duration-150 placeholder:text-white/75 hover:border-white/80 focus:border-white focus-visible:outline-white ${error ? 'border-[#ffb3c0]' : 'border-white/50'}`}
          {...props}
        />
      </div>
      {error
        ? <p id={note} className="mt-1.5 flex items-start gap-1.5 text-sm font-medium text-[#ffd6dd]"><CircleAlert size={15} className="mt-0.5 shrink-0" aria-hidden />{error}</p>
        : hint && <p id={note} className="mt-1.5 text-sm text-on-accent-muted">{hint}</p>}
    </div>
  );
}

function useForm(initial, validate, submit) {
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState({});
  const [failure, setFailure] = useState('');
  const [busy, setBusy] = useState(false);
  const field = (name) => ({
    name, value: values[name], error: errors[name],
    onChange: (e) => { setValues({ ...values, [name]: e.target.value }); setErrors({ ...errors, [name]: undefined }); },
  });
  const onSubmit = async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    const found = Object.fromEntries(Object.entries(validate(values)).filter(([, v]) => v));
    setErrors(found);
    setFailure('');
    if (Object.keys(found).length) { form.elements[Object.keys(found)[0]].focus(); return; }
    setBusy(true);
    try { await submit(values); } catch (err) { setErrors(err.fields || {}); setFailure(err.message); setBusy(false); }
  };
  return { field, onSubmit, busy, failure };
}

export function Login() {
  const { signIn, notice } = useSession();
  const { field, onSubmit, busy, failure } = useForm({ email: '', password: '' },
    (v) => ({ email: !EMAIL.test(v.email.trim()) && 'Enter a valid email address.', password: !v.password && 'Enter your password.' }),
    async (v) => signIn(await api.post('/auth/login', v)));
  return (
    <Frame
      heading={<>Good to see you <span className="text-accent-ink">again!</span></>}
      lead="Sign in to see what you can take this term, build a week without clashes and follow your plan."
      switchTo={['/register', 'Create account']}
    >
      <FormCard
        title="Sign in"
        lead="Students, advisors and administrators all sign in here."
        footer={<>New student? <Link to="/register" className="font-semibold text-white underline underline-offset-3 hover:decoration-2">Create an account</Link><span className="mt-1 block">Advisor and administrator accounts are created by the department.</span></>}
      >
        <form onSubmit={onSubmit} noValidate className="space-y-4">
          {notice && <Alert tone="info">{notice}</Alert>}
          <Alert>{failure}</Alert>
          <CardInput label="Email" icon={Mail} type="email" autoComplete="username" placeholder="you@coursecompass.test" {...field('email')} />
          <CardInput label="Password" icon={LockKeyhole} type="password" autoComplete="current-password" placeholder="Your password" {...field('password')} />
          <Button type="submit" variant="onAccent" busy={busy} className="!mt-6 w-full">Sign in</Button>
        </form>
      </FormCard>
    </Frame>
  );
}

export function Register() {
  const { signIn } = useSession();
  const { field, onSubmit, busy, failure } = useForm({ name: '', regNo: '', email: '', password: '', confirm: '' },
    (v) => ({
      name: v.name.trim().length < 2 && 'Enter your full name.',
      regNo: !REG_NO.test(v.regNo.trim()) && 'Use the format FA24-BCS-001.',
      email: !EMAIL.test(v.email.trim()) && 'Enter a valid email address.',
      password: passwordProblem(v.password),
      confirm: v.confirm !== v.password && 'The passwords do not match.',
    }),
    async ({ confirm: _confirm, ...v }) => signIn(await api.post('/auth/register', v)));
  return (
    <Frame
      swap
      heading={<>Start planning your <span className="text-accent-ink">next semester</span></>}
      lead="Create a student account with your registration number, then record your transcript."
      switchTo={['/login', 'Sign in']}
      side={(
        <ul className="mt-8 space-y-3">
          {FEATURES.map(([Icon, title, text]) => (
            <li key={title} className="flex items-start gap-4 rounded-card bg-hero px-5 py-4 text-white">
              <span className="grid size-11 shrink-0 place-items-center rounded-ctl bg-white/15"><Icon size={21} aria-hidden /></span>
              <span><strong className="block text-lg">{title}</strong><span className="text-sm text-on-accent-muted">{text}</span></span>
            </li>
          ))}
        </ul>
      )}
    >
      <FormCard
        title="Create account"
        lead="For students. Advisor and administrator accounts are created by the department."
        footer={<>Already registered? <Link to="/login" className="font-semibold text-white underline underline-offset-3 hover:decoration-2">Sign in</Link></>}
      >
        <form onSubmit={onSubmit} noValidate className="space-y-4">
          <Alert>{failure}</Alert>
          <CardInput label="Full name" icon={UserRound} autoComplete="name" placeholder="Ayesha Khan" {...field('name')} />
          <CardInput label="Registration number" icon={IdCard} placeholder="FA24-BCS-001" {...field('regNo')} />
          <CardInput label="Email" icon={Mail} type="email" autoComplete="email" placeholder="you@example.com" {...field('email')} />
          <CardInput label="Password" icon={LockKeyhole} type="password" autoComplete="new-password" hint="10 or more characters with upper and lower case, a digit and one of ! @ # $ %" {...field('password')} />
          <CardInput label="Repeat password" icon={LockKeyhole} type="password" autoComplete="new-password" {...field('confirm')} />
          <Button type="submit" variant="onAccent" busy={busy} className="!mt-6 w-full">Create account</Button>
        </form>
      </FormCard>
    </Frame>
  );
}
