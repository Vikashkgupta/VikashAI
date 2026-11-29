// File: netlify/functions/linkPreview.js
// Vikash AI — Lightweight & Safe Link Preview Fetcher (YouTube, Websites, Open Graph & Favicons)

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400'
};

const previewCache = new Map();
const CACHE_TTL_MS = 30 * 60 * 1000;
const MAX_CACHE_ENTRIES = 100;

function jsonResponse(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'public, max-age=1800',
      ...CORS_HEADERS
    }
  });
}

function isBlockedHost(hostname) {
  const h = String(hostname || '').toLowerCase().trim();
  if (!h || h === 'localhost' || h === '::1' || h.endsWith('.local') || h.endsWith('.internal')) {
    return true;
  }
  if (/^(127\.|10\.|192\.168\.|169\.254\.|0\.)/.test(h)) return true;
  if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(h)) return true;
  return false;
}

function decodeHtmlEntities(str) {
  return String(str || '')
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      try {
        return String.fromCodePoint(parseInt(hex, 16));
      } catch {
        return '';
      }
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      try {
        return String.fromCodePoint(parseInt(dec, 10));
      } catch {
        return '';
      }
    })
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function resolveAbsoluteUrl(maybeRelative, baseUrl) {
  const raw = String(maybeRelative || '').trim();
  if (!raw || raw.startsWith('data:')) return '';
  try {
    return new URL(raw, baseUrl).href;
  } catch {
    return '';
  }
}

function extractYouTubeId(parsedUrl) {
  const host = parsedUrl.hostname.replace(/^www\./, '').toLowerCase();
  if (host === 'youtu.be') {
    const id = parsedUrl.pathname.split('/').filter(Boolean)[0] || '';
    return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : '';
  }
  if (host === 'youtube.com' || host === 'm.youtube.com') {
    const v = parsedUrl.searchParams.get('v') || '';
    if (/^[a-zA-Z0-9_-]{11}$/.test(v)) return v;
    const parts = parsedUrl.pathname.split('/').filter(Boolean);
    if ((parts[0] === 'shorts' || parts[0] === 'embed' || parts[0] === 'live') && parts[1]) {
      return /^[a-zA-Z0-9_-]{11}$/.test(parts[1]) ? parts[1] : '';
    }
  }
  return '';
}

function extractMetaContent(html, attrName, attrValue) {
  const escaped = attrValue.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const rx1 = new RegExp(
    `<meta[^>]*${attrName}\\s*=\\s*["']${escaped}["'][^>]*content\\s*=\\s*["']([^"']+)["'][^>]*>`,
    'i'
  );
  const m1 = html.match(rx1);
  if (m1 && m1[1]) return decodeHtmlEntities(m1[1]);

  const rx2 = new RegExp(
    `<meta[^>]*content\\s*=\\s*["']([^"']+)["'][^>]*${attrName}\\s*=\\s*["']${escaped}["'][^>]*>`,
    'i'
  );
  const m2 = html.match(rx2);
  return m2 && m2[1] ? decodeHtmlEntities(m2[1]) : '';
}

function extractIconHref(html, baseUrl) {
  const rx = /<link[^>]*rel\s*=\s*["'][^"']*icon[^"']*["'][^>]*href\s*=\s*["']([^"']+)["'][^>]*>/i;
  const m = html.match(rx);
  if (m && m[1]) return resolveAbsoluteUrl(m[1], baseUrl);

  const rxRev = /<link[^>]*href\s*=\s*["']([^"']+)["'][^>]*rel\s*=\s*["'][^"']*icon[^"']*["'][^>]*>/i;
  const mRev = html.match(rxRev);
  return mRev && mRev[1] ? resolveAbsoluteUrl(mRev[1], baseUrl) : '';
}

function saveToCache(key, value) {
  if (previewCache.size >= MAX_CACHE_ENTRIES) {
    const firstKey = previewCache.keys().next().value;
    if (firstKey) previewCache.delete(firstKey);
  }
  previewCache.set(key, { data: value, ts: Date.now() });
}

export default async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('', { status: 200, headers: CORS_HEADERS });
  }
  if (req.method !== 'GET') {
    return jsonResponse(405, { ok: false, error: 'Method not allowed' });
  }

  const reqUrl = new URL(req.url);
  const rawTarget = String(reqUrl.searchParams.get('url') || '').trim();
  if (!rawTarget) {
    return jsonResponse(400, { ok: false, error: 'Missing url parameter' });
  }

  let target;
  try {
    target = new URL(rawTarget);
  } catch {
    return jsonResponse(400, { ok: false, error: 'Invalid URL' });
  }

  if (target.protocol !== 'http:' && target.protocol !== 'https:') {
    return jsonResponse(400, { ok: false, error: 'Only http/https URLs are supported' });
  }
  if (isBlockedHost(target.hostname)) {
    return jsonResponse(403, { ok: false, error: 'Blocked host' });
  }

  const normalizedUrl = target.href;
  const cached = previewCache.get(normalizedUrl);
  if (cached && Date.now() - cached.ts < CACHE_TTL_MS) {
    return jsonResponse(200, cached.data);
  }

  const domain = target.hostname.replace(/^www\./, '');
  const googleFavicon = `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=64`;

  // 1. Fast Path: YouTube Video / Shorts (Guaranteed Thumbnail + Title via oEmbed)
  const ytId = extractYouTubeId(target);
  if (ytId) {
    let title = 'YouTube Video';
    let author = 'YouTube';
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 2800);
      const oembedRes = await fetch(
        `https://www.youtube.com/oembed?url=${encodeURIComponent(normalizedUrl)}&format=json`,
        { signal: controller.signal }
      );
      clearTimeout(timer);
      if (oembedRes.ok) {
        const info = await oembedRes.json();
        if (info?.title) title = String(info.title).slice(0, 110);
        if (info?.author_name) author = String(info.author_name).slice(0, 60);
      } else {
        console.log(`[Vikash AI Fallback] YouTube oEmbed HTTP ${oembedRes.status} for ${ytId} -> using generic YouTube title`);
      }
    } catch (ytErr) {
      console.log(`[Vikash AI Fallback] YouTube oEmbed failed for ${ytId} -> using generic YouTube title:`, ytErr?.name || 'error');
    }

    const payload = {
      ok: true,
      url: normalizedUrl,
      domain: 'youtube.com',
      title,
      subtitle: `${author} • YouTube`,
      image: `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`,
      favicon: googleFavicon,
      kind: 'youtube'
    };
    saveToCache(normalizedUrl, payload);
    return jsonResponse(200, payload);
  }

  // 2. General Website / Profile Open Graph & Favicon Fetch
  const fallbackPayload = {
    ok: true,
    url: normalizedUrl,
    domain,
    title: domain,
    subtitle: target.pathname && target.pathname !== '/' ? target.pathname.slice(0, 70) : normalizedUrl,
    image: '',
    favicon: googleFavicon,
    kind: 'website'
  };

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2200);
    const res = await fetch(normalizedUrl, {
      method: 'GET',
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (compatible; VikashAIPreviewBot/1.0; +https://vikashaiai.netlify.app)',
        Accept: 'text/html,application/xhtml+xml'
      }
    });
    clearTimeout(timer);

    const contentType = String(res.headers.get('content-type') || '').toLowerCase();
    if (!res.ok || !contentType.includes('text/html')) {
      console.log(`[Vikash AI Fallback] LinkPreview non-HTML/status (${res.status}) for ${domain} -> using domain fallback`);
      saveToCache(normalizedUrl, fallbackPayload);
      return jsonResponse(200, fallbackPayload);
    }

    let html = '';
    if (res.body) {
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      while (html.length < 65000) {
        const { value, done } = await reader.read();
        if (done) break;
        html += decoder.decode(value, { stream: true });
        if (/<\/head>/i.test(html)) break;
      }
      reader.cancel().catch(() => {});
    } else {
      html = (await res.text()).slice(0, 65000);
    }

    const ogTitle =
      extractMetaContent(html, 'property', 'og:title') ||
      extractMetaContent(html, 'name', 'twitter:title');
    const titleTagMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const pageTitle = ogTitle || (titleTagMatch ? decodeHtmlEntities(titleTagMatch[1]) : '') || domain;

    const ogDesc =
      extractMetaContent(html, 'property', 'og:description') ||
      extractMetaContent(html, 'name', 'description') ||
      extractMetaContent(html, 'name', 'twitter:description');

    const rawOgImg =
      extractMetaContent(html, 'property', 'og:image') ||
      extractMetaContent(html, 'name', 'twitter:image');
    const resolvedImg = resolveAbsoluteUrl(rawOgImg, normalizedUrl);
    const resolvedIcon = extractIconHref(html, normalizedUrl) || googleFavicon;

    const payload = {
      ok: true,
      url: normalizedUrl,
      domain,
      title: pageTitle.slice(0, 100),
      subtitle: (ogDesc || fallbackPayload.subtitle).slice(0, 120),
      image: resolvedImg,
      favicon: resolvedIcon,
      kind: 'website'
    };
    saveToCache(normalizedUrl, payload);
    return jsonResponse(200, payload);
  } catch (err) {
    console.log(`[Vikash AI Fallback] LinkPreview fetch failed/timeout for ${domain} -> using domain fallback:`, err?.name || 'error');
    saveToCache(normalizedUrl, fallbackPayload);
    return jsonResponse(200, fallbackPayload);
  }
};