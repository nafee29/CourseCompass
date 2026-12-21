export const DAYS = ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const DAYS_SHORT = DAYS.map((d) => d.slice(0, 3));
export const GRADES = ['A', 'A-', 'B+', 'B', 'B-', 'C+', 'C', 'C-', 'D+', 'D', 'P', 'F']; // P: Pass, for non-credit courses
export const gradeText = (g) => (g === 'P' ? 'Pass' : g);

export const time = (minutes) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
export const toMinutes = (value) => {
  const [h, m] = value.split(':').map(Number);
  return h * 60 + m;
};
export const slotText = (s) => `${DAYS_SHORT[s.day]} ${time(s.startTime)}–${time(s.endTime)}`;
export const date = (value) => new Date(value).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
export const dateTime = (value) => new Date(value).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
export const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

const overlaps = (a, b) => a.day === b.day && a.startTime < b.endTime && b.startTime < a.endTime;
export const sectionsClash = (a, b) => a.slots.some((x) => b.slots.some((y) => overlaps(x, y)));

// Each course in a plan gets its own paper colour, by position, so no two share one (up to eight).
export const slipStyle = (index) => ({ background: `var(--slip-${index % 8})`, color: `var(--slip-ink-${index % 8})` });

export const passwordProblem = (v) =>
  v.length >= 10 && /[A-Z]/.test(v) && /[a-z]/.test(v) && /\d/.test(v) && /[!@#$%]/.test(v) && !/\s/.test(v)
    ? null
    : 'Use 10 or more characters with an uppercase letter, a lowercase letter, a digit and one of ! @ # $ %, without spaces.';

// Most useful courses first: mandatory ones, then electives still needed, then the rest.
// Within each kind, courses that open up more later courses come first.
const needRank = (c) => (c.stillNeeded === null ? 0 : c.stillNeeded > 0 ? 1 : 2);
export const byUsefulness = (a, b) => needRank(a) - needRank(b) || b.unlocks - a.unlocks || a.code.localeCompare(b.code);
