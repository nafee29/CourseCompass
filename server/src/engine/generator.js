// Semester plan generator: backtracking with pruning (branch and bound).
//
// Each course is a decision: take one of its sections, or skip it. Branches are cut when
//   1. the section conflicts with one already chosen (precomputed conflict map),
//   2. the credit ceiling would be exceeded,
//   3. the remaining courses cannot reach the minimum credits,
//   4. even the most optimistic completion cannot beat the worst plan we are keeping.
// Rule 4 is safe because preferences only ever subtract from a score.
//
// The search stops early at a time limit. `complete` tells the caller whether the whole space
// was covered, so "no valid plan exists" is only ever claimed when it is proven.

const { conflictKey } = require('./clash');

// Course values are stated for a 3-credit course and scaled by credit hours, so two light
// courses are not worth more than one heavier course just because there are two of them.
const WEIGHTS = {
  credit: 8, //       per credit hour planned, so fuller plans win up to the target
  mandatory: 12, //   course every student must pass
  choice: 8, //       course from an "any N of these" list that still needs courses
  unlock: 3, //       per course it opens up later (first 4 only)
  level: 2, //        per year the course comes before year 5 (CSC1xx before CSC4xx)
  timePenalty: 6, //  per class outside the preferred hours
  freeDayPenalty: 10, // per class on the day the student wants free
  gapPenalty: 1, //   per idle hour between classes when "compact" is on
};

function courseValue({ mandatory, unlocks, level, credits }) {
  const perThreeCredits =
    (mandatory ? WEIGHTS.mandatory : WEIGHTS.choice) +
    WEIGHTS.unlock * Math.min(unlocks, 4) +
    WEIGHTS.level * Math.max(0, 5 - level);
  return (perThreeCredits * credits) / 3;
}

function sectionPenalty(section, prefs) {
  let penalty = 0;
  for (const slot of section.slots) {
    if (prefs.earliestStart != null && slot.startTime < prefs.earliestStart) penalty += WEIGHTS.timePenalty;
    if (prefs.latestEnd != null && slot.endTime > prefs.latestEnd) penalty += WEIGHTS.timePenalty;
    if (prefs.freeDay && slot.day === prefs.freeDay) penalty += WEIGHTS.freeDayPenalty;
  }
  return penalty;
}

function idleHours(sections) {
  const byDay = new Map();
  for (const slot of sections.flatMap((s) => s.slots)) {
    if (!byDay.has(slot.day)) byDay.set(slot.day, []);
    byDay.get(slot.day).push(slot);
  }
  let idle = 0;
  for (const slots of byDay.values()) {
    slots.sort((a, b) => a.startTime - b.startTime);
    for (let i = 1; i < slots.length; i++) idle += Math.max(0, slots[i].startTime - slots[i - 1].endTime);
  }
  return idle / 60;
}

/**
 * @param courses  [{ courseId, credits, value, groupId, required, needs: [[courseId]], sections: [{ id, slots }] }]
 *                 needs = co-requisite groups that another course in the plan must satisfy
 * @param options  { minCredits, maxCredits, conflicts: Set, groupLimits: Map, prefs, maxPlans, timeLimitMs }
 */
function generatePlans(courses, options) {
  const { minCredits, maxCredits, conflicts, groupLimits = new Map(), prefs = {}, maxPlans = 5, timeLimitMs = 2500 } = options;
  const deadline = Date.now() + timeLimitMs;

  const items = courses
    .filter((c) => c.credits > 0)
    .map((c) => ({
      ...c,
      worth: c.value + WEIGHTS.credit * c.credits,
      sections: c.sections
        .map((s) => ({ ...s, penalty: sectionPenalty(s, prefs) }))
        .sort((a, b) => a.penalty - b.penalty || a.id - b.id),
    }))
    // Required courses first, then best value per credit: good plans are found early,
    // and the bound below relies on this order.
    .sort((a, b) => Number(b.required) - Number(a.required) || b.worth / b.credits - a.worth / a.credits || a.courseId - b.courseId);

  const requiredCount = items.filter((i) => i.required).length;
  const creditsFrom = new Array(items.length + 1).fill(0);
  for (let i = items.length - 1; i >= 0; i--) creditsFrom[i] = creditsFrom[i + 1] + items[i].credits;

  // Fractional knapsack over the remaining courses: never underestimates what can still be gained.
  function optimisticGain(index, room) {
    let gain = 0;
    let i = index;
    for (; i < requiredCount; i++) { gain += items[i].worth; room -= items[i].credits; }
    for (; i < items.length && room > 0; i++) {
      const used = Math.min(room, items[i].credits);
      gain += (items[i].worth * used) / items[i].credits;
      room -= used;
    }
    return gain;
  }

  const best = []; // best plan per set of courses, highest score first
  const chosen = []; // [{ item, section }]
  const groupUse = new Map();
  let nodes = 0;
  let complete = true;

  function record(credits, score) {
    const courseIds = new Set(chosen.map((c) => c.item.courseId));
    const coreqsMet = chosen.every((c) => (c.item.needs || []).every((alts) => alts.some((id) => courseIds.has(id))));
    if (!coreqsMet) return;
    const idle = idleHours(chosen.map((c) => c.section));
    const total = score - (prefs.compact ? WEIGHTS.gapPenalty * idle : 0);
    const key = [...courseIds].sort((a, b) => a - b).join(',');
    const existing = best.findIndex((p) => p.key === key);
    if (existing !== -1) {
      if (best[existing].score >= total) return;
      best.splice(existing, 1);
    }
    best.push({ key, score: total, credits, idleHours: idle, sectionIds: chosen.map((c) => c.section.id) });
    best.sort((a, b) => b.score - a.score);
    if (best.length > maxPlans) best.pop();
  }

  function search(index, credits, score) {
    if (!complete) return;
    if ((++nodes & 255) === 0 && Date.now() > deadline) { complete = false; return; }
    if (index >= requiredCount && credits >= minCredits && chosen.length) record(credits, score);
    if (index === items.length) return;
    if (credits + creditsFrom[index] < minCredits) return;
    if (best.length === maxPlans && score + optimisticGain(index, maxCredits - credits) <= best[best.length - 1].score) return;

    const item = items[index];
    const limit = groupLimits.get(item.groupId);
    const used = groupUse.get(item.groupId) || 0;
    const groupHasRoom = item.required || limit == null || used < limit;

    if (credits + item.credits <= maxCredits && groupHasRoom) {
      for (const section of item.sections) {
        if (chosen.some((c) => conflicts.has(conflictKey(c.section.id, section.id)))) continue;
        chosen.push({ item, section });
        groupUse.set(item.groupId, used + 1);
        search(index + 1, credits + item.credits, score + item.worth - section.penalty);
        groupUse.set(item.groupId, used);
        chosen.pop();
        if (!complete) return;
      }
    }
    if (!item.required) search(index + 1, credits, score);
  }

  search(0, 0, 0);
  return { plans: best.map(({ key, ...plan }) => plan), complete, nodes };
}

module.exports = { generatePlans, courseValue, sectionPenalty, idleHours, WEIGHTS };
