import React, { useState, useEffect, useRef } from 'react';
import { VIKASH_CUSTOM_KNOWLEDGE } from './data/customKnowledge';

const CHAT_API = '/.netlify/functions/personalChat';
const TTS_API = '/.netlify/functions/tts';
const ADMIN_API = '/.netlify/functions/adminDashboard';
const LINK_PREVIEW_API = '/.netlify/functions/linkPreview';
const VIKASH_AVATAR_URL = 'https://github.com/Vikashkgupta.png';
const FALLBACK_WELCOME = 'नमस्ते! मैं Vikash AI हूँ — बताइए, आज क्या जानना है?';

const linkPreviewMemoryCache = new Map();

function extractPreviewableUrls(text, recommendedProjects = [], richPreviews = []) {
  const raw = String(text || '');
  const found = [];
  const seen = new Set();

  // Skip URLs already shown inside GitHub / Live Demo Project Cards
  const projectUrlSet = new Set();
  for (const p of Array.isArray(recommendedProjects) ? recommendedProjects : []) {
    if (p?.githubUrl) projectUrlSet.add(String(p.githubUrl).trim().replace(/\/+$/, '').toLowerCase());
    if (p?.liveUrl) projectUrlSet.add(String(p.liveUrl).trim().replace(/\/+$/, '').toLowerCase());
  }

  const pushIfValid = (rawUrl) => {
    const cleaned = String(rawUrl || '').trim().replace(/[.,!?;:)\]]+$/, '');
    if (!cleaned) return;
    const href = /^www\./i.test(cleaned) ? `https://${cleaned}` : cleaned;
    try {
      const u = new URL(href);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return;
      const host = u.hostname.replace(/^www\./, '').toLowerCase();
      // Skip WhatsApp direct chat links (already have dedicated buttons/cards)
      if (host === 'wa.me' || host === 'api.whatsapp.com') return;
      const norm = u.href.replace(/\/+$/, '').toLowerCase();
      if (seen.has(norm) || projectUrlSet.has(norm)) return;
      seen.add(norm);
      found.push(u.href);
    } catch {}
  };

  // First include any server-verified rich previews (e.g. IG/FB posts with real thumbnails)
  for (const rp of Array.isArray(richPreviews) ? richPreviews : []) {
    if (rp?.url) pushIfValid(rp.url);
  }

  // Extract Markdown links [label](https://...)
  const mdRegex = /\[[^\]]+\]\(((?:https?:\/\/|www\.)[^)\s]+)\)/gi;
  let m;
  while ((m = mdRegex.exec(raw)) !== null) {
    pushIfValid(m[1]);
  }

  // Extract bare URLs
  const bareRegex = /\b((?:https?:\/\/|www\.)[^\s<>"'()]+)/gi;
  while ((m = bareRegex.exec(raw)) !== null) {
    pushIfValid(m[1]);
  }

  // Strictly cap at 2 previews per message so the chat never feels cluttered
  return found.slice(0, 2);
}

function LinkPreviewCard({ preview, onLinkClick }) {
  const [imgFailed, setImgFailed] = useState(false);
  const [iconFailed, setIconFailed] = useState(false);

  const hasThumb = Boolean(preview?.image) && !imgFailed;
  const isVideo = preview?.kind === 'youtube';

  return (
    <a
      href={preview.url}
      target="_blank"
      rel="noopener noreferrer"
      onClick={() => onLinkClick?.(preview.title || preview.domain, preview.url)}
      className="group flex items-center gap-3 p-2.5 rounded-2xl bg-neutral-50 hover:bg-neutral-100/90 border border-neutral-200/90 transition-all max-w-sm overflow-hidden"
    >
      {hasThumb ? (
        <div className="relative w-16 h-14 rounded-xl overflow-hidden bg-neutral-200 flex-shrink-0">
          <img
            src={preview.image}
            alt={preview.title || preview.domain}
            loading="lazy"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
          />
          {isVideo && (
            <span className="absolute inset-0 flex items-center justify-center bg-black/25">
              <span className="w-6 h-6 rounded-full bg-red-600 text-white flex items-center justify-center shadow">
                <svg className="w-3 h-3 ml-0.5" fill="currentColor" viewBox="0 0 24 24">
                  <path d="M8 5v14l11-7z" />
                </svg>
              </span>
            </span>
          )}
        </div>
      ) : (
        <div className="w-11 h-11 rounded-xl bg-white border border-neutral-200/90 flex items-center justify-center flex-shrink-0 overflow-hidden shadow-2xs">
          {preview.favicon && !iconFailed ? (
            <img
              src={preview.favicon}
              alt={preview.domain}
              loading="lazy"
              onError={() => setIconFailed(true)}
              className="w-6 h-6 object-contain"
            />
          ) : (
            <svg className="w-5 h-5 text-neutral-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="1.8"
                d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1"
              />
            </svg>
          )}
        </div>
      )}

      <div className="min-w-0 flex-1 space-y-0.5">
        <div className="flex items-center gap-1.5 text-[10.5px] text-neutral-500">
          {hasThumb && preview.favicon && !iconFailed && (
            <img
              src={preview.favicon}
              alt=""
              onError={() => setIconFailed(true)}
              className="w-3.5 h-3.5 rounded-sm object-contain flex-shrink-0"
            />
          )}
          <span className="truncate font-medium">{preview.domain}</span>
          <span className="text-neutral-300">↗</span>
        </div>
        <div className="text-xs font-semibold text-neutral-900 truncate leading-snug">
          {preview.title || preview.domain}
        </div>
        {preview.subtitle && (
          <div className="text-[11px] text-neutral-500 truncate leading-snug">
            {preview.subtitle}
          </div>
        )}
      </div>
    </a>
  );
}

function LinkPreviewList({ text, richPreviews = [], recommendedProjects = [], onLinkClick }) {
  const urls = extractPreviewableUrls(text, recommendedProjects, richPreviews);
  const [items, setItems] = useState([]);

  const urlsKey = urls.join('|');
  const richKey = (Array.isArray(richPreviews) ? richPreviews : []).map((r) => r?.url).join('|');

  useEffect(() => {
    if (urls.length === 0) {
      setItems([]);
      return;
    }

    let cancelled = false;
    const richMap = new Map();
    for (const rp of Array.isArray(richPreviews) ? richPreviews : []) {
      if (rp?.url) {
        richMap.set(String(rp.url).replace(/\/+$/, '').toLowerCase(), rp);
      }
    }

    const loadAll = async () => {
      const results = await Promise.all(
        urls.map(async (url) => {
          const norm = url.replace(/\/+$/, '').toLowerCase();
          if (richMap.has(norm)) return richMap.get(norm);
          if (linkPreviewMemoryCache.has(norm)) return linkPreviewMemoryCache.get(norm);

          let fallbackDomain = '';
          try {
            fallbackDomain = new URL(url).hostname.replace(/^www\./, '');
          } catch {}

          try {
            const res = await fetch(`${LINK_PREVIEW_API}?url=${encodeURIComponent(url)}`);
            if (res.ok) {
              const data = await res.json();
              if (data?.ok) {
                linkPreviewMemoryCache.set(norm, data);
                return data;
              }
            }
          } catch {}

          const fallback = {
            url,
            domain: fallbackDomain || url,
            title: fallbackDomain || url,
            subtitle: url,
            image: '',
            favicon: fallbackDomain
              ? `https://www.google.com/s2/favicons?domain=${encodeURIComponent(fallbackDomain)}&sz=64`
              : '',
            kind: 'website'
          };
          linkPreviewMemoryCache.set(norm, fallback);
          return fallback;
        })
      );

      if (!cancelled) {
        setItems(results.filter(Boolean));
      }
    };

    loadAll();
    return () => {
      cancelled = true;
    };
  }, [urlsKey, richKey]);

  if (items.length === 0) return null;

  return (
    <div className="pt-1 flex flex-wrap gap-2">
      {items.map((item) => (
        <LinkPreviewCard key={item.url} preview={item} onLinkClick={onLinkClick} />
      ))}
    </div>
  );
}

const INITIAL_CHIPS = [
  'Projects',
  'Education & Skills',
  'Instagram',
  'Social Links'
];

const VOICE_OPTIONS = [
  { id: 'vikash', label: 'Vikash', subtitle: 'My Voice (Default)' },
  { id: 'female', label: 'Ananya', subtitle: 'Indian Female' },
  { id: 'modi', label: 'Narendra Modi', subtitle: 'Celebrity Voice' },
  { id: 'amitabh', label: 'Amitabh Bachchan', subtitle: 'Celebrity Voice' },
  { id: 'osho', label: 'Osho', subtitle: 'Philosopher Voice' },
  { id: 'elon', label: 'Elon Musk', subtitle: 'Tech Founder' },
  { id: 'trump', label: 'Donald Trump', subtitle: 'Celebrity Voice' }
];

function getOrCreateSessionId() {
  try {
    const existing = localStorage.getItem('vikash_ai_session_id');
    if (existing) return existing;
    const generated = `VK-${Math.random().toString(36).slice(2, 8).toUpperCase()}-${Date.now()
      .toString(36)
      .slice(-4)
      .toUpperCase()}`;
    localStorage.setItem('vikash_ai_session_id', generated);
    return generated;
  } catch {
    return `VK-${Date.now().toString(36).toUpperCase()}`;
  }
}

function getDetectedChatMode() {
  try {
    const params = new URLSearchParams(window.location.search);
    const mode = String(params.get('mode') || '').toLowerCase();
    if (mode === 'recruiter' || mode === 'portfolio' || params.get('portfolio') === 'true') {
      return 'recruiter';
    }
  } catch {}
  return 'default';
}

function splitTextIntoSpeechChunks(text, maxLen = 165, firstChunkMax = 105) {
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

function cleanTextForSpeech(text) {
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

function extractNextSpokenSentence(buffer) {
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
      // दशमलव (84.3) या B.Tech जैसे शब्दों पर न तोड़ें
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

function ActionChipIcon({ type }) {
  switch (type) {
    case 'GITHUB':
      return (
        <svg className="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 24 24">
          <path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.57.1.78-.25.78-.55 0-.27-.01-1-.02-1.96-3.2.7-3.88-1.54-3.88-1.54-.52-1.33-1.28-1.68-1.28-1.68-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.71 1.26 3.37.96.1-.75.4-1.26.73-1.55-2.55-.29-5.24-1.28-5.24-5.68 0-1.25.45-2.28 1.18-3.08-.12-.29-.51-1.46.11-3.04 0 0 .97-.31 3.16 1.18a10.96 10.96 0 015.76 0c2.19-1.49 3.16-1.18 3.16-1.18.62 1.58.23 2.75.11 3.04.74.8 1.18 1.83 1.18 3.08 0 4.41-2.69 5.39-5.26 5.67.42.36.79 1.07.79 2.15 0 1.55-.01 2.8-.01 3.18 0 .31.21.66.79.55A11.51 11.51 0 0023.5 12C23.5 5.65 18.35.5 12 .5z" />
        </svg>
      );
    case 'WHATSAPP':
      return (
        <svg className="w-3.5 h-3.5 text-emerald-600" fill="currentColor" viewBox="0 0 24 24">
          <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38c1.45.79 3.08 1.21 4.74 1.21 5.46 0 9.91-4.45 9.91-9.91S17.5 2 12.04 2zm5.79 14.08c-.24.68-1.4 1.3-1.93 1.38-.5.08-1.14.11-1.84-.11-.43-.14-.98-.32-1.69-.63-2.97-1.28-4.91-4.29-5.06-4.49-.15-.2-1.21-1.61-1.21-3.07 0-1.46.77-2.18 1.04-2.48.27-.3.6-.37.8-.37.2 0 .4 0 .57.01.18.01.43-.07.67.51.24.59.84 2.04.91 2.19.07.15.12.32.02.52-.1.2-.15.32-.3.5-.15.17-.31.39-.44.52-.15.15-.3.31-.13.61.17.3.77 1.27 1.66 2.06 1.14 1.02 2.11 1.33 2.41 1.48.3.15.47.12.64-.07.17-.2.74-.86.94-1.16.2-.3.4-.25.67-.15.27.1 1.73.82 2.03.97.3.15.5.22.57.34.07.12.07.72-.17 1.4z" />
        </svg>
      );
    case 'CALL':
      return (
        <svg className="w-3.5 h-3.5 text-neutral-700" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="2"
            d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z"
          />
        </svg>
      );
    default:
      return (
        <svg className="w-3.5 h-3.5 text-neutral-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="2"
            d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14"
          />
        </svg>
      );
  }
}

function renderInlineMarkdown(line) {
  const tokens = [];
  const pushToken = (label, href) => {
    const idx = tokens.length;
    tokens.push({ label, href });
    return `[[LINKTOKEN_${idx}]]`;
  };

  // 1. Markdown links: [label](url)
  const step1 = String(line || '').replace(
    /\[([^\]]+)\]\(((?:https?:\/\/|tel:|mailto:)[^)\s]+)\)/gi,
    (_, label, href) => pushToken(label, href)
  );

  // 2. Bare URLs: https://..., http://..., www....
  const step2 = step1.replace(
    /\b((?:https?:\/\/|www\.)[^\s<>"'()]+(?:\([^\s<>"']*\))?)/gi,
    (match) => {
      const cleaned = match.replace(/[.,!?;:]+$/, '');
      const trailing = match.slice(cleaned.length);
      const href = /^www\./i.test(cleaned) ? `https://${cleaned}` : cleaned;
      return pushToken(cleaned, href) + trailing;
    }
  );

  // 3. Bare emails
  const step3 = step2.replace(/\b([\w.+-]+@[\w-]+\.[\w.-]+)\b/g, (email) =>
    pushToken(email, `mailto:${email}`)
  );

  const renderLinkTokens = (segment, keyPrefix) => {
    const subParts = String(segment || '').split(/(\[\[LINKTOKEN_\d+\]\])/g);
    return subParts.map((sub, j) => {
      const linkMatch = sub.match(/^\[\[LINKTOKEN_(\d+)\]\]$/);
      if (linkMatch) {
        const item = tokens[Number(linkMatch[1])];
        if (!item) return null;
        const isTelOrMail = item.href.startsWith('tel:') || item.href.startsWith('mailto:');
        return (
          <a
            key={`${keyPrefix}-${j}`}
            href={item.href}
            target={isTelOrMail ? undefined : '_blank'}
            rel={isTelOrMail ? undefined : 'noopener noreferrer'}
            className="text-blue-600 hover:text-blue-700 underline underline-offset-2 font-medium break-all"
          >
            {item.label}
          </a>
        );
      }
      return <React.Fragment key={`${keyPrefix}-${j}`}>{sub}</React.Fragment>;
    });
  };

  const parts = step3.split(/(\*\*[^*]+\*\*|\*[^*\n]+\*|`[^`\n]+`)/g);
  return parts.map((part, i) => {
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={i}
          className="px-1.5 py-0.5 rounded-md bg-neutral-100 border border-neutral-200/80 text-[13px] font-mono text-neutral-800"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <strong key={i} className="font-semibold text-neutral-900">
          {renderLinkTokens(part.slice(2, -2), `b-${i}`)}
        </strong>
      );
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return (
        <em key={i} className="italic text-neutral-800">
          {renderLinkTokens(part.slice(1, -1), `em-${i}`)}
        </em>
      );
    }
    return <React.Fragment key={i}>{renderLinkTokens(part, `t-${i}`)}</React.Fragment>;
  });
}

function CopySnippetButton({ text, dark = false }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(String(text || ''));
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {}
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors ${
        dark
          ? 'bg-white/10 hover:bg-white/20 text-neutral-100'
          : 'bg-white hover:bg-neutral-100 text-neutral-700 border border-neutral-200'
      }`}
    >
      {copied ? (
        <>
          <svg className="w-3.5 h-3.5 text-emerald-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.2" d="M5 13l4 4L19 7" />
          </svg>
          <span>Copied</span>
        </>
      ) : (
        <>
          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="1.9"
              d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z"
            />
          </svg>
          <span>Copy</span>
        </>
      )}
    </button>
  );
}

function renderPlainLines(lines, keyPrefix = 'ln') {
  return lines.map((line, idx) => {
    const trimmed = line.trim();
    if (!trimmed) return <div key={`${keyPrefix}-${idx}`} className="h-1.5" />;
    if (/^[-*_]{3,}$/.test(trimmed)) {
      return <hr key={`${keyPrefix}-${idx}`} className="my-2.5 border-neutral-200" />;
    }
    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      return (
        <h4
          key={`${keyPrefix}-${idx}`}
          className={`font-semibold text-neutral-900 pt-1.5 ${
            level <= 2 ? 'text-[15.5px]' : 'text-[14.5px]'
          }`}
        >
          {renderInlineMarkdown(headingMatch[2])}
        </h4>
      );
    }
    if (trimmed.startsWith('> ')) {
      return (
        <div
          key={`${keyPrefix}-${idx}`}
          className="pl-3 py-1 border-l-2 border-neutral-400 text-neutral-700 italic leading-relaxed"
        >
          {renderInlineMarkdown(trimmed.slice(2))}
        </div>
      );
    }
    if (trimmed.startsWith('•') || trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
      return (
        <div key={`${keyPrefix}-${idx}`} className="flex items-start gap-2 pl-1 leading-relaxed">
          <span className="text-neutral-400 mt-0.5">•</span>
          <span>{renderInlineMarkdown(trimmed.replace(/^[•\-*]\s*/, ''))}</span>
        </div>
      );
    }
    return (
      <p key={`${keyPrefix}-${idx}`} className="leading-relaxed">
        {renderInlineMarkdown(line)}
      </p>
    );
  });
}

function parseSmartBlocks(rawText) {
  const lines = String(rawText || '').split('\n');
  const blocks = [];
  let textBuf = [];
  let i = 0;

  const flushText = () => {
    if (textBuf.length > 0) {
      blocks.push({ type: 'text', lines: textBuf });
      textBuf = [];
    }
  };

  while (i < lines.length) {
    const trimmed = lines[i].trim();

    // 1. Fenced Code Block (```lang ... ```) — Copyable
    const codeOpen = trimmed.match(/^```([a-zA-Z0-9_+#.-]*)\s*$/);
    if (codeOpen) {
      flushText();
      const lang = codeOpen[1] || 'code';
      const codeLines = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1;
      blocks.push({ type: 'code', lang, content: codeLines.join('\n') });
      continue;
    }

    // 2. Smart Box (:::copy | :::math | :::tip | :::warning | :::note | :::quote)
    const boxOpen = trimmed.match(/^:::(copy|math|tip|warning|note|quote)(?:\s+(.*))?$/i);
    if (boxOpen) {
      flushText();
      const boxType = boxOpen[1].toLowerCase();
      const title = (boxOpen[2] || '').trim();
      const boxLines = [];
      i += 1;
      while (i < lines.length && lines[i].trim() !== ':::') {
        boxLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1;
      blocks.push({ type: 'box', boxType, title, lines: boxLines });
      continue;
    }

    // 3. Markdown Table (| col1 | col2 |) — Visual-only
    if (
      trimmed.startsWith('|') &&
      trimmed.endsWith('|') &&
      i + 1 < lines.length &&
      /^\|[\s:-]+(?:\|[\s:-]+)+\|$/.test(lines[i + 1].trim())
    ) {
      flushText();
      const parseRow = (row) =>
        row
          .trim()
          .slice(1, -1)
          .split('|')
          .map((cell) => cell.trim());

      const headers = parseRow(lines[i]);
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].trim().startsWith('|') && lines[i].trim().endsWith('|')) {
        rows.push(parseRow(lines[i]));
        i += 1;
      }
      blocks.push({ type: 'table', headers, rows });
      continue;
    }

    textBuf.push(lines[i]);
    i += 1;
  }

  flushText();
  return blocks;
}

function FormattedMessage({ text }) {
  const blocks = parseSmartBlocks(text);

  return (
    <div className="space-y-2.5">
      {blocks.map((block, bIdx) => {
        if (block.type === 'code') {
          return (
            <div
              key={`code-${bIdx}`}
              className="rounded-2xl overflow-hidden border border-neutral-800 bg-neutral-900 text-neutral-100 shadow-sm my-1.5"
            >
              <div className="flex items-center justify-between px-3.5 py-2 bg-neutral-800/90 border-b border-neutral-700/80">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-neutral-300">
                  {block.lang || 'code'}
                </span>
                <CopySnippetButton text={block.content} dark />
              </div>
              <pre className="p-3.5 overflow-x-auto text-[12.5px] leading-relaxed font-mono text-neutral-100">
                <code>{block.content}</code>
              </pre>
            </div>
          );
        }

        if (block.type === 'table') {
          return (
            <div
              key={`tbl-${bIdx}`}
              className="overflow-x-auto rounded-2xl border border-neutral-200 bg-white my-1.5"
            >
              <table className="w-full text-left border-collapse text-[13px]">
                <thead>
                  <tr className="bg-neutral-100/90 border-b border-neutral-200">
                    {block.headers.map((h, hIdx) => (
                      <th key={hIdx} className="px-3 py-2 font-semibold text-neutral-900 whitespace-nowrap">
                        {renderInlineMarkdown(h)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {block.rows.map((row, rIdx) => (
                    <tr key={rIdx} className="hover:bg-neutral-50/70">
                      {row.map((cell, cIdx) => (
                        <td key={cIdx} className="px-3 py-2 text-neutral-800 align-top">
                          {renderInlineMarkdown(cell)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }

        if (block.type === 'box') {
          const boxText = block.lines.join('\n').trim();

          // Copyable Template / Message / Email Box (WITH Copy button)
          if (block.boxType === 'copy') {
            return (
              <div
                key={`box-${bIdx}`}
                className="rounded-2xl border border-neutral-200/90 bg-neutral-50/90 overflow-hidden my-1.5"
              >
                <div className="flex items-center justify-between gap-2 px-3.5 py-2 bg-neutral-100/80 border-b border-neutral-200/80">
                  <span className="text-xs font-semibold text-neutral-800 truncate">
                    {block.title || 'Ready to Copy'}
                  </span>
                  <CopySnippetButton text={boxText} />
                </div>
                <div className="px-3.5 py-3 text-[13.5px] text-neutral-900 space-y-1">
                  {renderPlainLines(block.lines, `cp-${bIdx}`)}
                </div>
              </div>
            );
          }

          // Math Solution Box (NO Copy button — highlights Final Answer)
          if (block.boxType === 'math') {
            const stepLines = [];
            const answerLines = [];
            block.lines.forEach((ln) => {
              if (/^(?:final\s*answer|answer|अंतिम\s*उत्तर|उत्तर)\s*[:：-]/i.test(ln.trim())) {
                answerLines.push(ln.trim());
              } else {
                stepLines.push(ln);
              }
            });

            return (
              <div
                key={`box-${bIdx}`}
                className="rounded-2xl border border-sky-200/80 bg-sky-50/50 overflow-hidden my-1.5"
              >
                <div className="px-3.5 py-2 bg-sky-100/60 border-b border-sky-200/70 flex items-center gap-2">
                  <span className="text-xs font-semibold text-sky-900">
                    {block.title || 'Step-by-Step Solution'}
                  </span>
                </div>
                <div className="px-3.5 py-3 text-[13.5px] text-neutral-900 space-y-1.5">
                  {renderPlainLines(stepLines, `math-${bIdx}`)}
                  {answerLines.length > 0 && (
                    <div className="mt-2.5 px-3 py-2 rounded-xl bg-sky-600/10 border border-sky-300/80 text-sky-950 font-semibold text-[13.5px]">
                      {answerLines.map((ans, aIdx) => (
                        <div key={aIdx}>{renderInlineMarkdown(ans)}</div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          }

          // Quote / Shayari / Poem Box (NO Copy button)
          if (block.boxType === 'quote') {
            return (
              <div
                key={`box-${bIdx}`}
                className="rounded-2xl border-l-4 border-neutral-800 bg-neutral-50 px-4 py-3 my-1.5 space-y-1"
              >
                {block.title && (
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-neutral-500">
                    {block.title}
                  </div>
                )}
                <div className="italic text-[14px] text-neutral-800 leading-relaxed space-y-1">
                  {renderPlainLines(block.lines, `qt-${bIdx}`)}
                </div>
              </div>
            );
          }

          // Tip / Warning / Note Callout Box (NO Copy button)
          const isWarn = block.boxType === 'warning';
          return (
            <div
              key={`box-${bIdx}`}
              className={`rounded-2xl border px-3.5 py-3 my-1.5 space-y-1 ${
                isWarn
                  ? 'border-amber-200 bg-amber-50/70 text-amber-950'
                  : 'border-emerald-200/80 bg-emerald-50/50 text-emerald-950'
              }`}
            >
              <div className="text-xs font-semibold flex items-center gap-1.5">
                <span>{isWarn ? '⚠️' : '💡'}</span>
                <span>{block.title || (isWarn ? 'ध्यान दें' : 'खास टिप')}</span>
              </div>
              <div className="text-[13.5px] text-neutral-800 space-y-1">
                {renderPlainLines(block.lines, `callout-${bIdx}`)}
              </div>
            </div>
          );
        }

        return (
          <div key={`txt-${bIdx}`} className="space-y-1">
            {renderPlainLines(block.lines, `txt-${bIdx}`)}
          </div>
        );
      })}
    </div>
  );
}

function ConnectLeadCard({ whatsappNumber = '919931890824', defaultName = '', onSubmitted }) {
  const [leadName, setLeadName] = useState(defaultName !== 'Visitor' ? defaultName : '');
  const [leadPurpose, setLeadPurpose] = useState('Internship / Job');
  const [leadNote, setLeadNote] = useState('');

  const handleSendLead = (e) => {
    e.preventDefault();
    const cleanNum = String(whatsappNumber || '919931890824').replace(/[^\d]/g, '');
    const msg = `Namaste Vikash! Main ${leadName || 'Visitor'} bol raha hoon.\nPurpose: ${leadPurpose}${
      leadNote.trim() ? `\nDetails: ${leadNote.trim()}` : ''
    }`;
    const url = `https://wa.me/${cleanNum}?text=${encodeURIComponent(msg)}`;
    if (onSubmitted) onSubmitted(url, leadPurpose);
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  return (
    <form
      onSubmit={handleSendLead}
      className="mt-2.5 p-3.5 rounded-2xl bg-neutral-50 border border-neutral-200/90 space-y-2.5 max-w-sm"
    >
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-neutral-900">Connect Directly with Vikash</span>
        <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-medium">
          Instant WhatsApp
        </span>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <input
          type="text"
          value={leadName}
          onChange={(e) => setLeadName(e.target.value)}
          placeholder="आपका नाम"
          className="px-2.5 py-1.5 rounded-lg bg-white border border-neutral-200 text-xs text-neutral-900 focus:outline-none"
        />
        <select
          value={leadPurpose}
          onChange={(e) => setLeadPurpose(e.target.value)}
          className="px-2.5 py-1.5 rounded-lg bg-white border border-neutral-200 text-xs text-neutral-900 focus:outline-none"
        >
          <option value="Internship / Job">Internship / Job</option>
          <option value="Website / App Project">Website / App</option>
          <option value="Collaboration">Collaboration</option>
        </select>
      </div>
      <input
        type="text"
        value={leadNote}
        onChange={(e) => setLeadNote(e.target.value)}
        placeholder="छोटा संदेश (जैसे: React project या role details)"
        className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-neutral-200 text-xs text-neutral-900 focus:outline-none"
      />
      <button
        type="submit"
        className="w-full py-2 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-white text-xs font-medium transition-colors"
      >
        Send on WhatsApp ↗
      </button>
    </form>
  );
}

export default function App() {
  const [sessionId] = useState(() => getOrCreateSessionId());
  const [chatMode] = useState(() => getDetectedChatMode());
  const [visitorName, setVisitorName] = useState(() => {
    try {
      return localStorage.getItem('vikash_ai_visitor_name') || 'Visitor';
    } catch {
      return 'Visitor';
    }
  });
  const [selectedVoice, setSelectedVoice] = useState(() => {
    try {
      const saved = localStorage.getItem('vikash_ai_selected_voice');
      return VOICE_OPTIONS.some((v) => v.id === saved) ? saved : 'vikash';
    } catch {
      return 'vikash';
    }
  });
  const [showVoiceMenu, setShowVoiceMenu] = useState(false);
  const voiceMenuRef = useRef(null);

  const [avatarError, setAvatarError] = useState(false);
  const [messages, setMessages] = useState([
    {
      id: 'welcome-1',
      sender: 'bot',
      text: '',
      recommendedProjects: [],
      actionButtons: [],
      showLeadCard: false,
      whatsappNumber: '919931890824',
      isError: false,
      retryPrompt: '',
      isStreaming: true
    }
  ]);
  const [chips, setChips] = useState(INITIAL_CHIPS);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [streamingMsgId, setStreamingMsgId] = useState('welcome-1');
  const [speakingMsgId, setSpeakingMsgId] = useState(null);
  const [copiedMsgId, setCopiedMsgId] = useState(null);
  const [toastText, setToastText] = useState('');
  const [cachedGeoStr, setCachedGeoStr] = useState('');

  const [isLiveCallActive, setIsLiveCallActive] = useState(false);
  const [liveCallPhase, setLiveCallPhase] = useState('idle');
  const [isLiveMuted, setIsLiveMuted] = useState(false);
  const [liveInterimText, setLiveInterimText] = useState('');

  const abortControllerRef = useRef(null);
  const mainScrollRef = useRef(null);
  const messagesEndRef = useRef(null);
  const inputTextareaRef = useRef(null);
  const userScrolledUpRef = useRef(false);
  const audioPlayerRef = useRef(null);
  const audioCtxRef = useRef(null);
  const audioCacheRef = useRef(new Map());
  const ttsPlayTokenRef = useRef(0);
  const ttsAbortRef = useRef(null);
  const cachedVoicesRef = useRef([]);
  const [loadingAudioMsgId, setLoadingAudioMsgId] = useState(null);

  const liveCallActiveRef = useRef(false);
  const liveCallPhaseRef = useRef('idle');
  const isLiveMutedRef = useRef(false);
  const liveRecognitionRef = useRef(null);
  const liveSilenceTimerRef = useRef(null);
  const liveRestartTimerRef = useRef(null);
  const liveBufferTextRef = useRef('');
  const liveLastAiTextRef = useRef('');
  const liveSpokeEndedAtRef = useRef(0);
  const wakeLockRef = useRef(null);
  const selectedVoiceRef = useRef(selectedVoice);
  const messagesRef = useRef(messages);

  const tapCountRef = useRef(0);
  const tapTimerRef = useRef(null);
  const [showAdminModal, setShowAdminModal] = useState(() => {
    try {
      return new URLSearchParams(window.location.search).get('admin') === 'true';
    } catch {
      return false;
    }
  });
  const [adminPassword, setAdminPassword] = useState('');
  const [showAdminPwd, setShowAdminPwd] = useState(false);
  const [adminShake, setAdminShake] = useState(false);
  const [adminAuthorized, setAdminAuthorized] = useState(false);
  const [adminLoading, setAdminLoading] = useState(false);
  const [adminError, setAdminError] = useState('');
  const [adminData, setAdminData] = useState(null);
  const [adminTab, setAdminTab] = useState('analytics');
  const [adminSearch, setAdminSearch] = useState('');
  const [expandedSessionId, setExpandedSessionId] = useState(null);
  const adminChatScrollRef = useRef(null);

  const [noteCategory, setNoteCategory] = useState('Project / Update');
  const [noteDraft, setNoteDraft] = useState('');
  const [editingNoteId, setEditingNoteId] = useState(null);
  const [isNoteListening, setIsNoteListening] = useState(false);
  const [isSavingNote, setIsSavingNote] = useState(false);

  const isBusy = Boolean(isLoading || (streamingMsgId && streamingMsgId !== 'welcome-1'));
  const activeVoiceObj = VOICE_OPTIONS.find((v) => v.id === selectedVoice) || VOICE_OPTIONS[0];

  const showToast = (msg) => {
    setToastText(msg);
    setTimeout(() => setToastText(''), 2500);
  };

  useEffect(() => {
    selectedVoiceRef.current = selectedVoice;
  }, [selectedVoice]);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  useEffect(() => {
    const el = inputTextareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const maxHeight = 76;
    const nextHeight = Math.min(el.scrollHeight, maxHeight);
    el.style.height = `${Math.max(36, nextHeight)}px`;
    el.style.overflowY = el.scrollHeight > maxHeight ? 'auto' : 'hidden';
  }, [input]);

  const handleSelectVoice = (voiceId) => {
    stopAllAudio();
    setSelectedVoice(voiceId);
    setShowVoiceMenu(false);
    try {
      localStorage.setItem('vikash_ai_selected_voice', voiceId);
    } catch {}
    const picked = VOICE_OPTIONS.find((v) => v.id === voiceId);
    if (picked) {
      showToast(`Voice: ${picked.label}`);
    }
  };

  const handleFeedScroll = () => {
    const el = mainScrollRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    userScrolledUpRef.current = distanceFromBottom > 90;
  };

  useEffect(() => {
    if (!userScrolledUpRef.current) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isLoading]);

  useEffect(() => {
    if (!expandedSessionId || !adminAuthorized || adminTab !== 'analytics') return;
    const rafId = requestAnimationFrame(() => {
      const el = adminChatScrollRef.current;
      if (el) {
        el.scrollTop = el.scrollHeight;
      }
    });
    return () => cancelAnimationFrame(rafId);
  }, [expandedSessionId, adminAuthorized, adminTab, adminData]);

  const trackClick = (eventType, label, targetUrl) => {
    fetch(ADMIN_API, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'track_click',
        sessionId,
        eventType,
        label,
        targetUrl
      })
    }).catch(() => {});
  };

  const fetchLiveWelcome = async (targetId = 'welcome-1') => {
    try {
      const res = await fetch(CHAT_API, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isWelcomeGreeting: true, chatMode })
      });
      if (!res.ok) throw new Error(`Welcome HTTP ${res.status}`);
      const data = await res.json();
      const welcome = String(data?.welcome || FALLBACK_WELCOME).trim();
      setMessages((prev) =>
        prev.map((m) => (m.id === targetId ? { ...m, text: welcome, isStreaming: false } : m))
      );
    } catch {
      setMessages((prev) =>
        prev.map((m) => (m.id === targetId ? { ...m, text: FALLBACK_WELCOME, isStreaming: false } : m))
      );
    } finally {
      setStreamingMsgId((cur) => (cur === targetId ? null : cur));
    }
  };

  useEffect(() => {
    const restoreOrGreet = async () => {
      try {
        const clearedAtRaw = localStorage.getItem('vk_chat_cleared_at') || '';
        const clearedAtMs = clearedAtRaw ? new Date(clearedAtRaw).getTime() : 0;
        const res = await fetch(`${CHAT_API}?sessionId=${encodeURIComponent(sessionId)}`);
        if (res.ok) {
          const data = await res.json();
          if (data?.session?.visitor_name && data.session.visitor_name !== 'Visitor') {
            setVisitorName(data.session.visitor_name);
          }
          const conv = data?.session?.conversation;
          if (Array.isArray(conv) && conv.length > 0) {
            const validTurns = clearedAtMs
              ? conv.filter((t) => (t.ts ? new Date(t.ts).getTime() : 0) > clearedAtMs)
              : conv;
            if (validTurns.length > 0) {
              setMessages([
                {
                  id: 'welcome-1',
                  sender: 'bot',
                  text: FALLBACK_WELCOME,
                  recommendedProjects: [],
                  actionButtons: [],
                  showLeadCard: false,
                  whatsappNumber: '919931890824',
                  isError: false,
                  retryPrompt: '',
                  isStreaming: false
                },
                ...validTurns.map((t, i) => ({
                  id: `hist-${i}-${Date.now()}`,
                  sender: t.role === 'user' ? 'user' : 'bot',
                  text: t.text || '',
                  recommendedProjects: [],
                  actionButtons: [],
                  showLeadCard: false,
                  whatsappNumber: '919931890824',
                  isError: false,
                  retryPrompt: '',
                  isStreaming: false
                }))
              ]);
              setStreamingMsgId(null);
              return;
            }
          }
        }
      } catch {}
      fetchLiveWelcome('welcome-1');
    };
    restoreOrGreet();
  }, [sessionId]);

  useEffect(() => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      const loadVoices = () => {
        const list = window.speechSynthesis.getVoices() || [];
        if (list.length > 0) cachedVoicesRef.current = list;
      };
      loadVoices();
      window.speechSynthesis.addEventListener?.('voiceschanged', loadVoices);
      return () => {
        window.speechSynthesis.removeEventListener?.('voiceschanged', loadVoices);
      };
    }
  }, []);

  useEffect(() => {
    if (!navigator.geolocation || !navigator.permissions?.query) return;
    navigator.permissions
      .query({ name: 'geolocation' })
      .then((p) => {
        if (p.state !== 'granted') return;
        navigator.geolocation.getCurrentPosition(
          async (pos) => {
            const { latitude: lat, longitude: lon } = pos.coords;
            let label = `${lat.toFixed(4)}, ${lon.toFixed(4)}`;
            try {
              const r = await fetch(
                `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lon}&zoom=14`
              );
              if (r.ok) {
                const g = await r.json();
                const a = g.address || {};
                const parts = [a.suburb || a.village || a.town || a.city, a.state].filter(Boolean);
                if (parts.length > 0) label = parts.join(', ');
              }
            } catch {}
            setCachedGeoStr(label);
          },
          () => {},
          { timeout: 6000 }
        );
      })
      .catch(() => {});
  }, []);

  const getDeviceContext = async () => {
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
  };

  const handleStopGenerating = () => {
    try {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
        abortControllerRef.current = null;
      }
    } catch {}
    setIsLoading(false);
    setStreamingMsgId(null);
    setMessages((prev) => prev.map((m) => (m.isStreaming ? { ...m, isStreaming: false } : m)));
  };

  const handleClearChat = () => {
    stopLiveCall();
    stopAllAudio();
    handleStopGenerating();
    try {
      localStorage.setItem('vk_chat_cleared_at', new Date().toISOString());
    } catch {}
    const id = 'welcome-' + Date.now();
    setStreamingMsgId(id);
    setMessages([
      {
        id,
        sender: 'bot',
        text: '',
        recommendedProjects: [],
        actionButtons: [],
        showLeadCard: false,
        whatsappNumber: '919931890824',
        isError: false,
        retryPrompt: '',
        isStreaming: true
      }
    ]);
    setChips(INITIAL_CHIPS);
    showToast('New chat');
    fetchLiveWelcome(id);
  };

  const handleCopyMessage = async (msgId, text) => {
    try {
      await navigator.clipboard.writeText(String(text || ''));
      setCopiedMsgId(msgId);
      setTimeout(() => setCopiedMsgId((cur) => (cur === msgId ? null : cur)), 2000);
    } catch {
      showToast('Copy failed');
    }
  };

  const stopAllAudio = () => {
    ttsPlayTokenRef.current += 1;
    try {
      if (ttsAbortRef.current) {
        ttsAbortRef.current.abort();
        ttsAbortRef.current = null;
      }
      if (audioPlayerRef.current) {
        audioPlayerRef.current.onended = null;
        audioPlayerRef.current.onerror = null;
        audioPlayerRef.current.pause();
        audioPlayerRef.current.currentTime = 0;
        audioPlayerRef.current = null;
      }
      if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    } catch {}
    setSpeakingMsgId(null);
    setLoadingAudioMsgId(null);
  };
  const fetchTtsChunk = async (chunkText, signal, voiceKey, options = {}) => {
    const isLive = Boolean(options.isLiveCall);
    const cacheKey = `${voiceKey}::${isLive ? 'live' : 'std'}::${chunkText}`;
    const cached = audioCacheRef.current.get(cacheKey);
    if (cached) return cached;

    const localCtrl = new AbortController();
    const timer = setTimeout(() => localCtrl.abort(), isLive ? 11000 : 16500);
    const onOuterAbort = () => localCtrl.abort();
    if (signal) signal.addEventListener('abort', onOuterAbort, { once: true });

    try {
      const res = await fetch(TTS_API, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: localCtrl.signal,
        body: JSON.stringify({ text: chunkText, voice: voiceKey, isLiveCall: isLive })
      });
      clearTimeout(timer);

      const contentType = res.headers.get('content-type') || '';
      const voiceSource = res.headers.get('x-voice-source') || '';
      const playbackRate = Number(res.headers.get('x-playback-rate') || 1.12);

      if (!res.ok || !contentType.includes('audio/mpeg')) {
        return null;
      }

      const blob = await res.blob();
      if (!blob || blob.size < 200) return null;

      const blobUrl = URL.createObjectURL(blob);
      const finalRate = voiceSource === 'fish-audio-custom' ? 1.0 : playbackRate;
      const entry = { url: blobUrl, rate: finalRate, source: voiceSource };
      audioCacheRef.current.set(cacheKey, entry);
      console.info('[Vikash AI TTS]:', voiceKey, '->', voiceSource || 'server-audio', '| rate:', finalRate);
      return entry;
    } catch {
      clearTimeout(timer);
      return null;
    } finally {
      if (signal) signal.removeEventListener('abort', onOuterAbort);
    }
  };

  const playAudioBlobPromise = (entry, playToken) =>
    new Promise((resolve) => {
      if (ttsPlayTokenRef.current !== playToken) {
        resolve('stopped');
        return;
      }
      try {
        const audio = new Audio(entry.url);
        audio.playbackRate = entry.rate || 1.1;
        if ('preservesPitch' in audio) audio.preservesPitch = true;
        audioPlayerRef.current = audio;

        // 👉 Female voice ('hindi-neural-fallback') plays 100% untouched & pure!
        // Open Podcast EQ is applied ONLY to Fish Audio custom voices.
        let sourceNode = null;
        if (entry.source === 'fish-audio-custom') {
          try {
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            if (AudioCtx) {
              if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
                audioCtxRef.current = new AudioCtx();
              }
              const ctx = audioCtxRef.current;
              if (ctx.state === 'suspended') {
                ctx.resume().catch(() => {});
              }

              sourceNode = ctx.createMediaElementSource(audio);

              const cleanLowCut = ctx.createBiquadFilter();
              cleanLowCut.type = 'highpass';
              cleanLowCut.frequency.value = 85;

              const deBoxMid = ctx.createBiquadFilter();
              deBoxMid.type = 'peaking';
              deBoxMid.frequency.value = 280;
              deBoxMid.Q.value = 1.2;
              deBoxMid.gain.value = -2.2;

              const gentleDeHarsh = ctx.createBiquadFilter();
              gentleDeHarsh.type = 'peaking';
              gentleDeHarsh.frequency.value = 3400;
              gentleDeHarsh.Q.value = 1.6;
              gentleDeHarsh.gain.value = -1.2;

              const openAirHigh = ctx.createBiquadFilter();
              openAirHigh.type = 'highshelf';
              openAirHigh.frequency.value = 6500;
              openAirHigh.gain.value = 1.8;

              const compressor = ctx.createDynamicsCompressor();
              compressor.threshold.value = -14;
              compressor.knee.value = 20;
              compressor.ratio.value = 2.0;
              compressor.attack.value = 0.012;
              compressor.release.value = 0.16;

              sourceNode
                .connect(cleanLowCut)
                .connect(deBoxMid)
                .connect(gentleDeHarsh)
                .connect(openAirHigh)
                .connect(compressor)
                .connect(ctx.destination);
            }
          } catch {}
        }

        const finish = (status) => {
          audio.onended = null;
          audio.onerror = null;
          try {
            if (sourceNode) sourceNode.disconnect();
          } catch {}
          if (audioPlayerRef.current === audio) audioPlayerRef.current = null;
          resolve(status);
        };

        audio.onended = () => finish('ended');
        audio.onerror = () => finish('error');
        audio.play().catch(() => finish('error'));
      } catch {
        resolve('error');
      }
    });

  const speakChunkWithBrowserFallback = (chunkText, playToken) =>
    new Promise((resolve) => {
      if (ttsPlayTokenRef.current !== playToken || !('speechSynthesis' in window)) {
        resolve();
        return;
      }
      try {
        window.speechSynthesis.cancel();
        const voiceList =
          cachedVoicesRef.current.length > 0
            ? cachedVoicesRef.current
            : window.speechSynthesis.getVoices() || [];

        const hindiVoice = voiceList.find(
          (v) => /hi-in/i.test(v.lang) || /hindi|हिन्दी/i.test(v.name)
        );
        const utter = new SpeechSynthesisUtterance(chunkText);
        if (hindiVoice) {
          utter.voice = hindiVoice;
          utter.lang = hindiVoice.lang || 'hi-IN';
        } else {
          utter.lang = 'hi-IN';
        }
        utter.rate = 1.12;
        utter.pitch = 1.0;

        let settled = false;
        const done = () => {
          if (settled) return;
          settled = true;
          clearTimeout(safetyTimer);
          resolve();
        };
        const safetyTimer = setTimeout(done, Math.max(8000, chunkText.length * 110));
        utter.onend = done;
        utter.onerror = done;
        window.speechSynthesis.speak(utter);
      } catch {
        resolve();
      }
    });

  const handleSpeakMessage = async (msgId, text, options = {}) => {
    const isCurrentlyActive = speakingMsgId === msgId || loadingAudioMsgId === msgId;
    stopAllAudio();
    if (isCurrentlyActive && !options.forcePlay) return;

    const clean = cleanTextForSpeech(text);
    if (!clean) return;

    const chunks = splitTextIntoSpeechChunks(clean, 165, 105);
    if (chunks.length === 0) return;

    const playToken = ttsPlayTokenRef.current;
    const ctrl = new AbortController();
    ttsAbortRef.current = ctrl;
    const activeVoiceId = selectedVoiceRef.current || selectedVoice;

    setLoadingAudioMsgId(msgId);

    try {
      let nextChunkPromise = fetchTtsChunk(chunks[0], ctrl.signal, activeVoiceId);

      for (let i = 0; i < chunks.length; i += 1) {
        if (ttsPlayTokenRef.current !== playToken) break;

        const audioEntry = await nextChunkPromise;
        if (ttsPlayTokenRef.current !== playToken) break;

        if (i + 1 < chunks.length) {
          nextChunkPromise = fetchTtsChunk(chunks[i + 1], ctrl.signal, activeVoiceId);
        } else {
          nextChunkPromise = null;
        }

        if (i === 0) {
          setLoadingAudioMsgId(null);
          setSpeakingMsgId(msgId);
        }

        if (audioEntry) {
          const playStatus = await playAudioBlobPromise(audioEntry, playToken);
          if (playStatus === 'stopped' || ttsPlayTokenRef.current !== playToken) break;
          if (playStatus === 'error') {
            await speakChunkWithBrowserFallback(chunks[i], playToken);
          }
        } else {
          await speakChunkWithBrowserFallback(chunks[i], playToken);
        }
      }
    } finally {
      if (ttsPlayTokenRef.current === playToken) {
        setLoadingAudioMsgId(null);
        setSpeakingMsgId(null);
        ttsAbortRef.current = null;
      }
    }
  };

  const sendMessage = async (textToSend, isRetry = false, options = {}) => {
    const trimmed = String(textToSend || '').trim();
    if (!trimmed || (isBusy && !options.isLiveCall)) return { ok: false };

    userScrolledUpRef.current = false;

    if (!isRetry) {
      setMessages((prev) => [...prev, { id: 'u-' + Date.now(), sender: 'user', text: trimmed }]);
      setInput('');
    } else {
      setMessages((prev) => prev.filter((m) => !m.isError));
    }

    setIsLoading(true);
    const botMsgId = 'b-' + Date.now();
    const controller = new AbortController();
    abortControllerRef.current = controller;
    const timeoutId = setTimeout(() => controller.abort(), 35000);

    try {
      const clientDevice = await getDeviceContext();
      const historySliceCount = options.isLiveCall ? -4 : -8;
      const historyPayload = (messagesRef.current || [])
        .filter((m) => !m.isError && m.text)
        .slice(historySliceCount)
        .map((m) => ({ role: m.sender === 'user' ? 'user' : 'model', text: m.text }));

      const res = await fetch(CHAT_API, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          sessionId,
          visitorName,
          chatMode,
          isLiveCall: Boolean(options.isLiveCall),
          message: trimmed,
          history: historyPayload,
          clientDevice,
          customKnowledge: VIKASH_CUSTOM_KNOWLEDGE
        })
      });
      clearTimeout(timeoutId);

      if (!res.ok) {
        const rawErr = await res.text().catch(() => '');
        throw new Error(`Chat API HTTP ${res.status}: ${rawErr.slice(0, 220)}`);
      }

      const contentType = res.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        const jsonErr = await res.json();
        throw new Error(jsonErr?.error || jsonErr?.debugError || 'Server returned JSON error');
      }

      if (!res.body) {
        throw new Error('ReadableStream body missing from response');
      }

      setIsLoading(false);
      setStreamingMsgId(botMsgId);
      setMessages((prev) => [
        ...prev,
        {
          id: botMsgId,
          sender: 'bot',
          text: '',
          recommendedProjects: [],
          actionButtons: [],
          richPreviews: [],
          showLeadCard: false,
          whatsappNumber: '919931890824',
          isError: false,
          retryPrompt: '',
          isStreaming: true
        }
      ]);

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let fullText = '';
      let donePayload = null;

      // 👉 Live Call Sentence-by-Sentence Streaming Audio Queue (पहला वाक्य आते ही तुरंत बोलना शुरू!)
      const isLiveStreamingVoice = Boolean(options.isLiveCall);
      let livePlayToken = 0;
      let liveTtsCtrl = null;
      let liveAudioChain = Promise.resolve();
      let pendingSpeechBuf = '';
      let liveQueuedCount = 0;
      const liveVoiceId = selectedVoiceRef.current || selectedVoice;

      if (isLiveStreamingVoice) {
        stopAllAudio();
        livePlayToken = ttsPlayTokenRef.current;
        liveTtsCtrl = new AbortController();
        ttsAbortRef.current = liveTtsCtrl;
      }

      const enqueueLiveSentence = (rawSentence) => {
        if (!isLiveStreamingVoice || ttsPlayTokenRef.current !== livePlayToken) return;
        const cleanedSentence = cleanTextForSpeech(rawSentence);
        if (!cleanedSentence) return;

        const subChunks = splitTextIntoSpeechChunks(cleanedSentence, 180);
        for (const chunk of subChunks) {
          if (ttsPlayTokenRef.current !== livePlayToken) break;
          liveQueuedCount += 1;
          // तुरंत बैकग्राउंड में Fish Audio / TTS फेच शुरू करें (Parallel Prefetch)
          const fetchPromise = fetchTtsChunk(chunk, liveTtsCtrl.signal, liveVoiceId, {
            isLiveCall: true
          });

          liveAudioChain = liveAudioChain.then(async () => {
            if (ttsPlayTokenRef.current !== livePlayToken || !liveCallActiveRef.current) return;
            const audioEntry = await fetchPromise;
            if (ttsPlayTokenRef.current !== livePlayToken || !liveCallActiveRef.current) return;

            if (liveCallPhaseRef.current !== 'speaking') {
              setLivePhase('speaking');
            }
            setSpeakingMsgId(botMsgId);

            if (audioEntry) {
              const playStatus = await playAudioBlobPromise(audioEntry, livePlayToken);
              if (playStatus === 'error' && ttsPlayTokenRef.current === livePlayToken) {
                await speakChunkWithBrowserFallback(chunk, livePlayToken);
              }
            } else {
              await speakChunkWithBrowserFallback(chunk, livePlayToken);
            }
          });
        }
      };

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const parts = buffer.split('\n\n');
        buffer = parts.pop() || '';

        for (const part of parts) {
          const line = part.split('\n').find((l) => l.startsWith('data:'));
          if (!line) continue;
          const raw = line.replace(/^data:\s*/, '').trim();
          if (!raw || raw === '[DONE]') continue;
          try {
            const evt = JSON.parse(raw);
            if (evt.type === 'delta' && evt.text) {
              fullText += evt.text;
              setMessages((prev) => prev.map((m) => (m.id === botMsgId ? { ...m, text: fullText } : m)));

              if (isLiveStreamingVoice && ttsPlayTokenRef.current === livePlayToken) {
                pendingSpeechBuf += evt.text;
                let extracted = extractNextSpokenSentence(pendingSpeechBuf);
                while (extracted) {
                  enqueueLiveSentence(extracted.sentence);
                  pendingSpeechBuf = extracted.rest;
                  extracted = extractNextSpokenSentence(pendingSpeechBuf);
                }
              }
            } else if (evt.type === 'done') {
              donePayload = evt;
            }
          } catch {}
        }
      }

      abortControllerRef.current = null;
      setStreamingMsgId(null);

      if (donePayload?.detectedVisitorName && donePayload.detectedVisitorName !== 'Visitor') {
        setVisitorName(donePayload.detectedVisitorName);
        try {
          localStorage.setItem('vikash_ai_visitor_name', donePayload.detectedVisitorName);
        } catch {}
      }

      if (donePayload?.debugError) {
        console.error('[Vikash AI Backend Diagnostic]:', donePayload.debugError);
      }

      if (donePayload?.isError || (!fullText.trim() && !donePayload?.reply)) {
        const reason = donePayload?.debugError || donePayload?.error || 'Empty AI response';
        console.error('[Vikash AI Stream Failed]:', reason);
        setMessages((prev) =>
          prev.map((m) =>
            m.id === botMsgId
              ? {
                  ...m,
                  text: 'Something went wrong, please try again.',
                  isError: true,
                  retryPrompt: trimmed,
                  isStreaming: false
                }
              : m
          )
        );
        return { ok: false };
      } else {
        const finalReplyText = donePayload?.reply || fullText;
        setMessages((prev) =>
          prev.map((m) =>
            m.id === botMsgId
              ? {
                  ...m,
                  text: finalReplyText,
                  recommendedProjects: Array.isArray(donePayload?.recommendedProjects)
                    ? donePayload.recommendedProjects
                    : [],
                  actionButtons: Array.isArray(donePayload?.actionButtons) ? donePayload.actionButtons : [],
                  richPreviews: Array.isArray(donePayload?.richPreviews) ? donePayload.richPreviews : [],
                  showLeadCard: Boolean(donePayload?.showLeadCard),
                  whatsappNumber: donePayload?.whatsappNumber || '919931890824',
                  isStreaming: false
                }
              : m
          )
        );
        if (Array.isArray(donePayload?.quickFollowUps) && donePayload.quickFollowUps.length > 0) {
          setChips(donePayload.quickFollowUps);
        }

        if (isLiveStreamingVoice) {
          if (pendingSpeechBuf.trim() && ttsPlayTokenRef.current === livePlayToken) {
            enqueueLiveSentence(pendingSpeechBuf.trim());
            pendingSpeechBuf = '';
          }
          await liveAudioChain;
          if (ttsPlayTokenRef.current === livePlayToken) {
            setSpeakingMsgId(null);
            setLoadingAudioMsgId(null);
            ttsAbortRef.current = null;
          }
          return {
            ok: true,
            msgId: botMsgId,
            text: finalReplyText,
            alreadySpoken: liveQueuedCount > 0
          };
        }

        return { ok: true, msgId: botMsgId, text: finalReplyText };
      }
    } catch (err) {
      clearTimeout(timeoutId);
      abortControllerRef.current = null;
      setIsLoading(false);
      setStreamingMsgId(null);

      if (err?.name === 'AbortError') {
        setMessages((prev) =>
          prev.map((m) => (m.id === botMsgId ? { ...m, isStreaming: false } : m))
        );
        return { ok: false, aborted: true };
      }

      console.error('[Vikash AI Request Exception]:', err);
      setMessages((prev) => [
        ...prev,
        {
          id: 'err-' + Date.now(),
          sender: 'bot',
          text: 'Something went wrong, please try again.',
          recommendedProjects: [],
          actionButtons: [],
          showLeadCard: false,
          isError: true,
          retryPrompt: trimmed,
          isStreaming: false
        }
      ]);
      return { ok: false };
    } finally {
      setIsLoading(false);
    }
  };

  const setLivePhase = (phase) => {
    liveCallPhaseRef.current = phase;
    setLiveCallPhase(phase);
  };

  const clearLiveTimers = () => {
    if (liveSilenceTimerRef.current) {
      clearTimeout(liveSilenceTimerRef.current);
      liveSilenceTimerRef.current = null;
    }
    if (liveRestartTimerRef.current) {
      clearTimeout(liveRestartTimerRef.current);
      liveRestartTimerRef.current = null;
    }
  };

  const acquireWakeLock = async () => {
    try {
      if ('wakeLock' in navigator && navigator.wakeLock?.request) {
        wakeLockRef.current = await navigator.wakeLock.request('screen');
      }
    } catch {}
  };

  const releaseWakeLock = async () => {
    try {
      if (wakeLockRef.current) {
        await wakeLockRef.current.release();
        wakeLockRef.current = null;
      }
    } catch {}
  };

  const stopLiveRecognition = () => {
    clearLiveTimers();
    try {
      if (liveRecognitionRef.current) {
        liveRecognitionRef.current.onresult = null;
        liveRecognitionRef.current.onerror = null;
        liveRecognitionRef.current.onend = null;
        liveRecognitionRef.current.stop();
        liveRecognitionRef.current = null;
      }
    } catch {}
  };

  const handleLiveCallTurn = async (spokenPrompt) => {
    if (!liveCallActiveRef.current || !spokenPrompt) return;
    // 👉 AI के सोचने और बोलने के दौरान माइक बंद रखें ताकि वह अपनी ही आवाज़ न सुने
    stopLiveRecognition();
    liveBufferTextRef.current = '';
    setLiveInterimText('');
    setLivePhase('thinking');

    const result = await sendMessage(spokenPrompt, false, { isLiveCall: true });
    if (!liveCallActiveRef.current) return;

    if (result?.ok && result.text) {
      liveLastAiTextRef.current = String(result.text || '').toLowerCase();

      // अगर स्ट्रीमिंग के दौरान वाक्य पहले ही नहीं बोले गए हों, तभी पूरा जवाब बोलें
      if (!result.alreadySpoken) {
        setLivePhase('speaking');
        await handleSpeakMessage(result.msgId, result.text, { forcePlay: true });
      }
      liveSpokeEndedAtRef.current = Date.now();

      if (
        liveCallActiveRef.current &&
        (liveCallPhaseRef.current === 'speaking' || liveCallPhaseRef.current === 'thinking')
      ) {
        // 250ms फास्ट कूलडाउन + Echo-Guard ताकि स्पीकर शांत होते ही तुरंत माइक चालू हो
        liveRestartTimerRef.current = setTimeout(() => {
          if (
            liveCallActiveRef.current &&
            (liveCallPhaseRef.current === 'speaking' || liveCallPhaseRef.current === 'thinking')
          ) {
            setLivePhase('listening');
            if (!isLiveMutedRef.current) {
              startLiveRecognition();
            }
          }
        }, 250);
      }
    } else if (liveCallActiveRef.current && liveCallPhaseRef.current === 'thinking') {
      setLivePhase('listening');
      if (!isLiveMutedRef.current) {
        startLiveRecognition();
      }
    }
  };

  const isLikelyAiEcho = (spokenText) => {
    const elapsed = Date.now() - liveSpokeEndedAtRef.current;
    if (elapsed > 2500 || !liveLastAiTextRef.current) return false;
    const cleanSpoken = String(spokenText || '')
      .toLowerCase()
      .replace(/[।.,!?'"()-]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!cleanSpoken) return true;
    if (liveLastAiTextRef.current.includes(cleanSpoken)) return true;

    const spokenWords = cleanSpoken.split(' ').filter((w) => w.length > 1);
    if (spokenWords.length === 0) return false;
    const matchCount = spokenWords.filter((w) => liveLastAiTextRef.current.includes(w)).length;
    return matchCount / spokenWords.length >= 0.7;
  };

  const startLiveRecognition = () => {
    if (
      !liveCallActiveRef.current ||
      isLiveMutedRef.current ||
      liveCallPhaseRef.current !== 'listening'
    ) {
      return;
    }
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      showToast('Use Chrome for Live Call');
      stopLiveCall();
      return;
    }

    stopLiveRecognition();

    try {
      const recognition = new SpeechRecognition();
      recognition.lang = 'hi-IN';
      recognition.continuous = true;
      recognition.interimResults = true;
      liveRecognitionRef.current = recognition;

      recognition.onresult = (event) => {
        if (
          !liveCallActiveRef.current ||
          isLiveMutedRef.current ||
          liveCallPhaseRef.current !== 'listening'
        ) {
          return;
        }

        // 👉 Android Chrome/Brave में continuous=true पर डुप्लीकेट टेक्स्ट रोकने के लिए
        // हर बार event.results को शुरू से साफ़ तरीके से जोड़ें
        const segments = [];
        for (let i = 0; i < event.results.length; i += 1) {
          const seg = String(event.results[i][0]?.transcript || '').trim();
          if (!seg) continue;
          const prev = segments[segments.length - 1];
          if (prev && (prev === seg || seg.startsWith(prev))) {
            segments[segments.length - 1] = seg;
          } else if (!prev || !prev.endsWith(seg)) {
            segments.push(seg);
          }
        }

        const combinedDraft = segments.join(' ').replace(/\s+/g, ' ').trim();
        if (!combinedDraft || isLikelyAiEcho(combinedDraft)) return;

        liveBufferTextRef.current = combinedDraft;
        setLiveInterimText(combinedDraft);

        if (liveSilenceTimerRef.current) {
          clearTimeout(liveSilenceTimerRef.current);
        }
        // 0.75 सेकंड बोलना रुकते ही तुरंत AI को भेज देगा (Fast Call Mode)
        liveSilenceTimerRef.current = setTimeout(() => {
          const promptToSend = liveBufferTextRef.current.trim();
          if (
            promptToSend &&
            !isLikelyAiEcho(promptToSend) &&
            liveCallActiveRef.current &&
            liveCallPhaseRef.current === 'listening'
          ) {
            handleLiveCallTurn(promptToSend);
          }
        }, 750);
      };

      recognition.onerror = (event) => {
        if (event?.error === 'not-allowed' || event?.error === 'service-not-allowed') {
          showToast('Mic permission required');
          stopLiveCall();
        }
      };

      recognition.onend = () => {
        if (
          liveCallActiveRef.current &&
          !isLiveMutedRef.current &&
          liveCallPhaseRef.current === 'listening'
        ) {
          liveRestartTimerRef.current = setTimeout(() => {
            if (
              liveCallActiveRef.current &&
              !isLiveMutedRef.current &&
              liveCallPhaseRef.current === 'listening'
            ) {
              startLiveRecognition();
            }
          }, 250);
        }
      };

      recognition.start();
    } catch {
      if (
        liveCallActiveRef.current &&
        !isLiveMutedRef.current &&
        liveCallPhaseRef.current === 'listening'
      ) {
        liveRestartTimerRef.current = setTimeout(() => startLiveRecognition(), 500);
      }
    }
  };

  const startLiveCall = () => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      showToast('Use Chrome for Live Call');
      return;
    }

    stopAllAudio();
    handleStopGenerating();

    // 👉 Zero Cold-Start: Live Call शुरू होते ही बैकग्राउंड में TTS सर्वर गरम कर दें
    fetch(`${TTS_API}?ping=1`).catch(() => {});

    liveCallActiveRef.current = true;
    isLiveMutedRef.current = false;
    liveBufferTextRef.current = '';

    setIsLiveCallActive(true);
    setIsLiveMuted(false);
    setLiveInterimText('');
    setLivePhase('listening');

    acquireWakeLock();
    try {
      if ('mediaSession' in navigator && typeof window.MediaMetadata !== 'undefined') {
        navigator.mediaSession.metadata = new window.MediaMetadata({
          title: 'Vikash AI — Live Call',
          artist: activeVoiceObj.label
        });
      }
    } catch {}

    startLiveRecognition();
    showToast('Live call started');
  };

  const stopLiveCall = () => {
    if (!liveCallActiveRef.current && !isLiveCallActive) return;
    liveCallActiveRef.current = false;
    isLiveMutedRef.current = false;
    liveBufferTextRef.current = '';

    stopLiveRecognition();
    stopAllAudio();
    handleStopGenerating();
    releaseWakeLock();

    setIsLiveCallActive(false);
    setIsLiveMuted(false);
    setLiveInterimText('');
    setLivePhase('idle');
  };

  const toggleLiveMute = () => {
    const nextMuted = !isLiveMutedRef.current;
    isLiveMutedRef.current = nextMuted;
    setIsLiveMuted(nextMuted);
    if (nextMuted) {
      stopLiveRecognition();
      setLiveInterimText('');
    } else if (liveCallActiveRef.current) {
      startLiveRecognition();
    }
  };

  const handleManualInterrupt = () => {
    if (!liveCallActiveRef.current) return;
    stopAllAudio();
    handleStopGenerating();
    liveBufferTextRef.current = '';
    setLiveInterimText('');
    setLivePhase('listening');
    if (!isLiveMutedRef.current) {
      setTimeout(() => {
        if (liveCallActiveRef.current && liveCallPhaseRef.current === 'listening') {
          startLiveRecognition();
        }
      }, 150);
    }
  };

  const handleOrbTap = () => {
    if (!liveCallActiveRef.current) return;
    // अगर म्यूट है तो टैप करने पर अनम्यूट होकर सुनने लगे
    if (isLiveMutedRef.current) {
      toggleLiveMute();
      return;
    }
    // अगर AI बोल रहा है या सोच रहा है तो तुरंत Interrupt करके सुनना शुरू करे
    if (liveCallPhaseRef.current === 'speaking' || liveCallPhaseRef.current === 'thinking') {
      handleManualInterrupt();
      return;
    }
    // अगर यूज़र ने कुछ बोल दिया है और इंतज़ार नहीं करना चाहता, तो टैप पर तुरंत भेज दे
    const pendingPrompt = liveBufferTextRef.current.trim();
    if (pendingPrompt && !isLikelyAiEcho(pendingPrompt)) {
      clearLiveTimers();
      handleLiveCallTurn(pendingPrompt);
    }
  };

  const handleVoiceInput = () => {
    if (isLiveCallActive) {
      handleOrbTap();
      return;
    }
    try {
      const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!SpeechRecognition) {
        showToast('Use Chrome for voice input');
        return;
      }
      const recognition = new SpeechRecognition();
      recognition.lang = 'hi-IN';
      recognition.interimResults = false;
      setIsListening(true);
      recognition.onresult = (e) => {
        const spoken = String(e.results[0][0].transcript || '').trim();
        setIsListening(false);
        if (spoken) {
          setInput((prev) => (prev.trim() ? `${prev.trim()} ${spoken}` : spoken));
          setTimeout(() => {
            const el = inputTextareaRef.current;
            if (el) {
              el.focus();
              el.scrollTop = el.scrollHeight;
            }
          }, 50);
        }
      };
      recognition.onerror = () => setIsListening(false);
      recognition.onend = () => setIsListening(false);
      recognition.start();
    } catch {
      setIsListening(false);
    }
  };

  const handleSecretLogoTap = () => {
    tapCountRef.current += 1;
    if (tapTimerRef.current) clearTimeout(tapTimerRef.current);
    if (tapCountRef.current >= 10) {
      tapCountRef.current = 0;
      setShowAdminModal(true);
      return;
    }
    tapTimerRef.current = setTimeout(() => {
      tapCountRef.current = 0;
    }, 3500);
  };

  const fetchAdminStats = async (pwd = adminPassword) => {
    setAdminLoading(true);
    setAdminError('');
    try {
      const res = await fetch(ADMIN_API, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'stats', password: pwd })
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setAdminError(data.error || 'Wrong passcode, try again');
        setAdminAuthorized(false);
        setAdminShake(true);
        setTimeout(() => setAdminShake(false), 450);
      } else {
        setAdminAuthorized(true);
        setAdminData(data);
      }
    } catch {
      setAdminError('सर्वर से कनेक्ट नहीं हो सका');
    } finally {
      setAdminLoading(false);
    }
  };

  const handleDeleteSession = async (targetSessionId, e) => {
    e.stopPropagation();
    try {
      const res = await fetch(ADMIN_API, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'delete_session',
          password: adminPassword,
          sessionId: targetSessionId
        })
      });
      const data = await res.json();
      if (data.success) {
        showToast('Session deleted');
        if (expandedSessionId === targetSessionId) setExpandedSessionId(null);
        fetchAdminStats();
      }
    } catch {}
  };

  const handleCopyTranscript = async (session, e) => {
    e.stopPropagation();
    const lines = (session.conversation || []).map(
      (t) => `${t.role === 'user' ? session.visitorName || 'Visitor' : 'Vikash AI'}: ${t.text}`
    );
    await handleCopyMessage(session.sessionId, lines.join('\n\n'));
    showToast('Chat transcript copied!');
  };

  const handleDictateNote = () => {
    try {
      const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!SpeechRecognition) {
        showToast('वॉइस टाइपिंग के लिए Chrome ब्राउज़र का उपयोग करें');
        return;
      }
      const recognition = new SpeechRecognition();
      recognition.lang = 'hi-IN';
      recognition.interimResults = false;
      setIsNoteListening(true);
      recognition.onresult = (e) => {
        const spoken = String(e.results[0][0].transcript || '').trim();
        setIsNoteListening(false);
        if (spoken) {
          setNoteDraft((prev) => (prev.trim() ? `${prev.trim()} ${spoken}` : spoken));
          showToast('टेक्स्ट बॉक्स में लिख दिया गया — अब चेक करके Save करें');
        }
      };
      recognition.onerror = () => setIsNoteListening(false);
      recognition.onend = () => setIsNoteListening(false);
      recognition.start();
    } catch {
      setIsNoteListening(false);
    }
  };

  const handleSaveNoteToSupabase = async (e) => {
    e.preventDefault();
    const cleaned = noteDraft.trim();
    if (!cleaned || isSavingNote) return;

    setIsSavingNote(true);
    try {
      const payload = editingNoteId
        ? {
            action: 'update_note',
            password: adminPassword,
            id: editingNoteId,
            category: noteCategory,
            noteText: cleaned
          }
        : {
            action: 'save_note',
            password: adminPassword,
            category: noteCategory,
            noteText: cleaned
          };

      const res = await fetch(ADMIN_API, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        showToast(data.error || 'सेव करने में समस्या आई');
      } else {
        showToast(editingNoteId ? 'नोट अपडेट हो गया!' : 'AI Memory में सेव हो गया!');
        setNoteDraft('');
        setEditingNoteId(null);
        fetchAdminStats();
      }
    } catch {
      showToast('नेटवर्क एरर आया');
    } finally {
      setIsSavingNote(false);
    }
  };

  const handleDeleteNote = async (id) => {
    try {
      const res = await fetch(ADMIN_API, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'delete_note',
          password: adminPassword,
          id
        })
      });
      const data = await res.json();
      if (data.success) {
        if (editingNoteId === id) {
          setEditingNoteId(null);
          setNoteDraft('');
        }
        showToast('Note deleted');
        fetchAdminStats();
      }
    } catch {}
  };

  const canSend = input.trim().length > 0 && !isBusy;

  const filteredAdminSessions = (adminData?.recentSessions || []).filter((s) => {
    const q = adminSearch.trim().toLowerCase();
    if (!q) return true;
    const inMeta = `${s.sessionId} ${s.visitorName} ${s.deviceInfo} ${s.city}`.toLowerCase().includes(q);
    const inMsgs = (s.conversation || []).some((m) => String(m.text || '').toLowerCase().includes(q));
    return inMeta || inMsgs;
  });

  const selectedAdminSession =
    filteredAdminSessions.find((s) => s.sessionId === expandedSessionId) || null;

  return (
    <div className="fixed inset-0 bg-white flex flex-col h-[100dvh] w-screen overflow-hidden text-neutral-900 font-sans">
      {toastText && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[60] bg-neutral-900 text-white text-xs px-4 py-2 rounded-full shadow-md font-medium">
          {toastText}
        </div>
      )}

      <header className="flex-none flex items-center justify-between px-3 sm:px-5 py-3 bg-white border-b border-neutral-100 z-20">
        <div
          onClick={handleSecretLogoTap}
          className="flex items-center gap-2.5 min-w-0 cursor-pointer select-none"
          title="Vikash AI"
        >
          <div className="w-9 h-9 rounded-full bg-neutral-900 flex items-center justify-center overflow-hidden flex-shrink-0">
            {!avatarError ? (
              <img
                src={VIKASH_AVATAR_URL}
                alt="Vikash AI"
                onError={() => setAvatarError(true)}
                className="w-full h-full rounded-full object-cover"
              />
            ) : (
              <span className="text-sm font-bold text-white">V</span>
            )}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h1 className="text-[15px] font-semibold text-neutral-900 leading-tight truncate">Vikash AI</h1>
              {chatMode === 'recruiter' && (
                <span className="px-2 py-0.5 rounded-full bg-neutral-900 text-white text-[10px] font-medium">
                  Portfolio
                </span>
              )}
            </div>
            <p className="text-[11px] text-neutral-400 truncate">Personal Assistant</p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 flex-shrink-0">
          {/* Voice Selector Dropdown */}
          <div ref={voiceMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setShowVoiceMenu((prev) => !prev)}
              className="h-8 px-2.5 rounded-full bg-neutral-100 hover:bg-neutral-200/80 text-neutral-800 text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
              title="Change Voice"
            >
              <svg className="w-3.5 h-3.5 text-neutral-600 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="2"
                  d="M11 5L6 9H2v6h4l5 4V5zM15.54 8.46a5 5 0 010 7.07"
                />
              </svg>
              <span className="max-w-[92px] sm:max-w-[120px] truncate">{activeVoiceObj.label}</span>
              <svg
                className={`w-3 h-3 text-neutral-500 transition-transform ${showVoiceMenu ? 'rotate-180' : ''}`}
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.2" d="M19 9l-7 7-7-7" />
              </svg>
            </button>

            {showVoiceMenu && (
              <div className="absolute right-0 mt-2 w-52 bg-white rounded-2xl shadow-xl border border-neutral-200/90 py-1.5 z-50">
                <div className="px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-neutral-400 border-b border-neutral-100">
                  Select AI Voice
                </div>
                {VOICE_OPTIONS.map((v) => {
                  const isActive = v.id === selectedVoice;
                  return (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => handleSelectVoice(v.id)}
                      className={`w-full px-3 py-2 text-left flex items-center justify-between gap-2 transition-colors ${
                        isActive ? 'bg-neutral-100 text-neutral-900' : 'text-neutral-700 hover:bg-neutral-50'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold truncate">{v.label}</div>
                        <div className="text-[10px] text-neutral-400 truncate">{v.subtitle}</div>
                      </div>
                      {isActive && (
                        <svg className="w-4 h-4 text-neutral-900 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.2" d="M5 13l4 4L19 7" />
                        </svg>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={handleClearChat}
            className="w-9 h-9 rounded-full flex items-center justify-center text-neutral-600 hover:bg-neutral-100 active:bg-neutral-200 transition-colors"
            title="New chat"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="1.8"
                d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"
              />
            </svg>
          </button>
        </div>
      </header>

      <main
        ref={mainScrollRef}
        onScroll={handleFeedScroll}
        className="flex-1 overflow-y-auto px-4 py-5 space-y-6 max-w-3xl w-full mx-auto"
        style={{ scrollbarWidth: 'none' }}
      >
        {messages.map((msg) => {
          const isMsgStreaming = Boolean(msg.isStreaming || streamingMsgId === msg.id);
          return (
            <div key={msg.id} className={`w-full flex ${msg.sender === 'user' ? 'justify-end' : 'justify-start'}`}>
              {msg.sender === 'user' ? (
                <div className="max-w-[85%] sm:max-w-[75%] bg-neutral-100 rounded-[22px] px-4 py-3 text-[14.5px] leading-relaxed text-neutral-900">
                  <FormattedMessage text={msg.text} />
                </div>
              ) : msg.isError ? (
                <div className="max-w-[92%] sm:max-w-[80%] rounded-2xl border border-red-200 bg-red-50/60 px-4 py-3.5 text-sm text-neutral-800 space-y-2.5">
                  <div className="flex items-start gap-2.5">
                    <svg className="w-4 h-4 text-red-500 mt-0.5 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth="2"
                        d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                      />
                    </svg>
                    <div className="text-[13.5px] leading-relaxed">
                      <span className="font-semibold text-neutral-900">Something went wrong, please try again.</span>
                    </div>
                  </div>
                  {msg.retryPrompt && (
                    <button
                      type="button"
                      onClick={() => sendMessage(msg.retryPrompt, true)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-white hover:bg-neutral-50 text-neutral-800 border border-neutral-200 text-xs font-medium active:scale-95 transition-all"
                    >
                      <svg className="w-3.5 h-3.5 text-neutral-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth="2"
                          d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
                        />
                      </svg>
                      <span>Try again</span>
                    </button>
                  )}
                </div>
              ) : (
                <div className="max-w-[96%] sm:max-w-[88%] text-[14.5px] leading-relaxed text-neutral-900 space-y-2">
                  {msg.text ? (
                    <FormattedMessage text={msg.text} />
                  ) : (
                    <div className="flex items-center gap-1 py-2 px-1">
                      <span className="w-1.5 h-1.5 rounded-full bg-neutral-400 animate-bounce" />
                      <span
                        className="w-1.5 h-1.5 rounded-full bg-neutral-400 animate-bounce"
                        style={{ animationDelay: '0.15s' }}
                      />
                      <span
                        className="w-1.5 h-1.5 rounded-full bg-neutral-400 animate-bounce"
                        style={{ animationDelay: '0.3s' }}
                      />
                    </div>
                  )}

                  {!isMsgStreaming && String(msg.text || '').trim().length > 0 && (
                    <div className="flex items-center gap-2 pt-0.5">
                      <button
                        type="button"
                        onClick={() => handleCopyMessage(msg.id, msg.text)}
                        className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-800 hover:bg-neutral-100 transition-colors"
                        aria-label="Copy"
                      >
                        {copiedMsgId === msg.id ? (
                          <svg className="w-4 h-4 text-emerald-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.2" d="M5 13l4 4L19 7" />
                          </svg>
                        ) : (
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              strokeWidth="1.9"
                              d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z"
                            />
                          </svg>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleSpeakMessage(msg.id, msg.text)}
                        className={`p-1.5 rounded-lg hover:bg-neutral-100 transition-colors ${
                          speakingMsgId === msg.id || loadingAudioMsgId === msg.id
                            ? 'text-neutral-900'
                            : 'text-neutral-400 hover:text-neutral-800'
                        }`}
                        aria-label={speakingMsgId === msg.id ? 'Stop' : 'Speak'}
                      >
                        {loadingAudioMsgId === msg.id ? (
                          <svg className="w-4 h-4 animate-spin text-neutral-700" fill="none" viewBox="0 0 24 24">
                            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" />
                            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z" />
                          </svg>
                        ) : speakingMsgId === msg.id ? (
                          <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
                            <rect x="6" y="6" width="12" height="12" rx="2" />
                          </svg>
                        ) : (
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              strokeWidth="1.9"
                              d="M11 5L6 9H2v6h4l5 4V5zM15.54 8.46a5 5 0 010 7.07M19.07 4.93a10 10 0 010 14.14"
                            />
                          </svg>
                        )}
                      </button>
                    </div>
                  )}

                  {!isMsgStreaming && msg.showLeadCard && (
                    <ConnectLeadCard
                      whatsappNumber={msg.whatsappNumber}
                      defaultName={visitorName}
                      onSubmitted={(url, purpose) => trackClick('lead_whatsapp', `Lead: ${purpose}`, url)}
                    />
                  )}

                  {!isMsgStreaming && (
                    <LinkPreviewList
                      text={msg.text}
                      richPreviews={msg.richPreviews}
                      recommendedProjects={msg.recommendedProjects}
                      onLinkClick={(label, url) => trackClick('link_preview', label, url)}
                    />
                  )}

                  {!isMsgStreaming && Array.isArray(msg.actionButtons) && msg.actionButtons.length > 0 && (
                    <div className="pt-1 flex flex-wrap items-center gap-2">
                      {msg.actionButtons.map((btn, bIdx) => (
                        <a
                          key={bIdx}
                          href={btn.href}
                          target={String(btn.href || '').startsWith('tel:') ? undefined : '_blank'}
                          rel={String(btn.href || '').startsWith('tel:') ? undefined : 'noopener noreferrer'}
                          onClick={() => trackClick('social_link', btn.label, btn.href)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-neutral-100 hover:bg-neutral-200/80 text-neutral-800 text-xs font-medium transition-colors"
                        >
                          <ActionChipIcon type={btn.type} />
                          <span>{btn.label}</span>
                        </a>
                      ))}
                    </div>
                  )}

                  {!isMsgStreaming && Array.isArray(msg.recommendedProjects) && msg.recommendedProjects.length > 0 && (
                    <div className="pt-1.5 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {msg.recommendedProjects.map((proj) => (
                        <div
                          key={proj.id || proj.name}
                          className="p-3 rounded-2xl bg-neutral-50 border border-neutral-200/90 space-y-2 flex flex-col justify-between"
                        >
                          <div className="space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <h4 className="text-xs font-semibold text-neutral-900 truncate">{proj.name}</h4>
                              {Number(proj.stars) > 0 && (
                                <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-amber-50 text-amber-700 font-medium flex-shrink-0">
                                  ★ {proj.stars}
                                </span>
                              )}
                            </div>
                            <p className="text-[11.5px] text-neutral-600 leading-relaxed line-clamp-2">
                              {proj.description}
                            </p>
                            {Array.isArray(proj.tags) && proj.tags.length > 0 && (
                              <div className="flex flex-wrap gap-1 pt-0.5">
                                {proj.tags.map((tag, tIdx) => (
                                  <span
                                    key={tIdx}
                                    className="px-2 py-0.5 rounded-full bg-white border border-neutral-200 text-[10px] text-neutral-600"
                                  >
                                    {tag}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                          <div className="flex items-center gap-2 pt-1">
                            {proj.githubUrl && (
                              <a
                                href={proj.githubUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={() => trackClick('project_github', `${proj.name} (GitHub)`, proj.githubUrl)}
                                className="flex-1 text-center py-1.5 rounded-xl bg-white hover:bg-neutral-100 border border-neutral-200 text-[11px] font-medium text-neutral-800 transition-colors"
                              >
                                GitHub ↗
                              </a>
                            )}
                            {proj.liveUrl && (
                              <a
                                href={proj.liveUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={() => trackClick('project_live', `${proj.name} (Live)`, proj.liveUrl)}
                                className="flex-1 text-center py-1.5 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-[11px] font-medium text-white transition-colors"
                              >
                                Live Demo ↗
                              </a>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}

        {isLoading && (
          <div className="flex justify-start">
            <div className="flex items-center gap-1 py-2 px-1">
              <span className="w-1.5 h-1.5 rounded-full bg-neutral-400 animate-bounce" />
              <span
                className="w-1.5 h-1.5 rounded-full bg-neutral-400 animate-bounce"
                style={{ animationDelay: '0.15s' }}
              />
              <span
                className="w-1.5 h-1.5 rounded-full bg-neutral-400 animate-bounce"
                style={{ animationDelay: '0.3s' }}
              />
            </div>
          </div>
        )}

        {!isBusy && !isLiveCallActive && chips.length > 0 && messages.length <= 2 && (
          <div className="flex flex-wrap gap-2 pt-1">
            {chips.map((chip, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => sendMessage(chip)}
                className="px-3.5 py-2 rounded-2xl bg-neutral-100 hover:bg-neutral-200/80 text-neutral-800 text-xs font-medium transition-colors text-left"
              >
                {chip}
              </button>
            ))}
          </div>
        )}

        <div ref={messagesEndRef} />
      </main>

      <footer className="flex-none px-3 sm:px-4 pt-2 pb-4 bg-white max-w-3xl w-full mx-auto space-y-2">
        {isLiveCallActive && (
          <div className="relative flex flex-col items-center justify-center pt-2 pb-3 select-none">
            <style>{`
              @keyframes vkOrbFloat {
                0%, 100% { transform: translateY(0px) scale(1); }
                50% { transform: translateY(-4px) scale(1.025); }
              }
              @keyframes vkCloudDriftA {
                0% { transform: translate(-18%, -12%) rotate(0deg) scale(1.05); }
                50% { transform: translate(16%, 10%) rotate(180deg) scale(1.22); }
                100% { transform: translate(-18%, -12%) rotate(360deg) scale(1.05); }
              }
              @keyframes vkCloudDriftB {
                0% { transform: translate(20%, 18%) rotate(360deg) scale(1.18); }
                50% { transform: translate(-16%, -10%) rotate(180deg) scale(0.95); }
                100% { transform: translate(20%, 18%) rotate(0deg) scale(1.18); }
              }
              @keyframes vkOrbPulseRing {
                0% { transform: scale(0.92); opacity: 0.65; }
                100% { transform: scale(1.48); opacity: 0; }
              }
              @keyframes vkSpeakBreath {
                0%, 100% { transform: scale(1); }
                35% { transform: scale(1.07); }
                65% { transform: scale(0.97); }
              }
              .vk-orb-float { animation: vkOrbFloat 4.2s ease-in-out infinite; }
              .vk-orb-speak { animation: vkSpeakBreath 1.5s ease-in-out infinite; }
              .vk-cloud-a { animation: vkCloudDriftA 7.5s linear infinite; }
              .vk-cloud-b { animation: vkCloudDriftB 9.5s linear infinite; }
              .vk-cloud-fast-a { animation: vkCloudDriftA 3.4s linear infinite; }
              .vk-cloud-fast-b { animation: vkCloudDriftB 4.4s linear infinite; }
              .vk-ring-1 { animation: vkOrbPulseRing 2.1s cubic-bezier(0.2, 0.7, 0.3, 1) infinite; }
              .vk-ring-2 { animation: vkOrbPulseRing 2.1s cubic-bezier(0.2, 0.7, 0.3, 1) 0.9s infinite; }
            `}</style>

            {/* Minimal Calm Status */}
            <div className="mb-3 flex flex-col items-center gap-1 max-w-[85%]">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-medium tracking-wide text-neutral-500">
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    isLiveMuted
                      ? 'bg-neutral-400'
                      : liveCallPhase === 'listening'
                      ? 'bg-sky-500 animate-pulse'
                      : liveCallPhase === 'thinking'
                      ? 'bg-violet-500 animate-pulse'
                      : 'bg-blue-600 animate-ping'
                  }`}
                />
                <span>
                  {isLiveMuted
                    ? 'Muted'
                    : liveCallPhase === 'listening'
                    ? 'Listening'
                    : liveCallPhase === 'thinking'
                    ? 'Thinking'
                    : 'Speaking'}
                </span>
              </div>
              {liveInterimText && !isLiveMuted && (
                <p className="text-xs text-neutral-400 text-center line-clamp-1 px-3">
                  {liveInterimText}
                </p>
              )}
            </div>

            {/* Center Misty Orb + Side Mute & End Controls */}
            <div className="flex items-center justify-center gap-6">
              {/* Left: Mute / Unmute Button */}
              <button
                type="button"
                onClick={toggleLiveMute}
                className={`w-11 h-11 rounded-full flex items-center justify-center border shadow-sm active:scale-95 transition-all ${
                  isLiveMuted
                    ? 'bg-amber-500 border-amber-500 text-white'
                    : 'bg-neutral-100 hover:bg-neutral-200/80 border-neutral-200/80 text-neutral-700'
                }`}
                title={isLiveMuted ? 'Unmute Mic' : 'Mute Mic'}
                aria-label={isLiveMuted ? 'Unmute Mic' : 'Mute Mic'}
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  {isLiveMuted ? (
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth="2"
                      d="M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15zM17 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2"
                    />
                  ) : (
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth="2"
                      d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z"
                    />
                  )}
                </svg>
              </button>

              {/* Center: Big Creative Misty / Cloudy Tap-to-Interrupt Orb */}
              <div className="relative flex items-center justify-center">
                {/* Soft Misty Outer Aura */}
                <div
                  className={`absolute inset-0 rounded-full blur-2xl transition-all duration-500 pointer-events-none ${
                    isLiveMuted
                      ? 'bg-neutral-400/25 scale-95'
                      : liveCallPhase === 'speaking'
                      ? 'bg-sky-400/55 scale-125'
                      : liveCallPhase === 'thinking'
                      ? 'bg-indigo-400/50 scale-115'
                      : 'bg-sky-300/45 scale-110'
                  }`}
                />

                {/* Expanding Ripple Waves while Speaking or Listening */}
                {!isLiveMuted && (liveCallPhase === 'speaking' || liveCallPhase === 'listening') && (
                  <>
                    <span
                      className={`vk-ring-1 absolute w-24 h-24 rounded-full border-2 pointer-events-none ${
                        liveCallPhase === 'speaking' ? 'border-sky-400/60' : 'border-sky-300/45'
                      }`}
                    />
                    <span
                      className={`vk-ring-2 absolute w-24 h-24 rounded-full border pointer-events-none ${
                        liveCallPhase === 'speaking' ? 'border-blue-400/50' : 'border-sky-200/40'
                      }`}
                    />
                  </>
                )}

                <button
                  type="button"
                  onClick={handleOrbTap}
                  aria-label="Tap to interrupt or speak"
                  title={
                    liveCallPhase === 'speaking' || liveCallPhase === 'thinking'
                      ? 'Tap to Interrupt'
                      : 'Tap to Send / Speak'
                  }
                  className={`relative w-24 h-24 rounded-full overflow-hidden cursor-pointer active:scale-90 transition-transform duration-200 focus:outline-none shadow-[0_10px_35px_-5px_rgba(56,189,248,0.55)] ring-2 ring-white/80 ${
                    isLiveMuted
                      ? ''
                      : liveCallPhase === 'speaking'
                      ? 'vk-orb-speak'
                      : 'vk-orb-float'
                  }`}
                  style={{
                    background: isLiveMuted
                      ? 'radial-gradient(circle at 30% 25%, #e5e7eb 0%, #9ca3af 55%, #4b5563 100%)'
                      : liveCallPhase === 'thinking'
                      ? 'radial-gradient(circle at 30% 25%, #e0e7ff 0%, #818cf8 48%, #4f46e5 100%)'
                      : liveCallPhase === 'speaking'
                      ? 'radial-gradient(circle at 30% 20%, #f0f9ff 0%, #38bdf8 45%, #2563eb 100%)'
                      : 'radial-gradient(circle at 35% 22%, #ffffff 0%, #7dd3fc 42%, #3b82f6 100%)'
                  }}
                >
                  {/* Misty Drifting Cloud Layer 1 */}
                  <span
                    className={`pointer-events-none absolute -inset-4 rounded-full blur-md opacity-90 ${
                      liveCallPhase === 'speaking' || liveCallPhase === 'thinking'
                        ? 'vk-cloud-fast-a'
                        : 'vk-cloud-a'
                    }`}
                    style={{
                      background: isLiveMuted
                        ? 'radial-gradient(circle at 40% 60%, rgba(255,255,255,0.65) 0%, rgba(209,213,219,0.2) 55%, transparent 75%)'
                        : liveCallPhase === 'thinking'
                        ? 'radial-gradient(circle at 35% 65%, rgba(255,255,255,0.85) 0%, rgba(196,181,253,0.6) 45%, transparent 72%)'
                        : 'radial-gradient(circle at 35% 65%, rgba(255,255,255,0.95) 0%, rgba(224,242,254,0.75) 42%, transparent 72%)'
                    }}
                  />

                  {/* Misty Drifting Cloud Layer 2 */}
                  <span
                    className={`pointer-events-none absolute -inset-3 rounded-full blur-lg opacity-80 ${
                      liveCallPhase === 'speaking' || liveCallPhase === 'thinking'
                        ? 'vk-cloud-fast-b'
                        : 'vk-cloud-b'
                    }`}
                    style={{
                      background: isLiveMuted
                        ? 'radial-gradient(circle at 70% 35%, rgba(255,255,255,0.45) 0%, transparent 65%)'
                        : liveCallPhase === 'thinking'
                        ? 'radial-gradient(circle at 70% 30%, rgba(103,232,249,0.75) 0%, rgba(99,102,241,0.35) 50%, transparent 72%)'
                        : 'radial-gradient(circle at 70% 35%, rgba(255,255,255,0.85) 0%, rgba(56,189,248,0.5) 48%, transparent 72%)'
                    }}
                  />

                  {/* Soft Frosted Mist Glass Rim */}
                  <span
                    className="pointer-events-none absolute inset-0 rounded-full"
                    style={{
                      boxShadow:
                        'inset 0 6px 14px rgba(255,255,255,0.75), inset 0 -10px 18px rgba(30,64,175,0.32)'
                    }}
                  />

                  {/* Subtle Center Stop Indicator (No Clutter Text) */}
                  {(liveCallPhase === 'speaking' || liveCallPhase === 'thinking') && !isLiveMuted && (
                    <span className="relative z-10 flex items-center justify-center drop-shadow-[0_1px_4px_rgba(0,0,0,0.35)]">
                      <span className="w-3.5 h-3.5 rounded-[3px] bg-white/90" />
                    </span>
                  )}
                </button>
              </div>

              {/* Right: End Live Call Button */}
              <button
                type="button"
                onClick={stopLiveCall}
                className="w-11 h-11 rounded-full bg-neutral-900 hover:bg-red-600 text-white flex items-center justify-center shadow-sm active:scale-95 transition-all"
                title="End Live Call"
                aria-label="End Live Call"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.2" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (canSend) sendMessage(input);
          }}
          className="flex items-end gap-1.5 bg-neutral-100 rounded-[26px] p-1.5"
        >
          <button
            type="button"
            onClick={handleVoiceInput}
            className={`w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 transition-colors ${
              isListening ? 'bg-neutral-900 text-white animate-pulse' : 'text-neutral-500 hover:text-neutral-900'
            }`}
            aria-label="Voice Input"
            title="Voice Input"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="1.8"
                d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z"
              />
            </svg>
          </button>

          <textarea
            ref={inputTextareaRef}
            rows={1}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                if (canSend) sendMessage(input);
              }
            }}
            placeholder={
              isLiveCallActive
                ? 'Live call active...'
                : isListening
                ? 'Listening...'
                : 'Ask anything...'
            }
            className="flex-1 bg-transparent py-2 px-1 text-sm leading-5 text-neutral-900 placeholder-neutral-400 focus:outline-none border-0 resize-none max-h-[76px]"
            autoComplete="off"
          />

          <button
            type="button"
            onClick={() => (isLiveCallActive ? stopLiveCall() : startLiveCall())}
            className={`w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 transition-all cursor-pointer active:scale-95 ${
              isLiveCallActive
                ? 'bg-neutral-900 text-white animate-pulse'
                : 'bg-white text-neutral-700 hover:bg-neutral-200/80 border border-neutral-200/90'
            }`}
            aria-label={isLiveCallActive ? 'End Live Call' : 'Start Live Voice Call'}
            title={isLiveCallActive ? 'End Live Call' : 'Start Live Voice Call'}
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2.1"
                d="M4 10v4m4-7v10m4-13v16m4-13v10m4-7v4"
              />
            </svg>
          </button>

          {isBusy ? (
            <button
              type="button"
              onClick={handleStopGenerating}
              className="w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 bg-neutral-900 text-white cursor-pointer active:scale-95 transition-all"
              aria-label="Stop generating"
              title="Stop generating"
            >
              <svg className="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 24 24">
                <rect x="6" y="6" width="12" height="12" rx="2" />
              </svg>
            </button>
          ) : (
            <button
              type="submit"
              disabled={!canSend}
              className={`w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 transition-all ${
                canSend
                  ? 'bg-neutral-900 text-white cursor-pointer active:scale-95'
                  : 'bg-neutral-200 text-neutral-400 cursor-not-allowed'
              }`}
              aria-label="Send"
              title="Send"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.2" d="M5 12h14M12 5l7 7-7 7" />
              </svg>
            </button>
          )}
        </form>
      </footer>

      {showAdminModal && (
        <div className="fixed inset-0 bg-black/55 backdrop-blur-sm z-50 flex items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full h-[100dvh] sm:h-[92dvh] sm:max-w-6xl sm:rounded-3xl shadow-2xl border border-neutral-200 flex flex-col overflow-hidden">
            {/* Spacious Header */}
            <div className="flex-none flex items-center justify-between gap-4 px-5 sm:px-7 py-4 border-b border-neutral-200/80 bg-white">
              <div className="min-w-0">
                <h2 className="font-semibold text-neutral-900 text-base sm:text-lg tracking-tight truncate">
                  Vikash AI — Admin Dashboard
                </h2>
                <p className="text-xs text-neutral-500 mt-0.5 truncate">
                  {adminAuthorized
                    ? 'Monitor visitor conversations, analytics & live AI memory'
                    : 'Private Access'}
                </p>
              </div>
              <div className="flex items-center gap-2 flex-shrink-0">
                {adminAuthorized && (
                  <button
                    type="button"
                    onClick={() => fetchAdminStats()}
                    disabled={adminLoading}
                    className="px-3.5 py-2 rounded-xl bg-neutral-100 hover:bg-neutral-200/80 text-neutral-800 text-xs font-medium transition-colors disabled:opacity-50"
                  >
                    {adminLoading ? 'Refreshing...' : 'Refresh'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowAdminModal(false)}
                  aria-label="Close Admin Dashboard"
                  className="w-9 h-9 rounded-full bg-neutral-100 hover:bg-neutral-200 text-neutral-600 hover:text-neutral-900 flex items-center justify-center text-xl font-medium transition-colors"
                >
                  &times;
                </button>
              </div>
            </div>

            {/* Clean Navigation Tabs */}
            {adminAuthorized && (
              <div className="flex-none flex items-center gap-2 px-5 sm:px-7 pt-2.5 border-b border-neutral-200/80 bg-neutral-50/70">
                <button
                  type="button"
                  onClick={() => setAdminTab('analytics')}
                  className={`px-4 py-2.5 text-xs sm:text-sm font-semibold border-b-2 transition-colors ${
                    adminTab === 'analytics'
                      ? 'border-neutral-900 text-neutral-900'
                      : 'border-transparent text-neutral-500 hover:text-neutral-800'
                  }`}
                >
                  Visitor Chats & Analytics
                </button>
                <button
                  type="button"
                  onClick={() => setAdminTab('knowledge')}
                  className={`px-4 py-2.5 text-xs sm:text-sm font-semibold border-b-2 transition-colors ${
                    adminTab === 'knowledge'
                      ? 'border-neutral-900 text-neutral-900'
                      : 'border-transparent text-neutral-500 hover:text-neutral-800'
                  }`}
                >
                  AI Memory ({(adminData?.customNotes || []).length})
                </button>
              </div>
            )}

            {/* Main Workspace */}
            <div className="flex-1 min-h-0 overflow-hidden flex flex-col bg-neutral-50/40">
              {!adminAuthorized ? (
                <div className="flex-1 flex items-center justify-center p-6">
                  <style>{`
                    @keyframes vkPassShake {
                      0%, 100% { transform: translateX(0); }
                      20% { transform: translateX(-7px); }
                      40% { transform: translateX(7px); }
                      60% { transform: translateX(-5px); }
                      80% { transform: translateX(5px); }
                    }
                    .vk-pass-shake { animation: vkPassShake 0.38s ease-in-out; }
                  `}</style>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      fetchAdminStats();
                    }}
                    className={`w-full max-w-sm bg-white p-7 sm:p-8 rounded-3xl border border-neutral-200/90 shadow-lg space-y-5 text-center ${
                      adminShake ? 'vk-pass-shake' : ''
                    }`}
                  >
                    <div className="flex flex-col items-center space-y-3">
                      <div className="relative">
                        <div className="w-16 h-16 rounded-full bg-neutral-900 overflow-hidden ring-4 ring-neutral-100 shadow-sm flex items-center justify-center">
                          {!avatarError ? (
                            <img
                              src={VIKASH_AVATAR_URL}
                              alt="Vikash"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <span className="text-xl font-bold text-white">V</span>
                          )}
                        </div>
                        <span className="absolute -bottom-0.5 -right-0.5 w-6 h-6 rounded-full bg-neutral-900 text-white flex items-center justify-center ring-2 ring-white">
                          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              strokeWidth="2.2"
                              d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"
                            />
                          </svg>
                        </span>
                      </div>
                      <div className="space-y-1">
                        <h3 className="text-lg font-semibold text-neutral-900 tracking-tight">
                          Welcome back, Vikash
                        </h3>
                        <p className="text-xs text-neutral-500">Enter your passcode to continue</p>
                      </div>
                    </div>

                    <div className="relative">
                      <input
                        type={showAdminPwd ? 'text' : 'password'}
                        value={adminPassword}
                        onChange={(e) => {
                          setAdminPassword(e.target.value);
                          if (adminError) setAdminError('');
                        }}
                        placeholder="Passcode"
                        className="w-full pl-4 pr-11 py-3.5 rounded-2xl bg-neutral-100 text-sm text-neutral-900 placeholder-neutral-400 focus:outline-none focus:bg-white focus:ring-2 focus:ring-neutral-900/15 border border-transparent focus:border-neutral-300 transition-all"
                        autoFocus
                      />
                      <button
                        type="button"
                        onClick={() => setShowAdminPwd((prev) => !prev)}
                        aria-label={showAdminPwd ? 'Hide passcode' : 'Show passcode'}
                        className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-neutral-400 hover:text-neutral-800 transition-colors"
                      >
                        {showAdminPwd ? (
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              strokeWidth="2"
                              d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21"
                            />
                          </svg>
                        ) : (
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              strokeWidth="2"
                              d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"
                            />
                            <path
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              strokeWidth="2"
                              d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"
                            />
                          </svg>
                        )}
                      </button>
                    </div>

                    {adminError && <p className="text-xs text-red-500 font-medium">{adminError}</p>}

                    <button
                      type="submit"
                      disabled={adminLoading || !adminPassword.trim()}
                      className="w-full py-3.5 rounded-2xl bg-neutral-900 hover:bg-neutral-800 active:scale-[0.98] text-white text-sm font-semibold disabled:opacity-40 transition-all shadow-sm"
                    >
                      {adminLoading ? 'Unlocking...' : 'Unlock'}
                    </button>
                  </form>
                </div>
              ) : adminTab === 'knowledge' ? (
                <div className="flex-1 overflow-y-auto p-5 sm:p-7">
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 max-w-6xl mx-auto">
                    {/* Left: Add / Edit Knowledge Form */}
                    <form
                      onSubmit={handleSaveNoteToSupabase}
                      className="lg:col-span-5 p-5 sm:p-6 rounded-2xl bg-white border border-neutral-200/90 shadow-sm space-y-4 h-fit"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-neutral-900">
                          {editingNoteId ? 'Edit Saved Note' : 'Add Live Update to AI'}
                        </span>
                        <select
                          value={noteCategory}
                          onChange={(e) => setNoteCategory(e.target.value)}
                          className="px-3 py-1.5 rounded-xl bg-neutral-100 border border-neutral-200 text-xs font-medium text-neutral-800 focus:outline-none"
                        >
                          <option value="Project / Update">Project / Update</option>
                          <option value="Achievement / Award">Achievement / Award</option>
                          <option value="Skill / Tech">Skill / Tech</option>
                          <option value="Education / College">Education / College</option>
                          <option value="Personal / Contact">Personal / Contact</option>
                        </select>
                      </div>

                      <textarea
                        rows={6}
                        value={noteDraft}
                        onChange={(e) => setNoteDraft(e.target.value)}
                        placeholder={
                          isNoteListening
                            ? 'Listening... text will appear here before saving...'
                            : 'Type or dictate a new update for Vikash AI...'
                        }
                        className="w-full p-3.5 rounded-xl bg-neutral-50 border border-neutral-200 text-sm text-neutral-900 leading-relaxed focus:outline-none focus:bg-white focus:border-neutral-400 transition-colors"
                      />

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <button
                          type="button"
                          onClick={handleDictateNote}
                          className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs font-semibold transition-all ${
                            isNoteListening
                              ? 'bg-neutral-900 text-white animate-pulse'
                              : 'bg-neutral-100 hover:bg-neutral-200 text-neutral-800'
                          }`}
                        >
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              strokeWidth="2"
                              d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z"
                            />
                          </svg>
                          <span>{isNoteListening ? 'Listening...' : 'Voice Type'}</span>
                        </button>

                        <div className="flex items-center gap-2">
                          {editingNoteId && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingNoteId(null);
                                setNoteDraft('');
                              }}
                              className="px-3.5 py-2.5 rounded-xl bg-neutral-100 hover:bg-neutral-200 text-neutral-700 text-xs font-medium"
                            >
                              Cancel
                            </button>
                          )}
                          <button
                            type="submit"
                            disabled={!noteDraft.trim() || isSavingNote}
                            className="px-5 py-2.5 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-white text-xs font-semibold disabled:opacity-40 transition-colors"
                          >
                            {isSavingNote ? 'Saving...' : editingNoteId ? 'Update Note' : 'Save Note'}
                          </button>
                        </div>
                      </div>
                    </form>

                    {/* Right: Saved Notes List */}
                    <div className="lg:col-span-7 space-y-3.5">
                      <div className="flex items-center justify-between">
                        <h3 className="text-sm font-semibold text-neutral-800">
                          Saved Live Knowledge ({(adminData?.customNotes || []).length})
                        </h3>
                      </div>
                      {(adminData?.customNotes || []).length === 0 ? (
                        <div className="p-10 rounded-2xl bg-white border border-neutral-200/80 text-center text-sm text-neutral-400">
                          No custom notes saved yet. Add your first live update on the left.
                        </div>
                      ) : (
                        <div className="space-y-3">
                          {(adminData?.customNotes || []).map((n) => (
                            <div
                              key={n.id}
                              className="p-4 sm:p-5 rounded-2xl bg-white border border-neutral-200/90 shadow-sm space-y-2.5"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="px-2.5 py-1 rounded-full bg-neutral-100 text-neutral-700 text-[11px] font-semibold">
                                  {n.category || 'General'}
                                </span>
                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingNoteId(n.id);
                                      setNoteCategory(n.category || 'Project / Update');
                                      setNoteDraft(n.note_text || '');
                                    }}
                                    className="px-3 py-1 rounded-lg bg-neutral-100 hover:bg-neutral-200 text-xs font-medium text-neutral-700"
                                  >
                                    Edit
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteNote(n.id)}
                                    className="px-3 py-1 rounded-lg bg-red-50 hover:bg-red-100 text-xs font-medium text-red-600"
                                  >
                                    Delete
                                  </button>
                                </div>
                              </div>
                              <p className="text-sm text-neutral-800 leading-relaxed whitespace-pre-wrap">
                                {n.note_text}
                              </p>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex-1 min-h-0 flex flex-col overflow-hidden p-4 sm:p-6 gap-5">
                  {/* Top Overview Strip (Hidden on mobile when reading a specific chat so chat gets full height) */}
                  <div className={`${selectedAdminSession ? 'hidden lg:block' : 'block'} flex-none space-y-3.5`}>
                    <div className="grid grid-cols-3 gap-3 sm:gap-4">
                      <div className="p-4 rounded-2xl bg-white border border-neutral-200/90 shadow-sm">
                        <div className="text-xs text-neutral-500 font-medium">Visitors</div>
                        <div className="text-xl sm:text-2xl font-bold text-neutral-900 mt-1">
                          {adminData?.stats?.totalSessions ?? 0}
                        </div>
                      </div>
                      <div className="p-4 rounded-2xl bg-white border border-neutral-200/90 shadow-sm">
                        <div className="text-xs text-neutral-500 font-medium">Total Chats</div>
                        <div className="text-xl sm:text-2xl font-bold text-neutral-900 mt-1">
                          {adminData?.stats?.totalMessages ?? 0}
                        </div>
                      </div>
                      <div className="p-4 rounded-2xl bg-white border border-neutral-200/90 shadow-sm">
                        <div className="text-xs text-neutral-500 font-medium">Link Clicks</div>
                        <div className="text-xl sm:text-2xl font-bold text-neutral-900 mt-1">
                          {adminData?.stats?.totalClicks ?? 0}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {Object.entries(adminData?.integrations || {}).map(([name, ok]) => (
                        <span
                          key={name}
                          className={`px-2.5 py-1 rounded-full text-[11px] font-medium ${
                            ok
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/80'
                              : 'bg-red-50 text-red-600 border border-red-200/80'
                          }`}
                        >
                          {ok ? '●' : '○'} {name.toUpperCase()}
                        </span>
                      ))}
                      {(adminData?.stats?.topTopics || []).slice(0, 4).map((t, i) => (
                        <span
                          key={`tp-${i}`}
                          className="px-2.5 py-1 rounded-full bg-white border border-neutral-200/90 text-[11px] text-neutral-700"
                        >
                          {t.topic}: <strong>{t.count}</strong>
                        </span>
                      ))}
                    </div>
                  </div>

                  {/* Spacious Split-Pane Chat Monitor */}
                  <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-5 overflow-hidden">
                    {/* Left Column: Session List */}
                    <div
                      className={`${
                        selectedAdminSession ? 'hidden lg:flex' : 'flex'
                      } lg:col-span-5 flex-col min-h-0 bg-white rounded-2xl border border-neutral-200/90 shadow-sm overflow-hidden`}
                    >
                      <div className="flex-none p-4 border-b border-neutral-100 space-y-3">
                        <div className="flex items-center justify-between">
                          <h3 className="text-sm font-semibold text-neutral-900">
                            Sessions ({filteredAdminSessions.length})
                          </h3>
                        </div>
                        <input
                          type="text"
                          value={adminSearch}
                          onChange={(e) => setAdminSearch(e.target.value)}
                          placeholder="Search visitor, city, or message..."
                          className="w-full px-3.5 py-2.5 rounded-xl bg-neutral-100 text-xs sm:text-sm text-neutral-900 placeholder-neutral-400 focus:outline-none focus:ring-2 focus:ring-neutral-900/10"
                        />
                      </div>

                      <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
                        {filteredAdminSessions.length === 0 ? (
                          <div className="py-12 text-center text-xs text-neutral-400">
                            No matching sessions found.
                          </div>
                        ) : (
                          filteredAdminSessions.map((s) => {
                            const isSelected = expandedSessionId === s.sessionId;
                            return (
                              <div
                                key={s.sessionId}
                                onClick={() => setExpandedSessionId(s.sessionId)}
                                className={`p-3.5 rounded-2xl border cursor-pointer transition-all space-y-1.5 ${
                                  isSelected
                                    ? 'bg-neutral-900 text-white border-neutral-900 shadow-sm'
                                    : 'bg-neutral-50/80 hover:bg-neutral-100 text-neutral-900 border-neutral-200/80'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <div className="flex items-center gap-2 min-w-0">
                                    {s.isActiveNow && (
                                      <span
                                        className="w-2 h-2 rounded-full bg-emerald-500 flex-shrink-0"
                                        title="Active Now"
                                      />
                                    )}
                                    <span className="font-semibold text-xs sm:text-sm truncate">
                                      {s.visitorName && s.visitorName !== 'Visitor'
                                        ? s.visitorName
                                        : s.sessionId}
                                    </span>
                                  </div>
                                  <span
                                    className={`text-[11px] px-2 py-0.5 rounded-full flex-shrink-0 ${
                                      isSelected
                                        ? 'bg-white/15 text-neutral-100'
                                        : 'bg-white border border-neutral-200 text-neutral-600'
                                    }`}
                                  >
                                    {s.messageCount} msgs
                                  </span>
                                </div>

                                <div
                                  className={`text-[11px] truncate ${
                                    isSelected ? 'text-neutral-300' : 'text-neutral-400'
                                  }`}
                                >
                                  {s.deviceInfo || 'Unknown Device'} {s.city ? `• ${s.city}` : ''}
                                </div>

                                {s.lastUserMessage && (
                                  <p
                                    className={`text-xs line-clamp-2 leading-relaxed pt-0.5 ${
                                      isSelected ? 'text-neutral-200' : 'text-neutral-700'
                                    }`}
                                  >
                                    {s.lastUserMessage}
                                  </p>
                                )}
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>

                    {/* Right Column: Spacious Full-Height Chat Transcript Reader (Auto-Scrolls to Latest) */}
                    <div
                      className={`${
                        selectedAdminSession ? 'flex' : 'hidden lg:flex'
                      } lg:col-span-7 flex-col min-h-0 bg-white rounded-2xl border border-neutral-200/90 shadow-sm overflow-hidden`}
                    >
                      {!selectedAdminSession ? (
                        <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-2">
                          <div className="w-12 h-12 rounded-2xl bg-neutral-100 flex items-center justify-center text-neutral-400">
                            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                strokeWidth="1.8"
                                d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z"
                              />
                            </svg>
                          </div>
                          <p className="text-sm font-medium text-neutral-700">Select a visitor session</p>
                          <p className="text-xs text-neutral-400 max-w-xs">
                            Click any session on the left to read the full conversation starting from the latest message.
                          </p>
                        </div>
                      ) : (
                        <>
                          {/* Selected Session Header */}
                          <div className="flex-none flex items-center justify-between gap-3 px-4 sm:px-5 py-3.5 border-b border-neutral-100 bg-neutral-50/70">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <button
                                type="button"
                                onClick={() => setExpandedSessionId(null)}
                                className="lg:hidden px-2.5 py-1.5 rounded-xl bg-white border border-neutral-200 text-xs font-medium text-neutral-700 flex-shrink-0"
                              >
                                &larr; Back
                              </button>
                              <div className="min-w-0">
                                <div className="font-semibold text-sm text-neutral-900 truncate">
                                  {selectedAdminSession.visitorName &&
                                  selectedAdminSession.visitorName !== 'Visitor'
                                    ? `${selectedAdminSession.visitorName} (${selectedAdminSession.sessionId})`
                                    : selectedAdminSession.sessionId}
                                </div>
                                <div className="text-[11px] text-neutral-500 truncate">
                                  {selectedAdminSession.deviceInfo || 'Unknown Device'}
                                  {selectedAdminSession.city ? ` • ${selectedAdminSession.city}` : ''}
                                </div>
                              </div>
                            </div>
                            <div className="flex items-center gap-2 flex-shrink-0">
                              <button
                                type="button"
                                onClick={(e) => handleCopyTranscript(selectedAdminSession, e)}
                                className="px-3 py-1.5 rounded-xl bg-white hover:bg-neutral-100 border border-neutral-200 text-xs font-medium text-neutral-700"
                              >
                                Copy
                              </button>
                              <button
                                type="button"
                                onClick={(e) => handleDeleteSession(selectedAdminSession.sessionId, e)}
                                className="px-3 py-1.5 rounded-xl bg-red-50 hover:bg-red-100 text-xs font-medium text-red-600"
                              >
                                Delete
                              </button>
                            </div>
                          </div>

                          {/* Messages Scroll Container (Auto-scrolls to bottom on open) */}
                          <div
                            ref={adminChatScrollRef}
                            className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4 bg-white"
                          >
                            {(selectedAdminSession.conversation || []).length === 0 ? (
                              <p className="text-sm text-neutral-400 text-center py-12">
                                No messages recorded in this session.
                              </p>
                            ) : (
                              (selectedAdminSession.conversation || []).map((turn, idx) => {
                                const isUserTurn = turn.role === 'user';
                                return (
                                  <div
                                    key={idx}
                                    className={`flex flex-col ${isUserTurn ? 'items-end' : 'items-start'}`}
                                  >
                                    <div className="flex items-center gap-2 mb-1 px-1 text-[11px] text-neutral-400">
                                      <span className="font-semibold text-neutral-600">
                                        {isUserTurn
                                          ? selectedAdminSession.visitorName || 'Visitor'
                                          : 'Vikash AI'}
                                      </span>
                                      {turn.ts && (
                                        <span>
                                          {new Date(turn.ts).toLocaleTimeString([], {
                                            hour: '2-digit',
                                            minute: '2-digit'
                                          })}
                                        </span>
                                      )}
                                    </div>
                                    <div
                                      className={`max-w-[88%] sm:max-w-[80%] px-4 py-3 rounded-2xl text-sm leading-relaxed whitespace-pre-wrap break-words ${
                                        isUserTurn
                                          ? 'bg-neutral-900 text-white rounded-tr-sm'
                                          : 'bg-neutral-100 text-neutral-900 rounded-tl-sm'
                                      }`}
                                    >
                                      {turn.text}
                                    </div>
                                  </div>
                                );
                              })
                            )}
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}