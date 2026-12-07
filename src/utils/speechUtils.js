// File: src/utils/speechUtils.js
// Vikash AI — Speech Text Shaping, Chunking & Device Context Helpers

export function splitTextIntoSpeechChunks(text, maxLen = 175, firstChunkMax = 115) {
  // Split only on real sentence endings — never after list numbers (1.) or short abbreviations
  const sentences = String(text || '')
    .split(/(?<=[।!?])\s+|(?<!\b\d{1,2})(?<!\b[A-Za-z])(?<=\.)\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const chunks = [];
  let current = '';

  const getCurrentLimit = () => (chunks.length === 0 ? firstChunkMax : maxLen);

  for (const s of sentences) {
    const limit = getCurrentLimit();
    if ((current + ' ' + s).trim().length <= limit) {
      current = (current + ' ' + s).trim();
    } else {
      if (current) chunks.push(current);
      const nextLimit = getCurrentLimit();
      if (s.length > nextLimit) {
        const words = s.split(/\s+/);
        let part = '';
        for (const w of words) {
          const wordLimit = getCurrentLimit();
          if ((part + ' ' + w).trim().length <= wordLimit) {
            part = (part + ' ' + w).trim();
          } else {
            if (part) chunks.push(part);
            part = w;
          }
        }
        current = part;
      } else {
        current = s;
      }
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

const ORDINAL_SPEECH_MAP = {
  1: 'पहला',
  2: 'दूसरा',
  3: 'तीसरा',
  4: 'चौथा',
  5: 'पाँचवाँ',
  6: 'छठा',
  7: 'सातवाँ',
  8: 'आठवाँ',
  9: 'नौवाँ',
  10: 'दसवाँ'
};

export function cleanTextForSpeech(text) {
  const raw = String(text || '')
    // Remove code blocks and custom box markers
    .replace(/```[a-zA-Z0-9_-]*\n?[\s\S]*?```/g, ' ')
    .replace(/```[a-zA-Z0-9_-]*\n?/g, ' ')
    .replace(/^:::(?:copy|math|tip|warning|note|quote)[^\n]*$/gim, ' ')
    .replace(/^:::\s*$/gm, ' ')
    // Strip link-only metadata lines (e.g., "- Live Link: ... | GitHub: [GitHub Repo](...)")
    .replace(
      /^\s*[-*•]?\s*\*{0,2}(?:Live\s*Link|GitHub|Demo\s*Link|Repo|Verify\s*Link|Source|Portfolio\s*Link|Website\s*Link)\s*:?\*{0,2}\s*(?:\[[^\]]*\]\([^)]*\)|https?:\/\/\S+).*$/gim,
      ''
    )
    // Strip inline "| GitHub: [GitHub Repo](...)" or "Live Link: ..." segments
    .replace(
      /\|\s*\*{0,2}(?:Live\s*Link|GitHub|Demo\s*Link|Repo|Verify\s*Link)\s*:?\*{0,2}\s*(?:\[[^\]]*\]\([^)]*\)|https?:\/\/\S+)/gi,
      ''
    )
    // Replace markdown links with readable label only (skip generic "GitHub Repo" / URL labels)
    .replace(/\[([^\]]+)\]\((?:https?:\/\/|tel:|mailto:)[^)]+\)/gi, (_, label) => {
      const cleanLabel = String(label || '').trim();
      if (/^(?:github\s*repo|live\s*link|link|click\s*here|here|https?:\/\/|www\.|[a-z0-9-]+\.[a-z]{2,})/i.test(cleanLabel)) {
        return ' ';
      }
      return cleanLabel;
    })
    // Remove raw URLs, domains & emails
    .replace(/(?:https?:\/\/|www\.|tel:|mailto:)\S+/gi, ' ')
    .replace(
      /\b[a-z0-9-]{2,}(?:\.[a-z0-9-]{2,})+\.(?:ac\.in|edu\.in|gov\.in|org\.in|com|in|org|net|io|app)(?:\/\S*)?/gi,
      ' '
    )
    .replace(/\b[\w.+-]+@[\w-]+\.[\w.-]+\b/g, ' ')
    // Convert numbered list items "1. Title" -> natural sentence break + ordinal (prevents "1." sticking to previous line)
    .replace(/(?:^|\n)\s*(\d{1,2})\.\s+/g, (_, numStr) => {
      const n = Number(numStr);
      const label = ORDINAL_SPEECH_MAP[n] || `नंबर ${n}`;
      return `। ${label}, `;
    })
    // Strip markdown bullet dashes so TTS never says "minus"
    .replace(/(?:^|\n)\s*[-*•]+\s+/g, '। ')
    // Convert word/word slashes (e.g., GitHub/Instagram) to natural "aur"
    .replace(/([a-zA-Z\u0900-\u097F])\/([a-zA-Z\u0900-\u097F])/g, '$1 aur $2')
    // Convert em-dash / en-dash / spaced hyphen to soft comma pause
    .replace(/\s*[—–]\s*|\s+-\s+/g, ', ')
    // Strip emojis and markdown symbols
    .replace(/[\p{Extended_Pictographic}\p{Emoji_Presentation}\uFE0F\u200D]/gu, ' ')
    .replace(/\\(?:text|mathbf|frac|times)\b/g, ' ')
    .replace(/[*_`~>•|$\\{}()]/g, ' ')
    .replace(/^-{3,}$/gm, ' ')
    .replace(/#{1,6}\s+/g, ' ')
    .replace(/\n+/g, '। ')
    .replace(/[।.,]{2,}/g, '।')
    .replace(/^\s*[।,.:-]+\s*/, '')
    .replace(/\s+/g, ' ')
    .trim();

  return raw;
}

export function cleanTextForSpeech(text) {
  return String(text || '')
    .replace(/```[a-zA-Z0-9_-]*\n?/g, ' ')
    .replace(/^:::(?:copy|math|tip|warning|note|quote)[^\n]*$/gim, ' ')
    .replace(/^:::\s*$/gm, ' ')
    .replace(/\[([^\]]+)\]\((?:https?:\/\/|tel:|mailto:)[^)]+\)/gi, '$1')
    .replace(/(?:https?:\/\/|www\.|tel:|mailto:)\S+/gi, ' ')
    .replace(
      /\b[a-z0-9-]{2,}(?:\.[a-z0-9-]{2,})+\.(?:ac\.in|edu\.in|gov\.in|org\.in|com|in|org|net|io|app)(?:\/\S*)?/gi,
      ' '
    )
    .replace(/\b[\w.+-]+@[\w-]+\.[\w.-]+\b/g, ' ')
    .replace(/[\p{Extended_Pictographic}\p{Emoji_Presentation}\uFE0F\u200D]/gu, ' ')
    .replace(/\\(?:text|mathbf|frac|times)\b/g, ' ')
    .replace(/[*_`~>•|$\\{}]/g, ' ')
    .replace(/^-{3,}$/gm, ' ')
    .replace(/#{1,6}\s+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractNextSpokenSentence(buffer) {
  const s = String(buffer || '');
  for (let i = 0; i < s.length; i += 1) {
    const ch = s[i];
    if (ch === '।' || ch === '!' || ch === '?' || ch === '\n') {
      const next = s[i + 1];
      if (!next || /\s/.test(next)) {
        const sentence = s.slice(0, i + 1).trim();
        if (sentence.length >= 6) {
          return { sentence, rest: s.slice(i + 1).trimStart() };
        }
      }
    } else if (ch === '.') {
      const prev = s[i - 1] || '';
      const next = s[i + 1] || '';
      if (!/\d/.test(prev) && (!next || /\s/.test(next))) {
        const sentence = s.slice(0, i + 1).trim();
        if (sentence.length >= 12) {
          return { sentence, rest: s.slice(i + 1).trimStart() };
        }
      }
    }
  }
  return null;
}

export async function getDeviceContext(cachedGeoStr = '') {
  const ua = navigator.userAgent || '';
  const os = /Android/i.test(ua) ? 'Android' : /iPhone|iPad|iPod/i.test(ua) ? 'iPhone' : 'Desktop';
  let isBraveBrowser = false;
  try {
    if (navigator.brave?.isBrave) isBraveBrowser = await navigator.brave.isBrave();
  } catch {}
  const browser = isBraveBrowser ? 'Brave' : /Edg/i.test(ua) ? 'Edge' : /Chrome/i.test(ua) ? 'Chrome' : 'Browser';
  let batteryText = 'Hidden by browser';
  try {
    if (navigator.getBattery) {
      const b = await navigator.getBattery();
      const pct = Math.round((b.level || 0) * 100);
      batteryText =
        isBraveBrowser && pct === 100 && b.charging && b.chargingTime === 0
          ? 'Hidden by Brave Shield'
          : `${pct}% (${b.charging ? 'Charging' : 'Not Charging'})`;
    }
  } catch {}
  return {
    platform: `${os} • ${browser} (${window.innerWidth}x${window.innerHeight})`,
    batteryText,
    networkText: navigator.onLine === false ? 'Offline' : 'Online',
    locationText: cachedGeoStr
  };
}