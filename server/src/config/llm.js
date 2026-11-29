const dns = require('dns');

// Prefer IPv4 DNS resolution to avoid slow IPv6 fallback on Windows
if (dns.setDefaultResultOrder) {
  dns.setDefaultResultOrder('ipv4first');
}

/**
 * Strips markdown code fences (e.g. ```json ... ```) from text if present.
 * @param {string} text
 * @returns {string}
 */
function stripMarkdownFences(text) {
  if (typeof text !== 'string') return '';
  const trimmed = text.trim();
  const match = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return match ? match[1].trim() : trimmed;
}

/**
 * Calls the LLM provider (Google Gemini) in JSON output mode and parses the result.
 * Retries up to 2 times on invalid JSON or HTTP 429/5xx with a 2-second delay.
 * Never logs the API key or puts it in the URL query string.
 *
 * @param {string} system - System prompt / instruction
 * @param {string} user - User prompt text
 * @returns {Promise<any>} Parsed JSON response
 */
async function callLLMJson(system, user) {
  const apiKey = process.env.LLM_API_KEY;
  const model = process.env.LLM_MODEL || 'gemini-3.8-flash';

  if (!apiKey) {
    throw new Error('LLM_API_KEY is not configured in environment variables');
  }

  // Normalize model name (remove leading 'models/' prefix if present)
  const normalizedModel = model.startsWith('models/') ? model.slice(7) : model;
  // Send API key ONLY in x-goog-api-key header, never in URL query string
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(normalizedModel)}:generateContent`;

  // Construct request payload with JSON response mode
  const payload = {
    contents: [
      {
        role: 'user',
        parts: [{ text: user }]
      }
    ],
    generationConfig: {
      responseMimeType: 'application/json'
    }
  };

  // Attach system instruction if provided
  if (system && typeof system === 'string' && system.trim()) {
    payload.system_instruction = {
      parts: [{ text: system.trim() }]
    };
  }

  const maxRetries = 2;
  const retryDelayMs = 2000;
  let lastStatus = 0;
  let lastBodyText = '';

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey
        },
        body: JSON.stringify(payload)
      });

      lastStatus = res.status;
      lastBodyText = await res.text();

      // Retry on HTTP 429 (rate limit/quota) or 5xx (server errors)
      if (res.status === 429 || (res.status >= 500 && res.status < 600)) {
        if (attempt < maxRetries) {
          await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
          continue;
        }
        throw new Error(`HTTP ${lastStatus}: ${lastBodyText.slice(0, 200)}`);
      }

      // Non-retryable HTTP client errors
      if (!res.ok) {
        throw new Error(`HTTP ${lastStatus}: ${lastBodyText.slice(0, 200)}`);
      }

      // Parse text content from Gemini candidates
      const data = JSON.parse(lastBodyText);
      const candidates = data.candidates || [];
      const parts = (candidates[0] && candidates[0].content && candidates[0].content.parts) || [];
      const rawText = parts.map((p) => p.text || '').join('').trim();

      // Strip markdown code fences if present
      const cleaned = stripMarkdownFences(rawText);

      try {
        return JSON.parse(cleaned);
      } catch (parseError) {
        // Invalid JSON: retry up to 2 times
        if (attempt < maxRetries) {
          await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
          continue;
        }
        throw new Error(`HTTP ${lastStatus}: ${lastBodyText.slice(0, 200)}`);
      }
    } catch (err) {
      // Rethrow already formatted errors
      if (err.message && err.message.startsWith('HTTP ')) {
        throw err;
      }

      // Retry network exceptions if attempts remain
      if (attempt < maxRetries) {
        await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
        continue;
      }

      throw new Error(`HTTP ${lastStatus || 500}: ${lastBodyText ? lastBodyText.slice(0, 200) : err.message.slice(0, 200)}`);
    }
  }

  throw new Error(`HTTP ${lastStatus}: ${lastBodyText.slice(0, 200)}`);
}

module.exports = { callLLMJson };
module.exports.callLLMJson = callLLMJson;
