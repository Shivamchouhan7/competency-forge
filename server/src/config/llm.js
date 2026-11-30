const dns = require('dns');

if (dns.setDefaultResultOrder) {
  dns.setDefaultResultOrder('ipv4first');
}

let lastRequestStartedAt = 0;

function stripMarkdownFences(text) {
  if (typeof text !== 'string') return '';
  const trimmed = text.trim();
  const match = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return match ? match[1].trim() : trimmed;
}

function createRequestError(status, body, apiKey) {
  const safeBody = String(body || '').split(apiKey).join('[redacted]').slice(0, 300);
  const error = new Error(`HTTP ${status}: ${safeBody}`);
  error.status = status;
  return error;
}

async function waitForRequestInterval() {
  const intervalMs = Number(process.env.LLM_MIN_INTERVAL_MS || 13000);
  if (lastRequestStartedAt === 0 || !Number.isFinite(intervalMs) || intervalMs <= 0) {
    return;
  }

  const remainingMs = intervalMs - (Date.now() - lastRequestStartedAt);
  if (remainingMs > 0) {
    await new Promise((resolve) => setTimeout(resolve, remainingMs));
  }
}

async function callLLMJson(system, user) {
  const apiKey = process.env.LLM_API_KEY;
  const model = process.env.LLM_MODEL || 'gemini-3.8-flash';

  if (!apiKey) {
    throw new Error('LLM_API_KEY is not configured in environment variables');
  }

  const normalizedModel = model.startsWith('models/') ? model.slice(7) : model;
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(normalizedModel)}:generateContent`;
  const payload = {
    contents: [{ role: 'user', parts: [{ text: user }] }],
    generationConfig: { responseMimeType: 'application/json' }
  };

  if (system && typeof system === 'string' && system.trim()) {
    payload.system_instruction = { parts: [{ text: system.trim() }] };
  }

  const maxRetries = 2;
  const retryDelayMs = 5000;
  let lastStatus = 'unknown';
  let lastBodyText = '';

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    await waitForRequestInterval();
    const startedAt = Date.now();
    lastRequestStartedAt = startedAt;

    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(30000)
      });

      lastStatus = response.status;
      lastBodyText = await response.text();
      console.log(`LLM attempt ${attempt + 1}: HTTP ${response.status}, ${Date.now() - startedAt} ms`);

      if (response.status === 429) {
        throw createRequestError(response.status, lastBodyText, apiKey);
      }

      if (response.status >= 500 && response.status < 600) {
        if (attempt < maxRetries) {
          await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
          continue;
        }
        throw createRequestError(response.status, lastBodyText, apiKey);
      }

      if (!response.ok) {
        throw createRequestError(response.status, lastBodyText, apiKey);
      }

      let envelope;
      let parsedResult;
      try {
        envelope = JSON.parse(lastBodyText);
        const parts = envelope.candidates?.[0]?.content?.parts || [];
        const rawText = parts.map((part) => part.text || '').join('').trim();
        parsedResult = JSON.parse(stripMarkdownFences(rawText));
      } catch {
        if (attempt < maxRetries) {
          await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
          continue;
        }
        throw createRequestError(response.status, lastBodyText, apiKey);
      }

      return parsedResult;
    } catch (error) {
      if (error.status === 429 || (typeof error.status === 'number' && error.status < 500)) {
        throw error;
      }

      const isTimeout = error.name === 'TimeoutError' || error.name === 'AbortError';
      if (isTimeout) {
        lastStatus = 'timeout';
        console.log(`LLM attempt ${attempt + 1}: timeout, ${Date.now() - startedAt} ms`);
        if (attempt < maxRetries) {
          await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
          continue;
        }
        throw new Error(`HTTP timeout: ${lastBodyText.split(apiKey).join('[redacted]').slice(0, 300)}`);
      }

      if (error.status && error.status >= 500) {
        throw error;
      }

      if (error.message && error.message.startsWith('HTTP ')) {
        throw error;
      }

      console.log(`LLM attempt ${attempt + 1}: network error, ${Date.now() - startedAt} ms`);
      const errorText = String(lastBodyText || error.message).split(apiKey).join('[redacted]').slice(0, 300);
      throw new Error(`HTTP ${lastStatus}: ${errorText}`);
    }
  }

  throw createRequestError(lastStatus, lastBodyText, apiKey);
}

module.exports = { callLLMJson, stripMarkdownFences };
