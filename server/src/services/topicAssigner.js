const { callLLMJson } = require('../config/llm');
const { TOPIC_KEYWORDS } = require('../config/topicKeywords');

const TOPIC_NAMES = Object.keys(TOPIC_KEYWORDS);

function countKeywordHits(text, keyword) {
  const escaped = keyword
    .toLowerCase()
    .split(/\s+/)
    .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('\\s+');
  const expression = new RegExp(`(^|[^a-z0-9])${escaped}(?=$|[^a-z0-9])`, 'gi');
  return (text.match(expression) || []).length;
}

function scoreTopics(chunk) {
  const text = `${chunk.heading || ''}\n${chunk.text || ''}`.toLowerCase();
  return TOPIC_NAMES.map((topicName) => ({
    topicName,
    score: TOPIC_KEYWORDS[topicName].reduce(
      (total, keyword) => total + countKeywordHits(text, keyword),
      0
    )
  })).sort((a, b) => b.score - a.score);
}

async function assignTopic(chunk, topics) {
  const chapterName = typeof chunk.chapter === 'string' ? chunk.chapter.trim().toLowerCase() : '';
  const chapterTopicName = TOPIC_NAMES.find((name) => name.toLowerCase() === chapterName);
  if (chapterTopicName) {
    const chapterTopic = topics.find(
      (item) => item.name.toLowerCase() === chapterTopicName.toLowerCase()
    );
    return {
      topicId: chapterTopic ? chapterTopic._id : null,
      status: chapterTopic ? 'assigned' : 'unassigned'
    };
  }

  const scores = scoreTopics(chunk);
  const best = scores[0];
  const secondBest = scores[1];
  let topic = null;

  if (best.score >= 3 && best.score >= secondBest.score * 2) {
    topic = topics.find((item) => item.name.toLowerCase() === best.topicName.toLowerCase()) || null;
  }

  if (!topic && process.env.LLM_TAGGING_FALLBACK === 'true') {
    const result = await callLLMJson(
      'Classify the study material into one listed topic. Reply with JSON only.',
      `Topics: ${JSON.stringify(TOPIC_NAMES)}\nHeading: ${chunk.heading}\nText: ${chunk.text}\nReturn {"topic":"<topic name>"}`
    );
    if (typeof result.topic === 'string') {
      topic = topics.find((item) => item.name.toLowerCase() === result.topic.trim().toLowerCase()) || null;
    }
  }

  return {
    topicId: topic ? topic._id : null,
    status: topic ? 'assigned' : 'unassigned'
  };
}

module.exports = { assignTopic, scoreTopics };
