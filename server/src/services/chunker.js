const CHAPTER_RE = /^Chapter\s+\d+:\s*(.+)$/i;

function wordCount(text) {
  return text.split(/\s+/).filter(Boolean).length;
}

function isHeading(line) {
  const trimmed = line.trim();
  return trimmed.length > 0 && trimmed.length < 80 && !trimmed.endsWith('.');
}

function splitAtSentence(text, targetWords) {
  const sentences = text.match(/[^.!?]+[.!?]+(?:["')\]]+)?(?=\s|$)|[^.!?]+$/g) || [text];
  const parts = [];
  let current = [];
  let currentCount = 0;

  for (const sentence of sentences) {
    const sentenceWords = wordCount(sentence);
    if (current.length > 0 && currentCount + sentenceWords > targetWords) {
      parts.push(current.join(' '));
      current = [];
      currentCount = 0;
    }

    current.push(sentence.trim());
    currentCount += sentenceWords;
  }

  if (current.length > 0) {
    parts.push(current.join(' '));
  }

  return parts;
}

function chunkText(text) {
  const lines = text.split('\n');
  let currentChapter = null;
  let currentHeading = null;
  let currentLines = [];
  const rawChunks = [];

  function saveCurrentChunk() {
    const content = currentLines.join('\n').trim();
    if (currentChapter && currentHeading && content) {
      rawChunks.push({
        chapter: currentChapter,
        heading: currentHeading,
        text: content
      });
    }
    currentLines = [];
  }

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.length === 0) {
      if (currentChapter && currentHeading) {
        currentLines.push('');
      }
      continue;
    }

    const chapterMatch = trimmed.match(CHAPTER_RE);
    if (chapterMatch) {
      saveCurrentChunk();
      currentChapter = chapterMatch[1].trim();
      currentHeading = null;
      continue;
    }

    if (!currentChapter) {
      continue;
    }

    if (isHeading(trimmed)) {
      saveCurrentChunk();
      currentHeading = trimmed;
      continue;
    }

    if (currentHeading) {
      currentLines.push(trimmed);
    }
  }

  saveCurrentChunk();

  const splitChunks = [];
  for (const chunk of rawChunks) {
    const wc = wordCount(chunk.text);
    if (wc > 650) {
      const parts = splitAtSentence(chunk.text, 500);
      for (let i = 0; i < parts.length; i++) {
        splitChunks.push({
          chapter: chunk.chapter,
          heading: chunk.heading,
          text: parts[i].trim(),
          wordCount: wordCount(parts[i])
        });
      }
    } else {
      splitChunks.push({
        chapter: chunk.chapter,
        heading: chunk.heading,
        text: chunk.text,
        wordCount: wc
      });
    }
  }

  const merged = [];
  for (const chunk of splitChunks) {
    if (chunk.wordCount < 150 && merged.length > 0) {
      const prev = merged[merged.length - 1];
      prev.text += '\n' + chunk.text;
      prev.wordCount = wordCount(prev.text);
    } else {
      merged.push({ ...chunk });
    }
  }

  return merged;
}

module.exports = { chunkText };
