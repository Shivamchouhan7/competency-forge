const Chunk = require('../models/Chunk');
const Module = require('../models/Module');
const Topic = require('../models/Topic');
const { computeGaps } = require('./mastery');

async function getRecommendations(userId) {
  const [gaps, topics] = await Promise.all([
    computeGaps(userId),
    Topic.find().sort({ order: 1, _id: 1 }).lean()
  ]);
  const weak = gaps.filter((topic) => topic.gap > 0.05);
  if (weak.length === 0) {
    return [];
  }

  const topicById = new Map(topics.map((topic) => [topic._id.toString(), topic]));
  const weakById = new Map(weak.map((topic) => [topic.topicId, topic]));
  const dependents = new Map(weak.map((topic) => [topic.topicId, []]));

  for (const topic of weak) {
    const topicDoc = topicById.get(topic.topicId);
    for (const prerequisiteId of topicDoc.prerequisites.map(String)) {
      if (dependents.has(prerequisiteId)) {
        dependents.get(prerequisiteId).push(topic);
      }
    }
  }

  const priority = new Map(
    weak.map((topic) => [
      topic.topicId,
      topic.gap * 100 + 15 * dependents.get(topic.topicId).length
    ])
  );
  const emitted = new Set();
  const ordered = [];

  while (ordered.length < weak.length) {
    const ready = weak
      .filter((topic) => !emitted.has(topic.topicId))
      .filter((topic) => {
        const topicDoc = topicById.get(topic.topicId);
        return topicDoc.prerequisites
          .map(String)
          .every((prerequisiteId) => !weakById.has(prerequisiteId) || emitted.has(prerequisiteId));
      })
      .sort((left, right) => priority.get(right.topicId) - priority.get(left.topicId));

    if (ready.length === 0) {
      throw new Error('Weak topic prerequisites contain a cycle');
    }

    const next = ready[0];
    emitted.add(next.topicId);
    ordered.push(next);
  }

  return Promise.all(
    ordered.map(async (topic, index) => {
      const [chunks, links] = await Promise.all([
        Chunk.find({ topicId: topic.topicId, status: { $ne: 'unassigned' } })
          .sort({ _id: 1 })
          .lean(),
        Module.find({ topicId: topic.topicId, type: 'link' }).sort({ _id: 1 }).lean()
      ]);
      const modules = [
        ...chunks.map((chunk) => ({
          title: chunk.heading,
          type: 'chunk',
          minutes: Math.ceil(chunk.wordCount / 200),
          chunkId: chunk._id.toString()
        })),
        ...links.map((module) => ({
          title: module.title,
          type: module.type,
          minutes: module.minutes,
          url: module.url
        }))
      ];
      const dependent = dependents.get(topic.topicId).sort(
        (left, right) => topicById.get(left.topicId).order - topicById.get(right.topicId).order
      )[0];

      return {
        step: index + 1,
        topicId: topic.topicId,
        topicName: topic.topicName,
        gap: topic.gap,
        reason: dependent
          ? `Weak in ${topic.topicName}; required before ${dependent.topicName}`
          : `Weak in ${topic.topicName} (gap ${Math.round(topic.gap * 100)}%)`,
        modules
      };
    })
  );
}

module.exports = { getRecommendations };
