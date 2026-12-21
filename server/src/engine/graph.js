// Prerequisites as a directed graph: an edge [course, prereq] means "course needs prereq".
// AND/OR grouping does not matter here: if any alternative leads back to the course,
// the rule is circular, so every row is an edge.

function adjacency(edges) {
  const graph = new Map();
  for (const [from, to] of edges) {
    if (!graph.has(from)) graph.set(from, []);
    graph.get(from).push(to);
  }
  return graph;
}

// Depth-first search with three colours. Returns the cycle as a path
// [a, b, c, a], or null when the graph is acyclic. O(V + E).
function findCycle(edges) {
  const graph = adjacency(edges);
  const state = new Map(); // undefined = unseen, 1 = on the current path, 2 = finished
  const path = [];

  function visit(node) {
    state.set(node, 1);
    path.push(node);
    for (const next of graph.get(node) || []) {
      if (state.get(next) === 1) return [...path.slice(path.indexOf(next)), next];
      if (!state.has(next)) {
        const cycle = visit(next);
        if (cycle) return cycle;
      }
    }
    path.pop();
    state.set(node, 2);
    return null;
  }

  for (const node of graph.keys()) {
    if (!state.has(node)) {
      const cycle = visit(node);
      if (cycle) return cycle;
    }
  }
  return null;
}

// Number of courses that directly or indirectly depend on each course.
// Used to rank courses: passing CSC103 opens many doors, passing an elective opens none.
function countUnlocks(edges) {
  const dependants = adjacency(edges.map(([course, prereq]) => [prereq, course]));
  const counts = new Map();
  for (const start of dependants.keys()) {
    const seen = new Set();
    const stack = [...dependants.get(start)];
    while (stack.length) {
      const node = stack.pop();
      if (seen.has(node)) continue;
      seen.add(node);
      stack.push(...(dependants.get(node) || []));
    }
    counts.set(start, seen.size);
  }
  return counts;
}

module.exports = { findCycle, countUnlocks };
