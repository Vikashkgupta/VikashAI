// File: src/utils/speechUtils.js
// Vikash AI — Speech Text Shaping, Chunking & Device Context Helpers

export function splitTextIntoSpeechChunks(text, maxLen = 165, firstChunkMax = 105) {
  const sentences = String(text || '')
    .split(/(?<=[।.!?])\s+/)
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
  let batteryText = 'ब्राउज़र द्वारा छुपाया गया';
  try {
    if (navigator.getBattery) {
      const b = await navigator.getBattery();
      const pct = Math.round((b.level || 0) * 100);
      batteryText =
        isBraveBrowser && pct === 100 && b.charging && b.chargingTime === 0
          ? 'Brave Shield चालू होने के कारण बैटरी % छुपी है'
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