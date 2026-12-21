const DAYS = ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

// Half-open intervals: a class ending at 10:00 does not clash with one starting at 10:00.
const overlaps = (a, b) => a.day === b.day && a.startTime < b.endTime && b.startTime < a.endTime;

function formatTime(minutes) {
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

// Every overlapping pair among the given sections, with the exact shared time.
// sections: [{ id, slots: [{ day, startTime, endTime }] }]
function findClashes(sections) {
  const clashes = [];
  for (let i = 0; i < sections.length; i++) {
    for (let j = i + 1; j < sections.length; j++) {
      for (const a of sections[i].slots) {
        for (const b of sections[j].slots) {
          if (!overlaps(a, b)) continue;
          clashes.push({
            sectionA: sections[i].id,
            sectionB: sections[j].id,
            day: a.day,
            startTime: Math.max(a.startTime, b.startTime),
            endTime: Math.min(a.endTime, b.endTime),
          });
        }
      }
    }
  }
  return clashes;
}

const conflictKey = (a, b) => (a < b ? `${a}-${b}` : `${b}-${a}`);

module.exports = { DAYS, overlaps, findClashes, conflictKey, formatTime };
