import { useState } from 'react';
import { ButtonLink, Empty, Input, Load, PageHead, Select, TermSelect } from '../components/ui';
import { gradeText, plural } from '../lib/format';
import { useSession } from '../lib/session';
import { useApi } from '../lib/useApi';

const VIEWS = {
  take: ['Can take this term', (c) => ['ELIGIBLE', 'ELIGIBLE_WITH'].includes(c.status) && c.sections > 0],
  blocked: ['Blocked by prerequisites', (c) => c.status === 'BLOCKED'],
  notOffered: ['Eligible, not offered', (c) => ['ELIGIBLE', 'ELIGIBLE_WITH'].includes(c.status) && !c.sections],
  passed: ['Passed', (c) => c.status === 'PASSED'],
};

function detail(c) {
  if (c.status === 'PASSED') return `Passed with ${gradeText(c.grade)}`;
  if (c.status === 'BLOCKED') return `Needs ${c.needs.join(' and ')}`;
  const notes = [];
  if (c.status === 'ELIGIBLE_WITH') notes.push(`Take together with ${c.needs.join(' and ')}`);
  if (c.grade === 'F') notes.push('Retake after F');
  if (c.unlocks) notes.push(`Opens up ${plural(c.unlocks, 'later course')}`);
  if (c.stillNeeded === 0) notes.push(c.group.requiredCount ? 'You have enough courses of this type' : 'Does not count towards the degree');
  return notes.join('. ');
}

export default function Eligible() {
  const { term } = useSession();
  const query = useApi(term && `/eligibility?termId=${term.id}`);
  const [view, setView] = useState('take');
  const [search, setSearch] = useState('');
  const [group, setGroup] = useState('');

  return (
    <>
      <PageHead title="Eligible courses" action={<div className="flex items-end gap-3"><TermSelect /><ButtonLink to="/builder">Build a plan</ButtonLink></div>}>Worked out from your transcript and the prerequisite rules{term && `, for ${term.name}`}.</PageHead>
      <Load query={query} rows={8}>{(courses) => {
        const groups = [...new Map(courses.map((c) => [c.group.id, c.group])).values()].sort((a, b) => a.id - b.id);
        const words = search.trim().toLowerCase();
        const matches = courses.filter((c) => (!group || c.group.id === Number(group)) && `${c.code} ${c.title}`.toLowerCase().includes(words));
        const list = matches.filter(VIEWS[view][1]);
        return (
          <section className="card">
            <div className="mb-5 grid gap-4 sm:grid-cols-2 lg:max-w-[720px]">
              <Input label="Search" type="search" placeholder="Code or title" value={search} onChange={(e) => setSearch(e.target.value)} />
              <Select label="Requirement" value={group} onChange={(e) => setGroup(e.target.value)}><option value="">All</option>{groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</Select>
            </div>
            <div role="group" aria-label="Show" className="tabs mb-5 w-fit max-w-full">
              {Object.entries(VIEWS).map(([key, [label, test]]) => (
                <button key={key} type="button" aria-pressed={view === key} onClick={() => setView(key)} className="press">{label} <span className="font-normal tabular-nums">{matches.filter(test).length}</span></button>
              ))}
            </div>
            {!list.length ? <Empty title="No courses match">{search || group ? 'Clear the search or choose another requirement.' : 'Nothing is in this list right now.'}</Empty> : (
              <table className="data">
                <thead><tr><th>Course</th><th className="hidden md:table-cell">Requirement</th><th>Credits</th><th className="hidden sm:table-cell">Sections</th><th className="hidden sm:table-cell">Seats left</th></tr></thead>
                <tbody>{list.map((c) => (
                  <tr key={c.id}>
                    <td><strong>{c.code}</strong> {c.title}{detail(c) && <span className={`block text-sm ${c.status === 'BLOCKED' ? 'font-medium text-bad' : 'text-muted'}`}>{detail(c)}</span>}</td>
                    <td className="hidden md:table-cell">{c.group.name}</td><td>{c.creditHours}</td>
                    <td className="hidden sm:table-cell">{c.sections || 'None'}</td><td className="hidden sm:table-cell">{c.sections ? c.seatsLeft : ''}</td>
                  </tr>
                ))}</tbody>
              </table>
            )}
          </section>
        );
      }}</Load>
    </>
  );
}
