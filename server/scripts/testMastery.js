const { weightedMastery } = require('../src/services/mastery');

function check(description, actual, expected) {
  const passed = actual === expected;
  console.log(`${passed ? 'PASS' : 'FAIL'}: ${description} (got ${actual}, expected ${expected})`);
  if (!passed) {
    process.exitCode = 1;
  }
}

const plainMastery = weightedMastery([
  { correct: true, difficulty: 1 },
  { correct: false, difficulty: 2 },
  { correct: true, difficulty: 3 }
]);

check('weighted mastery without decay', plainMastery.toFixed(3), '0.667');

const decayedMastery = weightedMastery(
  [
    { correct: true, difficulty: 2 },
    { correct: true, difficulty: 2 },
    { correct: true, difficulty: 2 },
    { correct: true, difficulty: 2 },
    { correct: false, difficulty: 2 },
    { correct: false, difficulty: 2 }
  ],
  0.6
);
check('weighted mastery with recency decay', decayedMastery.toFixed(3), '0.913');
