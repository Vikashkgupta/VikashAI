// File: netlify/functions/personalChat.js
// Vikash AI — Stable, Quota-Safe Sequential Failover, Live Model Discovery & Smart Search Backend

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, x-admin-password',
  'Access-Control-Max-Age': '86400'
};

let cachedWorkingModel = null;
let cachedDiscoveredModels = null;
let cachedDiscoveredAt = 0;
const notFoundModels = new Set();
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

function markModelCooldown(name, ms = 60000) {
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

async function fetchWithTimeout(url, options = {}, timeoutMs = 6000) {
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

function getModelFamily(name) {
  const n = String(name || '').toLowerCase();
  if (n.includes('gemma-4') || n.includes('pro')) return 'slow-or-limited';
  if (n.includes('gemma')) return 'gemma-fast';
  if (n.includes('lite')) return 'flash-lite';
  return 'flash';
}

function diversifyModels(sortedModels) {
  // Interleave fast model families first; keep slow gemma-4 and low-quota pro models strictly at the end
  const buckets = {
    flash: [],
    'flash-lite': [],
    'gemma-fast': [],
    'slow-or-limited': []
  };

  for (const m of sortedModels) {
    const fam = getModelFamily(m);
    if (buckets[fam]) buckets[fam].push(m);
    else buckets.flash.push(m);
  }

  const fastOrder = ['flash', 'flash-lite', 'gemma-fast'];
  const result = [];
  let added = true;

  while (added) {
    added = false;
    for (const key of fastOrder) {
      if (buckets[key].length > 0) {
        result.push(buckets[key].shift());
        added = true;
      }
    }
  }

  return [...result, ...buckets['slow-or-limited']];
}

async function discoverAvailableModels(apiKey) {
  const now = Date.now();
  if (
    Array.isArray(cachedDiscoveredModels) &&
    cachedDiscoveredModels.length > 0 &&
    now - cachedDiscoveredAt < 15 * 60 * 1000
  ) {
    return cachedDiscoveredModels;
  }

  try {
    const res = await fetchWithTimeout(
      'https://generativelanguage.googleapis.com/v1beta/models?pageSize=60',
      { headers: { 'x-goog-api-key': apiKey } },
      2500
    );

    if (res.ok) {
      const data = await res.json();
      const rawModels = Array.isArray(data?.models) ? data.models : [];
      const usable = rawModels
        .filter(
          (m) =>
            Array.isArray(m.supportedGenerationMethods) &&
            m.supportedGenerationMethods.includes('generateContent') &&
            /gemini|gemma/i.test(m.name || '') &&
            !/embedding|imagen|image|veo|tts|audio|robotics|computer-use|deep-research|aqa|vision|learnlm/i.test(
              m.name || ''
            )
        )
        .map((m) => String(m.name || '').replace(/^models\//, ''))
        .filter(Boolean);

      if (usable.length > 0) {
        const score = (name) => {
          const n = name.toLowerCase();
          if (n === 'gemini-flash-latest') return 1;
          if (n === 'gemini-2.5-flash') return 2;
          if (n === 'gemini-2.0-flash') return 3;
          if (n === 'gemini-flash-lite-latest') return 4;
          if (n === 'gemini-2.5-flash-lite') return 5;
          if (n === 'gemini-2.0-flash-lite') return 6;
          if (n.includes('flash') && !n.includes('lite') && !n.includes('exp')) return 7;
          if (n.includes('flash-lite') && !n.includes('exp')) return 8;
          if (n.includes('gemma-3-12b')) return 9;
          if (n.includes('gemma-3-27b')) return 10;
          if (n.includes('gemma-3-4b')) return 11;
          if (n.includes('gemma-3')) return 12;
          if (n.includes('gemma-4')) return 16;
          if (n.includes('pro')) return 18;
          return 15;
        };

        const uniqueSorted = [...new Set(usable)].sort((a, b) => score(a) - score(b));
        const diversified = diversifyModels(uniqueSorted);
        cachedDiscoveredModels = diversified;
        cachedDiscoveredAt = now;
        console.log('[Vikash AI Models] Discovered live models:', diversified.slice(0, 8).join(', '));
        return diversified;
      }
    }
  } catch (err) {
    console.log(
      '[Vikash AI Fallback] Live model discovery failed -> using safe defaults:',
      err?.message || 'error'
    );
  }

  return [
    'gemini-flash-latest',
    'gemini-flash-lite-latest',
    'gemini-2.0-flash',
    'gemini-2.0-flash-lite',
    'gemma-3-27b-it',
    'gemma-3-12b-it'
  ];
}

async function getOrderedCandidateModels(apiKey, preferSearchCapable = false) {
  const discovered = await discoverAvailableModels(apiKey);
  const valid = discovered.filter((m) => !notFoundModels.has(m));
  const healthy = valid.filter((m) => !isModelCoolingDown(m));
  const cooling = valid.filter((m) => isModelCoolingDown(m));

  let ordered = healthy.length > 0 ? [...healthy, ...cooling] : valid;
  if (ordered.length === 0) ordered = discovered;

  if (
    cachedWorkingModel &&
    !notFoundModels.has(cachedWorkingModel) &&
    !isModelCoolingDown(cachedWorkingModel)
  ) {
    ordered = [cachedWorkingModel, ...ordered.filter((m) => m !== cachedWorkingModel)];
  }

  if (preferSearchCapable) {
    const geminiFirst = ordered.filter((m) => !m.toLowerCase().includes('gemma'));
    const gemmaLater = ordered.filter((m) => m.toLowerCase().includes('gemma'));
    ordered = [...geminiFirst, ...gemmaLater];
  }

  return ordered;
}

function classifyUserIntent(message, chatMode = 'default') {
  const m = String(message || '').trim().toLowerCase();

  const isGreetingOrShort =
    m.length <= 28 &&
    /^(hi+|hello+|hey+|hlo+|namaste|pranam|ram ram|good morning|good evening|good night|kaise ho|kya haal|how are you|who are you|kaun ho|kon ho|ok+|okay|thanks|thank you|shukriya|bye|tata|hmm+|acha|accha|thik hai|theek hai)[\s!?.😊🙏]*$/i.test(
      m
    );

  const asksAboutVikash =
    /vikash|विकास|tumhara|tumhare|aapka|aapke|unka|unke|his|your|portfolio|resume|cv/i.test(m);

  const isGeneralCodingQuestion =
    /python code|java code|javascript code|c\+\+ code|bug|bugs|debug|write code|code likho|program likho|error fix/i.test(
      m
    );

  const asksAboutProjects =
    !isGeneralCodingQuestion &&
    (/(?:^|\s)(?:projects?|प्रोजेक्ट्स?|प्रोजेक्ट)(?:$|\s|[?!.,])/i.test(m) ||
      (/बनाया|banaya|work|kaam|काम/i.test(m) && asksAboutVikash));

  const needsGitHub =
    !isGeneralCodingQuestion &&
    (chatMode === 'recruiter' ||
      asksAboutProjects ||
      /github|repo|repository|latest commit|portfolio|resume|cv|kshirsagar|laddu ai|artspot|vikashai|vikashbot/i.test(
        m
      ));

  const needsInstagramStats =
    /instagram|insta|इंस्टा|इंस्टाग्राम|follower|followers|following|फॉलोअर|फॉलोअर्स|फॉलोइंग|post|posts|पोस्ट|पोस्ट्स|photo|photos|फोटो|तस्वीर|like|likes|लाइक|लाइक्स|view|views|व्यू|व्यूज|व्यूज़|comment|comments|कमेंट|कमेंट्स|reel|reels|रील|रील्स|रियल|creator/i.test(
      m
    );

  const needsFacebookStats =
    /facebook|fb|फेसबुक|page|पेज|post|posts|पोस्ट|पोस्ट्स|like|likes|लाइक|लाइक्स|comment|comments|कमेंट|कमेंट्स|follower|followers|फॉलोअर|फॉलोअर्स/i.test(
      m
    );

  const asksExternalUniversityOrSite =
    /\b(?:aku|aktu|ddu|dddugu|bhu|du|jnu|iit|nit|cbse|bseb|upmsp|ssc|upsc|rrb|nta|sarkari|portal|university|college|result|admit card|syllabus|official|website)\b/i.test(
      m
    );

  const needsSocialLinks =
    needsInstagramStats ||
    needsFacebookStats ||
    (!asksExternalUniversityOrSite &&
      /social|facebook|fb|फेसबुक|twitter|x\.com|ट्विटर|discord|linkedin|linedin|linktree|whatsapp|व्हाट्सएप|contact|संपर्क|number|phone|मोबाइल|नंबर|email|mail|जुड़|(?:(?:vikash|विकास|tumhara|aapka|apna|social|insta|github|linkedin|fb|facebook)\s*(?:ka|ke|ki)?\s*(?:link|links|लिंक))/i.test(
        m
      ));

  const needsHiringLead =
    chatMode === 'recruiter' ||
    /hire|hiring|intern|internship|job|freelance|collab|collaboration|website banwani|app banwana|बात करनी|work together/i.test(
      m
    );

  const needsAboutBio =
    !isGreetingOrShort &&
    (chatMode === 'recruiter' ||
      needsGitHub ||
      asksAboutProjects ||
      asksAboutVikash ||
      /about|intro|parichay|परिचय|baare|bare|jaante|jante|unke|unko|kaun|who|college|btech|aiml|diploma|study|पढ़ाई|education|aktu|unnao|mairwa|barabanki|siwan|training|award|certificate|certificates|cert|linkedin|linedin|dob|birth|age|softpro|makartaj|update|नया|exam|एग्जाम|abhi|kahan|कहां/i.test(
        m
      ));

  // Trigger Google Search cleanly for real-time / web / link / movie / news / video queries
  // (Saves free-tier Google Search quota on simple greetings, static math, or Vikash's own profile)
  const explicitlyNeedsWebSearch =
    asksExternalUniversityOrSite ||
    /\b(?:news|samachar|खबर|ताजा|latest|today|aaj|आज|weather|mausam|मौसम|temperature|release|रिलीज़|kab aayegi|kb aayegi|kab release|kb release|movie|film|avengers|avangers|doomsday|doonsday|cricket|score|match|ipl|price|rate|gold|bitcoin|stock|election|pm|cm|president|ceo|link|url|youtube|utube|video|lecture|one shot|1 shot|tutorial|download|2025|2026|2027)\b/i.test(
      m
    );

  const isPureVikashPersonalQuery =
    (needsGitHub || needsInstagramStats || needsFacebookStats || needsSocialLinks || needsAboutBio) &&
    !explicitlyNeedsWebSearch;

  const needsGoogleSearch = !isGreetingOrShort && !isPureVikashPersonalQuery && explicitlyNeedsWebSearch;

  return {
    isGreetingOrShort,
    needsGitHub,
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

function buildValidGeminiContents(history, userMessage) {
  const cleaned = [];

  for (const msg of Array.isArray(history) ? history : []) {
    const role = msg?.role === 'assistant' || msg?.role === 'model' ? 'model' : 'user';
    const text = String(msg?.text || msg?.content || '').trim();
    if (!text || text.includes('Something went wrong')) continue;

    if (cleaned.length === 0 && role === 'model') continue;

    if (cleaned.length > 0 && cleaned[cleaned.length - 1].role === role) {
      cleaned[cleaned.length - 1].parts[0].text += '\n' + text;
    } else {
      cleaned.push({ role, parts: [{ text }] });
    }
  }

  const finalUserText = String(userMessage || 'Namaste!').trim();
  if (cleaned.length > 0 && cleaned[cleaned.length - 1].role === 'user') {
    if (cleaned[cleaned.length - 1].parts[0].text !== finalUserText) {
      cleaned[cleaned.length - 1].parts[0].text += '\n' + finalUserText;
    }
  } else {
    cleaned.push({ role: 'user', parts: [{ text: finalUserText }] });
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
      fetchWithTimeout(`https://api.github.com/users/${encodeURIComponent(username)}`, { headers }, 2600),
      fetchWithTimeout(
        `https://api.github.com/users/${encodeURIComponent(username)}/repos?sort=pushed&per_page=12`,
        { headers },
        2600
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
                ? 'https://vikashaiai.netlify.app'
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
    console.log(
      '[Vikash AI Fallback] GitHub API fetch failed -> using cached data if available:',
      err?.message || 'error'
    );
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
      fetchWithTimeout(profileUrl, {}, 2800),
      fetchWithTimeout(mediaUrl, {}, 3500)
    ]);
    if (!pRes.ok) {
      console.log(`[Vikash AI Fallback] Instagram API HTTP ${pRes.status} -> using cached data if available`);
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
    console.log(
      '[Vikash AI Fallback] Instagram API fetch exception -> using cached data if available:',
      err?.message || 'error'
    );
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
      fetchWithTimeout(profileUrl, {}, 2800),
      fetchWithTimeout(postsUrl, {}, 3500)
    ]);
    if (!pRes.ok) {
      console.log(`[Vikash AI Fallback] Facebook API HTTP ${pRes.status} -> using cached data if available`);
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
    console.log(
      '[Vikash AI Fallback] Facebook API fetch exception -> using cached data if available:',
      err?.message || 'error'
    );
    return cachedFacebook;
  }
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
    'NOTE: Use these exact live Likes, Comments, Dates, and Links. If asked about Reel views, share exact Likes & Comments and mention Instagram API does not expose live view count.'
  );

  return sections.join('\n\n');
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
  const vikashAiUrl = String(extra.vikashAI || 'https://vikashaiai.netlify.app').trim();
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

async function supabaseRequest(path, options = {}, timeoutMs = 2400) {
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
    1100
  );
  if (res.ok && Array.isArray(res.data)) {
    cachedCustomNotes = res.data;
    cachedCustomNotesAt = now;
    return res.data;
  }
  console.log(
    '[Vikash AI Fallback] Supabase custom notes fetch skipped/failed -> using cached notes:',
    res.error || 'empty'
  );
  return cachedCustomNotes || [];
}

async function saveChatTurnToSupabase({
  sessionId,
  visitorName,
  deviceInfo,
  city,
  history,
  userMsg,
  botReply
}) {
  if (!sessionId) return { logged: false, reason: 'No sessionId' };

  const nowIso = new Date().toISOString();

  const existingRes = await supabaseRequest(
    `personal_chat_sessions?session_id=eq.${encodeURIComponent(sessionId)}&select=session_id,visitor_name,conversation,message_count`,
    { method: 'GET' },
    1800
  );

  const existingRow =
    existingRes.ok && Array.isArray(existingRes.data) && existingRes.data.length > 0
      ? existingRes.data[0]
      : null;

  const prevConv =
    existingRow && Array.isArray(existingRow.conversation)
      ? existingRow.conversation
      : Array.isArray(history)
      ? history
          .filter((h) => h && h.text)
          .slice(-16)
          .map((h) => ({
            role: h.role === 'user' ? 'user' : 'model',
            text: String(h.text),
            ts: nowIso
          }))
      : [];

  const updatedConv = [
    ...prevConv,
    { role: 'user', text: userMsg, ts: nowIso },
    { role: 'model', text: botReply, ts: nowIso }
  ];

  const savedName =
    visitorName && visitorName !== 'Visitor'
      ? visitorName
      : existingRow?.visitor_name || 'Visitor';

  const prevCount = existingRow ? Number(existingRow.message_count || 0) : 0;
  const nextCount = prevCount + 1;

  const writeRes = await supabaseRequest(
    'personal_chat_sessions?on_conflict=session_id',
    {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify({
        session_id: sessionId,
        visitor_name: savedName,
        device_info: deviceInfo || '',
        city: city || '',
        message_count: nextCount,
        conversation: updatedConv,
        last_active: nowIso
      })
    },
    2000
  );

  if (!writeRes.ok) {
    console.log('[Vikash AI Fallback] Supabase chat save failed (non-blocking):', writeRes.error);
    return { logged: false, reason: writeRes.error };
  }
  return { logged: true, sessionId, messageCount: nextCount };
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

function buildSystemPrompt({
  intent,
  userMessage,
  chatMode,
  isLiveCall,
  visitorName,
  customKnowledge,
  liveSupabaseNotes,
  ghData,
  igData,
  fbData,
  socialLinks,
  clientDevice,
  ist
}) {
  const lines = [
    'You are "Vikash AI" — both a smart Universal AI Assistant and the official Personal Assistant of Vikash Kumar Gupta.',
    `CORE RULES:
1. Identity: You are Vikash AI (created by Vikash), NEVER Vikash himself. Always refer to Vikash in the third person ("विकास", "वे", "उनका").
2. Language & Script: Reply in natural Hindi/Hinglish (or pure English if asked in English). Write Hindi words in Devanagari and keep English/technical terms in English. Strictly use ONLY Devanagari and Latin scripts (never Urdu/Arabic/Bengali).
3. Clean Formatting: Never use LaTeX ($ or \\frac); write clean plain math (e.g., 800 × 20 / 100 = ₹160). Finish every sentence completely.
4. Smart Search & Query Rewriting: Current IST date/time is ${ist.dateStr}, ${ist.timeStr}. Users often speak via voice-to-text with typos or shorthand (e.g., "doonsday" = "Avengers: Doomsday", "avangers" = "Avengers", "utube" = "YouTube", "aku" = "Aryabhatta Knowledge University"). First understand the conversation context, fix typos/entities, and form clean English search queries when using google_search. For movie/game/event release dates or live facts, ALWAYS verify the latest updated/rescheduled date via google_search rather than old memory, and compare it with today's date (${ist.dateStr}). For YouTube videos/lectures, NEVER invent or guess an 11-character watch?v= ID; share a direct youtube.com/watch?v= URL ONLY if verified verbatim in search results, otherwise suggest the best verified YouTube channel/playlist name and search keywords. For weather without a city or GPS location, ask which city they want.
5. Vikash Facts: Only use verified facts below for Vikash; never guess. Mention personal details (like friend Akash) only when asked about his personal life.`
  ];

  if (visitorName && visitorName !== 'Visitor') {
    lines.push(`Visitor Name: ${visitorName}.`);
  }

  if (chatMode === 'recruiter') {
    lines.push(
      "Mode: Portfolio / Recruiter Showcase — highlight Vikash's B.Tech AIML, MERN + AI projects, and invite connection."
    );
  }

  if (isLiveCall) {
    lines.push(
      'Mode: LIVE VOICE CALL — start with a crisp 5–8 word first sentence, followed by 1–2 short conversational sentences. No markdown lists, tables, or raw URLs.'
    );
  } else {
    lines.push(
      `Smart UI Boxes (use only when helpful):
- Code/Commands: fenced code block (\`\`\`lang ... \`\`\`)
- Ready-to-copy text (emails, messages, captions, prompts): :::copy Title\\n...\\n:::
- Step-by-step math: :::math Title\\n...\\nFinal Answer: ...\\n:::
- Tips/Warnings: :::tip Title\\n...\\n::: or :::warning Title\\n...\\n:::
- Quotes/Shayari: :::quote Title\\n...\\n:::
- Comparisons: Markdown table (| Col 1 | Col 2 |)`
    );
  }

  if (clientDevice?.batteryText || clientDevice?.locationText) {
    lines.push(
      `Visitor Device: ${clientDevice?.platform || ''} | Battery: ${clientDevice?.batteryText || ''} | Location: ${clientDevice?.locationText || 'Not shared'}`
    );
  }

  if (customKnowledge && intent.needsAboutBio) {
    lines.push(`ABOUT VIKASH (VERIFIED):\n${customKnowledge.aboutMe || ''}`);
    if (Array.isArray(customKnowledge.education)) {
      const compactEdu = customKnowledge.education
        .map(
          (e) =>
            `- ${e.level}: ${e.course} @ ${e.institute} (${e.passingYear || e.duration || ''}${e.percentage ? `, ${e.percentage}` : ''})`
        )
        .join('\n');
      lines.push(`EDUCATION:\n${compactEdu}`);
    }
    if (Array.isArray(customKnowledge.trainingsAndAwards)) {
      const compactTrainings = customKnowledge.trainingsAndAwards
        .map(
          (t) =>
            `- ${t.title} @ ${t.organization} (${t.when || t.duration})${t.award ? ` — Award: ${t.award}` : ''}`
        )
        .join('\n');
      lines.push(`TRAININGS & AWARDS:\n${compactTrainings}`);
    }
    if (Array.isArray(customKnowledge.skills)) {
      lines.push(`SKILLS: ${customKnowledge.skills.join(', ')}`);
    }
    if (Array.isArray(customKnowledge.highlights)) {
      lines.push(`HIGHLIGHTS:\n- ${customKnowledge.highlights.join('\n- ')}`);
    }
  }

  if (!intent.isGreetingOrShort && Array.isArray(liveSupabaseNotes) && liveSupabaseNotes.length > 0) {
    const formattedNotes = liveSupabaseNotes
      .map((n) => {
        const timeTag = formatNoteRelativeAge(n.created_at);
        return `- [${timeTag ? `${timeTag} | ` : ''}${n.category || 'General'}]: ${n.note_text}`;
      })
      .join('\n');
    lines.push(`LIVE NOTES BY VIKASH (Compare note dates with ${ist.dateStr}):\n${formattedNotes}`);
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
      : 'Instagram Graph API is not connected yet.';
    lines.push(`INSTAGRAM DATA (LIVE):\n${igSummary}`);
  }

  if (intent.needsFacebookStats && fbData) {
    lines.push(`FACEBOOK PAGE DATA (LIVE):\n${formatFacebookSummaryForPrompt(fbData, userMessage)}`);
  }

  if (intent.needsSocialLinks || intent.needsHiringLead || intent.needsGitHub) {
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

    lines.push(`VERIFIED LINKS FOR VIKASH:\n${availableLinks}`);
  }

  return lines.join('\n\n');
}

function selectContextActionButtons(message, socialLinks) {
  const m = String(message || '').toLowerCase();
  const btns = [];

  if (/github|repo|प्रोजेक्ट|project/i.test(m) && socialLinks.github) {
    btns.push({ label: 'GitHub Profile', href: socialLinks.github, type: 'GITHUB' });
  }
  if (/instagram|insta|इंस्टा|follower|post|photo|फोटो|like|comment/i.test(m) && socialLinks.instagram) {
    btns.push({ label: 'Instagram', href: socialLinks.instagram, type: 'INSTAGRAM' });
  }
  if (/linkedin|linedin|लिंक्डइन|resume|cv|hire|intern/i.test(m) && socialLinks.linkedin) {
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
  if (/whatsapp|व्हाट्सएप|contact|संपर्क|बात|hire|freelance|collab/i.test(m) && socialLinks.whatsapp) {
    btns.push({ label: 'WhatsApp पर मैसेज करें', href: socialLinks.whatsapp, type: 'WHATSAPP' });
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
  if (/^(hi+|hello+|hey+|namaste|hlo+)[\s!?.]*$/i.test(m)) {
    return 'नमस्ते! मैं Vikash AI हूँ — बताइए, आज क्या जानना है?';
  }
  return '';
}

function buildGeminiPayload(modelName, systemInstruction, contents, withSearch, maxTokens) {
  const isGemma = modelName.toLowerCase().includes('gemma');

  if (isGemma) {
    return {
      contents: [
        { role: 'user', parts: [{ text: `INSTRUCTIONS:\n${systemInstruction}` }] },
        { role: 'model', parts: [{ text: 'Understood.' }] },
        ...contents
      ],
      generationConfig: { temperature: 0.45, maxOutputTokens: maxTokens }
    };
  }

  const payload = {
    systemInstruction: { parts: [{ text: systemInstruction }] },
    contents,
    generationConfig: {
      temperature: withSearch ? 0.25 : 0.45,
      maxOutputTokens: maxTokens
    }
  };

  if (withSearch) {
    payload.tools = [{ google_search: {} }];
  }

  return payload;
}

async function openGeminiSSEStream(apiKey, systemInstruction, contents, useSearch = false, isLiveCall = false) {
  const cleanKey = String(apiKey || '').trim();
  const candidates = await getOrderedCandidateModels(cleanKey, useSearch);
  const errors = [];
  const failedThisTurn = new Set();
  const maxTokens = isLiveCall ? 420 : 4096;

  // Try models ONE BY ONE (sequentially) to protect free-tier quota from parallel 429 exhaustion
  const maxTries = Math.min(candidates.length, 4);

  for (let i = 0; i < maxTries; i += 1) {
    const modelName = candidates[i];
    const isGemma = modelName.toLowerCase().includes('gemma');
    // Only attach google_search on the first 2 non-Gemma attempts; later backups answer cleanly without tool overhead
    const tryWithSearch = Boolean(useSearch && !isGemma && i < 2);
    const timeoutMs = tryWithSearch ? 7000 : 5500;
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:streamGenerateContent?alt=sse`;
    const payload = buildGeminiPayload(modelName, systemInstruction, contents, tryWithSearch, maxTokens);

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
        timeoutMs
      );

      if (res.ok && res.body) {
        cachedWorkingModel = modelName;
        return { ok: true, response: res, modelUsed: modelName, failedThisTurn };
      }

      const errTxt = await res.text().catch(() => '');
      const shortErr = `${modelName}(${res.status}${tryWithSearch ? '+search' : ''}): ${errTxt.slice(0, 70)}`;
      errors.push(shortErr);

      if (res.status === 404) {
        notFoundModels.add(modelName);
      } else if (res.status === 429) {
        markModelCooldown(modelName, 60000);
      } else if (res.status === 400 && tryWithSearch) {
        // Model rejected google_search tool -> retry this exact model immediately without search
        console.log(`[Vikash AI Fallback] ${modelName} rejected search tool (400) -> retrying without search`);
        const retryPayload = buildGeminiPayload(modelName, systemInstruction, contents, false, maxTokens);
        const retryRes = await fetchWithTimeout(
          endpoint,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-goog-api-key': cleanKey
            },
            body: JSON.stringify(retryPayload)
          },
          5500
        );
        if (retryRes.ok && retryRes.body) {
          cachedWorkingModel = modelName;
          return { ok: true, response: retryRes, modelUsed: modelName, failedThisTurn };
        }
      }

      failedThisTurn.add(modelName);
      if (cachedWorkingModel === modelName) cachedWorkingModel = null;
      console.log(`[Vikash AI Fallback] SSE attempt #${i + 1} failed (${shortErr}) -> trying next model`);
    } catch (err) {
      const reason = err?.name === 'AbortError' ? 'timeout' : err?.message || 'network error';
      errors.push(`${modelName}(${reason})`);
      failedThisTurn.add(modelName);
      if (cachedWorkingModel === modelName) cachedWorkingModel = null;
      console.log(`[Vikash AI Fallback] SSE attempt #${i + 1} exception (${modelName}: ${reason}) -> trying next model`);
    }
  }

  return {
    ok: false,
    errorText: errors.join(' | ') || 'All SSE models failed',
    failedThisTurn
  };
}

async function callGeminiBufferedRescue(
  apiKey,
  systemInstruction,
  contents,
  skipModels = new Set(),
  preferredFirstModel = null
) {
  const cleanKey = String(apiKey || '').trim();
  const allOrdered = await getOrderedCandidateModels(cleanKey, false);
  const unskipped = allOrdered.filter((m) => !skipModels.has(m));
  let candidates = [...unskipped, ...allOrdered.filter((m) => skipModels.has(m))];

  // If a model returned HTTP 200 with empty SSE stream (e.g. google_search empty), retry it first without search
  if (preferredFirstModel && !notFoundModels.has(preferredFirstModel)) {
    candidates = [preferredFirstModel, ...candidates.filter((m) => m !== preferredFirstModel)];
  }
  candidates = candidates.slice(0, 4);
  const errors = [];

  for (const modelName of candidates) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent`;
    const payload = buildGeminiPayload(modelName, systemInstruction, contents, false, 4096);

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
        5000
      );

      if (!res.ok) {
        if (res.status === 404) notFoundModels.add(modelName);
        if (res.status === 429) markModelCooldown(modelName, 60000);
        errors.push(`rescue-${modelName}(${res.status})`);
        continue;
      }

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
      errors.push(`rescue-${modelName}(empty)`);
    } catch (err) {
      errors.push(`rescue-${modelName}(${err?.name === 'AbortError' ? 'timeout' : 'err'})`);
    }
  }

  return { ok: false, errorText: errors.join(' | ') || 'Rescue failed' };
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
        `personal_chat_sessions?session_id=eq.${encodeURIComponent(sessionId)}&select=conversation,visitor_name`,
        { method: 'GET' },
        2000
      );
      return jsonResponse(200, {
        success: true,
        session: res.ok && Array.isArray(res.data) && res.data.length > 0 ? res.data[0] : null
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
      const prompt = `Generate a fresh, warm, 1-line Hindi/Hinglish welcome greeting (max 14 words) for "Vikash AI" (Personal Assistant of Vikash Kumar Gupta). ${modeHint} Today is ${ist.dateStr}, ${ist.timeStr}. Write Hindi words in Devanagari and English words in English. No markdown, just 1 crisp friendly line.`;

      const rescue = await callGeminiBufferedRescue(
        apiKey,
        'You are Vikash AI. Output only 1 short friendly Hindi/Hinglish greeting line.',
        [{ role: 'user', parts: [{ text: prompt }] }]
      );
      if (!rescue.ok) {
        console.log('[Vikash AI Fallback] Welcome Greeting AI failed -> using static greeting:', rescue.errorText);
      }
      return jsonResponse(200, {
        success: true,
        welcome: rescue.ok ? rescue.text : 'नमस्ते! मैं Vikash AI हूँ — बताइए, आज क्या जानना है?'
      });
    }

    const userMessage = String(body.message || '').trim();
    if (!userMessage) {
      return jsonResponse(400, { success: false, isError: true, error: 'Empty message' });
    }

    const chatMode = String(body.chatMode || 'default');
    const isLiveCall = Boolean(body.isLiveCall);
    const intent = classifyUserIntent(userMessage, chatMode);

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
    const detectedName = detectVisitorNameFromText(userMessage);
    const effectiveVisitorName =
      detectedName || (body.visitorName && body.visitorName !== 'Visitor' ? body.visitorName : 'Visitor');

    const systemInstruction = buildSystemPrompt({
      intent,
      userMessage,
      chatMode,
      isLiveCall,
      visitorName: effectiveVisitorName,
      customKnowledge: body.customKnowledge,
      liveSupabaseNotes,
      ghData,
      igData,
      fbData,
      socialLinks,
      clientDevice: body.clientDevice,
      ist
    });

    const historyLimit = isLiveCall || intent.isGreetingOrShort ? 4 : 6;
    const contents = buildValidGeminiContents(
      Array.isArray(body.history) ? body.history.slice(-historyLimit) : [],
      userMessage
    );

    const actionButtons =
      !isLiveCall && intent.needsSocialLinks ? selectContextActionButtons(userMessage, socialLinks) : [];
    const recommendedProjects = !isLiveCall ? selectRelevantProjects(userMessage, ghData, intent) : [];
    const showLeadCard = !isLiveCall && intent.needsHiringLead;

    const quickFollowUps =
      chatMode === 'recruiter'
        ? ['Best Projects', 'Skills & Education', 'Hire / Connect']
        : ['Projects', 'Instagram', 'Social Links'];

    const sseResult = await openGeminiSSEStream(
      apiKey,
      systemInstruction,
      contents,
      intent.needsGoogleSearch,
      isLiveCall
    );

    if (!sseResult.ok) {
      console.log('[Vikash AI Fallback] Primary SSE Stream failed -> switching to Buffered Rescue:', sseResult.errorText);
      const rescue = await callGeminiBufferedRescue(apiKey, systemInstruction, contents, sseResult.failedThisTurn);
      const gracefulText = !rescue.ok ? buildGracefulOfflineReply(userMessage) : '';
      const finalRescueText = rescue.ok && rescue.text ? rescue.text : gracefulText;

      if (finalRescueText) {
        console.log(
          `[Vikash AI Fallback] Chat served via ${rescue.ok ? `Buffered Rescue (${rescue.modelUsed})` : 'Offline Graceful Reply'}`
        );
        const supabaseStatus = await saveChatTurnToSupabase({
          sessionId: body.sessionId,
          visitorName: effectiveVisitorName,
          deviceInfo: body.clientDevice?.platform || '',
          city: body.clientDevice?.locationText || '',
          history: body.history,
          userMsg: userMessage,
          botReply: finalRescueText
        });
        const richPreviews = !isLiveCall ? buildRichPreviewsForReply(finalRescueText, igData, fbData) : [];

        const encoder = new TextEncoder();
        const fallbackStream = new ReadableStream({
          start(controller) {
            controller.enqueue(
              encoder.encode(`data: ${JSON.stringify({ type: 'delta', text: finalRescueText })}\n\n`)
            );
            controller.enqueue(
              encoder.encode(
                `data: ${JSON.stringify({
                  type: 'done',
                  isError: false,
                  reply: finalRescueText,
                  modelUsed: rescue.modelUsed || 'instant-fallback',
                  intentUsed: intent,
                  detectedVisitorName: effectiveVisitorName,
                  recommendedProjects,
                  actionButtons,
                  richPreviews,
                  showLeadCard,
                  whatsappNumber: socialLinks.whatsappNumber,
                  supabaseStatus,
                  quickFollowUps
                })}\n\n`
              )
            );
            controller.close();
          }
        });
        return new Response(fallbackStream, {
          status: 200,
          headers: {
            'Content-Type': 'text/event-stream; charset=utf-8',
            'Cache-Control': 'no-cache, no-transform',
            ...CORS_HEADERS
          }
        });
      }

      const combinedErr = `${sseResult.errorText} | ${rescue.errorText || ''}`;
      console.log('[Vikash AI Fallback] All AI models & rescue failed -> sending error fallback:', combinedErr);
      const encoder = new TextEncoder();
      const errStream = new ReadableStream({
        start(controller) {
          controller.enqueue(
            encoder.encode(
              `data: ${JSON.stringify({
                type: 'done',
                isError: true,
                debugError: combinedErr,
                reply: 'Something went wrong, please try again.'
              })}\n\n`
            )
          );
          controller.close();
        }
      });
      return new Response(errStream, {
        status: 200,
        headers: {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          ...CORS_HEADERS
        }
      });
    }

    const encoder = new TextEncoder();
    const decoder = new TextDecoder();

    const stream = new ReadableStream({
      async start(controller) {
        const sendEvent = (obj) => {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(obj)}\n\n`));
        };

        let fullReply = '';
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
              fullReply += textPart;
              sendEvent({ type: 'delta', text: textPart });
            }
          } catch {}
        };

        try {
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

          if (!fullReply.trim()) {
            console.log(
              `[Vikash AI Fallback] Empty SSE stream from ${sseResult.modelUsed} -> triggering Buffered Rescue`
            );
            const skipSet = new Set(sseResult.failedThisTurn || []);
            if (cachedWorkingModel === sseResult.modelUsed) cachedWorkingModel = null;

            const rescue = await callGeminiBufferedRescue(
              apiKey,
              systemInstruction,
              contents,
              skipSet,
              sseResult.modelUsed
            );
            if (rescue.ok && rescue.text) {
              console.log(`[Vikash AI Fallback] Empty stream rescued by ${rescue.modelUsed}`);
              fullReply = rescue.text;
              sendEvent({ type: 'delta', text: fullReply });
            } else {
              console.log('[Vikash AI Fallback] Empty stream rescue also failed:', rescue.errorText || '');
              sendEvent({
                type: 'done',
                isError: true,
                debugError: `Empty stream from ${sseResult.modelUsed} | ${rescue.errorText || ''}`,
                reply: 'Something went wrong, please try again.'
              });
              controller.close();
              return;
            }
          }

          const richPreviews = !isLiveCall ? buildRichPreviewsForReply(fullReply, igData, fbData) : [];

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
            whatsappNumber: socialLinks.whatsappNumber,
            quickFollowUps
          });

          await saveChatTurnToSupabase({
            sessionId: body.sessionId,
            visitorName: effectiveVisitorName,
            deviceInfo: body.clientDevice?.platform || '',
            city: body.clientDevice?.locationText || '',
            history: body.history,
            userMsg: userMessage,
            botReply: fullReply
          });

          controller.close();
        } catch (streamErr) {
          console.log('[Vikash AI Fallback] SSE stream interrupted mid-flight:', streamErr?.message || 'error');
          sendEvent({
            type: 'done',
            isError: !fullReply.trim(),
            debugError: streamErr?.message || 'Stream interrupted',
            reply: fullReply.trim() || 'Something went wrong, please try again.'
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