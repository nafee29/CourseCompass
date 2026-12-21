import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { DAYS, sectionsClash, slipStyle, time } from '../lib/format';

const HOUR = 62; // pixels per hour, so slip height is exact class length

// Puts overlapping blocks of one day side by side.
function layoutDay(blocks) {
  const sorted = [...blocks].sort((a, b) => a.slot.startTime - b.slot.startTime || a.slot.endTime - b.slot.endTime);
  let cluster = [];
  let clusterEnd = 0;
  const finish = () => { const lanes = Math.max(0, ...cluster.map((b) => b.lane)) + 1; cluster.forEach((b) => { b.lanes = lanes; }); cluster = []; };
  for (const block of sorted) {
    if (block.slot.startTime >= clusterEnd) finish();
    const used = new Set(cluster.filter((b) => b.slot.endTime > block.slot.startTime).map((b) => b.lane));
    block.lane = 0;
    while (used.has(block.lane)) block.lane += 1;
    cluster.push(block);
    clusterEnd = Math.max(cluster.length === 1 ? 0 : clusterEnd, block.slot.endTime);
  }
  finish();
  return sorted;
}

// sections: in plan order (the order decides each course's paper colour).
// preview: a section being considered; drawn as an outline before it is added.
export default function Timetable({ sections, preview }) {
  const { days, start, end, clashing } = useMemo(() => {
    const shown = preview && !sections.some((s) => s.id === preview.id) ? [...sections, preview] : sections;
    const blocks = shown.flatMap((section) => section.slots.map((slot) => ({
      section, slot, ghost: section === preview, index: sections.indexOf(section),
    })));
    const dayNumbers = blocks.some((b) => b.slot.day === 6) ? [1, 2, 3, 4, 5, 6] : [1, 2, 3, 4, 5];
    return {
      days: dayNumbers.map((day) => ({ day, blocks: layoutDay(blocks.filter((b) => b.slot.day === day)) })),
      start: Math.floor(Math.min(510, ...blocks.map((b) => b.slot.startTime)) / 60) * 60,
      end: Math.ceil(Math.max(1080, ...blocks.map((b) => b.slot.endTime)) / 60) * 60,
      clashing: new Set(shown.filter((a) => shown.some((b) => a !== b && sectionsClash(a, b))).map((s) => s.id)),
    };
  }, [sections, preview]);
  const hours = Array.from({ length: (end - start) / 60 }, (_, i) => start + i * 60);

  // Classes already in the plan when the timetable opens are drawn in place; only ones added later fade in.
  const [initial] = useState(() => new Set(sections.flatMap((section) => section.slots.map((slot) => `${section.id}-${slot.id ?? slot.startTime}`))));
  const settle = (b) => (b.ghost || initial.has(`${b.section.id}-${b.slot.id ?? b.slot.startTime}`) ? '' : 'block-in');

  // Blocks that were just removed stay a moment longer so they can fade out of their slot.
  const [leaving, setLeaving] = useState([]);
  const previous = useRef(new Map());
  useEffect(() => {
    const now = new Map(days.flatMap(({ day, blocks }) => blocks.filter((b) => !b.ghost).map((b) => [`${b.section.id}-${b.slot.id ?? b.slot.startTime}`, { ...b, day }])));
    const gone = [...previous.current].filter(([key]) => !now.has(key)).map(([key, b]) => ({ ...b, key }));
    previous.current = now;
    if (!gone.length) return undefined;
    gone.forEach((b) => initial.delete(b.key)); // added back later, it should fade in again
    setLeaving((list) => [...list, ...gone]);
    const timer = setTimeout(() => setLeaving((list) => list.filter((b) => !gone.includes(b))), 200);
    return () => clearTimeout(timer);
  }, [days, initial]);
  const overlapsAnother = (block, all) => clashing.has(block.section.id) && all.some((b) => b !== block && b.section.id !== block.section.id && b.slot.startTime < block.slot.endTime && block.slot.startTime < b.slot.endTime);

  return (
    <>
      {/* Wide screens: a week grid */}
      <div className="hidden md:block" role="group" aria-label="Weekly timetable">
        <div className="grid pb-2 text-sm font-semibold" style={{ gridTemplateColumns: `52px repeat(${days.length}, minmax(0, 1fr))` }}>
          <span />{days.map(({ day }) => <span key={day} className="pl-1">{DAYS[day]}</span>)}
        </div>
        <div className="relative grid border-y border-line" style={{ height: ((end - start) / 60) * HOUR, gridTemplateColumns: `52px repeat(${days.length}, minmax(0, 1fr))` }}>
          {hours.map((h, i) => (
            <div key={h} className="pointer-events-none absolute inset-x-0 border-line text-xs text-muted tabular-nums" style={{ top: i * HOUR, borderTopWidth: i ? 1 : 0 }}><span className="absolute top-1 left-0">{time(h)}</span></div>
          ))}
          <span />
          {days.map(({ day, blocks }) => (
            <ul key={day} aria-label={DAYS[day]} className="relative border-l border-line">
              {leaving.filter((b) => b.day === day).map((b) => (
                <li key={`out-${b.key}`} aria-hidden className="block-out pointer-events-none absolute overflow-hidden rounded-slip px-2 py-1.5 leading-tight" style={{ ...slipStyle(b.index), top: ((b.slot.startTime - start) / 60) * HOUR + 2, height: ((b.slot.endTime - b.slot.startTime) / 60) * HOUR - 4, left: `calc(${(b.lane / b.lanes) * 100}% + 2px)`, width: `calc(${100 / b.lanes}% - 4px)` }}>
                  <strong className="block text-[0.8125rem]">{b.section.course.code}</strong>
                </li>
              ))}
              {blocks.map((b) => {
                const clash = overlapsAnother(b, blocks);
                const height = ((b.slot.endTime - b.slot.startTime) / 60) * HOUR - 4;
                return (
                  <li
                    key={`${b.section.id}-${b.slot.id ?? b.slot.startTime}`}
                    className={`absolute overflow-hidden rounded-slip py-1.5 leading-tight ${b.lanes > 2 ? 'px-0.5 text-center text-[0.6875rem]' : b.lanes === 2 ? 'px-1 text-xs' : 'px-2 text-[0.8125rem]'} ${b.ghost ? 'border-2 border-dashed bg-surface/85' : settle(b)} ${clash ? 'z-10 border-2 border-bad' : b.ghost ? 'border-accent-ink' : ''}`}
                    style={{
                      ...(b.ghost ? {} : slipStyle(b.index)),
                      top: ((b.slot.startTime - start) / 60) * HOUR + 2, height,
                      fontStretch: b.lanes > 2 ? '62%' : b.lanes === 2 ? '78%' : '92%',
                      left: `calc(${(b.lane / b.lanes) * 100}% + 2px)`, width: `calc(${100 / b.lanes}% - 4px)`,
                    }}
                  >
                    <strong className={`block ${b.lanes > 2 ? 'text-xs' : b.lanes === 2 ? 'text-[0.8125rem]' : 'text-[0.9375rem]'}`}>{b.section.course.code}{b.slot.kind === 'LAB' && b.section.course.type !== 'LAB' ? ' Lab' : ''}</strong>
                    {clash && <span className={`flex items-center gap-1 font-bold text-bad ${b.lanes > 2 ? 'justify-center' : ''}`}>{b.lanes < 3 && <AlertTriangle size={13} className="shrink-0" aria-hidden />}Clash</span>}
                    {height > 70 && b.lanes === 1 && <span className="line-clamp-2">{b.section.course.title}</span>}
                    <span className="block">{b.section.name}, {b.slot.room || b.section.room}</span>
                    <span className="sr-only">{time(b.slot.startTime)} to {time(b.slot.endTime)}</span>
                  </li>
                );
              })}
            </ul>
          ))}
        </div>
      </div>

      {/* Phones: the same week as a day-by-day list */}
      <div className="space-y-4 md:hidden">
        {days.filter((d) => d.blocks.length).map(({ day, blocks }) => (
          <section key={day}>
            <h3 className="mb-1.5">{DAYS[day]}</h3>
            <ul className="space-y-1.5">
              {blocks.map((b) => {
                const clash = overlapsAnother(b, blocks);
                return (
                  <li key={`${b.section.id}-${b.slot.id ?? b.slot.startTime}`} className={`flex gap-3 rounded-ctl px-3 py-2.5 ${settle(b)} ${b.ghost ? 'border-2 border-dashed border-accent-ink bg-surface' : ''} ${clash ? 'border-2 border-bad' : ''}`} style={b.ghost ? {} : slipStyle(b.index)}>
                    <span className="w-24 shrink-0 tabular-nums">{time(b.slot.startTime)}–{time(b.slot.endTime)}</span>
                    <span className="min-w-0 break-words"><strong>{b.section.course.code}{b.slot.kind === 'LAB' && b.section.course.type !== 'LAB' ? ' Lab' : ''}</strong> {b.section.name}, {b.slot.room || b.section.room}{clash && <strong className="block text-bad">Clash</strong>}</span>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
        {!sections.length && !preview && <p className="text-muted">No classes yet.</p>}
      </div>
    </>
  );
}
