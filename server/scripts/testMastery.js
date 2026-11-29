const { weightedMastery } = require('../src/services/mastery');

const result = weightedMastery([
  { correct: true, difficulty: 1 },
  { correct: false, difficulty: 2 },
  { correct: true, difficulty: 3 }
]);

if (result.toFixed(3) === '0.667') {
  console.log(`PASS: weighted mastery is ${result.toFixed(3)}`);
} else {
  console.error(`FAIL: expected 0.667, received ${result.toFixed(3)}`);
  process.exitCode = 1;
}
