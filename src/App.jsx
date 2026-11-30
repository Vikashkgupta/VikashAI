// File: src/App.jsx
// Vikash AI — Clean Modular Main Application (Chat, Streaming TTS, Live Call & Scroll Ease)

import React, { useState, useEffect, useRef } from 'react';
import { VIKASH_CUSTOM_KNOWLEDGE } from './data/customKnowledge';
import {
  API_ENDPOINTS,
  APP_CONFIG,
  INITIAL_CHIPS,
  VOICE_OPTIONS,
  getOrCreateSessionId,
  getDetectedChatMode
} from './config/appConfig';
import {
  splitTextIntoSpeechChunks,
  cleanTextForSpeech,
  extractNextSpokenSentence,
  getDeviceContext
} from './utils/speechUtils';
import LinkPreviewList from './components/LinkPreview';
import FormattedMessage, { ActionChipIcon, ConnectLeadCard } from './components/FormattedMessage';
import LiveCallOverlay from './components/LiveCallOverlay';
import AdminModal from './components/AdminModal';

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
      whatsappNumber: APP_CONFIG.DEFAULT_WHATSAPP_NUMBER,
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
  const [showScrollBottomBtn, setShowScrollBottomBtn] = useState(false);
  const [promptMenu, setPromptMenu] = useState(null);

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
  const longPressTimerRef = useRef(null);
  const longPressTouchStartRef = useRef(null);
  const promptMenuRef = useRef(null);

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
    if (!showVoiceMenu) return;
    const handleOutsideClick = (e) => {
      if (voiceMenuRef.current && !voiceMenuRef.current.contains(e.target)) {
        setShowVoiceMenu(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [showVoiceMenu]);

  useEffect(() => {
    if (!promptMenu) return;
    const closeMenu = () => setPromptMenu(null);
    const handlePointerDown = (e) => {
      if (promptMenuRef.current && !promptMenuRef.current.contains(e.target)) {
        setPromptMenu(null);
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') setPromptMenu(null);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown, { passive: true });
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', closeMenu);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', closeMenu);
    };
  }, [promptMenu]);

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
    if (promptMenu) setPromptMenu(null);
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const scrolledUp = distanceFromBottom > 110;
    userScrolledUpRef.current = scrolledUp;
    setShowScrollBottomBtn(scrolledUp);
  };

  const scrollToBottom = () => {
    userScrolledUpRef.current = false;
    setShowScrollBottomBtn(false);
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    if (!userScrolledUpRef.current) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isLoading]);

  const trackClick = (eventType, label, targetUrl) => {
    fetch(API_ENDPOINTS.ADMIN, {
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
      const res = await fetch(API_ENDPOINTS.CHAT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isWelcomeGreeting: true, chatMode })
      });
      if (!res.ok) throw new Error(`Welcome HTTP ${res.status}`);
      const data = await res.json();
      const welcome = String(data?.welcome || APP_CONFIG.FALLBACK_WELCOME).trim();
      setMessages((prev) =>
        prev.map((m) => (m.id === targetId ? { ...m, text: welcome, isStreaming: false } : m))
      );
    } catch (err) {
      console.log('[Vikash AI Fallback] Welcome API failed -> using default local greeting:', err?.message || 'error');
      setMessages((prev) =>
        prev.map((m) =>
          m.id === targetId ? { ...m, text: APP_CONFIG.FALLBACK_WELCOME, isStreaming: false } : m
        )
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
        const res = await fetch(`${API_ENDPOINTS.CHAT}?sessionId=${encodeURIComponent(sessionId)}`);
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
                  text: APP_CONFIG.FALLBACK_WELCOME,
                  recommendedProjects: [],
                  actionButtons: [],
                  showLeadCard: false,
                  whatsappNumber: APP_CONFIG.DEFAULT_WHATSAPP_NUMBER,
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
                  whatsappNumber: APP_CONFIG.DEFAULT_WHATSAPP_NUMBER,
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
      } catch (err) {
        console.log('[Vikash AI Fallback] Session history restore failed -> starting fresh welcome:', err?.message || 'error');
      }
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
            } catch {
              console.log('[Vikash AI Fallback] Reverse geocoding failed -> using raw GPS coordinates');
            }
            setCachedGeoStr(label);
          },
          () => {},
          { timeout: 6000 }
        );
      })
      .catch(() => {});
  }, []);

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
        whatsappNumber: APP_CONFIG.DEFAULT_WHATSAPP_NUMBER,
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

  const openPromptMenuAt = (msg, clientX, clientY) => {
    const menuWidth = 176;
    const menuHeight = 96;
    const pad = 12;
    const x = Math.min(Math.max(pad, clientX - menuWidth / 2), window.innerWidth - menuWidth - pad);
    const y =
      clientY + menuHeight + pad > window.innerHeight
        ? Math.max(pad, clientY - menuHeight - 10)
        : Math.max(pad, clientY + 8);
    setPromptMenu({ msgId: msg.id, text: msg.text, x, y });
  };

  const clearLongPressTimer = () => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    longPressTouchStartRef.current = null;
  };

  const handlePromptTouchStart = (msg, e) => {
    if (!e.touches || e.touches.length !== 1) return;
    const touch = e.touches[0];
    const startX = touch.clientX;
    const startY = touch.clientY;
    clearLongPressTimer();
    longPressTouchStartRef.current = { x: startX, y: startY };
    longPressTimerRef.current = setTimeout(() => {
      longPressTimerRef.current = null;
      try {
        window.getSelection?.()?.removeAllRanges?.();
      } catch {}
      if (navigator.vibrate) {
        try {
          navigator.vibrate(15);
        } catch {}
      }
      openPromptMenuAt(msg, startX, startY);
    }, 420);
  };

  const handlePromptTouchMove = (e) => {
    if (!longPressTouchStartRef.current || !e.touches?.[0]) return;
    const dx = Math.abs(e.touches[0].clientX - longPressTouchStartRef.current.x);
    const dy = Math.abs(e.touches[0].clientY - longPressTouchStartRef.current.y);
    if (dx > 10 || dy > 10) {
      clearLongPressTimer();
    }
  };

  const handlePromptContextMenu = (msg, e) => {
    e.preventDefault();
    clearLongPressTimer();
    openPromptMenuAt(msg, e.clientX, e.clientY);
  };

  const handlePromptMenuCopy = async () => {
    if (!promptMenu) return;
    const textToCopy = promptMenu.text;
    setPromptMenu(null);
    try {
      await navigator.clipboard.writeText(String(textToCopy || ''));
      showToast('Copied!');
    } catch {
      showToast('Copy failed');
    }
  };

  const handlePromptMenuEdit = () => {
    if (!promptMenu) return;
    const textToEdit = promptMenu.text;
    setPromptMenu(null);
    setInput(String(textToEdit || ''));
    setTimeout(() => {
      const el = inputTextareaRef.current;
      if (el) {
        el.focus();
        const len = el.value.length;
        el.setSelectionRange?.(len, len);
        el.scrollTop = el.scrollHeight;
      }
    }, 40);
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
      const res = await fetch(API_ENDPOINTS.TTS, {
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
            console.log('[Vikash AI Fallback] Audio blob playback error -> using Browser SpeechSynthesis fallback');
            await speakChunkWithBrowserFallback(chunks[i], playToken);
          }
        } else {
          console.log('[Vikash AI Fallback] Server TTS unavailable/timeout -> using Browser SpeechSynthesis fallback');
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

    scrollToBottom();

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
      const clientDevice = await getDeviceContext(cachedGeoStr);
      const historySliceCount = options.isLiveCall ? -4 : -8;
      const historyPayload = (messagesRef.current || [])
        .filter((m) => !m.isError && m.text)
        .slice(historySliceCount)
        .map((m) => ({ role: m.sender === 'user' ? 'user' : 'model', text: m.text }));

      const res = await fetch(API_ENDPOINTS.CHAT, {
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
          whatsappNumber: APP_CONFIG.DEFAULT_WHATSAPP_NUMBER,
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
                console.log('[Vikash AI Fallback] Live Call audio playback error -> using Browser SpeechSynthesis fallback');
                await speakChunkWithBrowserFallback(chunk, livePlayToken);
              }
            } else {
              console.log('[Vikash AI Fallback] Live Call server TTS unavailable -> using Browser SpeechSynthesis fallback');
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

      if (donePayload?.isError || (!fullText.trim() && !donePayload?.reply)) {
        console.log('[Vikash AI Fallback] Chat stream returned error/empty -> showing Try Again card:', donePayload?.debugError || 'empty');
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
                  whatsappNumber: donePayload?.whatsappNumber || APP_CONFIG.DEFAULT_WHATSAPP_NUMBER,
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
        console.log('[Vikash AI Fallback] Chat request aborted by user or 35s client timeout');
        setMessages((prev) =>
          prev.map((m) => (m.id === botMsgId ? { ...m, isStreaming: false } : m))
        );
        return { ok: false, aborted: true };
      }

      console.log('[Vikash AI Fallback] Chat network/stream exception -> showing Try Again card:', err?.message || 'error');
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
    stopLiveRecognition();
    liveBufferTextRef.current = '';
    setLiveInterimText('');
    setLivePhase('thinking');

    const result = await sendMessage(spokenPrompt, false, { isLiveCall: true });
    if (!liveCallActiveRef.current) return;

    if (result?.ok && result.text) {
      liveLastAiTextRef.current = String(result.text || '').toLowerCase();

      if (!result.alreadySpoken) {
        setLivePhase('speaking');
        await handleSpeakMessage(result.msgId, result.text, { forcePlay: true });
      }
      liveSpokeEndedAtRef.current = Date.now();

      if (
        liveCallActiveRef.current &&
        (liveCallPhaseRef.current === 'speaking' || liveCallPhaseRef.current === 'thinking')
      ) {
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
      console.log('[Vikash AI Fallback] SpeechRecognition API not supported in this browser -> Live Call unavailable');
      showToast('Use Chrome for Live Call');
      return;
    }

    stopAllAudio();
    handleStopGenerating();

    fetch(`${API_ENDPOINTS.TTS}?ping=1`).catch(() => {});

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
    if (isLiveMutedRef.current) {
      toggleLiveMute();
      return;
    }
    if (liveCallPhaseRef.current === 'speaking' || liveCallPhaseRef.current === 'thinking') {
      handleManualInterrupt();
      return;
    }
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
        console.log('[Vikash AI Fallback] SpeechRecognition API not supported in this browser -> Voice Input unavailable');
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

  const canSend = input.trim().length > 0 && !isBusy;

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
                src={APP_CONFIG.AVATAR_URL}
                alt="Vikash AI"
                onError={() => {
                  console.log('[Vikash AI Fallback] Avatar image failed to load -> showing V monogram');
                  setAvatarError(true);
                }}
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
        className="relative flex-1 overflow-y-auto px-4 py-5 space-y-6 max-w-3xl w-full mx-auto"
        style={{ scrollbarWidth: 'none' }}
      >
        {messages.map((msg) => {
          const isMsgStreaming = Boolean(msg.isStreaming || streamingMsgId === msg.id);
          return (
            <div key={msg.id} className={`w-full flex ${msg.sender === 'user' ? 'justify-end' : 'justify-start'}`}>
              {msg.sender === 'user' ? (
                <div
                  onContextMenu={(e) => handlePromptContextMenu(msg, e)}
                  onTouchStart={(e) => handlePromptTouchStart(msg, e)}
                  onTouchMove={handlePromptTouchMove}
                  onTouchEnd={clearLongPressTimer}
                  onTouchCancel={clearLongPressTimer}
                  style={{ WebkitTouchCallout: 'none' }}
                  className={`max-w-[85%] sm:max-w-[75%] bg-neutral-100 rounded-[22px] px-4 py-3 text-[14.5px] leading-relaxed text-neutral-900 select-none sm:select-text transition-all ${
                    promptMenu?.msgId === msg.id
                      ? 'ring-2 ring-neutral-900/15 bg-neutral-200/75 scale-[0.985]'
                      : ''
                  }`}
                >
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

      {showScrollBottomBtn && !isLiveCallActive && (
        <div className="relative max-w-3xl w-full mx-auto pointer-events-none z-20">
          <button
            type="button"
            onClick={scrollToBottom}
            aria-label="Scroll to latest message"
            title="Scroll to bottom"
            className="pointer-events-auto absolute right-4 -top-12 w-9 h-9 rounded-full bg-white hover:bg-neutral-100 text-neutral-700 border border-neutral-200/90 shadow-md flex items-center justify-center active:scale-95 transition-all"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.2" d="M19 14l-7 7m0 0l-7-7m7 7V3" />
            </svg>
          </button>
        </div>
      )}

      <footer className="flex-none px-3 sm:px-4 pt-2 pb-4 bg-white max-w-3xl w-full mx-auto space-y-2">
        <LiveCallOverlay
          isActive={isLiveCallActive}
          phase={liveCallPhase}
          isMuted={isLiveMuted}
          interimText={liveInterimText}
          onToggleMute={toggleLiveMute}
          onOrbTap={handleOrbTap}
          onEndCall={stopLiveCall}
        />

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

      {promptMenu && (
        <div
          ref={promptMenuRef}
          style={{ left: `${promptMenu.x}px`, top: `${promptMenu.y}px` }}
          className="fixed z-[55] w-44 bg-white rounded-2xl shadow-xl border border-neutral-200/90 py-1.5"
        >
          <button
            type="button"
            onClick={handlePromptMenuCopy}
            className="w-full px-3.5 py-2.5 text-left flex items-center gap-2.5 text-xs font-semibold text-neutral-800 hover:bg-neutral-100 active:bg-neutral-100 transition-colors"
          >
            <svg className="w-4 h-4 text-neutral-500 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="1.9"
                d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z"
              />
            </svg>
            <span>Copy</span>
          </button>

          <div className="mx-3 my-0.5 border-t border-neutral-100" />

          <button
            type="button"
            onClick={handlePromptMenuEdit}
            className="w-full px-3.5 py-2.5 text-left flex items-center gap-2.5 text-xs font-semibold text-neutral-800 hover:bg-neutral-100 active:bg-neutral-100 transition-colors"
          >
            <svg className="w-4 h-4 text-neutral-500 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="1.9"
                d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"
              />
            </svg>
            <span>Edit</span>
          </button>
        </div>
      )}

      <AdminModal
        isOpen={showAdminModal}
        onClose={() => setShowAdminModal(false)}
        avatarError={avatarError}
        onShowToast={showToast}
        onCopyText={handleCopyMessage}
      />
    </div>
  );
}