const BLOCKED_TERMS = [
  'fuck',
  'fucker',
  'fucking',
  'motherfucker',
  'shit',
  'bullshit',
  'bitch',
  'bastard',
  'asshole',
  'dickhead',
  'cunt',
  'whore',
  'slut',
  'nigger',
  'faggot',
  'retard',
  'idiot',
  'moron',
  'stfu',
  'kys',
  'kill yourself',
  'die loser',
  'go die',
  'useless trash',
  'madarchod',
  'behenchod',
  'bhenchod',
  'chutiya',
  'harami',
  'gandu',
];

const CHAR_SUBS = {
  '@': 'a',
  '4': 'a',
  '3': 'e',
  '1': 'i',
  '!': 'i',
  '0': 'o',
  '$': 's',
  '5': 's',
  '7': 't',
};

function normalizeText(input) {
  const out = String(input || '').toLowerCase();
  let mapped = '';
  for (const ch of out) {
    mapped += ch in CHAR_SUBS ? CHAR_SUBS[ch] : ch;
  }
  return mapped.replace(/[^a-z0-9*\s]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function collapseSpacedLetters(normalized) {
  // Turns "f u c k" or "s h i t" into "fuck" / "shit" while preserving normal words
  return normalized.replace(/\b(?:[a-z*]\s+){2,}[a-z*]\b/g, (match) => match.replace(/\s+/g, ''));
}

function tokenMatchesBlocked(token, term) {
  if (!token.includes('*')) return token === term;
  if (token.length !== term.length) return false;
  let literalChars = 0;
  for (let i = 0; i < term.length; i += 1) {
    if (token[i] === '*') continue;
    if (token[i] !== term[i]) return false;
    literalChars += 1;
  }
  return literalChars >= 2;
}

export function checkMessageSafety(rawText) {
  const normalized = normalizeText(rawText);
  if (!normalized) {
    return { safe: true, reason: null };
  }

  const collapsed = collapseSpacedLetters(normalized);
  const candidates = [normalized, collapsed];

  for (const text of candidates) {
    const tokens = text.split(' ');
    for (const term of BLOCKED_TERMS) {
      if (term.includes(' ')) {
        const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        if (new RegExp(`\\b${escaped}\\b`, 'i').test(text)) {
          return {
            safe: false,
            reason: 'Message rejected due to abusive or inappropriate content',
          };
        }
        continue;
      }

      if (tokens.some((token) => tokenMatchesBlocked(token, term))) {
        return {
          safe: false,
          reason: 'Message rejected due to abusive or inappropriate content',
        };
      }
    }
  }

  return { safe: true, reason: null };
}

/**
 * Sliding-window per-key rate limiter (default: 5 messages per 10 seconds).
 */
export function createSlidingWindowLimiter({ max = 5, windowMs = 10_000 } = {}) {
  /** @type {Map<string, number[]>} */
  const historyByKey = new Map();

  function check(key, now = Date.now()) {
    const cutoff = now - windowMs;
    const prev = historyByKey.get(key) || [];
    const active = prev.filter((ts) => ts > cutoff);

    if (active.length >= max) {
      const oldest = active[0];
      const retryAfterMs = Math.max(0, oldest + windowMs - now);
      historyByKey.set(key, active);
      return {
        allowed: false,
        remaining: 0,
        retryAfterMs,
      };
    }

    active.push(now);
    historyByKey.set(key, active);
    return {
      allowed: true,
      remaining: Math.max(0, max - active.length),
      retryAfterMs: 0,
    };
  }

  function reset(key) {
    if (key) {
      historyByKey.delete(key);
    } else {
      historyByKey.clear();
    }
  }

  return { check, reset };
}