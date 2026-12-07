// File: src/config/appConfig.js
// Vikash AI — Centralized App Constants, Endpoints, Voice Options & Session Helpers

export const API_ENDPOINTS = {
  CHAT: '/.netlify/functions/personalChat',
  TTS: '/.netlify/functions/tts',
  ADMIN: '/.netlify/functions/adminDashboard',
  LINK_PREVIEW: '/.netlify/functions/linkPreview',
  IMAGE_ENGINE: '/.netlify/functions/imageEngine'
};

export const APP_CONFIG = {
  AVATAR_URL: 'https://github.com/Vikashkgupta.png',
  DEFAULT_WHATSAPP_NUMBER: '919931890824',
  FALLBACK_WELCOME: 'Namaste! Main Vikash AI hoon — bataiye, aaj kya help karoon?'
};

export const INITIAL_CHIPS = [
  'Projects',
  'Education & Skills',
  'Instagram',
  'Social Links'
];

export const VOICE_OPTIONS = [
  { id: 'vikash', label: 'Vikash', subtitle: 'My Voice (Default)' },
  { id: 'female', label: 'Ananya', subtitle: 'Indian Female' },
  { id: 'modi', label: 'Narendra Modi', subtitle: 'Celebrity Voice' },
  { id: 'amitabh', label: 'Amitabh Bachchan', subtitle: 'Celebrity Voice' },
  { id: 'osho', label: 'Osho', subtitle: 'Philosopher Voice' },
  { id: 'elon', label: 'Elon Musk', subtitle: 'Tech Founder' },
  { id: 'trump', label: 'Donald Trump', subtitle: 'Celebrity Voice' }
];

export function getOrCreateSessionId() {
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

export function getDetectedChatMode() {
  try {
    const params = new URLSearchParams(window.location.search);
    const mode = String(params.get('mode') || '').toLowerCase();
    if (mode === 'recruiter' || mode === 'portfolio' || params.get('portfolio') === 'true') {
      return 'recruiter';
    }
  } catch {}
  return 'default';
}