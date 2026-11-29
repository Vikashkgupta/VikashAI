// File: src/components/LinkPreview.jsx
// Vikash AI — Smart Link Previews with Skeleton Loading & Safe Fallbacks

import React, { useState, useEffect } from 'react';
import { API_ENDPOINTS } from '../config/appConfig';

const linkPreviewMemoryCache = new Map();

export function extractPreviewableUrls(text, recommendedProjects = [], richPreviews = []) {
  const raw = String(text || '');
  const found = [];
  const seen = new Set();

  // Skip URLs already displayed inside GitHub / Live Demo Project Cards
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
      // Skip WhatsApp direct chat links (already have dedicated buttons/lead cards)
      if (host === 'wa.me' || host === 'api.whatsapp.com') return;
      const norm = u.href.replace(/\/+$/, '').toLowerCase();
      if (seen.has(norm) || projectUrlSet.has(norm)) return;
      seen.add(norm);
      found.push(u.href);
    } catch {}
  };

  // Prioritize server-verified rich previews (e.g., Instagram / Facebook posts with thumbnails)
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

  // Strictly cap at 2 previews per message so the chat remains clean and uncluttered
  return found.slice(0, 2);
}

function LinkPreviewSkeleton() {
  return (
    <div
      aria-hidden="true"
      className="flex items-center gap-3 p-2.5 rounded-2xl bg-neutral-50 border border-neutral-200/80 w-64 sm:w-72 animate-pulse"
    >
      <div className="w-11 h-11 rounded-xl bg-neutral-200/80 flex-shrink-0" />
      <div className="min-w-0 flex-1 space-y-2">
        <div className="h-2.5 w-20 rounded-full bg-neutral-200/80" />
        <div className="h-3 w-36 rounded-full bg-neutral-200" />
        <div className="h-2.5 w-28 rounded-full bg-neutral-200/70" />
      </div>
    </div>
  );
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

export default function LinkPreviewList({
  text,
  richPreviews = [],
  recommendedProjects = [],
  onLinkClick
}) {
  const urls = extractPreviewableUrls(text, recommendedProjects, richPreviews);
  const [items, setItems] = useState([]);
  const [loadingCount, setLoadingCount] = useState(0);

  const urlsKey = urls.join('|');
  const richKey = (Array.isArray(richPreviews) ? richPreviews : []).map((r) => r?.url).join('|');

  useEffect(() => {
    if (urls.length === 0) {
      setItems([]);
      setLoadingCount(0);
      return;
    }

    let cancelled = false;
    const richMap = new Map();
    for (const rp of Array.isArray(richPreviews) ? richPreviews : []) {
      if (rp?.url) {
        richMap.set(String(rp.url).replace(/\/+$/, '').toLowerCase(), rp);
      }
    }

    // Separate cached/rich items from URLs that need a network fetch
    const instantItems = [];
    let pendingNetwork = 0;
    for (const url of urls) {
      const norm = url.replace(/\/+$/, '').toLowerCase();
      if (richMap.has(norm)) {
        instantItems.push(richMap.get(norm));
      } else if (linkPreviewMemoryCache.has(norm)) {
        instantItems.push(linkPreviewMemoryCache.get(norm));
      } else {
        pendingNetwork += 1;
      }
    }

    setItems(instantItems);
    setLoadingCount(pendingNetwork);

    if (pendingNetwork === 0) return;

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
            const res = await fetch(`${API_ENDPOINTS.LINK_PREVIEW}?url=${encodeURIComponent(url)}`);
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
        setLoadingCount(0);
      }
    };

    loadAll();
    return () => {
      cancelled = true;
    };
  }, [urlsKey, richKey]);

  if (items.length === 0 && loadingCount === 0) return null;

  return (
    <div className="pt-1 flex flex-wrap gap-2">
      {items.map((item) => (
        <LinkPreviewCard key={item.url} preview={item} onLinkClick={onLinkClick} />
      ))}
      {Array.from({ length: loadingCount }).map((_, idx) => (
        <LinkPreviewSkeleton key={`sk-${idx}`} />
      ))}
    </div>
  );
}