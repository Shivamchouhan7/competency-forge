const pdfParse = require('pdf-parse');
const NO_USABLE_TEXT_ERROR = 'This PDF has no usable text. Scanned PDFs are not supported.';

async function extractText(buffer) {
  if (!Buffer.isBuffer(buffer)) {
    throw new TypeError('PDF input must be a buffer');
  }

  const data = await pdfParse(buffer);
  const text = data.text || '';

  if (text.length < 200) {
    throw new Error(NO_USABLE_TEXT_ERROR);
  }

  return text;
}

module.exports = { extractText, NO_USABLE_TEXT_ERROR };
