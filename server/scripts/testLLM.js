const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const { callLLMJson } = require('../src/config/llm');

async function testLLM() {
  try {
    const result = await callLLMJson(
      'Reply with JSON only.',
      'Return {"ok": true, "topic": "Sampling"}'
    );
    console.log(result);
    process.exit(0);
  } catch (error) {
    console.error('testLLM failed:', error.message);
    process.exit(1);
  }
}

testLLM();
