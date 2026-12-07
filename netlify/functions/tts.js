// File: netlify/functions/tts.js
// Vikash AI — Multi-Voice TTS Engine (Vikash, Ananya, Narendra Modi, Amitabh Bachchan, Osho, Elon Musk, Donald Trump)

import { VOICE_MODEL_IDS } from './voiceModels.js';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Expose-Headers': 'X-Voice-Source, X-Playback-Rate, X-Selected-Voice, X-Fish-Debug',
  'Access-Control-Max-Age': '86400'
};

const VALID_VOICES = new Set(['vikash', 'female', 'elon', 'modi', 'trump', 'amitabh', 'osho']);

function jsonResponse(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...CORS_HEADERS }
  });
}

const HINGLISH_TO_DEVANAGARI = {
  // Greetings & pronouns
  namaste: 'नमस्ते',
  pranam: 'प्रणाम',
  main: 'मैं',
  mai: 'मैं',
  mera: 'मेरा',
  meri: 'मेरी',
  mere: 'मेरे',
  hum: 'हम',
  hamara: 'हमारा',
  hamari: 'हमारी',
  hamare: 'हमारे',
  aap: 'आप',
  aapka: 'आपका',
  aapki: 'आपकी',
  aapke: 'आपके',
  tum: 'तुम',
  tumhara: 'तुम्हारा',
  tumhari: 'तुम्हारी',
  tumhare: 'तुम्हारे',
  unka: 'उनका',
  unki: 'उनकी',
  unke: 'उनके',
  unhone: 'उन्होंने',
  apna: 'अपना',
  apni: 'अपनी',
  apne: 'अपने',
  yeh: 'यह',
  ye: 'ये',
  woh: 'वह',
  wo: 'वो',
  iska: 'इसका',
  iski: 'इसकी',
  iske: 'इसके',
  isme: 'इसमें',
  ismein: 'इसमें',
  jisme: 'जिसमें',
  jismein: 'जिसमें',
  jise: 'जिसे',
  jisko: 'जिसको',
  jinka: 'जिनका',
  jinki: 'जिनकी',
  jinke: 'जिनके',
  inme: 'इनमें',
  inmein: 'इनमें',
  unme: 'उनमें',
  unmein: 'उनमें',
  kisi: 'किसी',
  koi: 'कोई',

  // Questions & connectors
  kaise: 'कैसे',
  kaisi: 'कैसी',
  kaisa: 'कैसा',
  kya: 'क्या',
  kyun: 'क्यों',
  kyu: 'क्यों',
  kyunki: 'क्योंकि',
  kyuki: 'क्योंकि',
  kab: 'कब',
  kahan: 'कहाँ',
  kaha: 'कहाँ',
  jahan: 'जहाँ',
  jaha: 'जहाँ',
  wahan: 'वहाँ',
  waha: 'वहाँ',
  yahan: 'यहाँ',
  yaha: 'यहाँ',
  kaun: 'कौन',
  kon: 'कौन',
  kitna: 'कितना',
  kitne: 'कितने',
  kitni: 'कितनी',
  aur: 'और',
  ya: 'या',
  lekin: 'लेकिन',
  magar: 'मगर',
  agar: 'अगर',
  par: 'पर',
  tak: 'तक',
  bhi: 'भी',
  hi: 'ही',
  toh: 'तो',
  to: 'तो',
  isliye: 'इसलिए',
  jab: 'जब',
  tab: 'तब',
  phir: 'फिर',
  fir: 'फिर',
  sirf: 'सिर्फ़',
  bas: 'बस',
  bina: 'बिना',
  saath: 'साथ',
  sath: 'साथ',
  liye: 'लिए',
  bare: 'बारे',
  baare: 'बारे',
  mein: 'में',
  me: 'में',
  se: 'से',
  ko: 'को',
  ka: 'का',
  ki: 'की',
  ke: 'के',
  ne: 'ने',

  // Common verbs & auxiliaries
  hai: 'है',
  hain: 'हैं',
  hoon: 'हूँ',
  hu: 'हूँ',
  tha: 'था',
  thi: 'थी',
  the: 'थे',
  hoga: 'होगा',
  hogi: 'होगी',
  honge: 'होंगे',
  hona: 'होना',
  hota: 'होता',
  hoti: 'होती',
  hote: 'होते',
  hua: 'हुआ',
  hui: 'हुई',
  hue: 'हुए',
  raha: 'रहा',
  rahi: 'रही',
  rahe: 'रहे',
  gaya: 'गया',
  gayi: 'गयी',
  gaye: 'गये',
  diya: 'दिया',
  diye: 'दिए',
  liya: 'लिया',
  milta: 'मिलता',
  milti: 'मिलती',
  milte: 'मिलते',
  milega: 'मिलेगा',
  chahiye: 'चाहिए',
  chahte: 'चाहते',
  chahti: 'चाहती',
  chahta: 'चाहता',
  sakta: 'सकता',
  sakti: 'सकती',
  sakte: 'सकते',
  nahi: 'नहीं',
  nahin: 'नहीं',
  na: 'ना',
  mat: 'मत',
  kar: 'कर',
  karna: 'करना',
  karne: 'करने',
  karke: 'करके',
  karta: 'करता',
  karti: 'करती',
  karte: 'करते',
  kiya: 'किया',
  kiye: 'किए',
  karo: 'करो',
  kariye: 'करिए',
  karein: 'करें',
  bana: 'बना',
  bani: 'बनी',
  bane: 'बने',
  banaya: 'बनाया',
  banayi: 'बनाई',
  banaye: 'बनाए',
  bataye: 'बताइए',
  bataiye: 'बताइए',
  batao: 'बताओ',
  bataya: 'बताया',
  bata: 'बता',
  dekho: 'देखो',
  dekhiye: 'देखिए',
  dekh: 'देख',
  suno: 'सुनो',
  suniye: 'सुनिए',
  samjho: 'समझो',
  samajh: 'समझ',
  janna: 'जानना',
  jaanna: 'जानना',
  jaante: 'जानते',
  jante: 'जानते',
  padhai: 'पढ़ाई',
  padh: 'पढ़',
  likha: 'लिखा',
  likh: 'लिख',

  // Common adjectives, nouns & adverbs
  abhi: 'अभी',
  aaj: 'आज',
  kal: 'कल',
  kai: 'कई',
  kayi: 'कई',
  kuch: 'कुछ',
  kuchh: 'कुछ',
  sab: 'सब',
  sabhi: 'सभी',
  sabse: 'सबसे',
  har: 'हर',
  ek: 'एक',
  do: 'दो',
  teen: 'तीन',
  char: 'चार',
  paanch: 'पाँच',
  pehle: 'पहले',
  pahle: 'पहले',
  baad: 'बाद',
  bahut: 'बहुत',
  bohot: 'बहुत',
  behtareen: 'बेहतरीन',
  shandaar: 'शानदार',
  badhiya: 'बढ़िया',
  badiya: 'बढ़िया',
  accha: 'अच्छा',
  acha: 'अच्छा',
  acchi: 'अच्छी',
  achi: 'अच्छी',
  acche: 'अच्छे',
  ache: 'अच्छे',
  theek: 'ठीक',
  thik: 'ठीक',
  sahi: 'सही',
  galat: 'गलत',
  khas: 'ख़ास',
  khaas: 'ख़ास',
  alag: 'अलग',
  poora: 'पूरा',
  pura: 'पूरा',
  puri: 'पूरी',
  pure: 'पूरे',
  thoda: 'थोड़ा',
  thodi: 'थोड़ी',
  thode: 'थोड़े',
  zyada: 'ज़्यादा',
  jyada: 'ज़्यादा',
  kam: 'कम',
  naya: 'नया',
  nayi: 'नयी',
  naye: 'नये',
  purana: 'पुराना',
  purani: 'पुरानी',
  bada: 'बड़ा',
  badi: 'बड़ी',
  bade: 'बड़े',
  chota: 'छोटा',
  choti: 'छोटी',
  chote: 'छोटे',
  sundar: 'सुंदर',
  khush: 'खुश',
  suvidha: 'सुविधा',
  shamil: 'शामिल',
  zariye: 'ज़रिए',
  jariye: 'ज़रिए',
  madad: 'मदद',
  jankari: 'जानकारी',
  jaankari: 'जानकारी',
  baat: 'बात',
  kaam: 'काम',
  samay: 'समय',
  waqt: 'वक्त',
  din: 'दिन',
  raat: 'रात',
  subah: 'सुबह',
  shaam: 'शाम',
  saal: 'साल',
  mahina: 'महीना',
  jagah: 'जगह',
  shehar: 'शहर',
  gaon: 'गाँव',
  ghar: 'घर',
  dost: 'दोस्त',
  bhai: 'भाई',
  shukriya: 'शुक्रिया',
  dhanyawad: 'धन्यवाद',
  swagat: 'स्वागत',
  zaroor: 'ज़रूर',
  zarur: 'ज़रूर',
  jaroor: 'ज़रूर',
  bilkul: 'बिल्कुल',
  shayad: 'शायद',
  matlab: 'मतलब',
  tarah: 'तरह',
  jaise: 'जैसे',
  jaisa: 'जैसा',
  jaisi: 'जैसी',
  wajah: 'वजह',
  wala: 'वाला',
  wali: 'वाली',
  wale: 'वाले',

  // Proper nouns & tech terms for crisp Indian pronunciation
  vikash: 'विकास',
  kshirsagar: 'क्षीरसागर',
  mairwa: 'मैरवा',
  barabanki: 'बाराबंकी',
  unnao: 'उन्नाव',
  siwan: 'सीवान',
  artspot: 'आर्टस्पॉट',
  django: 'जैंगो',
  github: 'गिटहब'
};

function isLikelyHinglishOrHindi(text) {
  if (/[\u0900-\u097F]/.test(text)) return true;
  const markers =
    String(text || '').match(
      /\b(?:hai|hain|hoon|aur|mein|liye|apne|unke|jisme|isme|bataiye|banaye|kya|aap|kaise|nahi|kar|raha|rahe|wala|wali|wale|tak|zariye|shamil|suvidha|jahan|inmein)\b/gi
    ) || [];
  return markers.length >= 2;
}

function normalizeHinglishWords(text) {
  if (!isLikelyHinglishOrHindi(text)) return String(text || '');
  return String(text || '').replace(/\b([a-zA-Z]{2,15})\b/g, (full, word) => {
    const mapped = HINGLISH_TO_DEVANAGARI[word.toLowerCase()];
    return mapped || full;
  });
}

function shapeTextForNaturalSpeech(rawText) {
  let s = String(rawText || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(
      /^\s*[-*•]?\s*\*{0,2}(?:Live\s*Link|GitHub|Demo\s*Link|Repo|Verify\s*Link)\s*:?\*{0,2}\s*(?:\[[^\]]*\]\([^)]*\)|https?:\/\/\S+).*$/gim,
      ''
    )
    .replace(/\[([^\]]+)\]\((?:https?:\/\/|tel:|mailto:)[^)]+\)/gi, (_, label) => {
      const cleanLabel = String(label || '').trim();
      if (/^(?:github\s*repo|live\s*link|link|https?:\/\/|www\.|[a-z0-9-]+\.[a-z]{2,})/i.test(cleanLabel)) {
        return ' ';
      }
      return cleanLabel;
    })
    .replace(/(?:https?:\/\/|www\.|tel:|mailto:)\S+/gi, ' ')
    .replace(
      /\b[a-z0-9-]{2,}(?:\.[a-z0-9-]{2,})+\.(?:ac\.in|edu\.in|gov\.in|org\.in|com|in|org|net|io|app)(?:\/\S*)?/gi,
      ' '
    )
    .replace(/\b[\w.+-]+@[\w-]+\.[\w.-]+\b/g, ' ')
    .replace(/([a-zA-Z\u0900-\u097F])\/([a-zA-Z\u0900-\u097F])/g, '$1 aur $2')
    .replace(/\s*[—–]\s*|\s+-\s+/g, ', ')
    .replace(/[\p{Extended_Pictographic}\p{Emoji_Presentation}\uFE0F\u200D]/gu, ' ')
    .replace(/[*_`~#>•|$\\()]/g, ' ')
    .replace(/\bASP\.?\s*NET\b/gi, 'ए एस पी डॉट नेट')
    .replace(/\bB\.?\s*Tech\b/gi, 'बी टेक')
    .replace(/\bM\.?\s*Tech\b/gi, 'एम टेक')
    .replace(/\bAIML\b/gi, 'ए आई एम एल')
    .replace(/\bMERN\b/gi, 'मर्न')
    .replace(/\bMVC\b/gi, 'एम वी सी')
    .replace(/\bAPI\b/gi, 'ए पी आई')
    .replace(/\bURL\b/gi, 'यू आर एल')
    .replace(/\bAI\b/g, 'ए आई')
    .replace(/\bUI\b/g, 'यू आई')
    .replace(/\bUX\b/g, 'यू एक्स')
    .replace(/\bCSE\b/gi, 'सी एस ई')
    .replace(/\bAKTU\b/gi, 'ए के टी यू')
    .replace(/\bBTEUP\b/gi, 'बी टी ई यू पी')
    .replace(/\bSITM\b/gi, 'एस आई टी एम')
    .replace(/\s+/g, ' ')
    .trim();

  s = normalizeHinglishWords(s);
  return s.slice(0, 650).trim();
}

function getFishModelIdForVoice(voiceKey) {
  const key = VALID_VOICES.has(voiceKey) ? voiceKey : 'vikash';
  if (key === 'female') return '';

  const configured = String(VOICE_MODEL_IDS[key] || '').trim();
  if (configured && configured.length >= 16) return configured;

  if (key === 'vikash') {
    const legacy = String(process.env.FISH_VOICE_ID || '').trim();
    if (legacy && legacy.length >= 16) return legacy;
  }
  return '';
}

function analyzeSpeechTone(text, voiceKey = 'vikash') {
  const s = String(text || '');
  const isQuestion = s.includes('?') || /(?:क्या|कैसे|कब|कहाँ|क्यों|कौन|बताइए|बताओ)/i.test(s);
  const isExcited =
    s.includes('!') ||
    /(?:बधाई|शानदार|ज़बरदस्त|स्वागत|कमाल|बेहतरीन|अवार्ड|खुशी|congrat|awesome|great)/i.test(s);
  const isSerious =
    /(?:माफ़|दुख|समस्या|एरर|कठिन|चुनौती|महत्वपूर्ण|ध्यान|सफलता|मेहनत|संघर्ष|sorry|important)/i.test(s);

  const basePaceByVoice = {
    vikash: 1.0,
    elon: 1.0,
    modi: 0.94,
    trump: 0.98,
    amitabh: 0.93,
    osho: 0.91
  };
  const baseSpeed = basePaceByVoice[voiceKey] || 1.0;

  if (isExcited) {
    return {
      fishSpeed: Number(Math.min(1.06, baseSpeed + 0.04).toFixed(2)),
      temperature: 0.65,
      topP: 0.72,
      fallbackRate: 1.16
    };
  }
  if (isQuestion) {
    return {
      fishSpeed: Number(Math.min(1.03, baseSpeed + 0.02).toFixed(2)),
      temperature: 0.6,
      topP: 0.68,
      fallbackRate: 1.14
    };
  }
  if (isSerious) {
    return {
      fishSpeed: Number(Math.max(0.9, baseSpeed - 0.03).toFixed(2)),
      temperature: 0.52,
      topP: 0.64,
      fallbackRate: 1.08
    };
  }
  return {
    fishSpeed: baseSpeed,
    temperature: 0.56,
    topP: 0.66,
    fallbackRate: 1.12
  };
}

async function synthesizeWithFishAudio(text, modelId, tone, options = {}) {
  const apiKey = String(process.env.FISH_API_KEY || '').trim();
  if (!apiKey || apiKey === 'PASTE_YOUR_FISH_API_KEY_HERE') {
    return { audio: null, debug: 'FISH_API_KEY missing or placeholder' };
  }
  if (!modelId) {
    return { audio: null, debug: 'Model ID not set for this voice' };
  }

  const isLive = Boolean(options.isLiveCall);
  const maxAttempts = isLive ? 1 : 2;
  const timeoutMs = isLive ? 7500 : 12000;

  let lastDebug = 'unknown';

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const res = await fetch('https://api.fish.audio/v1/tts', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          model: 's2.1-pro-free'
        },
        signal: controller.signal,
        body: JSON.stringify({
          text,
          reference_id: modelId,
          format: 'mp3',
          mp3_bitrate: 128,
          normalize: true,
          latency: 'balanced',
          temperature: tone.temperature,
          top_p: tone.topP,
          prosody: {
            speed: tone.fishSpeed,
            volume: 0
          }
        })
      });
      clearTimeout(timer);

      if (!res.ok) {
        const errBody = await res.text().catch(() => '');
        lastDebug = `HTTP ${res.status}: ${errBody.slice(0, 140)}`;
        if (attempt < maxAttempts && (res.status === 429 || res.status >= 500)) {
          await new Promise((r) => setTimeout(r, 450));
          continue;
        }
        return { audio: null, debug: lastDebug };
      }

      const buf = await res.arrayBuffer();
      if (!buf || buf.byteLength < 400) {
        lastDebug = `Empty audio buffer (${buf?.byteLength || 0} bytes)`;
        return { audio: null, debug: lastDebug };
      }

      return { audio: buf, debug: 'ok' };
    } catch (err) {
      clearTimeout(timer);
      lastDebug = err?.name === 'AbortError' ? `Timeout (${timeoutMs}ms)` : err?.message || 'Network error';
      if (attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 300));
        continue;
      }
      return { audio: null, debug: lastDebug };
    }
  }

  return { audio: null, debug: lastDebug };
}

function splitForNeuralFallback(text, maxLen = 175) {
  const words = String(text || '').split(/\s+/).filter(Boolean);
  const chunks = [];
  let current = '';

  for (const word of words) {
    if (word.length > maxLen) {
      if (current) {
        chunks.push(current);
        current = '';
      }
      for (let i = 0; i < word.length; i += maxLen) {
        chunks.push(word.slice(i, i + maxLen));
      }
      continue;
    }

    if ((current + ' ' + word).trim().length <= maxLen) {
      current = (current + ' ' + word).trim();
    } else {
      if (current) chunks.push(current);
      current = word;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

function detectChunkLang(chunk) {
  const devanagariCount = (chunk.match(/[\u0900-\u097F]/g) || []).length;
  const latinCount = (chunk.match(/[a-zA-Z]/g) || []).length;
  if (devanagariCount === 0 && latinCount > 0) return 'en';
  return 'hi';
}

async function synthesizeNeuralFallbackStream(text) {
  const chunks = splitForNeuralFallback(text, 175);
  if (chunks.length === 0) return null;

  const buffers = [];

  for (const chunk of chunks) {
    const lang = detectChunkLang(chunk);
    const ttsUrl = `https://translate.googleapis.com/translate_tts?ie=UTF-8&client=tw-ob&tl=${lang}&q=${encodeURIComponent(chunk)}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);

    try {
      const res = await fetch(ttsUrl, {
        method: 'GET',
        signal: controller.signal,
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
          Referer: 'https://translate.google.com/'
        }
      });
      clearTimeout(timer);

      if (!res.ok) continue;
      const buf = await res.arrayBuffer();
      if (buf && buf.byteLength > 200) {
        buffers.push(new Uint8Array(buf));
      }
    } catch {
      clearTimeout(timer);
    }
  }

  if (buffers.length === 0) return null;

  const totalBytes = buffers.reduce((sum, b) => sum + b.byteLength, 0);
  const merged = new Uint8Array(totalBytes);
  let offset = 0;
  for (const b of buffers) {
    merged.set(b, offset);
    offset += b.byteLength;
  }
  return merged.buffer;
}

export default async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('', { status: 200, headers: CORS_HEADERS });
  }

  if (req.method === 'GET') {
    const url = new URL(req.url);
    if (url.searchParams.get('ping') === '1') {
      return jsonResponse(200, { ok: true, warm: true });
    }
    return jsonResponse(405, { error: 'Method not allowed' });
  }

  if (req.method !== 'POST') {
    return jsonResponse(405, { error: 'Method not allowed' });
  }

  let body = {};
  try {
    body = await req.json();
  } catch {
    return jsonResponse(400, { error: 'Invalid JSON body' });
  }

  const rawVoice = String(body.voice || 'vikash').trim().toLowerCase();
  const requestedVoice = VALID_VOICES.has(rawVoice) ? rawVoice : 'vikash';
  const isLiveCall = Boolean(body.isLiveCall);
  const spokenText = shapeTextForNaturalSpeech(body.text);

  if (!spokenText) {
    return jsonResponse(400, { error: 'Empty text' });
  }

  const tone = analyzeSpeechTone(spokenText, requestedVoice);
  const fishModelId = getFishModelIdForVoice(requestedVoice);

  let fishDebug = 'female-voice-selected';
  if (requestedVoice !== 'female' && fishModelId) {
    const fishResult = await synthesizeWithFishAudio(spokenText, fishModelId, tone, { isLiveCall });
    fishDebug = fishResult.debug;
    if (fishResult.audio) {
      return new Response(fishResult.audio, {
        status: 200,
        headers: {
          'Content-Type': 'audio/mpeg',
          'Cache-Control': 'no-store',
          'X-Voice-Source': 'fish-audio-custom',
          'X-Selected-Voice': requestedVoice,
          'X-Playback-Rate': '1.0',
          'X-Fish-Debug': 'ok',
          ...CORS_HEADERS
        }
      });
    }
  }

  console.log(`[Vikash AI Fallback] Fish Audio (${requestedVoice}) skipped/failed (${fishDebug}) -> switching to Neural Fallback`);
  const fallbackAudio = await synthesizeNeuralFallbackStream(spokenText);
  if (fallbackAudio) {
    return new Response(fallbackAudio, {
      status: 200,
      headers: {
        'Content-Type': 'audio/mpeg',
        'Cache-Control': 'no-store',
        'X-Voice-Source':
          requestedVoice === 'female' ? 'ananya-indian-female' : 'indian-neural-fallback',
        'X-Selected-Voice': requestedVoice,
        'X-Playback-Rate': String(tone.fallbackRate),
        'X-Fish-Debug': fishDebug.slice(0, 120),
        ...CORS_HEADERS
      }
    });
  }

  console.log(`[Vikash AI Fallback] Both Fish Audio & Neural TTS unavailable (${fishDebug}) -> client browser speech fallback`);
  return jsonResponse(200, { fallback: true, reason: 'tts_unavailable', fishDebug });
};