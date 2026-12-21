import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { CircleHelp, LogOut, Moon, Sun } from 'lucide-react';
import { useSession } from '../lib/session';
import { currentTheme, setTheme } from '../lib/theme';
import Logo from './Logo';
import { Button, Dialog } from './ui';

const NAV = {
  STUDENT: [['/', 'Overview'], ['/transcript', 'Transcript'], ['/eligible', 'Eligible courses'], ['/builder', 'Plan builder'], ['/plans', 'My plans'], ['/calculators', 'Calculators']],
  ADVISOR: [['/', 'Plan reviews']],
  ADMIN: [['/', 'Reports'], ['/courses', 'Courses'], ['/sections', 'Sections'], ['/terms', 'Terms'], ['/users', 'Users']],
};
const ROLE = { STUDENT: 'Student', ADVISOR: 'Advisor', ADMIN: 'Administrator' };

const HELP = {
  STUDENT: [
    ['Transcript', 'Record the courses you have completed and their grades. Everything else is worked out from this list.'],
    ['Eligible courses', 'See what you can take this term, and what each blocked course still needs.'],
    ['Plan builder', 'Add sections to your week, or ask for a suggestion. Clashes and missing prerequisites are listed as you go.'],
    ['Submit', 'Choose an advisor and hold Submit. Your seats are reserved when the advisor approves.'],
    ['Calculators', 'Work out internal marks, semester GPA and CGPA with COMSATS grading. Your transcript and current courses are filled in for you.'],
  ],
  ADVISOR: [
    ['Plan reviews', 'Waiting plans are listed with the longest wait first.'],
    ['Checks', 'Prerequisites, clashes, credit limits and seats are checked for you on every plan.'],
    ['Decide', 'Hold Approve to reserve the seats, or write remarks and hold Reject to return the plan.'],
  ],
  ADMIN: [
    ['Courses', 'The catalogue and its prerequisite rules. A rule that would go in a circle is refused.'],
    ['Sections and terms', 'Times, rooms, seats, registration dates and credit limits.'],
    ['Users', 'Create advisor and administrator accounts, or deactivate one.'],
    ['Reports', 'Demand against seats, and sections that will run short.'],
  ],
};

// Which top-level page a path belongs to (e.g. /plans/4 is under My plans).
const activeTo = (items, pathname, role) =>
  items.find(([to]) => (to === '/' ? pathname === '/' || (role === 'ADVISOR' && pathname.startsWith('/reviews')) : pathname === to || pathname.startsWith(`${to}/`)))?.[0];


const SLIDE = '300ms cubic-bezier(0.16, 1, 0.3, 1)';

// The page links, with a dark pill that slides to the current page.
function PageNav({ items, active }) {
  const list = useRef(null);
  const [pill, setPill] = useState(null);
  const [glide, setGlide] = useState(false); // no slide on the first paint, only between pages
  useEffect(() => { const id = requestAnimationFrame(() => setGlide(true)); return () => cancelAnimationFrame(id); }, []);

  useLayoutEffect(() => {
    const measure = () => {
      const item = list.current?.querySelector('[aria-current="page"]')?.parentElement; // the <li>, positioned in the list
      setPill(item ? { x: item.offsetLeft, w: item.offsetWidth } : null);
    };
    measure();
    list.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    const observer = new ResizeObserver(measure);
    observer.observe(list.current);
    return () => observer.disconnect();
  }, [active]);

  return (
    <nav aria-label="Main" className="min-w-0 overflow-x-auto rounded-full bg-surface p-1 shadow-[var(--shadow-card)] [scrollbar-width:none]">
      <ul ref={list} className="relative flex w-max min-w-full">
        {pill && (
          // The pill carries its own white copy of the labels, shifted back by the same amount,
          // so text turns white exactly where the pill covers it while it slides.
          <li aria-hidden className="pointer-events-none absolute inset-y-0 left-0 z-10 overflow-hidden rounded-full bg-strong" style={{ width: pill.w, transform: `translateX(${pill.x}px)`, transition: glide ? `transform ${SLIDE}, width ${SLIDE}` : 'none' }}>
            <div className="flex w-max" style={{ transform: `translateX(${-pill.x}px)`, transition: glide ? `transform ${SLIDE}` : 'none' }}>
              {items.map(([to, label]) => <span key={to} className="flex min-h-10 items-center px-4 font-medium whitespace-nowrap text-on-strong">{label}</span>)}
            </div>
          </li>
        )}
        {items.map(([to, label]) => (
          <li key={to} className="relative">
            <Link to={to} aria-current={to === active ? 'page' : undefined} className="flex min-h-10 items-center rounded-full px-4 font-medium whitespace-nowrap text-muted transition-colors duration-150 hover:text-ink">
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

// Two of these exist (rail on wide screens, top bar on narrow ones), so the theme lives in Layout.
function ThemeSwitch({ vertical, theme, onChange }) {
  const choose = (next, e) => {
    if (next === theme) return;
    const r = e.currentTarget.getBoundingClientRect();
    setTheme(next, { x: r.left + r.width / 2, y: r.top + r.height / 2 });
    onChange(next);
  };
  return (
    <div role="group" aria-label="Theme" className={`flex gap-1 rounded-full bg-surface p-1 shadow-[var(--shadow-card)] ${vertical ? 'flex-col' : ''}`}>
      {[['light', 'Light theme', Sun], ['dark', 'Dark theme', Moon]].map(([value, label, Icon]) => (
        <button key={value} type="button" aria-pressed={theme === value} aria-label={label} title={label} onClick={(e) => choose(value, e)}
          className={`press grid size-10 place-items-center rounded-full ${theme === value ? 'bg-strong text-on-strong' : 'text-muted hover:bg-panel hover:text-ink'}`}>
          <Icon size={18} aria-hidden />
        </button>
      ))}
    </div>
  );
}

function Tools({ vertical, onHelp, onSignOut }) {
  const item = 'press grid size-10 place-items-center rounded-full text-muted hover:bg-panel hover:text-ink';
  return (
    <div className={`flex gap-1 rounded-full bg-surface p-1 shadow-[var(--shadow-card)] ${vertical ? 'flex-col' : ''}`}>
      <button type="button" className={item} aria-label="Help" title="Help" onClick={onHelp}><CircleHelp size={18} aria-hidden /></button>
      <button type="button" className={item} aria-label="Sign out" title="Sign out" onClick={onSignOut}><LogOut size={18} aria-hidden /></button>
    </div>
  );
}

export default function Layout() {
  const { user, signOut, notice } = useSession();
  const [help, setHelp] = useState(false);
  const [theme, setThemeState] = useState(currentTheme);
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const items = NAV[user.role];
  const active = activeTo(items, pathname, user.role);
  useLayoutEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  const leave = () => { signOut(); navigate('/'); };
  const initials = user.name.split(' ').map((w) => w[0]).slice(0, 2).join('');

  return (
    <div className="min-h-screen px-3 py-3 sm:px-5 lg:px-6 lg:py-5">
      <a href="#main" className="sr-only z-50 rounded-full bg-surface px-4 py-2 font-semibold focus:not-sr-only focus:fixed focus:top-2 focus:left-2">Skip to content</a>
      <header className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 lg:gap-6">
        <div className="col-start-1 row-start-1 flex items-center gap-2">
          <div className="flex min-h-12 w-fit items-center gap-2.5 rounded-full bg-surface py-1.5 pr-4 pl-2 shadow-[var(--shadow-card)]">
            <Logo /><span className="font-bold tracking-[-0.01em] max-sm:sr-only">CourseCompass</span>
          </div>
          {/* Narrow screens have no rail, so the theme switch sits on the left beside the name. */}
          <div className="lg:hidden"><ThemeSwitch theme={theme} onChange={setThemeState} /></div>
        </div>
        <div className="col-span-3 row-start-2 flex min-w-0 justify-center lg:col-span-1 lg:col-start-2 lg:row-start-1"><PageNav items={items} active={active} /></div>
        <div className="col-start-3 row-start-1 flex items-center justify-end gap-2">
          <div className="lg:hidden"><Tools onHelp={() => setHelp(true)} onSignOut={leave} /></div>
          <div className="flex min-h-12 items-center gap-2.5 rounded-full bg-surface py-1.5 pr-4 pl-1.5 shadow-[var(--shadow-card)] max-md:hidden">
            <span aria-hidden className="grid size-9 place-items-center rounded-full bg-accent-soft text-sm font-bold text-accent-ink">{initials}</span>
            <span className="leading-tight"><span className="block text-sm font-semibold">{user.name}</span><span className="block text-xs text-muted">{user.regNo || ROLE[user.role]}</span></span>
          </div>
        </div>
      </header>

      <div className="mt-5 lg:mt-7 lg:grid lg:grid-cols-[48px_minmax(0,1fr)] lg:gap-7">
        <aside aria-label="Settings" className="hidden lg:block">
          <div className="sticky top-5 flex h-[calc(100vh-7.5rem)] max-h-[680px] flex-col justify-between">
            <ThemeSwitch vertical theme={theme} onChange={setThemeState} />
            <Tools vertical onHelp={() => setHelp(true)} onSignOut={leave} />
          </div>
        </aside>
        <main id="main" className="min-w-0 pb-10"><div className="mx-auto max-w-[1320px]"><Outlet /></div></main>
      </div>

      {help && (
        <Dialog title={`How CourseCompass works for ${ROLE[user.role].toLowerCase()}s`} width={520} onClose={() => setHelp(false)}>
          <dl className="mt-4 space-y-3.5">
            {HELP[user.role].map(([term, text]) => <div key={term}><dt className="font-semibold">{term}</dt><dd className="text-muted">{text}</dd></div>)}
          </dl>
          <p className="mt-5 rounded-ctl bg-accent-soft px-4 py-3 text-sm font-medium text-accent-ink">Buttons that start with “Hold” have to be pressed and held for about a second, so an important step never happens by accident.</p>
          <div className="mt-6 flex justify-end"><Button variant="plain" onClick={() => setHelp(false)}>Close</Button></div>
        </Dialog>
      )}

      <div aria-live="polite" className="pointer-events-none fixed inset-x-4 bottom-5 z-40 flex justify-center">
        {notice && <p className="block-in rounded-full bg-strong px-5 py-3 font-medium text-on-strong shadow-[var(--shadow-pop)]">{notice}</p>}
      </div>
    </div>
  );
}
