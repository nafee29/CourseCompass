import { useId, useRef, useState } from 'react';
import { FileUp } from 'lucide-react';
import { Alert, Button } from './ui';
import { api } from '../lib/api';
import { gradeText, plural } from '../lib/format';
import { useSession } from '../lib/session';

const MAX_BYTES = 5 * 1024 * 1024;
const SAVABLE = ['NEW', 'CHANGED'];
const TICKABLE = [...SAVABLE, 'IN_PROGRESS']; // studying now: goes to the plan builder, not the transcript
const STATUS = {
  NEW: ['New', 'bg-good-soft text-good'],
  CHANGED: ['Grade changes', 'bg-warn-soft text-warn'],
  SAME: ['Already recorded', 'bg-panel text-muted'],
  IN_PROGRESS: ['Studying now: to plan', 'bg-accent-soft text-accent-ink'],
  NO_GRADE: ['No final grade', 'bg-panel text-muted'],
  RETAKEN: ['Older attempt', 'bg-panel text-muted'],
  UNKNOWN: ['Not in CourseCompass', 'bg-panel text-muted'],
};

// Reads a CU Online result card PDF, shows what it found, and saves the rows the student keeps.
export default function ResultCardImport({ onSaved }) {
  const { notify } = useSession();
  const inputId = useId();
  const input = useRef(null);
  const [reading, setReading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState('');
  const [preview, setPreview] = useState(null);
  const [skip, setSkip] = useState(new Set()); // rows the student unticked, by "term code"
  const [dragging, setDragging] = useState(false);

  async function read(file) {
    setProblem('');
    setPreview(null);
    if (!file) return;
    if (file.type && file.type !== 'application/pdf') { setProblem('Choose a PDF file. In CU Online open Result Card, then Print and Save as PDF.'); return; }
    if (file.size > MAX_BYTES) { setProblem('This file is larger than 5 MB, which is too big for a result card.'); return; }
    setReading(true);
    try {
      setPreview(await api.upload('/transcript/import', new Blob([file], { type: 'application/pdf' })));
      setSkip(new Set());
    } catch (err) { setProblem(err.message); }
    setReading(false);
    if (input.current) input.current.value = '';
  }

  const rows = preview?.semesters.flatMap((s) => s.courses.map((c) => ({ ...c, term: s.term, key: `${s.term} ${c.code}` }))) || [];
  const chosen = rows.filter((r) => SAVABLE.includes(r.status) && !skip.has(r.key));
  const studyingRows = rows.filter((r) => r.status === 'IN_PROGRESS');
  const studying = studyingRows.filter((r) => !skip.has(r.key));
  const count = (status) => rows.filter((r) => r.status === status).length;
  const current = preview?.semesters.filter((s) => s.courses.some((c) => c.status === 'IN_PROGRESS')).at(-1);

  async function save() {
    setSaving(true);
    setProblem('');
    try {
      await api.post('/transcript/import/save', {
        entries: chosen.map((r) => ({ courseId: r.course.id, grade: r.grade, term: r.term })),
        ...(studyingRows.length && { studying: studying.map((r) => ({ courseId: r.course.id, term: r.term })) }),
      });
      notify([chosen.length && `${plural(chosen.length, 'course')} saved to your transcript`, studying.length && `${plural(studying.length, 'current course')} placed in the plan builder`].filter(Boolean).join('; ') + '.');
      setPreview(null);
      onSaved();
    } catch (err) { setProblem(err.message); }
    setSaving(false);
  }

  const toggle = (key) => setSkip((old) => { const next = new Set(old); if (next.has(key)) next.delete(key); else next.add(key); return next; });

  return (
    <section className="card mb-5" aria-labelledby={`${inputId}-title`}>
      <h2 id={`${inputId}-title`}>Fill in from your result card</h2>
      <p className="mt-1 max-w-[70ch] text-muted">In CU Online open <strong className="text-ink">Result Card</strong>, press Ctrl+P and choose <strong className="text-ink">Save as PDF</strong>. Then drop that file here. You check every course before anything is saved.</p>

      {!preview && (
        <label
          htmlFor={inputId}
          onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => { e.preventDefault(); setDragging(false); read(e.dataTransfer.files[0]); }}
          className={`mt-4 flex cursor-pointer flex-col items-center gap-2 rounded-card border-2 border-dashed px-6 py-8 text-center transition-colors duration-150 ${dragging ? 'border-accent-ink bg-accent-soft' : 'border-edge hover:bg-panel'}`}
        >
          <FileUp size={26} className="text-accent-ink" aria-hidden />
          <span className="font-semibold">{reading ? 'Reading your result card…' : 'Choose your result card PDF'}</span>
          <span className="text-sm text-muted">or drag it here. Only a card with your own registration number is accepted.</span>
          <input ref={input} id={inputId} type="file" accept="application/pdf,.pdf" className="sr-only" disabled={reading} onChange={(e) => read(e.target.files[0])} />
        </label>
      )}
      <Alert className="mt-4">{problem}</Alert>

      {preview && (
        <div className="mt-5">
          <p>
            Result card of <strong>{preview.name || 'unknown name'}</strong>{preview.regNo && <>, {preview.regNo}</>}{preview.program && <span className="text-muted"> ({preview.program})</span>}:
            {' '}{plural(preview.semesters.length, 'semester')}, {count('NEW')} new {count('NEW') === 1 ? 'course' : 'courses'}{count('CHANGED') > 0 && `, ${count('CHANGED')} changed ${count('CHANGED') === 1 ? 'grade' : 'grades'}`}{count('SAME') > 0 && `, ${count('SAME')} already recorded`}.
          </p>
          {current && <p className="mt-1 text-muted">You are studying {plural(studyingRows.length, 'course')} in {current.term}. They have no grade yet, so they stay off your transcript; ticked ones are placed on your timetable in the <strong className="text-ink">Plan builder</strong>, where you choose each teacher.</p>}
          {count('UNKNOWN') > 0 && <p className="mt-1 text-muted">{plural(count('UNKNOWN'), 'course')} on the card {count('UNKNOWN') === 1 ? 'is' : 'are'} not in the BCS scheme CourseCompass uses and will be skipped.</p>}

          <div className="mt-4 max-h-[460px] overflow-y-auto">
            {preview.semesters.map((sem) => (
              <div key={sem.term} className="mb-4">
                <h3 className="sticky top-0 bg-surface py-1.5">{sem.term}</h3>
                <ul className="divide-y divide-line">
                  {sem.courses.map((c) => {
                    const key = `${sem.term} ${c.code}`;
                    const [label, tone] = STATUS[c.status];
                    const savable = TICKABLE.includes(c.status) && !!c.course;
                    return (
                      <li key={key} className="flex items-center gap-3 py-2">
                        <input type="checkbox" className="size-4.5 shrink-0" disabled={!savable} checked={savable && !skip.has(key)} onChange={() => toggle(key)}
                          aria-label={`${c.status === 'IN_PROGRESS' ? 'Place in plan builder' : 'Save'}: ${c.code} ${c.title}`} />
                        <span className="min-w-0 flex-1"><strong>{c.code}</strong> {c.course?.title || c.title}{c.course && c.course.code !== c.code && <span className="text-sm text-muted"> (recorded as {c.course.code})</span>}</span>
                        <span className="w-16 shrink-0 text-right font-semibold">{c.grade ? gradeText(c.grade) : '–'}</span>
                        <span className={`hidden w-40 shrink-0 rounded-full px-2.5 py-0.5 text-center text-sm sm:inline-block ${tone}`}>{c.status === 'CHANGED' ? `Was ${gradeText(c.was.grade)}` : label}</span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>

          <div className="mt-4 flex flex-wrap gap-3">
            <Button busy={saving} disabled={!chosen.length && !studyingRows.length} onClick={save}>{chosen.length || studying.length ? `Save ${plural(chosen.length + studying.length, 'course')}` : studyingRows.length ? 'Clear current courses' : 'Nothing new to save'}</Button>
            <Button variant="plain" onClick={() => setPreview(null)}>Cancel</Button>
          </div>
        </div>
      )}
    </section>
  );
}
