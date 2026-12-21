// Letter grades from best to worst. P (Pass) is how CU Online grades non-credit courses such as
// Understanding Quran; it counts as passed and meets a "D or better" rule, but no higher minimum.
// F never satisfies a prerequisite.
const GRADES = ['A', 'A-', 'B+', 'B', 'B-', 'C+', 'C', 'C-', 'D+', 'D', 'P', 'F'];
const PASSING_GRADES = GRADES.filter((g) => g !== 'F');
const MIN_GRADES = GRADES.filter((g) => g !== 'F' && g !== 'P'); // what a prerequisite rule can ask for

const meetsGrade = (grade, minGrade) => {
  if (grade === 'P') return minGrade === 'D';
  return grade !== 'F' && GRADES.indexOf(grade) !== -1 && GRADES.indexOf(grade) <= GRADES.indexOf(minGrade);
};

const isPass = (grade) => PASSING_GRADES.includes(grade);

module.exports = { GRADES, PASSING_GRADES, MIN_GRADES, meetsGrade, isPass };
