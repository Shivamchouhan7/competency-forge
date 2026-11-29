// scripts/testChunker.js
// CLI script to test PDF extraction and chunking.
// Usage: node scripts/testChunker.js <pdfPath>
// No database, no LLM. Prints chunk info and per-topic counts.

const fs = require('fs');
const path = require('path');
const { extractText } = require('../src/services/pdfService');
const { chunkText } = require('../src/services/chunker');

// The 5 seeded topic names (from SPEC.md Section 6)
const TOPIC_NAMES = [
  'Data Collection',
  'Sampling',
  'Descriptive Statistics',
  'Probability',
  'Estimation'
];

/**
 * Match a chunk's chapter to a topic name (case-insensitive).
 */
function matchTopic(chapter) {
  if (!chapter) return null;
  const lower = chapter.toLowerCase();
  return TOPIC_NAMES.find(t => t.toLowerCase() === lower) || null;
}

async function main() {
  const pdfPath = process.argv[2];
  if (!pdfPath) {
    console.error('Usage: node scripts/testChunker.js <pdfPath>');
    process.exit(1);
  }

  const fullPath = path.resolve(pdfPath);
  console.log(`Reading: ${fullPath}`);

  const buffer = fs.readFileSync(fullPath);
  const text = await extractText(buffer);
  console.log(`Extracted ${text.length} characters of text.\n`);

  const chunks = chunkText(text);
  console.log(`Total chunks: ${chunks.length}\n`);

  // Track counts per topic
  const topicCounts = {};

  // Print each chunk
  for (let i = 0; i < chunks.length; i++) {
    const c = chunks[i];
    const topic = matchTopic(c.chapter);
    if (!topic) {
      console.error(`ERROR: No topic match for chapter "${c.chapter}" at chunk ${i}`);
      process.exit(1);
    }

    topicCounts[topic] = (topicCounts[topic] || 0) + 1;

    // First 80 chars of text
    const preview = c.text.substring(0, 80).replace(/\n/g, ' ');

    console.log(
      `[${i}] topic="${topic}" words=${c.wordCount} heading="${c.heading}"`
    );
    console.log(`     ${preview}`);
  }

  // Print per-topic counts
  console.log('\n--- Chunks per topic ---');
  for (const topic of TOPIC_NAMES) {
    console.log(`  ${topic}: ${topicCounts[topic] || 0}`);
  }
}

main().catch(err => {
  console.error('Error:', err.message);
  process.exit(1);
});
