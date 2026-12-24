import { env } from '../config/env.js';

const DEFAULT_TIMEOUT_MS = 6_000;

/**
 * Calls Google Gemini generateContent REST API with an AbortController timeout.
 * Returns null if GEMINI_API_KEY is missing so callers can fall back cleanly.
 */
export async function generateWithGemini({
  prompt,
  systemInstruction,
  temperature = 0.6,
  maxOutputTokens = 300,
  timeoutMs = DEFAULT_TIMEOUT_MS,
}) {
  if (!env.geminiApiKey) {
    return null;
  }

  const model = env.geminiModel || 'gemini-3.5-flash-lite';
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

  const body = {
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: {
      temperature,
      // Thinking models spend output tokens before answering, so leave room
      maxOutputTokens: Math.max(maxOutputTokens, 1024),
      ...(model.includes('2.5-flash') ? { thinkingConfig: { thinkingBudget: 0 } } : {}),
    },
  };

  if (systemInstruction) {
    body.systemInstruction = {
      parts: [{ text: systemInstruction }],
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': env.geminiApiKey,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`Gemini API ${res.status}: ${errText.slice(0, 200)}`);
    }

    const data = await res.json();
    const text = data?.candidates?.[0]?.content?.parts
      ?.map((part) => part.text || '')
      .join('')
      .trim();

    if (!text) {
      throw new Error('Gemini returned an empty response');
    }

    return text;
  } finally {
    clearTimeout(timer);
  }
}