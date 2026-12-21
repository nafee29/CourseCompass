import { dateTime, slipStyle, slotText } from '../lib/format';
import { statusLabel } from './ui';

// Section list and status history, shared by the student's and the advisor's view of a plan.
export const SectionTable = ({ items }) => (
  <table className="data">
    <thead><tr><th>Course</th><th className="hidden sm:table-cell">Times</th><th>Credits</th></tr></thead>
    <tbody>{items.map(({ section: s }, i) => (
      <tr key={s.id}>
        <td><div className="flex gap-3"><span className="mt-0.5 size-5 shrink-0 rounded-md" style={slipStyle(i)} aria-hidden /><span><strong>{s.course.code}</strong> {s.course.title}<span className="block text-sm text-muted">{s.instructor}{s.labInstructor && s.labInstructor !== s.instructor ? ` (lab: ${s.labInstructor})` : ''}, class {s.name}, {s.room}</span><span className="block text-sm sm:hidden">{s.slots.map(slotText).join(', ')}</span></span></div></td>
        <td className="hidden sm:table-cell">{s.slots.map((x) => <span key={x.id} className="block whitespace-nowrap">{slotText(x)}</span>)}</td>
        <td>{s.course.creditHours}</td>
      </tr>
    ))}</tbody>
  </table>
);

export const History = ({ history }) => (
  <section className="card">
    <h2>History</h2>
    <ol>{history.map((h) => (
      <li key={h.id} className="border-b border-line py-2.5 last:border-b-0 last:pb-0">
        <div className="flex flex-wrap justify-between gap-x-4"><strong>{statusLabel(h.toStatus)}</strong><time dateTime={h.changedAt} className="text-sm text-muted">{dateTime(h.changedAt)}</time></div>
        <p className="text-sm">{h.changedBy.name}{h.note && `: ${h.note}`}</p>
      </li>
    ))}</ol>
  </section>
);
