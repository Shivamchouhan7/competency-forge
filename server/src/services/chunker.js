function wordCount(text) {
  const words = text.trim().match(/\S+/g);
  return words ? words.length : 0;
}

function isHeading(line) {
  const value = line.trim();
  if (!value || value.length >= 80) return false;

  if (/^chapter\s+\d+\s*:/i.test(value)) return false;

  if (/^\d+(?:\.\d+)*$/.test(value) || /^[ivxlcdm]+\.?$/i.test(value)) {
    return true;
  }

  if (/[.!?]$/.test(value)) return false;
  if (/^(?:\d+(?:\.\d+)*|[ivxlcdm]+)\.?\s+.+$/i.test(value)) return true;
  if (/[A-Z]/.test(value) && value === value.toUpperCase()) return true;

  const words = value.split(/\s+/);
  const minorWords = new Set(['a', 'an', 'and', 'as', 'at', 'but', 'by', 'for', 'in', 'of', 'on', 'or', 'the', 'to']);
  return words.length >= 2 && words.every((word, index) => {
    const cleanWord = word.replace(/^[("'“‘]+|[)"'”’,:;]+$/g, '');
    if (index > 0 && minorWords.has(cleanWord.toLowerCase())) return true;
    return /^[A-Z][A-Za-z0-9'’/-]*$/.test(cleanWord);
  });
}

function splitAtSentence(text, targetWords = 500) {
  const sentences = text.match(/[^.!?]+[.!?]+(?:["')\]]+)?(?=\s|$)|[^.!?]+$/g) || [text];
  const parts = [];
  let current = '';

  for (const sentence of sentences) {
    const candidate = current ? `${current} ${sentence.trim()}` : sentence.trim();
    if (current && wordCount(candidate) > targetWords) {
      parts.push(current.trim());
      current = sentence.trim();
    } else {
      current = candidate;
    }
  }

  if (current.trim()) parts.push(current.trim());
  return parts;
}

function makeChunk(section, text) {
  return {
    chapter: section.chapter,
    heading: section.heading,
    text: text.trim(),
    wordCount: wordCount(text)
  };
}

function splitLongChunks(chunks) {
  return chunks.flatMap((chunk) => {
    if (chunk.wordCount <= 650) return [chunk];
    return splitAtSentence(chunk.text).map((text) => makeChunk(chunk, text));
  });
}

function mergeSmallChunks(chunks) {
  const merged = [];
  let leading = [];

  for (const chunk of chunks) {
    if (chunk.wordCount >= 150) {
      if (leading.length) {
        const first = leading[0];
        merged.push(makeChunk(first, `${leading.map((part) => part.text).join('\n')}\n${chunk.text}`));
        leading = [];
      } else {
        merged.push(chunk);
      }
      continue;
    }

    if (merged.length) {
      const previous = merged.pop();
      merged.push(makeChunk(previous, `${previous.text}\n${chunk.text}`));
    } else {
      leading.push(chunk);
    }
  }

  if (leading.length && merged.length) {
    const previous = merged.pop();
    merged.push(makeChunk(previous, `${previous.text}\n${leading.map((part) => part.text).join('\n')}`));
  }

  return merged.filter((chunk) => chunk.wordCount > 0);
}

function normalizeChunks(chunks) {
  let result = chunks;
  for (let pass = 0; pass < 4; pass += 1) {
    result = mergeSmallChunks(splitLongChunks(result));
  }
  return result.filter((chunk) => chunk.wordCount >= 150);
}

function chunkText(text) {
  if (typeof text !== 'string') return [];

  const lines = text.split(/\r?\n/);
  const chapterPattern = /^chapter\s+(\d+)\s*:\s*(.*)$/i;
  const hasChapterMarkers = lines.some((line) => chapterPattern.test(line.trim()));
  const sections = [];
  const chapterBodies = [];
  let currentChapter = null;
  let currentSection = null;

  for (const line of lines) {
    const value = line.trim();
    const chapterMatch = value.match(chapterPattern);

    if (chapterMatch) {
      if (currentSection) sections.push(currentSection);
      currentSection = null;
      currentChapter = chapterMatch[2].trim();
      chapterBodies.push({ chapter: currentChapter, lines: [] });
      continue;
    }

    if (hasChapterMarkers && !currentChapter) {
      continue;
    }

    if (isHeading(value)) {
      if (currentSection) sections.push(currentSection);
      currentSection = { chapter: currentChapter, heading: value, lines: [] };
      continue;
    }

    if (currentSection) currentSection.lines.push(line);
    if (currentChapter && chapterBodies.length) chapterBodies[chapterBodies.length - 1].lines.push(line);
  }

  if (currentSection) sections.push(currentSection);

  const usableSections = sections
    .map((section) => ({ ...section, text: section.lines.join('\n').trim() }))
    .filter((section) => wordCount(section.text) > 0);

  if (usableSections.length) {
    const chunks = usableSections.flatMap((section) => {
      const chunk = makeChunk(section, section.text);
      return chunk.wordCount > 650
        ? splitAtSentence(chunk.text).map((part) => makeChunk(section, part))
        : [chunk];
    });
    return normalizeChunks(chunks);
  }

  if (!hasChapterMarkers) {
    const allText = lines.join('\n').trim();
    return normalizeChunks(splitAtSentence(allText).map((part, index) => makeChunk({
      chapter: null,
      heading: `Section ${index + 1}`
    }, part)));
  }

  const fallbackSections = chapterBodies
    .map((chapter, index) => ({
      chapter: chapter.chapter,
      heading: `Section ${index + 1}`,
      text: chapter.lines.join('\n').trim()
    }))
    .filter((section) => wordCount(section.text) > 0);

  return normalizeChunks(fallbackSections.flatMap((section) => {
    const chunk = makeChunk(section, section.text);
    return chunk.wordCount > 650
      ? splitAtSentence(chunk.text).map((part) => makeChunk(section, part))
      : [chunk];
  }));
}

module.exports = { chunkText, isHeading, splitAtSentence };
