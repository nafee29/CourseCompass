// Keeps section_conflicts in step with section_slots.
// The self-join finds every pair of sections in the same term whose slots overlap.

async function rebuildSectionConflicts(tx, sectionId) {
  await tx.sectionConflict.deleteMany({ where: { OR: [{ sectionAId: sectionId }, { sectionBId: sectionId }] } });
  await tx.$executeRaw`
    INSERT INTO section_conflicts (section_a_id, section_b_id)
    SELECT DISTINCT LEAST(s1.id, s2.id), GREATEST(s1.id, s2.id)
    FROM sections s1
    JOIN section_slots t1 ON t1.section_id = s1.id
    JOIN section_slots t2 ON t2.day = t1.day AND t1.start_time < t2.end_time AND t2.start_time < t1.end_time
    JOIN sections s2 ON s2.id = t2.section_id AND s2.term_id = s1.term_id AND s2.id <> s1.id
    WHERE s1.id = ${sectionId}`;
}

async function rebuildTermConflicts(tx, termId) {
  await tx.sectionConflict.deleteMany({ where: { sectionA: { termId } } });
  await tx.$executeRaw`
    INSERT INTO section_conflicts (section_a_id, section_b_id)
    SELECT DISTINCT s1.id, s2.id
    FROM sections s1
    JOIN section_slots t1 ON t1.section_id = s1.id
    JOIN section_slots t2 ON t2.day = t1.day AND t1.start_time < t2.end_time AND t2.start_time < t1.end_time
    JOIN sections s2 ON s2.id = t2.section_id AND s2.term_id = s1.term_id AND s1.id < s2.id
    WHERE s1.term_id = ${termId}`;
}

// Transaction-scoped advisory locks: two admins editing at once take turns,
// so neither can miss the other's uncommitted slots or prerequisite edges.
const LOCKS = { PREREQUISITES: 1, SECTIONS: 2 };
const takeLock = (tx, lock) => tx.$executeRaw`SELECT pg_advisory_xact_lock(${lock}::bigint)`;

module.exports = { rebuildSectionConflicts, rebuildTermConflicts, takeLock, LOCKS };
