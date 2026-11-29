const TARGETS = {
  default: 0.75,
  'field-officer': {
    'Data Collection': 0.85,
    Sampling: 0.8
  },
  analyst: {
    Estimation: 0.85,
    Probability: 0.8
  }
};

const MASTERY_DECAY = 0.6;

function getTarget(jobRole, topicName) {
  const overrides = TARGETS[jobRole];
  if (overrides && typeof overrides === 'object' && overrides[topicName] !== undefined) {
    return overrides[topicName];
  }
  return TARGETS.default;
}

module.exports = { TARGETS, MASTERY_DECAY, getTarget };
