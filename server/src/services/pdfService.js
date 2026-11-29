const pdfParse = require('pdf-parse');

async function extractText(buffer) {
  if (!Buffer.isBuffer(buffer)) {
    throw new TypeError('PDF input must be a buffer');
  }

  const data = await pdfParse(buffer);
  const text = data.text || '';

  if (text.length < 200) {
    throw new Error('PDF has no text layer');
  }

  return text;
}

module.exports = { extractText };
