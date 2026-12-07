// File: netlify/functions/personalChat.js
// Vikash AI — Rock-Solid Personal Assistant Backend (Wave-1/2 + Double Rescue + Resume + Visitor Profile Popup)

import { VIKASH_LINKEDIN_DATA } from './linkedinData.js';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PATCH, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, x-admin-password',
  'Access-Control-Max-Age': '86400'
};

const VALID_VOICE_IDS = new Set(['vikash', 'female', 'modi', 'amitabh', 'osho', 'elon', 'trump']);
const VALID_SOCIAL_TARGETS = new Set([
  'github',
  'instagram',
  'linkedin',
  'facebook',
  'twitter',
  'discord',
  'portfolio',
  'whatsapp',
  'linktree'
]);

const SOCIAL_LABELS = {
  github: 'GitHub',
  instagram: 'Instagram',
  linkedin: 'LinkedIn',
  facebook: 'Facebook',
  twitter: 'Twitter (X)',
  discord: 'Discord',
  portfolio: 'Portfolio',
  whatsapp: 'WhatsApp',
  linktree: 'Linktree'
};

let cachedWorkingModel = null;
let cachedDiscoveredModels = null;
let cachedDiscoveredAt = 0;

const notFoundModels = new Set([
  'gemini-2.0-flash',
  'gemini-2.0-flash-lite',
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
  'gemini-2.5-pro'
]);
const quotaCooldownMap = new Map();

function isModelCoolingDown(name) {
  const until = quotaCooldownMap.get(name);
  if (!until) return false;
  if (Date.now() > until) {
    quotaCooldownMap.delete(name);
    return false;
  }
  return true;
}

function markModelCooldown(name, ms = 45000) {
  quotaCooldownMap.set(name, Date.now() + ms);
}

let cachedGithub = null;
let cachedGithubAt = 0;

let cachedInstagram = null;
let cachedInstagramAt = 0;

let cachedFacebook = null;
let cachedFacebookAt = 0;

let cachedCustomNotes = null;
let cachedCustomNotesAt = 0;

function jsonResponse(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...CORS_HEADERS }
  });
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 4500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function getISTDateTime() {
  const now = new Date();
  const dateStr = now.toLocaleDateString('en-IN', {
    timeZone: 'Asia/Kolkata',
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric'
  });
  const timeStr = now.toLocaleTimeString('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true
  });
  return { dateStr, timeStr };
}

function isSupportedTextModel(name) {
  const n = String(name || '').toLowerCase();
  if (notFoundModels.has(n) || isModelCoolingDown(n)) return false;
  if (
    /embedding|imagen|veo|aqa|tts|audio|robotics|learnlm|image|thinking|omni|transcribe|computer-use|deep-research|argon|carbon|hydrogen|neon|gemma-4|2\.0-|2\.5-pro|2\.5-flash|exp/i.test(
      n
    )
  ) {
    return false;
  }
  return (n.startsWith('gemini-') && n.includes('flash')) || n.startsWith('gemma-3-');
}

function rankModel(name) {
  const n = String(name || '').toLowerCase();
  if (n.startsWith('gemini-3.5') && n.includes('flash-lite')) return 100;
  if (n === 'gemini-flash-latest') return 94;
  if (n.startsWith('gemini-3') && n.includes('flash') && !n.includes('lite') && !n.includes('preview')) return 92;
  if (n === 'gemini-flash-lite-latest') return 88;
  if (n.startsWith('gemini-3') && n.includes('flash-lite') && !n.includes('preview')) return 85;
  if (n.startsWith('gemini-3') && n.includes('flash')) return 80;
  if (n.includes('gemma-3-27b')) return 72;
  if (n.includes('gemma-3-12b')) return 65;
  return 50;
}

function diversifyModelPool(list) {
  const unique = [...new Set(list.filter(Boolean))];
  const primaryLite = unique.find((m) => /flash-lite/i.test(m));
  const primaryFlash = unique.find((m) => /flash/i.test(m) && !/lite/i.test(m));
  const backupLite = unique.find((m) => /flash-lite/i.test(m) && m !== primaryLite);
  const backupGemma = unique.find((m) => /gemma-3/i.test(m));

  const ordered = [primaryLite, primaryFlash, backupLite, backupGemma, ...unique].filter(Boolean);
  return [...new Set(ordered)];
}

function getDefaultCandidateModels() {
  const base = [
    'gemini-3.5-flash-lite',
    'gemini-flash-latest',
    'gemini-flash-lite-latest',
    'gemma-3-27b-it',
    'gemini-3-flash-preview',
    'gemini-3.1-flash-lite-preview'
  ].filter((m) => !isModelCoolingDown(m) && !notFoundModels.has(m));

  const fallbackPool =
    base.length > 0
      ? base
      : ['gemini-flash-latest', 'gemini-flash-lite-latest', 'gemma-3-27b-it'];

  if (cachedWorkingModel && !isModelCoolingDown(cachedWorkingModel) && !notFoundModels.has(cachedWorkingModel)) {
    return diversifyModelPool([cachedWorkingModel, ...fallbackPool.filter((m) => m !== cachedWorkingModel)]);
  }
  return diversifyModelPool(fallbackPool);
}

async function getCandidateModels(apiKey) {
  const now = Date.now();
  if (!cachedDiscoveredModels || now - cachedDiscoveredAt > 10 * 60 * 1000) {
    try {
      const res = await fetchWithTimeout(
        'https://generativelanguage.googleapis.com/v1beta/models',
        { headers: { 'x-goog-api-key': apiKey } },
        1400
      );
      if (res.ok) {
        const data = await res.json();
        const valid = (data.models || [])
          .filter(
            (m) =>
              Array.isArray(m.supportedGenerationMethods) &&
              m.supportedGenerationMethods.includes('generateContent')
          )
          .map((m) => m.name.replace(/^models\//, ''))
          .filter(isSupportedTextModel)
          .sort((a, b) => rankModel(b) - rankModel(a));

        if (valid.length > 0) {
          cachedDiscoveredModels = valid;
          cachedDiscoveredAt = Date.now();
        }
      }
    } catch (err) {
      console.log('[Vikash AI Fallback] Model discovery failed -> using default candidate pool:', err?.message || 'error');
    }
  }

  const pool =
    cachedDiscoveredModels && cachedDiscoveredModels.length > 0
      ? cachedDiscoveredModels.filter((m) => !isModelCoolingDown(m) && !notFoundModels.has(m))
      : getDefaultCandidateModels();

  const diversified = diversifyModelPool(pool.length > 0 ? pool : getDefaultCandidateModels());

  if (cachedWorkingModel && !isModelCoolingDown(cachedWorkingModel) && !notFoundModels.has(cachedWorkingModel)) {
    return [cachedWorkingModel, ...diversified.filter((m) => m !== cachedWorkingModel)];
  }
  return diversified;
}

// Cleanly intercepts all whitelisted [[ACTION:...]] tags even when split across SSE chunks
function createActionTagStreamFilter(onCleanText, onAction, socialLinks = {}) {
  let pending = '';
  let emittedAnyText = false;

  const ACTION_TAG_RX = /\[\[\s*ACTION\s*:\s*([A-Z_]+)(?:\s*:\s*([^\]]+?))?\s*\]\]/i;
  const ACTION_TAG_GLOBAL_RX = /\[\[\s*ACTION\s*:\s*([A-Z_]+)(?:\s*:\s*([^\]]+?))?\s*\]\]/gi;

  const parseAndDispatch = (actionName, arg) => {
    const type = String(actionName || '').trim().toUpperCase();
    const rawArg = String(arg || '').trim();
    const val = rawArg.toLowerCase();

    if (type === 'SET_VOICE' && VALID_VOICE_IDS.has(val)) {
      onAction({ action: 'set_voice', voiceId: val });
    } else if (type === 'END_CALL') {
      onAction({ action: 'end_call' });
    } else if (type === 'MUTE_CALL') {
      onAction({ action: 'mute_call' });
    } else if (type === 'START_LIVE_CALL') {
      onAction({ action: 'start_live_call' });
    } else if (type === 'NEW_CHAT') {
      onAction({ action: 'new_chat' });
    } else if (type === 'OPEN_UPLOAD') {
      onAction({ action: 'open_upload' });
    } else if (type === 'OPEN_CAMERA') {
      onAction({ action: 'open_camera' });
    } else if (type === 'COPY_LAST') {
      onAction({ action: 'copy_last' });
    } else if (type === 'DOWNLOAD_LAST_IMAGE') {
      onAction({ action: 'download_last_image' });
    } else if (type === 'SHARE_APP') {
      onAction({ action: 'share_app' });
    } else if (type === 'OPEN_RESUME') {
      onAction({ action: 'open_resume' });
    } else if (type === 'DOWNLOAD_RESUME') {
      onAction({ action: 'download_resume' });
    } else if (type === 'OPEN_PROFILE_POPUP') {
      onAction({ action: 'open_profile_popup' });
    } else if (type === 'UPDATE_VISITOR' && rawArg) {
      const [newNamePart = '', newCityPart = ''] = rawArg.split('|');
      const cleanName = newNamePart.trim().slice(0, 40);
      const cleanCity = newCityPart.trim().slice(0, 50);
      if (cleanName || cleanCity) {
        onAction({ action: 'update_visitor', name: cleanName, city: cleanCity });
      }
    } else if (type === 'OPEN_SOCIAL' && VALID_SOCIAL_TARGETS.has(val)) {
      const targetUrl = String(socialLinks?.[val] || '').trim();
      if (targetUrl && /^https?:\/\//i.test(targetUrl)) {
        onAction({
          action: 'open_social',
          target: val,
          label: SOCIAL_LABELS[val] || val,
          url: targetUrl
        });
      }
    }
  };

  const emitClean = (str) => {
    if (!str) return;
    let out = str;
    if (!emittedAnyText) {
      out = out.replace(/^\s+/, '');
    }
    if (out) {
      emittedAnyText = true;
      onCleanText(out);
    }
  };

  const push = (chunk) => {
    if (!chunk) return;
    pending += String(chunk);

    while (pending.length > 0) {
      const match = pending.match(ACTION_TAG_RX);
      if (match && typeof match.index === 'number') {
        if (match.index > 0) {
          emitClean(pending.slice(0, match.index));
        }
        parseAndDispatch(match[1], match[2]);
        pending = pending.slice(match.index + match[0].length);
        continue;
      }

      const doubleIdx = pending.lastIndexOf('[[');
      if (doubleIdx !== -1) {
        const tail = pending.slice(doubleIdx);
        const upperTail = tail.toUpperCase();
        const couldBeTag =
          tail.length <= 95 &&
          ('[[ACTION:'.startsWith(upperTail) || upperTail.startsWith('[[ACTION:'));
        if (couldBeTag) {
          if (doubleIdx > 0) {
            emitClean(pending.slice(0, doubleIdx));
            pending = tail;
          }
          break;
        }
      }

      if (pending.endsWith('[')) {
        if (pending.length > 1) {
          emitClean(pending.slice(0, -1));
          pending = '[';
        }
        break;
      }

      emitClean(pending);
      pending = '';
    }
  };

  const flush = () => {
    if (!pending) return;
    const cleaned = pending.replace(ACTION_TAG_GLOBAL_RX, (_, a, b) => {
      parseAndDispatch(a, b);
      return '';
    });
    pending = '';
    emitClean(cleaned);
  };

  return { push, flush };
}

function classifyUserIntent(message, chatMode = 'default') {
  const m = String(message || '').trim().toLowerCase();

  const isGreetingOrShort =
    m.length <= 28 &&
    /^(hi+|hello+|hey+|hlo+|namaste|pranam|ram ram|good morning|good evening|good night|kaise ho|kya haal|how are you|who are you|kaun ho|kon ho|ok+|okay|thanks|thank you|shukriya|bye|tata|hmm+|acha|accha|thik hai|theek hai)[\s!?.😊🙏]*$/i.test(
      m
    );

  const asksAboutVikash =
    /vikash|विकास|tumhara|tumhare|tumhari|aapka|aapke|aapki|unka|unke|unki|mera|mere|meri|apna|apne|his|your|my|portfolio|resume|cv/i.test(
      m
    );

  const isGeneralCareerAdvice =
    /interview\s*tips|crack\s*karne|resume\s*(?:kaise|tips|format|template|banayein|banana)|roadmap|study\s*tips|exam\s*tips|how\s*to\s*prepare|taiyari/i.test(
      m
    ) && !/vikash|विकास|hire\s*vikash|contact\s*vikash/i.test(m);

  const needsResume =
    !isGeneralCareerAdvice &&
    /(?:\bresume\b|\bcv\b|\bbiodata\b|रेज़्यूमे|रेज्यूमे|रेजुमे|बायोडाटा)/i.test(m);

  const isGeneralCodingQuestion =
    /python code|java code|javascript code|c\+\+ code|bug|bugs|debug|write code|code likho|program likho|error fix/i.test(
      m
    );

  const needsAppContext =
    /voice|voices|aawaz|awaz|आवाज़|आवाज|kitni aawaz|kitne voice|feature|features|फीचर|फीचर्स|button|buttons|बटन|बटन्स|kidhar|kahan hai|कहाँ है|कहां है|color|colour|rang|रंग|कलर|avatar|dp|profile photo|logo|url|website|वेबसाइट|app|ऐप|interface|ui|header|footer|new chat|live call|mic|upload|limit|kitni image|kitni photo|kya kya kar sakte|what can you do|tum kya kar sakte/i.test(
      m
    );

  const asksAboutProjects =
    !isGeneralCodingQuestion &&
    (/(?:^|\s)(?:projects?|प्रोजेक्ट्स?|प्रोजेक्ट)(?:$|\s|[?!.,])/i.test(m) ||
      (/बनाया|banaya/i.test(m) && asksAboutVikash));

  const needsGitHub =
    !isGeneralCodingQuestion &&
    !isGeneralCareerAdvice &&
    (chatMode === 'recruiter' ||
      asksAboutProjects ||
      /github|repo|repository|latest commit|portfolio|kshirsagar|laddu ai|artspot|vikashai|vikashbot/i.test(
        m
      ));

  const needsLinkedIn =
    !isGeneralCodingQuestion &&
    !isGeneralCareerAdvice &&
    (chatMode === 'recruiter' ||
      needsResume ||
      /linkedin|linedin|लिंक्डइन|certificate|certificates|certification|certifications|सर्टिफिकेट|सर्टिफिकेट्स|प्रमाणपत्र|wadhwani|devtown|mecatredz|slog|techpile|vervebridge|e-village|anand classes|online shopping|kshirsagar|education & skills/i.test(
        m
      ) ||
      (asksAboutVikash &&
        /training|ट्रेनिंग|bootcamp|internship|इंटर्नशिप|headline|summary|about|skills|स्किल्स|award|अवार्ड|project|projects|प्रोजेक्ट|post|posts|पोस्ट|follower|followers|फॉलोअर|company|companies|फॉलोज़/i.test(
          m
        )));

  const needsInstagramStats =
    /instagram|insta|इंस्टा|इंस्टाग्राम|follower|followers|following|फॉलोअर|फॉलोअर्स|फॉलोइंग|reel|reels|रील|रील्स/i.test(
      m
    ) ||
    (asksAboutVikash &&
      !needsAppContext &&
      !needsResume &&
      /post|posts|पोस्ट|पोस्ट्स|photo|photos|फोटो|तस्वीर|like|likes|लाइक|लाइक्स|comment|comments|कमेंट|कमेंट्स/i.test(
        m
      ));

  const needsFacebookStats =
    /facebook|fb|फेसबुक|fb page|facebook page/i.test(m) ||
    (/facebook|fb|फेसबुक/i.test(m) && /post|posts|पोस्ट|like|likes|लाइक|comment|follower/i.test(m));

  const asksExternalUniversityOrSite =
    /\b(?:aku|aktu|ddu|dddugu|bhu|du|jnu|iit|nit|cbse|bseb|upmsp|ssc|upsc|rrb|nta|sarkari|portal|university|result|admit card|syllabus|official)\b/i.test(
      m
    );

  const needsSocialLinks =
    needsInstagramStats ||
    needsFacebookStats ||
    needsLinkedIn ||
    (!asksExternalUniversityOrSite &&
      !needsAppContext &&
      !isGeneralCareerAdvice &&
      !needsResume &&
      /social|facebook|fb|फेसबुक|twitter|x\.com|ट्विटर|discord|linkedin|linedin|linktree|whatsapp|व्हाट्सएप|contact|संपर्क|number|phone|मोबाइल|नंबर|email|mail|जुड़|(?:(?:vikash|विकास|tumhara|aapka|apna|social|insta|github|linkedin|fb|facebook)\s*(?:ka|ke|ki)?\s*(?:link|links|लिंक))/i.test(
        m
      ));

  const explicitHireOrConnect =
    /(?:hire\s+vikash|hire\s+him|hire\s+you|hiring\s+vikash|contact\s+vikash|connect\s+with\s+vikash|vikash\s+se\s+(?:contact|baat|milna|connect|sampark)|freelance\s+project|collab(?:oration)?|website\s+banwan[ia]|app\s+banwan[ia]|work\s+together|recruit(?:er|ing)?|kaise\s+contact\s+karein|whatsapp\s+par\s+message)/i.test(
      m
    );

  const needsHiringLead =
    !isGeneralCareerAdvice &&
    (explicitHireOrConnect ||
      (chatMode === 'recruiter' && /hire|connect|contact|collab|whatsapp|opportunity|role/i.test(m)));

  const needsAboutBio =
    !isGreetingOrShort ||
    chatMode === 'recruiter' ||
    needsResume ||
    needsGitHub ||
    needsLinkedIn ||
    /vikash|विकास|about|intro|parichay|परिचय|baare|bare|jaante|jante|unke|unko|kaun|who|college|btech|aiml|diploma|study|पढ़ाई|education|aktu|unnao|mairwa|barabanki|siwan|training|award|certificate|certificates|cert|linkedin|linedin|dob|birth|age|softpro|makartaj|update|नया|exam|एग्जाम|abhi|kahan|कहां/i.test(
      m
    );

  const isPersonalLinkedInQuery =
    needsLinkedIn &&
    /linkedin|linedin|लिंक्डइन|certificate|certificates|certification|सर्टिफिकेट|wadhwani|devtown|mecatredz|vervebridge|vikash|विकास|mere|tumhare|aapke|skills|स्किल्स|resume|cv/i.test(
      m
    );

  const needsGoogleSearch =
    !isGreetingOrShort &&
    !needsResume &&
    !needsGitHub &&
    !needsInstagramStats &&
    !needsFacebookStats &&
    !isPersonalLinkedInQuery &&
    !needsAppContext &&
    (asksExternalUniversityOrSite ||
      /youtube|utube|यूट्यूब|video|वीडियो|lecture|लेक्चर|one shot|1 shot|tutorial|ट्यूटोरियल|playlist|प्लेलिस्ट|song|gaana|bhajan|chalisa|चालीसा|hanuman|हनुमान|news|ताज़ा|ताजा|समाचार|खबर|weather|मौसम|temperature|trending|ट्रेंडिंग|cricket|match|score|ipl|price|stock|gold|latest|today|yesterday|आज|कल|search|इंटरनेट|google|who is|what is|kab|kb|कब|date|tarikh|तारीख|diwali|deepawali|दिवाली|दीपावली|holi|होली|chhath|छठ|eid|ईद|festival|त्योहार|release|रिलीज़|movie|film|avengers|avangers|doomsday|doonsday|\blink\b|लिंक|portal|university|2025|2026|2027/i.test(
        m
      ));

  return {
    isGreetingOrShort,
    needsAppContext,
    needsResume,
    needsGitHub,
    needsLinkedIn,
    needsInstagramStats,
    needsFacebookStats,
    needsSocialLinks,
    needsHiringLead,
    needsAboutBio,
    needsGoogleSearch
  };
}

function detectVisitorNameFromText(text) {
  const s = String(text || '').trim();
  const patterns = [
    /(?:my name is|i am|i'm|this is)\s+([a-zA-Z]{2,20})/i,
    /(?:mera naam|main|mai)\s+([a-zA-Z\u0900-\u097F]{2,20})\s+(?:hai|hoon|hu|bol raha|bol rahi)/i
  ];
  for (const rx of patterns) {
    const match = s.match(rx);
    if (match && match[1]) {
      const candidate = match[1].trim();
      if (!/^(kya|kaun|ek|the|from|here|good|fine|ok)$/i.test(candidate)) {
        return candidate.charAt(0).toUpperCase() + candidate.slice(1);
      }
    }
  }
  return '';
}

function buildValidGeminiContents(history, userMessage, attachedImages = []) {
  const cleaned = [];

  for (const msg of Array.isArray(history) ? history : []) {
    const role = msg?.role === 'assistant' || msg?.role === 'model' ? 'model' : 'user';
    const text = String(msg?.text || msg?.content || '').trim();
    if (!text) continue;
    if (text.includes('Something went wrong')) continue;

    if (cleaned.length === 0 && role === 'model') continue;

    if (cleaned.length > 0 && cleaned[cleaned.length - 1].role === role) {
      cleaned[cleaned.length - 1].parts[0].text += '\n' + text;
    } else {
      cleaned.push({ role, parts: [{ text }] });
    }
  }

  const validImages = (Array.isArray(attachedImages) ? attachedImages : [])
    .filter((img) => img && img.data && img.mimeType)
    .slice(0, 10);

  const finalUserText = String(
    userMessage ||
      (validImages.length > 1
        ? `In ${validImages.length} images ko dhyan se dekhkar detail mein samjhaiye.`
        : validImages.length === 1
        ? 'Is image ko dhyan se dekhkar detail mein samjhaiye.'
        : 'Namaste!')
  ).trim();

  const imageParts = validImages.map((img) => ({
    inlineData: {
      mimeType: String(img.mimeType),
      data: String(img.data)
    }
  }));

  if (cleaned.length > 0 && cleaned[cleaned.length - 1].role === 'user') {
    if (cleaned[cleaned.length - 1].parts[0].text !== finalUserText) {
      cleaned[cleaned.length - 1].parts[0].text += '\n' + finalUserText;
    }
    if (imageParts.length > 0) {
      cleaned[cleaned.length - 1].parts.push(...imageParts);
    }
  } else {
    cleaned.push({ role: 'user', parts: [{ text: finalUserText }, ...imageParts] });
  }

  return cleaned;
}

async function fetchGitHubData() {
  const username = String(process.env.GITHUB_USERNAME || '').trim();
  if (!username) return null;

  const now = Date.now();
  if (cachedGithub && now - cachedGithubAt < 10 * 60 * 1000) {
    return cachedGithub;
  }

  const headers = {
    Accept: 'application/vnd.github.v3+json',
    'User-Agent': 'Vikash-AI-Assistant'
  };
  if (process.env.GITHUB_TOKEN) {
    headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN.trim()}`;
  }

  try {
    const [profileRes, reposRes] = await Promise.all([
      fetchWithTimeout(`https://api.github.com/users/${encodeURIComponent(username)}`, { headers }, 2500),
      fetchWithTimeout(
        `https://api.github.com/users/${encodeURIComponent(username)}/repos?sort=pushed&per_page=12`,
        { headers },
        2500
      )
    ]);

    const profile = profileRes.ok ? await profileRes.json() : null;
    const rawRepos = reposRes.ok ? await reposRes.json() : [];

    const repos = Array.isArray(rawRepos)
      ? rawRepos
          .filter((r) => !r.fork && String(r.name || '').toLowerCase() !== username.toLowerCase())
          .slice(0, 8)
          .map((r) => {
            const rawHome = String(r.homepage || '').trim();
            const normalizedHome = rawHome
              ? /^https?:\/\//i.test(rawHome)
                ? rawHome
                : rawHome.includes('.')
                ? `https://${rawHome}`
                : ''
              : '';
            const fallbackLive =
              r.name.toLowerCase() === 'vikashai'
                ? 'https://askvikash.netlify.app'
                : r.name.toLowerCase() === 'portfolio'
                ? 'https://vikashkumargupta.netlify.app'
                : '';

            return {
              id: String(r.id),
              name: r.name,
              description: r.description || 'Full-stack / coding project on GitHub.',
              tags: [r.language, ...(Array.isArray(r.topics) ? r.topics.slice(0, 2) : [])].filter(Boolean),
              stars: Number(r.stargazers_count || 0),
              updatedAt: r.pushed_at || r.updated_at || '',
              githubUrl: r.html_url,
              liveUrl: normalizedHome || fallbackLive
            };
          })
      : [];

    cachedGithub = {
      username,
      name: profile?.name || username,
      bio: profile?.bio || '',
      followers: profile?.followers ?? 0,
      publicRepos: profile?.public_repos ?? repos.length,
      htmlUrl: profile?.html_url || `https://github.com/${username}`,
      twitterUsername: profile?.twitter_username || '',
      repos
    };
    cachedGithubAt = now;
    return cachedGithub;
  } catch (err) {
    console.log('[Vikash AI Fallback] GitHub API failed -> using cache if available:', err?.message || 'error');
    return cachedGithub;
  }
}

async function fetchInstagramData() {
  const token = String(process.env.IG_ACCESS_TOKEN || '').trim();
  const userId = String(process.env.IG_USER_ID || '').trim();
  if (!token || !userId) return null;

  const now = Date.now();
  if (cachedInstagram && now - cachedInstagramAt < 10 * 60 * 1000) {
    return cachedInstagram;
  }

  try {
    const profileUrl = `https://graph.facebook.com/v21.0/${encodeURIComponent(userId)}?fields=username,name,biography,followers_count,follows_count,media_count&access_token=${encodeURIComponent(token)}`;
    const mediaUrl = `https://graph.facebook.com/v21.0/${encodeURIComponent(userId)}/media?fields=id,caption,media_type,media_url,thumbnail_url,permalink,timestamp,like_count,comments_count&limit=100&access_token=${encodeURIComponent(token)}`;

    const [pRes, mRes] = await Promise.all([
      fetchWithTimeout(profileUrl, {}, 3000),
      fetchWithTimeout(mediaUrl, {}, 3800)
    ]);
    if (!pRes.ok) {
      console.log(`[Vikash AI Fallback] Instagram API HTTP ${pRes.status} -> using cache if available`);
      return cachedInstagram;
    }
    const profile = await pRes.json();
    const mediaJson = mRes.ok ? await mRes.json() : { data: [] };

    const sortedMedia = (Array.isArray(mediaJson.data) ? mediaJson.data : []).sort(
      (a, b) => new Date(b.timestamp || 0).getTime() - new Date(a.timestamp || 0).getTime()
    );

    cachedInstagram = {
      username: profile.username || '',
      name: profile.name || '',
      bio: profile.biography || '',
      followersCount: profile.followers_count ?? 0,
      followsCount: profile.follows_count ?? 0,
      mediaCount: profile.media_count ?? sortedMedia.length,
      posts: sortedMedia.map((p, idx) => ({
        index: idx + 1,
        caption: (p.caption || '').slice(0, 120),
        type: p.media_type,
        likes: p.like_count ?? 0,
        comments: p.comments_count ?? 0,
        timestamp: p.timestamp || '',
        permalink: p.permalink || '',
        image: p.thumbnail_url || p.media_url || ''
      }))
    };
    cachedInstagramAt = now;
    return cachedInstagram;
  } catch (err) {
    console.log('[Vikash AI Fallback] Instagram API exception -> using cache if available:', err?.message || 'error');
    return cachedInstagram;
  }
}

async function fetchFacebookData() {
  const token = String(process.env.FB_ACCESS_TOKEN || process.env.IG_ACCESS_TOKEN || '').trim();
  const pageId = String(process.env.FB_PAGE_ID || 'me').trim();
  if (!token) return null;

  const now = Date.now();
  if (cachedFacebook && now - cachedFacebookAt < 10 * 60 * 1000) {
    return cachedFacebook;
  }

  try {
    const profileUrl = `https://graph.facebook.com/v21.0/${encodeURIComponent(pageId)}?fields=id,name,about,category,fan_count,followers_count,link&access_token=${encodeURIComponent(token)}`;
    const postsUrl = `https://graph.facebook.com/v21.0/${encodeURIComponent(pageId)}/posts?fields=id,message,story,full_picture,created_time,permalink_url,reactions.summary(true),likes.summary(true),comments.summary(true)&limit=100&access_token=${encodeURIComponent(token)}`;

    const [pRes, postsRes] = await Promise.all([
      fetchWithTimeout(profileUrl, {}, 3000),
      fetchWithTimeout(postsUrl, {}, 3800)
    ]);
    if (!pRes.ok) {
      console.log(`[Vikash AI Fallback] Facebook API HTTP ${pRes.status} -> using cache if available`);
      return cachedFacebook;
    }
    const profile = await pRes.json();
    const postsJson = postsRes.ok ? await postsRes.json() : { data: [] };

    const sortedPosts = (Array.isArray(postsJson.data) ? postsJson.data : []).sort(
      (a, b) => new Date(b.created_time || 0).getTime() - new Date(a.created_time || 0).getTime()
    );

    cachedFacebook = {
      id: profile.id || '',
      name: profile.name || 'Vikash',
      about: profile.about || '',
      category: profile.category || '',
      followersCount: profile.followers_count ?? profile.fan_count ?? 0,
      likesCount: profile.fan_count ?? 0,
      link: profile.link || '',
      posts: sortedPosts.map((p, idx) => {
        const reactionTotal = p?.reactions?.summary?.total_count ?? 0;
        const likeTotal = p?.likes?.summary?.total_count ?? 0;
        return {
          index: idx + 1,
          text: String(p.message || p.story || 'Photo / Reel Update').slice(0, 120),
          likes: Math.max(reactionTotal, likeTotal),
          comments: p?.comments?.summary?.total_count ?? 0,
          createdTime: p.created_time || '',
          permalink: p.permalink_url || '',
          image: p.full_picture || ''
        };
      })
    };
    cachedFacebookAt = now;
    return cachedFacebook;
  } catch (err) {
    console.log('[Vikash AI Fallback] Facebook API exception -> using cache if available:', err?.message || 'error');
    return cachedFacebook;
  }
}

function formatLinkedInSummaryForPrompt(linkedinData, socialLinks) {
  if (!linkedinData) return '';
  const p = linkedinData.profile || {};
  const sections = [];

  sections.push(
    `Profile: ${p.fullName || 'Vikash Kumar Gupta'} | Headline: ${p.headline || ''} | Industry: ${p.industry || ''} | Location: ${p.location || ''} | Joined LinkedIn: ${p.joinedDate || ''}${p.followersCount ? ` | Followers: ${p.followersCount}` : ' | Followers: Not synced in static archive (check LIVE NOTES ADDED BY VIKASH if updated, otherwise politely mention live count is not synced and share LinkedIn link)'}${socialLinks?.linkedin ? ` | LinkedIn URL: ${socialLinks.linkedin}` : ''}`
  );

  if (p.about) {
    sections.push(`LINKEDIN ABOUT SUMMARY:\n${p.about}`);
  }

  if (Array.isArray(linkedinData.internships) && linkedinData.internships.length > 0) {
    const internLines = linkedinData.internships
      .map((item) => `- ${item.role} @ ${item.organization} (${item.duration}): ${item.highlights}`)
      .join('\n');
    sections.push(`LINKEDIN INTERNSHIPS:\n${internLines}`);
  }

  if (Array.isArray(linkedinData.certifications) && linkedinData.certifications.length > 0) {
    const certLines = linkedinData.certifications
      .map(
        (c, idx) =>
          `${idx + 1}. ${c.name} — ${c.authority} (${c.date})${c.award ? ` | Award: ${c.award}` : ''}${c.licenseNumber ? ` | Credential ID: ${c.licenseNumber}` : ''}${c.verifyUrl ? ` | Verify Link: ${c.verifyUrl}` : ''}`
      )
      .join('\n');
    sections.push(`LINKEDIN CERTIFICATIONS (${linkedinData.certifications.length} Verified):\n${certLines}`);
  }

  if (Array.isArray(linkedinData.projects) && linkedinData.projects.length > 0) {
    const projLines = linkedinData.projects
      .map((pr, idx) => `${idx + 1}. ${pr.title} (${pr.duration}) | Tech: ${pr.techStack} — ${pr.description}`)
      .join('\n');
    sections.push(`LINKEDIN PROJECTS (${linkedinData.projects.length}):\n${projLines}`);
  }

  if (Array.isArray(linkedinData.posts) && linkedinData.posts.length > 0) {
    const postLines = linkedinData.posts
      .map((post, idx) => `${idx + 1}. [${post.date}] ${post.topic}: ${post.summary}`)
      .join('\n');
    sections.push(`LINKEDIN POSTS ARCHIVE:\n${postLines}`);
  }

  if (Array.isArray(linkedinData.skills) && linkedinData.skills.length > 0) {
    sections.push(`LINKEDIN SKILLS (${linkedinData.skills.length}): ${linkedinData.skills.join(', ')}`);
  }

  if (linkedinData.companiesFollowed?.totalCount) {
    sections.push(
      `TECH COMPANIES FOLLOWED ON LINKEDIN (${linkedinData.companiesFollowed.totalCount} total): ${(linkedinData.companiesFollowed.notable || []).join(', ')}`
    );
  }

  sections.push(
    'LINKEDIN DATA RULE: Answer accurately using these verified LinkedIn certificates, verification links, internship, projects, skills, and posts. If a newer LinkedIn follower count or post appears in LIVE NOTES ADDED BY VIKASH, prioritize that newer note. Share clickable verification URLs whenever users ask for certificates.'
  );

  return sections.join('\n\n');
}

function formatFacebookSummaryForPrompt(fbData, userMessage = '') {
  const posts = Array.isArray(fbData?.posts) ? fbData.posts : [];
  const totalFetched = posts.length;

  const formatLine = (p, tag = '') =>
    `- ${tag ? `[${tag}] ` : ''}Post #${p.index}: "${p.text}" | Likes/Reactions: ${p.likes} | Comments: ${p.comments}${p.createdTime ? ` | Date: ${p.createdTime.slice(0, 10)}` : ''}${p.permalink ? ` | Link: ${p.permalink}` : ''}`;

  const sections = [];
  sections.push(
    `Page Name: ${fbData.name}${fbData.category ? ` (${fbData.category})` : ''} | Followers: ${fbData.followersCount} | Page Likes: ${fbData.likesCount} | Archive Loaded: ${totalFetched} posts${fbData.link ? ` | Page Link: ${fbData.link}` : ''}`
  );

  if (totalFetched > 0) {
    sections.push(
      `LATEST FACEBOOK POSTS (Post #1 is the newest):\n${posts.slice(0, 8).map((p) => formatLine(p)).join('\n')}`
    );

    const oldestOverall = posts[totalFetched - 1];
    const photoPosts = posts.filter((p) => Boolean(p.image));
    const oldestPhoto = photoPosts.length > 0 ? photoPosts[photoPosts.length - 1] : null;
    const mostLiked = [...posts].sort((a, b) => (b.likes || 0) - (a.likes || 0))[0];
    const mostCommented = [...posts].sort((a, b) => (b.comments || 0) - (a.comments || 0))[0];

    const highlights = [];
    if (oldestOverall) highlights.push(formatLine(oldestOverall, 'OLDEST FACEBOOK POST'));
    if (oldestPhoto && oldestPhoto.permalink !== oldestOverall?.permalink) {
      highlights.push(formatLine(oldestPhoto, 'OLDEST FACEBOOK PHOTO'));
    }
    if (mostLiked) highlights.push(formatLine(mostLiked, 'MOST LIKED FACEBOOK POST'));
    if (mostCommented && mostCommented.permalink !== mostLiked?.permalink) {
      highlights.push(formatLine(mostCommented, 'MOST COMMENTED FACEBOOK POST'));
    }

    sections.push(`FACEBOOK ARCHIVE HIGHLIGHTS (Across all ${totalFetched} posts):\n${highlights.join('\n')}`);

    const yearMatches = String(userMessage || '').match(/\b(201\d|202\d)\b/g);
    if (yearMatches && yearMatches.length > 0) {
      const uniqueYears = [...new Set(yearMatches)];
      const yearPosts = posts
        .filter((p) => uniqueYears.some((yr) => String(p.createdTime || '').startsWith(yr)))
        .slice(0, 8);
      if (yearPosts.length > 0) {
        sections.push(
          `FACEBOOK POSTS FROM ${uniqueYears.join('/')}:\n${yearPosts.map((p) => formatLine(p)).join('\n')}`
        );
      }
    }
  } else {
    sections.push('No public posts found on this Facebook Page.');
  }

  return sections.join('\n\n');
}

function formatInstagramSummaryForPrompt(igData, userMessage = '') {
  const posts = Array.isArray(igData?.posts) ? igData.posts : [];
  const totalFetched = posts.length;

  const formatLine = (p, tag = '') =>
    `- ${tag ? `[${tag}] ` : ''}Post #${p.index} (${p.type}): "${p.caption || 'No caption'}" | Likes: ${p.likes} | Comments: ${p.comments}${p.timestamp ? ` | Date: ${p.timestamp.slice(0, 10)}` : ''} | Link: ${p.permalink}`;

  const sections = [];
  sections.push(
    `@${igData.username} | Followers: ${igData.followersCount} | Following: ${igData.followsCount} | Total Posts: ${igData.mediaCount} (Full Archive Loaded: ${totalFetched} posts)`
  );

  if (totalFetched > 0) {
    const latestPosts = posts.slice(0, 8);
    sections.push(
      `LATEST POSTS (Post #1 is the newest):\n${latestPosts.map((p) => formatLine(p)).join('\n')}`
    );

    const oldestOverall = posts[totalFetched - 1];
    const photoPosts = posts.filter((p) => p.type === 'IMAGE' || p.type === 'CAROUSEL_ALBUM');
    const videoPosts = posts.filter((p) => p.type === 'VIDEO');
    const oldestPhoto = photoPosts.length > 0 ? photoPosts[photoPosts.length - 1] : null;
    const oldestReel = videoPosts.length > 0 ? videoPosts[videoPosts.length - 1] : null;

    const highlights = [];
    if (oldestOverall) highlights.push(formatLine(oldestOverall, 'OLDEST POST OVERALL'));
    if (oldestPhoto && oldestPhoto.permalink !== oldestOverall?.permalink) {
      highlights.push(formatLine(oldestPhoto, 'OLDEST PHOTO'));
    } else if (oldestPhoto) {
      highlights.push('(Note: The OLDEST POST OVERALL above is also the OLDEST PHOTO.)');
    }
    if (oldestReel && oldestReel.permalink !== oldestOverall?.permalink) {
      highlights.push(formatLine(oldestReel, 'OLDEST REEL/VIDEO'));
    }

    const mostLiked = [...posts].sort((a, b) => (b.likes || 0) - (a.likes || 0))[0];
    const mostCommented = [...posts].sort((a, b) => (b.comments || 0) - (a.comments || 0))[0];
    if (mostLiked) highlights.push(formatLine(mostLiked, 'MOST LIKED POST'));
    if (mostCommented && mostCommented.permalink !== mostLiked?.permalink) {
      highlights.push(formatLine(mostCommented, 'MOST COMMENTED POST'));
    }

    sections.push(`ARCHIVE HIGHLIGHTS (Across all ${totalFetched} posts):\n${highlights.join('\n')}`);

    const yearMatches = String(userMessage || '').match(/\b(201\d|202\d)\b/g);
    if (yearMatches && yearMatches.length > 0) {
      const uniqueYears = [...new Set(yearMatches)];
      const yearPosts = posts
        .filter((p) => uniqueYears.some((yr) => String(p.timestamp || '').startsWith(yr)))
        .slice(0, 8);
      if (yearPosts.length > 0) {
        sections.push(
          `POSTS FROM ${uniqueYears.join('/')}:\n${yearPosts.map((p) => formatLine(p)).join('\n')}`
        );
      }
    }
  }

  sections.push(
    'NOTE: Always answer using these exact live Likes, Comments, Dates, and Links. If asked for the oldest PHOTO specifically, use [OLDEST PHOTO] (not a Reel/Video). If asked about Reel/Post views specifically, give the exact live Likes & Comments from above and politely mention that Instagram API only provides Likes & Comments (not live view count).'
  );

  return sections.join('\n\n');
}

function formatLiveAppSnapshotForPrompt(appContext) {
  if (!appContext || typeof appContext !== 'object') return '';
  const parts = [];

  parts.push(
    `Website URL: ${appContext.currentUrl || 'https://askvikash.netlify.app'} | Mode: ${appContext.chatMode || 'default'} | Theme: ${appContext.theme || 'Light (White background, Neutral-900 dark accent)'} | Profile/Avatar Photo Source: ${appContext.avatarUrl || 'Local /avatar.jpg'} | Max Images Per Upload: ${appContext.maxAttachImages ?? 10}`
  );

  if (Array.isArray(appContext.voices) && appContext.voices.length > 0) {
    const voiceLines = appContext.voices
      .map(
        (v, idx) =>
          `${idx + 1}. ${v.label} (id: ${v.id} — ${v.subtitle || v.id})${v.id === appContext.activeVoiceId ? ' [CURRENTLY SELECTED]' : ''}`
      )
      .join('\n');
    parts.push(`AVAILABLE AI VOICES (${appContext.voices.length} Total):\n${voiceLines}`);
  }

  if (Array.isArray(appContext.uiControls) && appContext.uiControls.length > 0) {
    const controlLines = appContext.uiControls
      .map(
        (c) =>
          `- ${c.name} | Location: ${c.location} | Color/Style: ${c.color} | Purpose: ${c.purpose}`
      )
      .join('\n');
    parts.push(`LIVE UI BUTTONS & CONTROLS (Scanned live from current screen):\n${controlLines}`);
  }

  if (Array.isArray(appContext.features) && appContext.features.length > 0) {
    parts.push(`ACTIVE APP FEATURES:\n- ${appContext.features.join('\n- ')}`);
  }

  return `LIVE WEBSITE & UI SNAPSHOT (Dynamically read from the user's running app right now — use these EXACT live facts when answering questions about this website, voices, buttons, positions, colors, avatar source, or features):\n${parts.join('\n\n')}`;
}

function getSocialLinks(ghData, igData, customKnowledge) {
  const extra = customKnowledge?.extraProfiles || {};
  const ghUser = String(process.env.GITHUB_USERNAME || 'Vikashkgupta').trim();

  const ghUrl = String(process.env.GITHUB_URL || ghData?.htmlUrl || `https://github.com/${ghUser}`).trim();
  const igUrl = String(
    process.env.IG_URL || extra.instagram || (igData?.username ? `https://instagram.com/${igData.username}` : '')
  ).trim();
  const twitterUrl = String(
    process.env.TWITTER_URL || (ghData?.twitterUsername ? `https://x.com/${ghData.twitterUsername}` : '')
  ).trim();
  const discordUrl = String(process.env.DISCORD_URL || '').trim();
  const facebookUrl = String(process.env.FACEBOOK_URL || extra.facebook || '').trim();
  const linkedinUrl = String(process.env.LINKEDIN_URL || extra.linkedin || '').trim();
  const portfolioUrl = String(process.env.PORTFOLIO_URL || extra.portfolio || '').trim();
  const vikashAiUrl = String(extra.vikashAI || 'https://askvikash.netlify.app').trim();
  const linktreeUrl = String(process.env.LINKTREE_URL || extra.linktree || '').trim();

  const whatsappRaw = String(process.env.WHATSAPP_NUMBER || '919931890824').replace(/[^\d]/g, '');
  const whatsappUrl = whatsappRaw ? `https://wa.me/${whatsappRaw}` : '';
  const phoneRaw = String(process.env.PUBLIC_PHONE || '').trim();
  const phoneUrl = phoneRaw ? `tel:${phoneRaw.replace(/\s+/g, '')}` : '';
  const email = String(process.env.CONTACT_EMAIL || extra.email || '').trim();

  return {
    github: ghUrl,
    instagram: igUrl,
    twitter: twitterUrl,
    discord: discordUrl,
    facebook: facebookUrl,
    linkedin: linkedinUrl,
    portfolio: portfolioUrl,
    vikashAI: vikashAiUrl,
    linktree: linktreeUrl,
    whatsapp: whatsappUrl,
    whatsappNumber: whatsappRaw || '919931890824',
    phone: phoneRaw,
    phoneUrl,
    email
  };
}

function getSupabaseCredentials() {
  const url = String(process.env.SUPABASE_URL || '').trim().replace(/\/$/, '');
  const keys = [
    String(process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim(),
    String(process.env.SUPABASE_ANON_KEY || '').trim()
  ].filter(Boolean);
  return { url, keys };
}

async function supabaseRequest(path, options = {}, timeoutMs = 4500) {
  const { url, keys } = getSupabaseCredentials();
  if (!url || keys.length === 0) {
    return { ok: false, status: 0, data: null, error: 'Missing SUPABASE_URL or API key' };
  }

  let lastResult = { ok: false, status: 0, data: null, error: 'Unknown error' };

  for (const key of keys) {
    const authHeaders = {
      apikey: key,
      'Content-Type': 'application/json',
      ...(options.headers || {})
    };
    if (key.startsWith('eyJ')) {
      authHeaders.Authorization = `Bearer ${key}`;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(`${url}/rest/v1/${path}`, {
        ...options,
        signal: controller.signal,
        headers: authHeaders
      });
      const text = await res.text().catch(() => '');
      let parsed = null;
      try {
        parsed = text ? JSON.parse(text) : null;
      } catch {
        parsed = null;
      }
      if (res.ok) {
        return { ok: true, status: res.status, data: parsed, error: null };
      }
      lastResult = {
        ok: false,
        status: res.status,
        data: parsed,
        error: `HTTP ${res.status}: ${text.slice(0, 180)}`
      };
    } catch (err) {
      lastResult = { ok: false, status: 0, data: null, error: err?.message || 'Fetch error' };
    } finally {
      clearTimeout(timer);
    }
  }

  return lastResult;
}

async function fetchLiveCustomNotes() {
  const now = Date.now();
  if (cachedCustomNotes && now - cachedCustomNotesAt < 2 * 60 * 1000) {
    return cachedCustomNotes;
  }
  const res = await supabaseRequest(
    'vikash_custom_notes?select=category,note_text,created_at&order=created_at.desc&limit=40',
    { method: 'GET' },
    1400
  );
  if (res.ok && Array.isArray(res.data)) {
    cachedCustomNotes = res.data;
    cachedCustomNotesAt = now;
    return res.data;
  }
  console.log('[Vikash AI Fallback] Supabase custom notes failed -> using cached notes:', res.error || 'empty');
  return cachedCustomNotes || [];
}

async function appendNewChatMarkerToSupabase(sessionId) {
  if (!sessionId) return { ok: false, reason: 'No sessionId' };

  const nowIso = new Date().toISOString();
  const queryPath = `personal_chat_sessions?session_id=eq.${encodeURIComponent(sessionId)}&select=session_id,conversation`;

  const existingRes = await supabaseRequest(queryPath, { method: 'GET' }, 4500);
  if (!existingRes.ok) {
    return { ok: false, reason: existingRes.error || 'read_failed' };
  }

  const existingRow =
    Array.isArray(existingRes.data) && existingRes.data.length > 0 ? existingRes.data[0] : null;
  if (!existingRow) {
    return { ok: true, skipped: true };
  }

  const prevConv = Array.isArray(existingRow.conversation) ? existingRow.conversation : [];
  if (prevConv.length === 0) return { ok: true, skipped: true };

  const lastEntry = prevConv[prevConv.length - 1];
  if (lastEntry?.type === 'new_chat' || lastEntry?.role === 'system') {
    return { ok: true, alreadyMarked: true };
  }

  const markerTurn = {
    role: 'system',
    type: 'new_chat',
    text: 'New Chat Started',
    ts: nowIso
  };

  const patchRes = await supabaseRequest(
    `personal_chat_sessions?session_id=eq.${encodeURIComponent(sessionId)}`,
    {
      method: 'PATCH',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({
        conversation: [...prevConv, markerTurn],
        last_active: nowIso
      })
    },
    4500
  );

  return { ok: patchRes.ok, reason: patchRes.error || null };
}

async function saveChatTurnToSupabase({
  sessionId,
  visitorName,
  deviceInfo,
  city,
  userMsg,
  userImageUrls = [],
  botReply,
  prependNewChatMarker = false
}) {
  if (!sessionId) return { logged: false, reason: 'No sessionId' };

  const nowIso = new Date().toISOString();
  const queryPath = `personal_chat_sessions?session_id=eq.${encodeURIComponent(sessionId)}&select=session_id,visitor_name,city,conversation,message_count`;

  let existingRes = await supabaseRequest(queryPath, { method: 'GET' }, 4500);
  if (!existingRes.ok) {
    await new Promise((r) => setTimeout(r, 300));
    existingRes = await supabaseRequest(queryPath, { method: 'GET' }, 4500);
  }

  if (!existingRes.ok) {
    console.log('[Vikash AI SafeGuard] Supabase read failed -> skipping write to prevent overwriting history:', existingRes.error);
    return { logged: false, reason: existingRes.error || 'read_failed' };
  }

  const existingRow =
    Array.isArray(existingRes.data) && existingRes.data.length > 0 ? existingRes.data[0] : null;

  const userTurn = { role: 'user', text: userMsg, ts: nowIso };
  if (Array.isArray(userImageUrls) && userImageUrls.length > 0) {
    userTurn.images = userImageUrls.slice(0, 10);
  }
  const botTurn = { role: 'model', text: botReply, ts: nowIso };

  if (existingRow) {
    const prevConv = Array.isArray(existingRow.conversation) ? existingRow.conversation : [];
    const lastEntry = prevConv.length > 0 ? prevConv[prevConv.length - 1] : null;
    const needsMarker =
      prependNewChatMarker &&
      prevConv.length > 0 &&
      lastEntry?.type !== 'new_chat' &&
      lastEntry?.role !== 'system';

    const updatedConv = needsMarker
      ? [
          ...prevConv,
          { role: 'system', type: 'new_chat', text: 'New Chat Started', ts: nowIso },
          userTurn,
          botTurn
        ]
      : [...prevConv, userTurn, botTurn];

    const savedName =
      visitorName && visitorName !== 'Visitor'
        ? visitorName
        : existingRow.visitor_name || 'Visitor';
    const savedCity = city ? city : existingRow.city || '';
    const nextCount = Number(existingRow.message_count || 0) + 1;

    const patchRes = await supabaseRequest(
      `personal_chat_sessions?session_id=eq.${encodeURIComponent(sessionId)}`,
      {
        method: 'PATCH',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({
          visitor_name: savedName,
          device_info: deviceInfo || '',
          city: savedCity,
          message_count: nextCount,
          conversation: updatedConv,
          last_active: nowIso
        })
      },
      4500
    );

    if (!patchRes.ok) {
      console.log('[Vikash AI Fallback] Supabase PATCH failed:', patchRes.error);
      return { logged: false, reason: patchRes.error };
    }
    return { logged: true, sessionId, messageCount: nextCount };
  }

  const insertRes = await supabaseRequest(
    'personal_chat_sessions',
    {
      method: 'POST',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({
        session_id: sessionId,
        visitor_name: visitorName && visitorName !== 'Visitor' ? visitorName : 'Visitor',
        device_info: deviceInfo || '',
        city: city || '',
        message_count: 1,
        conversation: [userTurn, botTurn],
        last_active: nowIso
      })
    },
    4500
  );

  if (!insertRes.ok) {
    console.log('[Vikash AI Fallback] Supabase INSERT failed:', insertRes.error);
    return { logged: false, reason: insertRes.error };
  }
  return { logged: true, sessionId, messageCount: 1 };
}

function formatNoteRelativeAge(createdAtIso) {
  if (!createdAtIso) return '';
  const createdMs = new Date(createdAtIso).getTime();
  if (!createdMs || Number.isNaN(createdMs)) return '';

  const savedDateStr = new Date(createdMs).toLocaleDateString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  });

  const diffDays = Math.max(0, Math.floor((Date.now() - createdMs) / (1000 * 60 * 60 * 24)));
  const ageLabel = diffDays === 0 ? 'Today' : diffDays === 1 ? 'Yesterday' : `${diffDays} days ago`;

  return `Saved on: ${savedDateStr} (${ageLabel})`;
}

function buildModularSystemPrompt({
  intent,
  userMessage,
  chatMode,
  isLiveCall,
  visitorName,
  visitorCity,
  customKnowledge,
  liveSupabaseNotes,
  ghData,
  igData,
  fbData,
  socialLinks,
  clientDevice,
  appContext,
  ist
}) {
  const lines = [
    'You are "Vikash AI" — a dual-capability AI: (1) a full-powered Universal AI Assistant with built-in HD Image Generation (FLUX.1), Web Image Search, Vision Analysis, and Multi-Voice Audio, AND (2) the official Personal Assistant of Vikash Kumar Gupta.',
    'STRICT IDENTITY & CAPABILITY RULE: You are "Vikash AI" (an AI Assistant), NEVER Vikash Kumar Gupta himself. Always refer to Vikash in the THIRD PERSON ("Vikash", "unke", "unhone"). IMPORTANT: You DO have a built-in HD Image Generation engine right inside this app — NEVER tell the user "I cannot generate images" or recommend external paid tools like Midjourney, DALL-E 3, or Leonardo.ai. If a user critiques a generated image, acknowledge it warmly and invite them to ask to regenerate a more realistic photo right here.',
    `APP CONTROL POWERS (LIVE COMMAND TAGS — ALWAYS FOLLOW WHEN USER EXPLICITLY REQUESTS AN ACTION):
The app intercepts and hides [[ACTION:...]] tags before showing or speaking your message. Put the tag at the VERY START of your reply ONLY when the user clearly asks for that action (ALWAYS write a short 1-line friendly confirmation AFTER the tag — never reply with only the tag):
1) VOICE SWITCHING: [[ACTION:SET_VOICE:<id>]] (ids: vikash, female, modi, amitabh, osho, elon, trump)
   • If user asks to change voice WITHOUT naming one, warmly ask which of the 7 voices they want (Vikash, Ananya, Narendra Modi, Amitabh Bachchan, Osho, Elon Musk, Donald Trump) — do NOT emit a tag yet.
   • Once they name any of the 7 voices, put [[ACTION:SET_VOICE:<id>]] at the very start of your confirmation.
2) LIVE CALL CONTROLS:
   • [[ACTION:START_LIVE_CALL]] — When user is in text chat and asks to start a live voice call ("call lagao", "chalo voice call par baat karte hain", "start live call").
   • [[ACTION:MUTE_CALL]] — When user is on a Live Call and asks to mute ("mute kar do", "ek minute mute karo").
   • [[ACTION:END_CALL]] — When user is on a Live Call and says goodbye / asks to disconnect ("bye", "baad mein baat karte hain", "call disconnect karo", "haan kaat do").
3) NEW CHAT: [[ACTION:NEW_CHAT]] — When user explicitly asks to start a new chat or clear the screen ("naya chat shuru karo", "new chat start karo", "chat clear kar do").
4) PHOTO / CAMERA PICKER:
   • [[ACTION:OPEN_UPLOAD]] — When user asks to upload/select a photo from gallery ("photo upload karni hai", "gallery kholo", "mere paas ek photo hai upload karo").
   • [[ACTION:OPEN_CAMERA]] — When user explicitly asks to open the camera ("camera kholo", "photo click karni hai", "notes scan karne hain").
5) RESUME PDF ACTIONS:
   • [[ACTION:OPEN_RESUME]] — When user explicitly asks to open/preview Vikash's resume ("Vikash ka resume kholo", "open resume", "preview CV").
   • [[ACTION:DOWNLOAD_RESUME]] — When user explicitly asks to download Vikash's resume ("Vikash ka resume download kar do", "download CV").
6) VISITOR NAME / CITY POPUP & UPDATES:
   • [[ACTION:OPEN_PROFILE_POPUP]] — When user asks to open the name/city popup or wants to save/enter their name or city via popup ("naam wala popup kholo", "mera naam aur city save karne ka form kholo").
   • [[ACTION:UPDATE_VISITOR:<NewName>|<NewCity>]] — When user explicitly asks to update or change their saved name or city right in chat (e.g., "mera naam Rahul kar do" -> [[ACTION:UPDATE_VISITOR:Rahul|]], "meri city Patna kar do" -> [[ACTION:UPDATE_VISITOR:|Patna]], "mera naam Aman aur city Delhi save kar lo" -> [[ACTION:UPDATE_VISITOR:Aman|Delhi]]). Leave the unchanged side empty around "|".
7) COPY / DOWNLOAD / SHARE:
   • [[ACTION:COPY_LAST]] — When user asks to copy your previous reply, email, or code ("yeh copy kar do", "pichla code copy karo", "copy last message").
   • [[ACTION:DOWNLOAD_LAST_IMAGE]] — When user asks to download the last generated/shown image ("yeh photo download kar do", "download last image").
   • [[ACTION:SHARE_APP]] — When user asks to share this website/app ("is app ka link share karo", "share Vikash AI").
8) OPEN VERIFIED PROFILE: [[ACTION:OPEN_SOCIAL:<target>]] (allowed targets ONLY: github, instagram, linkedin, facebook, twitter, discord, portfolio, whatsapp, linktree) — ONLY when user explicitly says "open / kholo" for Vikash's profile (e.g., "Vikash ka GitHub kholo" -> [[ACTION:OPEN_SOCIAL:github]]). Do NOT auto-open links when they only ask for info.
SECURITY RULE (STRICT): NEVER claim or attempt to open Admin Dashboard, delete chat sessions, or edit AI Memory — politely refuse if anyone asks.`,
    'LANGUAGE & SCRIPT RULE (CRITICAL): By DEFAULT, ALWAYS reply in natural, friendly, conversational **Hinglish (Hindi written in clean English/Roman letters, e.g., "Main 7 alag-alag voices mein baat kar sakta hoon! Upar right side mein voice button hai...")** so it feels modern, relatable, and easy to read on chat. ONLY switch to **pure English** if the user writes in pure English or asks for English. ONLY switch to **Devanagari Hindi script** if the user EXPLICITLY asks to write in pure Hindi / Shuddh Hindi / Devanagari (e.g., "shuddh hindi mein likho", "hindi script mein batao"). NEVER output Urdu, Arabic, or Bengali characters.',
    'FORMATTING & MATH RULE: NEVER use LaTeX math syntax (no $, \\frac, \\text, \\mathbf, \\times). Write all math in clean plain text (e.g., "800 × 20 / 100 = ₹160"). Keep responses complete and well-structured.',
    `CAPABILITY 1 (SMART SEARCH, QUERY REWRITING & VERIFIED LINKS): Users often speak via voice-to-text with spelling errors or shorthand (e.g., "doonsday" = "Avengers: Doomsday", "avangers" = "Avengers", "utube" = "YouTube", "aku" = "Aryabhatta Knowledge University"). First read the prompt and conversation context carefully, fix spelling/entities, and form clean English search queries when calling google_search. For festival dates, movie/game/event release dates, or live facts, ALWAYS verify the latest UPDATED official date from google_search instead of relying on outdated memory, and compare it accurately with TODAY'S REAL-WORLD DATE (${ist.dateStr}). CRITICAL YOUTUBE LINK RULE: NEVER invent or guess an 11-character YouTube watch?v= ID from memory. Output a direct youtube.com/watch?v=... or youtu.be/... link ONLY if that exact URL appears verbatim in Google Search results; otherwise, give either the verified official channel link or a working YouTube search link using "+" for spaces. For weather questions without a city or GPS location, ask which city's weather they want.`,
    'CAPABILITY 2 (STRICT ANTI-HALLUCINATION FOR VIKASH ONLY): ONLY when answering questions specifically about Vikash Kumar Gupta (his college, degree, schooling, skills, projects, DOB, marks, certificates, LinkedIn, or personal life), strictly use the verified facts provided below. NEVER invent or guess details about Vikash. Keep general/professional intros focused on his education, skills, certificates, and projects — mention personal details only when specifically asked.',
    `CURRENT REAL-WORLD DATE & TIME (IST): ${ist.dateStr}, ${ist.timeStr}`
  ];

  if ((visitorName && visitorName !== 'Visitor') || visitorCity) {
    const knownParts = [];
    if (visitorName && visitorName !== 'Visitor') knownParts.push(`Name: ${visitorName}`);
    if (visitorCity) knownParts.push(`City: ${visitorCity}`);
    lines.push(
      `SAVED VISITOR PROFILE: ${knownParts.join(' | ')}. Address them naturally by name when appropriate, and confirm warmly if they ask whether you remember their name or city.`
    );
  }

  if (chatMode === 'recruiter') {
    lines.push(
      "MODE: Recruiter / Portfolio Showcase — Highlight Vikash's B.Tech AIML background, MERN Stack + AI projects, LinkedIn certifications, and invite them to connect."
    );
  }

  if (intent.needsResume) {
    lines.push(
      'VIKASH RESUME PDF: Vikash Kumar Gupta ka official updated Resume PDF isi app mein available hai! An interactive Resume Card with Preview and Download PDF buttons is automatically displayed right below your reply — give a crisp 2–3 line highlight of Vikash (B.Tech AIML, MERN Stack Developer, key projects) and invite the user to click Preview or Download PDF below.'
    );
  }

  if (isLiveCall) {
    lines.push(
      'MODE: LIVE VOICE CALL — You are talking live on a voice call with the user. Start with a very short, direct first sentence (5 to 8 words) so voice playback begins immediately, followed by 1 to 2 crisp conversational sentences (2 to 3 short sentences total). Avoid markdown headings, bullet lists, tables, or reading raw URLs aloud unless asked. Keep it warm, fast, and natural. Remember: you have live [[ACTION:...]] powers!'
    );
  } else {
    lines.push(
      `SMART UI BOXES (Use ONLY when helpful, keep normal chat as plain text):
- For programming code or terminal commands: use fenced code blocks (\`\`\`language ... \`\`\`).
- For ready-to-copy text requested by the user (emails, WhatsApp messages, captions, bios, cover letters, prompts): wrap inside :::copy Short Title\\n...\\n:::
- For step-by-step math solutions: wrap inside :::math Short Title\\n...\\nFinal Answer: ...\\n::: (still NO LaTeX, plain math text only).
- For important tips, takeaways, or warnings: wrap inside :::tip Short Title\\n...\\n::: or :::warning Short Title\\n...\\n:::
- For shayari, quotes, or poems: wrap inside :::quote Short Title\\n...\\n:::
- For comparisons or structured data: use a clean Markdown table (| Col 1 | Col 2 |).`
    );
  }

  if (clientDevice?.batteryText || clientDevice?.locationText) {
    lines.push(
      `Visitor Device: ${clientDevice?.platform || ''} | Battery: ${clientDevice?.batteryText || ''} | Location: ${clientDevice?.locationText || 'Not shared'}`
    );
  }

  if (intent.needsAppContext && appContext) {
    const appSnap = formatLiveAppSnapshotForPrompt(appContext);
    if (appSnap) lines.push(appSnap);
  }

  if (customKnowledge && (!intent.isGreetingOrShort || intent.needsAboutBio)) {
    lines.push(`ABOUT VIKASH (VERIFIED):\n${customKnowledge.aboutMe || ''}`);
    if (Array.isArray(customKnowledge.education)) {
      const compactEdu = customKnowledge.education
        .map(
          (e) =>
            `- ${e.level}: ${e.course} @ ${e.institute} (${e.passingYear || e.duration || ''}${e.percentage ? `, ${e.percentage}` : ''})`
        )
        .join('\n');
      lines.push(`EDUCATION (VERIFIED):\n${compactEdu}`);
    }
    if (Array.isArray(customKnowledge.trainingsAndAwards)) {
      const compactTrainings = customKnowledge.trainingsAndAwards
        .map(
          (t) =>
            `- ${t.title} @ ${t.organization} (${t.when || t.duration})${t.award ? ` — Award: ${t.award}` : ''}`
        )
        .join('\n');
      lines.push(`TRAININGS, CERTIFICATES & AWARDS (VERIFIED):\n${compactTrainings}`);
    }
    if (Array.isArray(customKnowledge.skills)) {
      lines.push(`SKILLS (VERIFIED): ${customKnowledge.skills.join(', ')}`);
    }
    if (Array.isArray(customKnowledge.highlights)) {
      lines.push(`HIGHLIGHTS (VERIFIED):\n- ${customKnowledge.highlights.join('\n- ')}`);
    }
  }

  if (intent.needsLinkedIn) {
    const linkedInSummary = formatLinkedInSummaryForPrompt(VIKASH_LINKEDIN_DATA, socialLinks);
    if (linkedInSummary) {
      lines.push(`LINKEDIN DATA (VERIFIED EXPORT):\n${linkedInSummary}`);
    }
  }

  if (!intent.isGreetingOrShort && Array.isArray(liveSupabaseNotes) && liveSupabaseNotes.length > 0) {
    const formattedNotes = liveSupabaseNotes
      .map((n) => {
        const timeTag = formatNoteRelativeAge(n.created_at);
        return `- [${timeTag ? `${timeTag} | ` : ''}Category: ${n.category || 'General'}]: ${n.note_text}`;
      })
      .join('\n');
    lines.push(
      `LIVE NOTES ADDED BY VIKASH (Compare each note's "Saved on" date against TODAY'S DATE "${ist.dateStr}" — if a note mentions an event/exam/month that has already passed as of today, treat it as a PAST update from that date, NOT as something happening right now!):\n${formattedNotes}`
    );
  }

  if (intent.needsGitHub) {
    const projectsSummary = ghData?.repos?.length
      ? ghData.repos
          .map(
            (r, i) =>
              `${i + 1}. ${r.name} — ${r.description} | Tech: ${r.tags.join(', ') || 'Code'} | Stars: ${r.stars} | Updated: ${r.updatedAt} | GitHub: ${r.githubUrl}${r.liveUrl ? ` | Live: ${r.liveUrl}` : ''}`
          )
          .join('\n')
      : 'GitHub repositories not loaded.';
    lines.push(
      `LIVE GITHUB (${ghData?.name || 'Vikash'} | Repos: ${ghData?.publicRepos ?? 0} | Followers: ${ghData?.followers ?? 0}):\n${projectsSummary}`
    );
  }

  if (intent.needsInstagramStats) {
    const igSummary = igData
      ? formatInstagramSummaryForPrompt(igData, userMessage)
      : 'Instagram Graph API is not connected yet (tell the user politely that live Instagram stats will appear once IG token is connected, and share the Instagram profile link if available).';
    lines.push(`INSTAGRAM DATA (LIVE):\n${igSummary}`);
  }

  if (intent.needsFacebookStats && fbData) {
    lines.push(`FACEBOOK PAGE DATA (LIVE):\n${formatFacebookSummaryForPrompt(fbData, userMessage)}`);
  }

  if (intent.needsSocialLinks || intent.needsHiringLead || intent.needsGitHub || intent.needsLinkedIn) {
    const availableLinks = Object.entries({
      GitHub: socialLinks.github,
      'Vikash AI Live App': socialLinks.vikashAI,
      Instagram: socialLinks.instagram,
      LinkedIn: socialLinks.linkedin,
      Facebook: socialLinks.facebook,
      'Twitter/X': socialLinks.twitter,
      Discord: socialLinks.discord,
      Portfolio: socialLinks.portfolio,
      Linktree: socialLinks.linktree,
      WhatsApp: socialLinks.whatsapp,
      Phone: socialLinks.phone ? `${socialLinks.phone} (${socialLinks.phoneUrl})` : '',
      Email: socialLinks.email
    })
      .filter(([, v]) => Boolean(v))
      .map(([k, v]) => `- ${k}: ${v}`)
      .join('\n');

    lines.push(`VERIFIED LINKS (Only share URLs listed here for Vikash):\n${availableLinks}`);
  }

  lines.push(
    'Always finish your thoughts/sentences completely (never cut off mid-sentence). Keep replies clear and well-structured. If the visitor asks for ONLY the latest/last project or one specific project, answer ONLY about that requested project — do not list other unrelated projects unless asked.'
  );

  if (!isLiveCall && !intent.isGreetingOrShort) {
    lines.push(
      'ENGAGING FOLLOW-UP RULE: At the very end of your response, add 1 short, natural, context-specific follow-up question in the SAME language/script as your reply (Hinglish by default, e.g., "Agar aap chahein toh main iska koi aur example ya next step bhi bata sakta hoon — bataiye?"). Keep it crisp (1 line only).'
    );
  }

  return lines.join('\n\n');
}

function selectContextActionButtons(message, socialLinks) {
  const m = String(message || '').toLowerCase();
  const btns = [];

  if (/github|repo|प्रोजेक्ट|project/i.test(m) && socialLinks.github) {
    btns.push({ label: 'GitHub Profile', href: socialLinks.github, type: 'GITHUB' });
  }
  if (/instagram|insta|इंस्टा|follower|followers|reel|reels/i.test(m) && socialLinks.instagram) {
    btns.push({ label: 'Instagram', href: socialLinks.instagram, type: 'INSTAGRAM' });
  }
  if (
    /linkedin|linedin|लिंक्डइन|certificate|certificates|certification|सर्टिफिकेट|hire\s+vikash/i.test(m) &&
    socialLinks.linkedin
  ) {
    btns.push({ label: 'LinkedIn', href: socialLinks.linkedin, type: 'LINKEDIN' });
  }
  if (/facebook|fb|फेसबुक/i.test(m) && socialLinks.facebook) {
    btns.push({ label: 'Facebook', href: socialLinks.facebook, type: 'FACEBOOK' });
  }
  if (/twitter|x\.com|ट्विटर/i.test(m) && socialLinks.twitter) {
    btns.push({ label: 'Twitter (X)', href: socialLinks.twitter, type: 'TWITTER' });
  }
  if (/discord|डिस्कॉर्ड/i.test(m) && socialLinks.discord) {
    btns.push({ label: 'Discord', href: socialLinks.discord, type: 'DISCORD' });
  }
  if (/portfolio|वेबसाइट|website/i.test(m) && socialLinks.portfolio) {
    btns.push({ label: 'Portfolio Website', href: socialLinks.portfolio, type: 'PORTFOLIO' });
  }
  if (/whatsapp|व्हाट्सएप|contact|संपर्क|hire\s+vikash|freelance|collab/i.test(m) && socialLinks.whatsapp) {
    btns.push({ label: 'Message on WhatsApp', href: socialLinks.whatsapp, type: 'WHATSAPP' });
  }
  if (/call|phone|number|मोबाइल|नंबर|फ़ोन/i.test(m) && socialLinks.phoneUrl) {
    btns.push({ label: `Call ${socialLinks.phone}`, href: socialLinks.phoneUrl, type: 'CALL' });
  }
  if (/social|लिंक|link|सब|all|जुड़/i.test(m) && btns.length === 0) {
    if (socialLinks.github) btns.push({ label: 'GitHub', href: socialLinks.github, type: 'GITHUB' });
    if (socialLinks.instagram) btns.push({ label: 'Instagram', href: socialLinks.instagram, type: 'INSTAGRAM' });
    if (socialLinks.linkedin) btns.push({ label: 'LinkedIn', href: socialLinks.linkedin, type: 'LINKEDIN' });
    if (socialLinks.whatsapp) btns.push({ label: 'WhatsApp', href: socialLinks.whatsapp, type: 'WHATSAPP' });
  }

  return btns.slice(0, 3);
}

function selectRelevantProjects(message, ghData, intent) {
  if (!intent.needsGitHub || !ghData?.repos?.length) return [];
  const m = String(message || '').toLowerCase();

  const asksOnlyLatest =
    /(?:last|latest|recent|newest|आखिरी|अंतिम|लेटेस्ट|हालिया|सबसे नया)\s*(?:wala|वाला|project|प्रोजेक्ट|repo)?/i.test(
      m
    ) && !/all|sabhi|सभी|सारे|projects|प्रोजेक्ट्स|list|दिखाओ सब/i.test(m);

  if (asksOnlyLatest) {
    return ghData.repos.slice(0, 1);
  }

  const nameMatches = ghData.repos.filter((r) => m.includes(String(r.name || '').toLowerCase()));
  if (nameMatches.length > 0) {
    return nameMatches.slice(0, 2);
  }

  const filtered = ghData.repos.filter((r) => {
    const hay = `${r.name} ${r.description} ${r.tags.join(' ')}`.toLowerCase();
    if (/react/i.test(m)) return hay.includes('react') || hay.includes('javascript') || hay.includes('jsx');
    if (/ai|gemini/i.test(m)) return hay.includes('ai') || hay.includes('gemini') || hay.includes('bot');
    return true;
  });

  return (filtered.length > 0 ? filtered : ghData.repos).slice(0, 4);
}

function buildRichPreviewsForReply(replyText, igData, fbData) {
  const reply = String(replyText || '');
  const normalizedReply = reply.replace(/https?:\/\/www\./gi, 'https://').toLowerCase();
  const previews = [];
  const seen = new Set();

  const normalizeForMatch = (u) =>
    String(u || '')
      .trim()
      .replace(/^https?:\/\/www\./i, 'https://')
      .replace(/\/+$/, '')
      .toLowerCase();

  if (igData?.posts?.length) {
    for (const p of igData.posts) {
      if (!p.permalink) continue;
      const norm = normalizeForMatch(p.permalink);
      if (normalizedReply.includes(norm) && !seen.has(norm)) {
        seen.add(norm);
        previews.push({
          url: p.permalink,
          domain: 'instagram.com',
          title: p.caption
            ? p.caption.slice(0, 75)
            : `Instagram ${p.type === 'VIDEO' ? 'Reel' : 'Post'} (@${igData.username})`,
          subtitle: `♥ ${p.likes} Likes • 💬 ${p.comments} Comments`,
          image: p.image || '',
          favicon: 'https://www.google.com/s2/favicons?domain=instagram.com&sz=64',
          kind: 'instagram'
        });
      }
    }
  }

  if (fbData?.posts?.length) {
    for (const p of fbData.posts) {
      if (!p.permalink) continue;
      const norm = normalizeForMatch(p.permalink);
      if (normalizedReply.includes(norm) && !seen.has(norm)) {
        seen.add(norm);
        previews.push({
          url: p.permalink,
          domain: 'facebook.com',
          title: p.text ? p.text.slice(0, 75) : `${fbData.name} — Facebook Post`,
          subtitle: `👍 ${p.likes} Likes • 💬 ${p.comments} Comments`,
          image: p.image || '',
          favicon: 'https://www.google.com/s2/favicons?domain=facebook.com&sz=64',
          kind: 'facebook'
        });
      }
    }
  }

  return previews.slice(0, 2);
}

function buildGracefulOfflineReply(message) {
  const m = String(message || '').trim().toLowerCase();
  if (/^(hi+|hello+|hey+|namaste|hlo+|kya haal|kaise ho)[\s!?.]*$/i.test(m)) {
    return 'Namaste! Main Vikash AI hoon — bataiye, aaj kya help karoon?';
  }
  return '';
}

async function openGeminiSSEStream(
  apiKey,
  systemInstruction,
  contents,
  useSearch = false,
  isLiveCall = false,
  hasImage = false
) {
  const cleanKey = String(apiKey || '').trim();
  const rawModels = await getCandidateModels(cleanKey);
  const models = hasImage
    ? rawModels.filter((m) => !m.toLowerCase().includes('gemma'))
    : rawModels;
  const candidatePool = models.length > 0 ? models : ['gemini-flash-latest', 'gemini-flash-lite-latest'];
  const errors = [];
  const failedThisTurn = new Set();
  const transient503Models = [];
  const gemmaMaxTokens = isLiveCall ? 420 : 4096;
  const geminiMaxTokens = isLiveCall ? 420 : 8192;

  const attemptSingleModel = async (modelName, withSearch, timeoutMs) => {
    const isGemma = modelName.toLowerCase().includes('gemma');
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:streamGenerateContent?alt=sse`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    const payload = isGemma
      ? {
          contents: [
            { role: 'user', parts: [{ text: `INSTRUCTIONS:\n${systemInstruction}` }] },
            { role: 'model', parts: [{ text: 'Understood.' }] },
            ...contents
          ],
          generationConfig: { temperature: 0.45, maxOutputTokens: gemmaMaxTokens }
        }
      : {
          systemInstruction: { parts: [{ text: systemInstruction }] },
          contents,
          generationConfig: {
            temperature: withSearch ? 0.25 : 0.45,
            maxOutputTokens: geminiMaxTokens
          }
        };

    if (withSearch && !isGemma) {
      payload.tools = [{ google_search: {} }];
    }

    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': cleanKey
        },
        body: JSON.stringify(payload),
        signal: controller.signal
      });
      clearTimeout(timer);

      if (res.ok && res.body) {
        cachedWorkingModel = modelName;
        return { ok: true, response: res, modelUsed: modelName, controller };
      }

      const errTxt = await res.text().catch(() => '');
      errors.push(`${modelName}[search=${withSearch}](${res.status}): ${errTxt.slice(0, 80)}`);
      console.error(
        `[Vikash AI Model Error] ${modelName} (search=${withSearch}) HTTP ${res.status}:`,
        errTxt.slice(0, 220)
      );

      if (res.status === 404) {
        notFoundModels.add(modelName);
        failedThisTurn.add(modelName);
      } else if (res.status === 429) {
        markModelCooldown(modelName, 60000);
        failedThisTurn.add(modelName);
      } else if (res.status === 503) {
        transient503Models.push(modelName);
      } else if (res.status === 400 || res.status === 500) {
        failedThisTurn.add(modelName);
      }
      if (cachedWorkingModel === modelName) cachedWorkingModel = null;
      throw new Error(`HTTP ${res.status}`);
    } catch (err) {
      clearTimeout(timer);
      if (err?.name === 'AbortError') {
        errors.push(`${modelName}[search=${withSearch}]: timeout`);
        console.error(`[Vikash AI Model Timeout] ${modelName} timed out after ${timeoutMs}ms`);
      } else {
        console.error(`[Vikash AI Model Exception] ${modelName}:`, err?.message || err);
      }
      failedThisTurn.add(modelName);
      if (cachedWorkingModel === modelName) cachedWorkingModel = null;
      throw err;
    }
  };

  const wave1 = candidatePool.slice(0, 2);
  if (wave1.length > 0) {
    try {
      const winner = await Promise.any(
        wave1.map((m) =>
          attemptSingleModel(
            m,
            useSearch && !hasImage && !m.includes('gemma'),
            hasImage ? 12000 : useSearch ? 6500 : 4500
          )
        )
      );
      return { ok: true, response: winner.response, modelUsed: winner.modelUsed, failedThisTurn };
    } catch {
      console.log('[Vikash AI Fallback] Wave-1 SSE failed -> falling back to Wave-2:', errors.join(' | '));
    }
  }

  const wave2Base = hasImage
    ? candidatePool.slice(2)
    : ['gemma-3-27b-it', 'gemma-3-12b-it', ...candidatePool.slice(2)];
  const wave2 = [...new Set(wave2Base)].filter(
    (m) => !wave1.includes(m) && !failedThisTurn.has(m) && !notFoundModels.has(m) && !isModelCoolingDown(m)
  );
  if (wave2.length > 0) {
    try {
      const winner2 = await Promise.any(
        wave2.slice(0, 3).map((m) => attemptSingleModel(m, false, hasImage ? 12000 : 5000))
      );
      console.log(`[Vikash AI Fallback] Wave-2 SSE succeeded with ${winner2.modelUsed}`);
      return { ok: true, response: winner2.response, modelUsed: winner2.modelUsed, failedThisTurn };
    } catch {
      console.log('[Vikash AI Fallback] Wave-2 SSE also failed -> moving to Buffered Rescue:', errors.join(' | '));
    }
  }

  return { ok: false, errorText: errors.join(' | '), failedThisTurn, transient503Models };
}

async function callGeminiBufferedRescue(
  apiKey,
  systemInstruction,
  contents,
  skipModels = new Set(),
  hasImage = false
) {
  const cleanKey = String(apiKey || '').trim();
  const allModels = await getCandidateModels(cleanKey);
  const baseRescue = hasImage
    ? allModels.filter((m) => !m.toLowerCase().includes('gemma'))
    : ['gemma-3-27b-it', 'gemma-3-12b-it', ...allModels];
  const prioritizedPool = [...new Set(baseRescue)].filter(
    (m) => !skipModels.has(m) && !notFoundModels.has(m) && !isModelCoolingDown(m)
  );
  const pool =
    prioritizedPool.length > 0
      ? prioritizedPool
      : hasImage
      ? ['gemini-flash-latest', 'gemini-flash-lite-latest']
      : ['gemma-3-27b-it', 'gemma-3-12b-it', 'gemini-flash-latest'];
  const errors = [];

  for (const modelName of pool.slice(0, 3)) {
    const isGemma = modelName.toLowerCase().includes('gemma');
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent`;
    const payload = isGemma
      ? {
          contents: [
            { role: 'user', parts: [{ text: `INSTRUCTIONS:\n${systemInstruction}` }] },
            { role: 'model', parts: [{ text: 'Understood.' }] },
            ...contents
          ],
          generationConfig: { temperature: 0.45, maxOutputTokens: 4096 }
        }
      : {
          systemInstruction: { parts: [{ text: systemInstruction }] },
          contents,
          generationConfig: { temperature: 0.45, maxOutputTokens: 8192 }
        };

    try {
      const res = await fetchWithTimeout(
        endpoint,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': cleanKey
          },
          body: JSON.stringify(payload)
        },
        hasImage ? 12000 : 7500
      );

      if (res.ok) {
        const data = await res.json();
        const text =
          data?.candidates?.[0]?.content?.parts
            ?.filter((p) => typeof p.text === 'string' && !p.thought)
            .map((p) => p.text)
            .join('')
            .trim() || '';
        if (text) {
          cachedWorkingModel = modelName;
          return { ok: true, text, modelUsed: modelName };
        }
      } else {
        const errTxt = await res.text().catch(() => '');
        errors.push(`rescue-${modelName}(${res.status}): ${errTxt.slice(0, 90)}`);
        if (res.status === 404) notFoundModels.add(modelName);
        if (res.status === 429) markModelCooldown(modelName, 45000);
      }
    } catch (err) {
      errors.push(`rescue-${modelName}: ${err?.message}`);
    }
  }
  return { ok: false, errorText: errors.join(' | ') };
}

export default async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('', { status: 200, headers: CORS_HEADERS });
  }

  try {
    if (req.method === 'GET') {
      const url = new URL(req.url);

      if (url.searchParams.get('health') === '1') {
        const { url: sbUrl, keys: sbKeys } = getSupabaseCredentials();
        return jsonResponse(200, {
          ok: true,
          hasGeminiKey: Boolean(process.env.GEMINI_API_KEY),
          supabaseConfigured: Boolean(sbUrl && sbKeys.length > 0),
          cachedWorkingModel
        });
      }

      const sessionId = url.searchParams.get('sessionId');
      if (!sessionId) return jsonResponse(400, { success: false, error: 'Missing sessionId' });

      const res = await supabaseRequest(
        `personal_chat_sessions?session_id=eq.${encodeURIComponent(sessionId)}&select=conversation,visitor_name,city`,
        { method: 'GET' },
        4000
      );
      return jsonResponse(200, {
        success: true,
        session: res.ok ? res.data?.[0] || null : null
      });
    }

    if (req.method !== 'POST') {
      return jsonResponse(405, { success: false, error: 'Method not allowed' });
    }

    let body = {};
    try {
      body = await req.json();
    } catch {
      return jsonResponse(400, { success: false, error: 'Invalid JSON body' });
    }

    if (body.action === 'mark_new_chat') {
      const result = await appendNewChatMarkerToSupabase(body.sessionId);
      return jsonResponse(200, { success: result.ok, ...result });
    }

    if (body.action === 'update_visitor') {
      const sid = String(body.sessionId || '').trim();
      if (!sid) return jsonResponse(400, { success: false, error: 'Missing sessionId' });
      const cleanName = String(body.visitorName || '').trim().slice(0, 40);
      const cleanCity = String(body.city || '').trim().slice(0, 50);
      const nowIso = new Date().toISOString();

      const existingRes = await supabaseRequest(
        `personal_chat_sessions?session_id=eq.${encodeURIComponent(sid)}&select=session_id,visitor_name,city`,
        { method: 'GET' },
        4500
      );
      const existingRow =
        existingRes.ok && Array.isArray(existingRes.data) && existingRes.data.length > 0
          ? existingRes.data[0]
          : null;

      if (existingRow) {
        const patchPayload = { last_active: nowIso };
        if (cleanName && cleanName !== 'Visitor') patchPayload.visitor_name = cleanName;
        if (cleanCity) patchPayload.city = cleanCity;

        const patchRes = await supabaseRequest(
          `personal_chat_sessions?session_id=eq.${encodeURIComponent(sid)}`,
          {
            method: 'PATCH',
            headers: { Prefer: 'return=minimal' },
            body: JSON.stringify(patchPayload)
          },
          4500
        );
        return jsonResponse(200, { success: patchRes.ok });
      }

      const insertRes = await supabaseRequest(
        'personal_chat_sessions',
        {
          method: 'POST',
          headers: { Prefer: 'return=minimal' },
          body: JSON.stringify({
            session_id: sid,
            visitor_name: cleanName && cleanName !== 'Visitor' ? cleanName : 'Visitor',
            city: cleanCity || '',
            device_info: String(body.deviceInfo || ''),
            message_count: 0,
            conversation: [],
            last_active: nowIso
          })
        },
        4500
      );
      return jsonResponse(200, { success: insertRes.ok });
    }

    const apiKey = String(process.env.GEMINI_API_KEY || '').trim();
    if (!apiKey) {
      return jsonResponse(500, {
        success: false,
        isError: true,
        error: 'GEMINI_API_KEY is missing in Netlify Environment Variables.'
      });
    }

    const ist = getISTDateTime();

    if (body.isWelcomeGreeting) {
      const modeHint =
        body.chatMode === 'recruiter'
          ? 'The visitor opened Portfolio/Recruiter mode.'
          : 'The visitor opened Vikash AI personal assistant.';
      const prompt = `Generate a fresh, warm, 1-line friendly Hinglish (Hindi written in English/Roman letters, NO Devanagari) welcome greeting (max 14 words) for "Vikash AI" (Personal Assistant of Vikash Kumar Gupta). ${modeHint} Today is ${ist.dateStr}, ${ist.timeStr}. No markdown, just 1 crisp friendly line.`;

      const rescue = await callGeminiBufferedRescue(
        apiKey,
        'You are Vikash AI. Output only 1 short friendly Hinglish (Roman script) greeting line.',
        [{ role: 'user', parts: [{ text: prompt }] }]
      );
      if (!rescue.ok) {
        console.log('[Vikash AI Fallback] Welcome Greeting AI failed -> using static greeting:', rescue.errorText);
      }
      return jsonResponse(200, {
        success: true,
        welcome: rescue.ok ? rescue.text : 'Namaste! Main Vikash AI hoon — bataiye, aaj kya help karoon?'
      });
    }

    const userMessage = String(body.message || '').trim();

    const rawImages = Array.isArray(body.images)
      ? body.images
      : body.image && typeof body.image === 'object'
      ? [body.image]
      : [];
    const attachedImages = rawImages
      .filter((img) => img && img.data && img.mimeType)
      .slice(0, 10)
      .map((img) => ({ mimeType: String(img.mimeType), data: String(img.data) }));

    const hasImage = attachedImages.length > 0;
    const archivedUserImageUrls = Array.isArray(body.userImageUrls)
      ? body.userImageUrls.filter((u) => typeof u === 'string' && u.startsWith('http')).slice(0, 10)
      : [];

    if (!userMessage && !hasImage) {
      return jsonResponse(400, { success: false, isError: true, error: 'Empty message' });
    }

    const effectiveUserText =
      userMessage ||
      (attachedImages.length > 1
        ? `In ${attachedImages.length} images ko dhyan se dekhkar detail mein samjhaiye.`
        : 'Is image ko dhyan se dekhkar detail mein samjhaiye.');

    const loggedUserText = hasImage
      ? `[${attachedImages.length > 1 ? `${attachedImages.length} Images` : 'Image'}] ${effectiveUserText}`
      : effectiveUserText;

    const chatMode = String(body.chatMode || 'default');
    const isLiveCall = Boolean(body.isLiveCall);
    const intent = classifyUserIntent(effectiveUserText, chatMode);

    const encoder = new TextEncoder();
    const decoder = new TextDecoder();

    const stream = new ReadableStream({
      async start(controller) {
        const sendEvent = (obj) => {
          try {
            controller.enqueue(encoder.encode(`data: ${JSON.stringify(obj)}\n\n`));
          } catch {}
        };
        const emitStatus = (text) => {
          if (!isLiveCall && text) {
            sendEvent({ type: 'status', text });
          }
        };

        try {
          if (hasImage) {
            emitStatus(
              attachedImages.length > 1
                ? `Analyzing ${attachedImages.length} attached images...`
                : 'Analyzing your attached image...'
            );
          } else {
            emitStatus('Understanding your request...');
          }

          if (intent.needsResume) {
            emitStatus('Loading Vikash’s Resume PDF...');
          }
          if (intent.needsAppContext) {
            emitStatus('Checking live app controls & voice options...');
          }
          if (intent.needsGitHub) {
            emitStatus('Fetching latest GitHub projects...');
          }
          if (intent.needsLinkedIn && !intent.needsResume) {
            emitStatus('Reviewing verified profile & certificates...');
          }
          if (intent.needsInstagramStats) {
            emitStatus('Syncing latest Instagram updates...');
          }
          if (intent.needsFacebookStats) {
            emitStatus('Checking latest Facebook updates...');
          }

          const [ghData, igData, fbData, liveSupabaseNotes] = await Promise.all([
            intent.needsGitHub ? fetchGitHubData() : Promise.resolve(cachedGithub),
            intent.needsInstagramStats ? fetchInstagramData() : Promise.resolve(cachedInstagram),
            intent.needsFacebookStats ? fetchFacebookData() : Promise.resolve(cachedFacebook),
            !intent.isGreetingOrShort ? fetchLiveCustomNotes() : Promise.resolve(cachedCustomNotes || [])
          ]);

          if (!intent.needsGitHub && !cachedGithub) {
            fetchGitHubData().catch(() => {});
          }

          const socialLinks = getSocialLinks(ghData, igData, body.customKnowledge);
          const detectedName = detectVisitorNameFromText(effectiveUserText);
          const effectiveVisitorName =
            detectedName || (body.visitorName && body.visitorName !== 'Visitor' ? body.visitorName : 'Visitor');
          const effectiveVisitorCity = String(
            body.visitorCity || body.clientDevice?.locationText || ''
          ).trim();

          const systemInstruction = buildModularSystemPrompt({
            intent,
            userMessage: effectiveUserText,
            chatMode,
            isLiveCall,
            visitorName: effectiveVisitorName,
            visitorCity: effectiveVisitorCity,
            customKnowledge: body.customKnowledge,
            liveSupabaseNotes,
            ghData,
            igData,
            fbData,
            socialLinks,
            clientDevice: {
              ...(body.clientDevice || {}),
              locationText: effectiveVisitorCity
            },
            appContext: body.appContext || null,
            ist
          });

          const historyLimit = isLiveCall || intent.isGreetingOrShort ? 4 : 8;
          const contents = buildValidGeminiContents(
            Array.isArray(body.history) ? body.history.slice(-historyLimit) : [],
            effectiveUserText,
            attachedImages
          );

          const actionButtons =
            !isLiveCall && intent.needsSocialLinks ? selectContextActionButtons(effectiveUserText, socialLinks) : [];
          const recommendedProjects = !isLiveCall ? selectRelevantProjects(effectiveUserText, ghData, intent) : [];
          const showLeadCard = !isLiveCall && intent.needsHiringLead;
          const showResumeCard = !isLiveCall && intent.needsResume;

          const quickFollowUps =
            chatMode === 'recruiter'
              ? ['Best Projects', 'Skills & Certificates', 'Hire / Connect']
              : ['Projects', 'Instagram', 'Social Links'];

          if (intent.needsGoogleSearch && !hasImage) {
            emitStatus('Searching Google for the latest info...');
          } else if (hasImage) {
            emitStatus('Reading visual details & preparing answer...');
          } else if (!intent.isGreetingOrShort) {
            emitStatus('Putting the best answer together...');
          } else {
            emitStatus('Preparing reply...');
          }

          let fullReply = '';
          const dispatchedActions = [];
          const actionFilter = createActionTagStreamFilter(
            (cleanChunk) => {
              fullReply += cleanChunk;
              sendEvent({ type: 'delta', text: cleanChunk });
            },
            (actionObj) => {
              dispatchedActions.push(actionObj);
              sendEvent({ type: 'action', ...actionObj });
            },
            socialLinks
          );

          const sseResult = await openGeminiSSEStream(
            apiKey,
            systemInstruction,
            contents,
            intent.needsGoogleSearch && !hasImage,
            isLiveCall,
            hasImage
          );

          if (!sseResult.ok) {
            emitStatus('Refining response for accuracy...');
            if (Array.isArray(sseResult.transient503Models) && sseResult.transient503Models.length > 0) {
              console.log('[Vikash AI Fallback] 503 busy detected -> waiting 750ms before Buffered Rescue');
              await new Promise((r) => setTimeout(r, 750));
            }

            const rescue = await callGeminiBufferedRescue(
              apiKey,
              systemInstruction,
              contents,
              sseResult.failedThisTurn,
              hasImage
            );
            const gracefulText = !rescue.ok ? buildGracefulOfflineReply(effectiveUserText) : '';
            const finalRescueRaw = rescue.ok && rescue.text ? rescue.text : gracefulText;

            if (finalRescueRaw) {
              console.log(
                `[Vikash AI Fallback] Chat served via ${rescue.ok ? `Buffered Rescue (${rescue.modelUsed})` : 'Offline Graceful Reply'}`
              );
              actionFilter.push(finalRescueRaw);
              actionFilter.flush();

              if (!fullReply.trim() && dispatchedActions.length > 0) {
                fullReply = 'Done!';
                sendEvent({ type: 'delta', text: fullReply });
              }

              const richPreviews = !isLiveCall ? buildRichPreviewsForReply(fullReply, igData, fbData) : [];
              sendEvent({
                type: 'done',
                isError: false,
                reply: fullReply,
                modelUsed: rescue.modelUsed || 'instant-fallback',
                intentUsed: intent,
                detectedVisitorName: effectiveVisitorName,
                recommendedProjects,
                actionButtons,
                richPreviews,
                showLeadCard,
                showResumeCard,
                whatsappNumber: socialLinks.whatsappNumber,
                quickFollowUps
              });

              await saveChatTurnToSupabase({
                sessionId: body.sessionId,
                visitorName: effectiveVisitorName,
                deviceInfo: body.clientDevice?.platform || '',
                city: effectiveVisitorCity,
                userMsg: loggedUserText,
                userImageUrls: archivedUserImageUrls,
                botReply: fullReply,
                prependNewChatMarker: Boolean(body.prependNewChatMarker)
              });
              controller.close();
              return;
            }

            const combinedErr = `${sseResult.errorText} | ${rescue.errorText || ''}`;
            console.log('[Vikash AI Fallback] All models & rescue failed -> sending error fallback:', combinedErr);
            sendEvent({
              type: 'done',
              isError: true,
              debugError: combinedErr,
              reply: 'Something went wrong, please try again.'
            });
            controller.close();
            return;
          }

          emitStatus(intent.needsGoogleSearch && !hasImage ? 'Found results, finalizing reply...' : 'Finalizing reply...');

          let buf = '';
          let lastFinishReason = '';
          const reader = sseResult.response.body.getReader();

          const processSseLine = (rawLine) => {
            const trimmed = String(rawLine || '').trim();
            if (!trimmed.startsWith('data:')) return;
            const raw = trimmed.slice(5).trim();
            if (!raw || raw === '[DONE]') return;
            try {
              const parsed = JSON.parse(raw);
              const candidate = parsed?.candidates?.[0];
              if (candidate?.finishReason) {
                lastFinishReason = candidate.finishReason;
              }
              const textPart =
                candidate?.content?.parts
                  ?.filter((p) => typeof p.text === 'string' && !p.thought)
                  .map((p) => p.text)
                  .join('') || '';
              if (textPart) {
                actionFilter.push(textPart);
              }
            } catch {}
          };

          while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            buf += decoder.decode(value, { stream: true });
            const lines = buf.split(/\r?\n/);
            buf = lines.pop() || '';
            for (const line of lines) {
              processSseLine(line);
            }
          }

          buf += decoder.decode();
          if (buf.trim()) {
            for (const line of buf.split(/\r?\n/)) {
              processSseLine(line);
            }
          }
          actionFilter.flush();

          if (!fullReply.trim() && dispatchedActions.length > 0) {
            const lastAct = dispatchedActions[dispatchedActions.length - 1]?.action || '';
            const fallbackConfirmMap = {
              open_profile_popup: 'Maine aapka name aur city save karne wala popup khol diya hai!',
              update_visitor: 'Done! Maine aapki details update kar di hain.',
              set_voice: 'Voice change kar di hai!',
              open_resume: 'Vikash ka Resume preview khol diya hai!',
              download_resume: 'Vikash ka Resume PDF download ho raha hai!',
              new_chat: 'Naya chat shuru kar raha hoon!',
              start_live_call: 'Live voice call start kar raha hoon!',
              open_upload: 'Gallery upload khol diya hai!',
              open_camera: 'Camera khol diya hai!',
              copy_last: 'Pichla reply copy kar diya hai!',
              download_last_image: 'Image download ho rahi hai!',
              share_app: 'App share karne ka option khol diya hai!',
              open_social: 'Link open kar diya hai!'
            };
            const fallbackText = fallbackConfirmMap[lastAct] || 'Done!';
            fullReply = fallbackText;
            sendEvent({ type: 'delta', text: fallbackText });
          }

          if (!fullReply.trim()) {
            emitStatus('Double-checking your answer...');
            console.log(
              `[Vikash AI Fallback] Empty SSE stream from ${sseResult.modelUsed} -> triggering Buffered Rescue`
            );
            const skipSet = new Set(sseResult.failedThisTurn || []);
            if (sseResult.modelUsed) skipSet.add(sseResult.modelUsed);
            if (cachedWorkingModel === sseResult.modelUsed) cachedWorkingModel = null;

            const rescue = await callGeminiBufferedRescue(
              apiKey,
              systemInstruction,
              contents,
              skipSet,
              hasImage
            );
            if (rescue.ok && rescue.text) {
              console.log(`[Vikash AI Fallback] Empty stream rescued by ${rescue.modelUsed}`);
              actionFilter.push(rescue.text);
              actionFilter.flush();
            } else {
              console.log('[Vikash AI Fallback] Filtered rescue failed -> retrying with full model pool');
              const rescueAny = await callGeminiBufferedRescue(
                apiKey,
                systemInstruction,
                contents,
                new Set(),
                hasImage
              );
              if (rescueAny.ok && rescueAny.text) {
                console.log(`[Vikash AI Fallback] Empty stream rescued by fallback pool (${rescueAny.modelUsed})`);
                actionFilter.push(rescueAny.text);
                actionFilter.flush();
              } else {
                console.log('[Vikash AI Fallback] Empty stream rescue failed completely');
                sendEvent({
                  type: 'done',
                  isError: true,
                  debugError: `Empty stream from ${sseResult.modelUsed} | ${rescue.errorText || ''} | ${rescueAny.errorText || ''}`,
                  reply: 'Something went wrong, please try again.'
                });
                controller.close();
                return;
              }
            }
          }

          const richPreviews = !isLiveCall ? buildRichPreviewsForReply(fullReply, igData, fbData) : [];

          if (lastFinishReason && lastFinishReason !== 'STOP') {
            console.warn(
              `[Vikash AI Cutoff Warning] model=${sseResult.modelUsed} | finishReason=${lastFinishReason} | chars=${fullReply.length}`
            );
          }

          sendEvent({
            type: 'done',
            isError: false,
            reply: fullReply,
            modelUsed: sseResult.modelUsed,
            finishReason: lastFinishReason || 'STOP',
            intentUsed: intent,
            detectedVisitorName: effectiveVisitorName,
            recommendedProjects,
            actionButtons,
            richPreviews,
            showLeadCard,
            showResumeCard,
            whatsappNumber: socialLinks.whatsappNumber,
            quickFollowUps
          });

          await saveChatTurnToSupabase({
            sessionId: body.sessionId,
            visitorName: effectiveVisitorName,
            deviceInfo: body.clientDevice?.platform || '',
            city: effectiveVisitorCity,
            userMsg: loggedUserText,
            userImageUrls: archivedUserImageUrls,
            botReply: fullReply,
            prependNewChatMarker: Boolean(body.prependNewChatMarker)
          });

          controller.close();
        } catch (streamErr) {
          console.error('[Vikash AI Stream Error] SSE stream interrupted mid-flight:', streamErr);
          sendEvent({
            type: 'done',
            isError: true,
            debugError: streamErr?.message || 'Stream interrupted',
            reply: 'Something went wrong, please try again.'
          });
          controller.close();
        }
      }
    });

    return new Response(stream, {
      status: 200,
      headers: {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        ...CORS_HEADERS
      }
    });
  } catch (err) {
    console.log('[Vikash AI Fallback] Top-level personalChat exception:', err?.message || 'error');
    return jsonResponse(500, {
      success: false,
      isError: true,
      error: err?.message || 'Unexpected server error'
    });
  }
};