// File: src/App.jsx
// Vikash AI — Full Safe AI Actions Suite + Live Call Auto-Nudge & Auto-Disconnect

import React, { useState, useEffect, useRef } from 'react';
import { VIKASH_CUSTOM_KNOWLEDGE } from './data/customKnowledge';
import {
  API_ENDPOINTS,
  APP_CONFIG,
  VOICE_OPTIONS,
  pickBalancedSuggestions,
  getDynamicWelcomeGreeting,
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
import FormattedMessage, {
  ActionChipIcon,
  ConnectLeadCard,
  ResumeCard,
  ResumePreviewModal
} from './components/FormattedMessage';
import LiveCallOverlay from './components/LiveCallOverlay';
import AdminModal from './components/AdminModal';
import VisitorProfileModal from './components/VisitorProfileModal';
import {
  MAX_ATTACH_IMAGES,
  ChatImageCard,
  ImageLightbox,
  compressImageFile,
  createLowResArchiveThumbFromDataUrl,
  downloadImageAsset,
  detectImageIntent,
  detectImageEditOrTryOnIntent,
  detectRecallImageIntent
} from './components/ImageWidgets';

function ThinkingIndicator({ statusText = '' }) {
  const [displayItem, setDisplayItem] = useState({ id: 0, text: statusText });
  const [exitingItem, setExitingItem] = useState(null);
  const counterRef = useRef(0);

  useEffect(() => {
    const next = String(statusText || '').trim();
    if (!next || next === displayItem.text) return;

    const prev = displayItem.text ? { ...displayItem } : null;
    counterRef.current += 1;
    setExitingItem(prev);
    setDisplayItem({ id: counterRef.current, text: next });

    if (prev) {
      const t = setTimeout(() => {
        setExitingItem((cur) => (cur && cur.id === prev.id ? null : cur));
      }, 280);
      return () => clearTimeout(t);
    }
  }, [statusText]);

  return (
    <div className="flex flex-col gap-1 select-none">
      <span className="inline-flex items-baseline text-[14.5px] font-medium text-neutral-600">
        <span>Thinking</span>
        <span className="vk-think-dot-1">.</span>
        <span className="vk-think-dot-2">.</span>
        <span className="vk-think-dot-3">.</span>
      </span>

      {(displayItem.text || exitingItem?.text) && (
        <div className="relative h-5 overflow-hidden min-w-[210px] max-w-[300px] sm:max-w-md">
          {exitingItem?.text && (
            <div
              key={`out-${exitingItem.id}`}
              className="vk-status-exit absolute inset-0 flex items-center gap-1.5 text-[12px] text-neutral-400 truncate"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-neutral-300 flex-shrink-0" />
              <span className="truncate">{exitingItem.text}</span>
            </div>
          )}
          {displayItem.text && (
            <div
              key={`in-${displayItem.id}`}
              className="vk-status-enter absolute inset-0 flex items-center gap-1.5 text-[12px] text-neutral-400 truncate"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-neutral-400 animate-pulse flex-shrink-0" />
              <span className="truncate">{displayItem.text}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function extractBestCopyableSnippet(rawText) {
  const s = String(rawText || '').trim();
  if (!s) return '';
  const codeMatch = s.match(/```[a-zA-Z0-9_+#.-]*\n([\s\S]*?)```/);
  if (codeMatch && codeMatch[1]?.trim()) return codeMatch[1].trim();
  const copyBoxMatch = s.match(/:::copy[^\n]*\n([\s\S]*?)\n:::/i);
  if (copyBoxMatch && copyBoxMatch[1]?.trim()) return copyBoxMatch[1].trim();
  return s;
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
  const [visitorCity, setVisitorCity] = useState(() => {
    try {
      return localStorage.getItem('vikash_ai_visitor_city') || '';
    } catch {
      return '';
    }
  });
  const [messages, setMessages] = useState([]);
  const [welcomeGreeting, setWelcomeGreeting] = useState(() => {
    let savedName = '';
    try {
      savedName = localStorage.getItem('vikash_ai_visitor_name') || '';
    } catch {}
    return getDynamicWelcomeGreeting(getDetectedChatMode(), '', savedName);
  });
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [thinkingStatus, setThinkingStatus] = useState('');
  const [streamingMsgId, setStreamingMsgId] = useState(null);
  const [welcomeSuggestions, setWelcomeSuggestions] = useState(() =>
    pickBalancedSuggestions(getDetectedChatMode())
  );

  const [selectedVoice, setSelectedVoice] = useState(() => {
    try {
      return localStorage.getItem('vikash_ai_voice') || 'vikash';
    } catch {
      return 'vikash';
    }
  });
  const [showVoiceMenu, setShowVoiceMenu] = useState(false);
  const [speakingMsgId, setSpeakingMsgId] = useState(null);
  const [isListening, setIsListening] = useState(false);
  const [copiedMsgId, setCopiedMsgId] = useState(null);
  const [avatarError, setAvatarError] = useState(false);
  const [toastMsg, setToastMsg] = useState('');

  const [showAdminModal, setShowAdminModal] = useState(false);
  const [showResumeModal, setShowResumeModal] = useState(false);
  const [showVisitorModal, setShowVisitorModal] = useState(false);
  const [cachedGeoStr, setCachedGeoStr] = useState('');
  const [showScrollBottomBtn, setShowScrollBottomBtn] = useState(false);
  const [promptMenu, setPromptMenu] = useState(null);

  const [pendingImages, setPendingImages] = useState([]);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [showAttachMenu, setShowAttachMenu] = useState(false);
  const [lightboxImage, setLightboxImage] = useState(null);

  const [isLiveCallActive, setIsLiveCallActive] = useState(false);
  const [liveCallPhase, setLiveCallPhase] = useState('listening');
  const [isLiveMuted, setIsLiveMuted] = useState(false);
  const [liveInterimText, setLiveInterimText] = useState('');

  const messagesRef = useRef(messages);
  const visitorNameRef = useRef(visitorName);
  const visitorCityRef = useRef(visitorCity);
  const pendingImagesRef = useRef(pendingImages);
  const selectedVoiceRef = useRef(selectedVoice);
  const isSendingRef = useRef(false);
  const chatScrollRef = useRef(null);
  const chatContentRef = useRef(null);
  const messagesEndRef = useRef(null);
  const autoScrollEnabledRef = useRef(true);
  const smoothScrollRafRef = useRef(null);
  const isProgrammaticScrollRef = useRef(false);
  const userTouchScrollingRef = useRef(false);
  const inputTextareaRef = useRef(null);
  const voiceMenuRef = useRef(null);
  const abortControllerRef = useRef(null);
  const logoTapCountRef = useRef(0);
  const logoTapTimerRef = useRef(null);
  const toastTimerRef = useRef(null);

  const longPressTimerRef = useRef(null);
  const longPressTouchStartRef = useRef(null);
  const promptMenuRef = useRef(null);
  const attachMenuRef = useRef(null);
  const galleryInputRef = useRef(null);
  const cameraInputRef = useRef(null);
  const dragDepthRef = useRef(0);

  const activeAudioRef = useRef(null);
  const audioCacheRef = useRef(new Map());
  const speechStopFlagRef = useRef(false);
  const speechRecognitionRef = useRef(null);
  const pendingNewChatMarkerRef = useRef(false);

  const liveCallActiveRef = useRef(false);
  const liveMutedRef = useRef(false);
  const liveListeningRef = useRef(false);
  const liveRecognitionRef = useRef(null);
  const liveSilenceTimerRef = useRef(null);
  const liveRestartTimerRef = useRef(null);
  const liveDraftTranscriptRef = useRef('');
  const lastLiveSentRef = useRef({ text: '', ts: 0 });
  const liveAudioQueueRef = useRef([]);
  const liveQueuePlayingRef = useRef(false);
  const wakeLockRef = useRef(null);

  // Live Call Idle Auto-Nudge, Auto-Disconnect & AI Post-Turn Actions Refs
  const liveIdleTimerRef = useRef(null);
  const liveIdleStageRef = useRef(0);
  const liveMuteAutoEndTimerRef = useRef(null);
  const liveHiddenAutoEndTimerRef = useRef(null);
  const pendingEndCallAfterSpeechRef = useRef(false);
  const pendingEndCallReasonRef = useRef('');
  const pendingMuteAfterSpeechRef = useRef(false);
  const pendingPostTurnActionRef = useRef(null);

  const isBusy = isLoading || Boolean(streamingMsgId);
  const isFreshChat = messages.length === 0 && !isBusy;

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  useEffect(() => {
    visitorNameRef.current = visitorName;
    try {
      if (visitorName && visitorName !== 'Visitor') {
        localStorage.setItem('vikash_ai_visitor_name', visitorName);
      }
    } catch {}
  }, [visitorName]);

  useEffect(() => {
    visitorCityRef.current = visitorCity;
    try {
      if (visitorCity) {
        localStorage.setItem('vikash_ai_visitor_city', visitorCity);
      }
    } catch {}
  }, [visitorCity]);

  useEffect(() => {
    pendingImagesRef.current = pendingImages;
  }, [pendingImages]);

  useEffect(() => {
    selectedVoiceRef.current = selectedVoice;
    try {
      localStorage.setItem('vikash_ai_voice', selectedVoice);
    } catch {}
  }, [selectedVoice]);

  const collectLiveAppSnapshot = () => {
    const uiControls = [];
    try {
      document.querySelectorAll('[data-ui-control]').forEach((el) => {
        uiControls.push({
          name: el.getAttribute('data-ui-control') || '',
          location: el.getAttribute('data-ui-location') || '',
          color: el.getAttribute('data-ui-color') || '',
          purpose: el.getAttribute('data-ui-purpose') || ''
        });
      });
    } catch {}

    return {
      currentUrl: typeof window !== 'undefined' ? window.location.href : 'https://askvikash.netlify.app',
      chatMode,
      theme: 'Clean Light Theme (White background, light gray soft chips/bubbles, black/neutral-900 primary action buttons)',
      avatarUrl: APP_CONFIG.AVATAR_URL,
      maxAttachImages: MAX_ATTACH_IMAGES,
      activeVoiceId: selectedVoiceRef.current,
      voices: VOICE_OPTIONS.map((v) => ({ id: v.id, label: v.label, subtitle: v.subtitle })),
      uiControls,
      features: [
        `Multi-Voice AI Audio (${VOICE_OPTIONS.length} selectable voices — switchable directly by voice or chat command)`,
        'Hands-Free Live Voice Call Mode with animated Misty Orb, Tap-to-Interrupt, Smart Idle Auto-Disconnect & Voice-Controlled Mute/Hangup',
        'AI Action Powers: Start New Chat, Start Live Call, Open Gallery/Camera, Preview/Download Resume PDF, Copy Last Reply/Code, Download Last Image, Open Verified Profiles, Share App',
        'Voice Typing (Speech-to-Text mic inside input bar)',
        `Multi-Image Vision & Doubt Solving (Upload up to ${MAX_ATTACH_IMAGES} photos via Upload, Camera, Ctrl+V Paste, or Drag & Drop)`,
        'Built-in HD Image Generation (FLUX.1) & Fast Web Image Search (Wikimedia / Wikipedia)',
        'Smart UI Boxes (Copyable Code Blocks, Ready-to-Copy cards, Step-by-Step Math boxes, Tables, Link Previews)',
        'Long-press / Right-click on user messages to Copy, Edit, Regenerate, or Search directly on Google'
      ]
    };
  };

  const showToast = (msg, durationMs = 2800) => {
    setToastMsg(String(msg || ''));
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToastMsg(''), durationMs);
  };

  const cancelSmoothScrollAnimation = () => {
    if (smoothScrollRafRef.current) {
      cancelAnimationFrame(smoothScrollRafRef.current);
      smoothScrollRafRef.current = null;
    }
  };

  const scrollToBottom = (smooth = true, forcePin = false) => {
    if (forcePin) {
      autoScrollEnabledRef.current = true;
    }
    if (!autoScrollEnabledRef.current && !forcePin) return;

    const el = chatScrollRef.current;
    if (!el) return;

    if (!smooth) {
      cancelSmoothScrollAnimation();
      requestAnimationFrame(() => {
        const container = chatScrollRef.current;
        if (!container) return;
        isProgrammaticScrollRef.current = true;
        container.scrollTop = container.scrollHeight;
        requestAnimationFrame(() => {
          isProgrammaticScrollRef.current = false;
        });
      });
      return;
    }

    if (smoothScrollRafRef.current) return;

    const step = () => {
      const container = chatScrollRef.current;
      if (!container || !autoScrollEnabledRef.current) {
        smoothScrollRafRef.current = null;
        return;
      }

      const targetTop = Math.max(0, container.scrollHeight - container.clientHeight);
      const diff = targetTop - container.scrollTop;

      if (Math.abs(diff) <= 1.2) {
        isProgrammaticScrollRef.current = true;
        container.scrollTop = targetTop;
        requestAnimationFrame(() => {
          isProgrammaticScrollRef.current = false;
        });
        smoothScrollRafRef.current = null;
        return;
      }

      const delta = diff > 0 ? Math.max(0.9, diff * 0.085) : Math.min(-0.9, diff * 0.085);
      isProgrammaticScrollRef.current = true;
      container.scrollTop += delta;
      requestAnimationFrame(() => {
        isProgrammaticScrollRef.current = false;
      });
      smoothScrollRafRef.current = requestAnimationFrame(step);
    };

    smoothScrollRafRef.current = requestAnimationFrame(step);
  };

  useEffect(() => {
    if (messages.length === 0) return;
    if (autoScrollEnabledRef.current) {
      scrollToBottom(true);
    }
  }, [messages, isLoading, thinkingStatus, isLiveCallActive, liveInterimText]);

  useEffect(() => {
    const contentEl = chatContentRef.current;
    if (!contentEl || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      if (autoScrollEnabledRef.current) {
        scrollToBottom(true);
      }
    });
    observer.observe(contentEl);
    return () => observer.disconnect();
  }, [isFreshChat]);

  useEffect(() => {
    const el = inputTextareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 76)}px`;
  }, [input]);

  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('admin') === 'true') {
        setShowAdminModal(true);
      }
    } catch {}

    (async () => {
      try {
        if (navigator.permissions?.query && navigator.geolocation) {
          const status = await navigator.permissions.query({ name: 'geolocation' });
          if (status.state === 'granted') {
            navigator.geolocation.getCurrentPosition(
              async (pos) => {
                try {
                  const { latitude, longitude } = pos.coords;
                  const res = await fetch(
                    `https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}`
                  );
                  if (res.ok) {
                    const geo = await res.json();
                    const city =
                      geo?.address?.city ||
                      geo?.address?.town ||
                      geo?.address?.village ||
                      geo?.address?.state_district ||
                      '';
                    const state = geo?.address?.state || '';
                    const locStr = [city, state].filter(Boolean).join(', ');
                    if (locStr) setCachedGeoStr(locStr);
                  }
                } catch {}
              },
              () => {},
              { timeout: 4000 }
            );
          }
        }
      } catch {}
    })();
  }, []);

  useEffect(() => {
    let cancelled = false;

    const initSession = async () => {
      try {
        const res = await fetch(
          `${API_ENDPOINTS.CHAT}?sessionId=${encodeURIComponent(sessionId)}`
        );
        if (res.ok) {
          const data = await res.json();
          const conv = data?.session?.conversation;
          const serverName = String(data?.session?.visitor_name || '').trim();
          const serverCity = String(data?.session?.city || '').trim();

          if (!cancelled && serverName && serverName !== 'Visitor') {
            setVisitorName(serverName);
            setWelcomeGreeting((prev) => getDynamicWelcomeGreeting(chatMode, prev, serverName));
          }
          if (!cancelled && serverCity) {
            setVisitorCity(serverCity);
          }
          if (!cancelled && Array.isArray(conv) && conv.length > 0) {
            let lastNewChatIdx = -1;
            for (let i = conv.length - 1; i >= 0; i -= 1) {
              if (conv[i]?.type === 'new_chat' || conv[i]?.role === 'system') {
                lastNewChatIdx = i;
                break;
              }
            }

            const visibleTurns = conv
              .slice(lastNewChatIdx + 1)
              .filter((t) => t && t.role !== 'system' && t.type !== 'new_chat');

            if (visibleTurns.length > 0) {
              const restored = visibleTurns.map((t, i) => ({
                id: `restored-${i}`,
                sender: t.role === 'user' ? 'user' : 'bot',
                text: String(t.text || ''),
                userImages: Array.isArray(t.images) ? t.images : [],
                imageCard: t.imageCard || null,
                recommendedProjects: [],
                actionButtons: [],
                richPreviews: [],
                showLeadCard: false,
                showResumeCard: false,
                isError: false,
                isStreaming: false
              }));
              setMessages(restored);
              setTimeout(() => scrollToBottom(false, true), 60);
              return;
            }
          }
        }
      } catch {}
    };

    initSession();
    return () => {
      cancelled = true;
    };
  }, [sessionId]);

  useEffect(() => {
    if (!showVoiceMenu) return;
    const handleOutside = (e) => {
      if (voiceMenuRef.current && !voiceMenuRef.current.contains(e.target)) {
        setShowVoiceMenu(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [showVoiceMenu]);

  useEffect(() => {
    if (!showAttachMenu) return;
    const handleOutsideClick = (e) => {
      if (attachMenuRef.current && !attachMenuRef.current.contains(e.target)) {
        setShowAttachMenu(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [showAttachMenu]);

  useEffect(() => {
    if (!promptMenu) return;
    const handleOutside = (e) => {
      if (promptMenuRef.current && !promptMenuRef.current.contains(e.target)) {
        setPromptMenu(null);
      }
    };
    const handleEsc = (e) => {
      if (e.key === 'Escape') setPromptMenu(null);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [promptMenu]);

  useEffect(() => {
    const onVisibilityChange = () => {
      if (!liveCallActiveRef.current) return;
      if (document.hidden) {
        if (liveHiddenAutoEndTimerRef.current) clearTimeout(liveHiddenAutoEndTimerRef.current);
        liveHiddenAutoEndTimerRef.current = setTimeout(() => {
          if (liveCallActiveRef.current && document.hidden) {
            stopLiveCall('Call ended in background');
          }
        }, 15000);
      } else if (liveHiddenAutoEndTimerRef.current) {
        clearTimeout(liveHiddenAutoEndTimerRef.current);
        liveHiddenAutoEndTimerRef.current = null;
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      if (liveHiddenAutoEndTimerRef.current) {
        clearTimeout(liveHiddenAutoEndTimerRef.current);
        liveHiddenAutoEndTimerRef.current = null;
      }
    };
  }, []);

  const handleImageFilesPicked = async (fileList) => {
    setShowAttachMenu(false);
    const files = Array.from(fileList || []).filter((f) => f && f.type?.startsWith('image/'));
    if (files.length === 0) {
      showToast('Please select a valid image file');
      return;
    }

    const currentCount = pendingImagesRef.current.length;
    const slotsLeft = MAX_ATTACH_IMAGES - currentCount;
    if (slotsLeft <= 0) {
      showToast(`Limit reached — max ${MAX_ATTACH_IMAGES} images per upload`, 3400);
      return;
    }

    const accepted = files.slice(0, slotsLeft);
    const exceeded = files.length > slotsLeft;
    const projectedTotal = currentCount + accepted.length;

    try {
      const compressedList = await Promise.all(
        accepted.map((f) => compressImageFile(f, projectedTotal))
      );
      setPendingImages((prev) => [...prev, ...compressedList].slice(0, MAX_ATTACH_IMAGES));
      if (exceeded) {
        showToast(
          `Max ${MAX_ATTACH_IMAGES} images allowed — added ${accepted.length}, skipped ${
            files.length - accepted.length
          }`,
          3800
        );
      } else {
        showToast(
          compressedList.length > 1
            ? `${compressedList.length} images attached`
            : 'Image attached'
        );
      }
      setTimeout(() => inputTextareaRef.current?.focus(), 40);
    } catch {
      showToast('Some images could not be loaded');
    }
  };

  const extractImagesFromClipboardEvent = (e) => {
    const dt = e.clipboardData;
    if (!dt) return [];
    const collected = [];

    if (dt.files && dt.files.length > 0) {
      for (const f of Array.from(dt.files)) {
        if (f && f.type?.startsWith('image/')) collected.push(f);
      }
    }
    if (collected.length === 0 && dt.items && dt.items.length > 0) {
      for (const item of Array.from(dt.items)) {
        if (item.kind === 'file' && item.type?.startsWith('image/')) {
          const f = item.getAsFile();
          if (f) collected.push(f);
        }
      }
    }
    return collected;
  };

  useEffect(() => {
    const hasFiles = (e) => Array.from(e.dataTransfer?.types || []).includes('Files');

    const onDragEnter = (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      dragDepthRef.current += 1;
      setIsDraggingFile(true);
    };
    const onDragOver = (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
    };
    const onDragLeave = (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
      if (dragDepthRef.current === 0) setIsDraggingFile(false);
    };
    const onDrop = (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      dragDepthRef.current = 0;
      setIsDraggingFile(false);
      const files = Array.from(e.dataTransfer?.files || []).filter((f) =>
        f.type?.startsWith('image/')
      );
      if (files.length > 0) handleImageFilesPicked(files);
    };

    const onWindowPaste = (e) => {
      if (showAdminModal) return;
      const imgs = extractImagesFromClipboardEvent(e);
      if (imgs.length > 0) {
        e.preventDefault();
        handleImageFilesPicked(imgs);
      }
    };

    window.addEventListener('dragenter', onDragEnter);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);
    window.addEventListener('paste', onWindowPaste);
    return () => {
      window.removeEventListener('dragenter', onDragEnter);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
      window.removeEventListener('paste', onWindowPaste);
    };
  }, [showAdminModal]);

  const handlePasteFromClipboardButton = async () => {
    setShowAttachMenu(false);
    try {
      if (!navigator.clipboard?.read) {
        showToast('Press Ctrl+V in the input box to paste an image');
        inputTextareaRef.current?.focus();
        return;
      }
      const items = await navigator.clipboard.read();
      const imageFiles = [];
      for (const item of items) {
        const imgType = item.types.find((t) => t.startsWith('image/'));
        if (imgType) {
          const blob = await item.getType(imgType);
          const ext = imgType.split('/')[1] || 'png';
          imageFiles.push(new File([blob], `pasted-${Date.now()}.${ext}`, { type: imgType }));
        }
      }
      if (imageFiles.length > 0) {
        await handleImageFilesPicked(imageFiles);
      } else {
        showToast('No image found in clipboard');
      }
    } catch {
      showToast('Clipboard access denied — press Ctrl+V directly to paste');
      inputTextareaRef.current?.focus();
    }
  };

  useEffect(() => {
    return () => {
      cancelSmoothScrollAnimation();
      stopVoiceTyping();
      stopSpeaking();
      stopLiveCall();
    };
  }, []);

  const handleChatWheel = (e) => {
    if (e.deltaY < -2) {
      autoScrollEnabledRef.current = false;
      cancelSmoothScrollAnimation();
    }
  };

  const handleChatTouchStart = () => {
    userTouchScrollingRef.current = true;
  };

  const handleChatTouchEnd = () => {
    userTouchScrollingRef.current = false;
  };

  const handleChatScroll = () => {
    const el = chatScrollRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setShowScrollBottomBtn(distanceFromBottom > 160);

    if (!isProgrammaticScrollRef.current) {
      if (distanceFromBottom <= 55) {
        autoScrollEnabledRef.current = true;
      } else if (userTouchScrollingRef.current && distanceFromBottom > 80) {
        autoScrollEnabledRef.current = false;
        cancelSmoothScrollAnimation();
      }
    }
  };

  const handleSecretLogoTap = () => {
    logoTapCountRef.current += 1;
    if (logoTapTimerRef.current) clearTimeout(logoTapTimerRef.current);
    if (logoTapCountRef.current >= 10) {
      logoTapCountRef.current = 0;
      setShowAdminModal(true);
      return;
    }
    logoTapTimerRef.current = setTimeout(() => {
      logoTapCountRef.current = 0;
    }, 2500);
  };

  const trackLinkClick = (label, url) => {
    try {
      fetch(API_ENDPOINTS.ADMIN, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'track_click',
          sessionId,
          label: String(label || '').slice(0, 80),
          url: String(url || '').slice(0, 220)
        })
      }).catch(() => {});
    } catch {}
  };

  const handleCopyMessage = async (msgId, text) => {
    try {
      await navigator.clipboard.writeText(String(text || ''));
      setCopiedMsgId(msgId);
      showToast('Copied!');
      setTimeout(() => setCopiedMsgId((cur) => (cur === msgId ? null : cur)), 1800);
    } catch {
      showToast('Copy failed');
    }
  };

  const openPromptMenuAt = (msg, clientX, clientY) => {
    if (!msg?.text) return;
    const menuWidth = 176;
    const menuHeight = 184;
    const x = Math.max(12, Math.min(window.innerWidth - menuWidth - 12, clientX - menuWidth / 2));
    const y = Math.max(12, Math.min(window.innerHeight - menuHeight - 12, clientY - menuHeight - 14));
    if (navigator.vibrate) {
      try {
        navigator.vibrate(14);
      } catch {}
    }
    setPromptMenu({ msgId: msg.id, text: msg.text, x, y });
  };

  const handleUserMsgTouchStart = (e, msg) => {
    if (!msg?.text) return;
    const touch = e.touches?.[0];
    if (!touch) return;
    longPressTouchStartRef.current = { x: touch.clientX, y: touch.clientY };
    if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
    longPressTimerRef.current = setTimeout(() => {
      openPromptMenuAt(msg, touch.clientX, touch.clientY);
    }, 420);
  };

  const handleUserMsgTouchMove = (e) => {
    if (!longPressTimerRef.current || !longPressTouchStartRef.current) return;
    const touch = e.touches?.[0];
    if (!touch) return;
    const dx = Math.abs(touch.clientX - longPressTouchStartRef.current.x);
    const dy = Math.abs(touch.clientY - longPressTouchStartRef.current.y);
    if (dx > 10 || dy > 10) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const handleUserMsgTouchEnd = () => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const handleUserMsgContextMenu = (e, msg) => {
    if (!msg?.text) return;
    e.preventDefault();
    openPromptMenuAt(msg, e.clientX, e.clientY);
  };

  const handleEditPromptFromMenu = () => {
    if (!promptMenu?.text) return;
    setInput(promptMenu.text);
    setPromptMenu(null);
    setTimeout(() => {
      const el = inputTextareaRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(el.value.length, el.value.length);
      }
    }, 30);
  };

  const handleRegenerateFromMenu = () => {
    if (!promptMenu?.text || isBusy) return;
    const textToRegen = promptMenu.text;
    setPromptMenu(null);
    sendMessage(textToRegen, true);
  };

  const handleSearchGoogleFromMenu = () => {
    if (!promptMenu?.text) return;
    const googleUrl = `https://www.google.com/search?q=${encodeURIComponent(promptMenu.text)}`;
    setPromptMenu(null);
    trackLinkClick('Google Search', googleUrl);
    window.open(googleUrl, '_blank', 'noopener,noreferrer');
  };

  const handleWelcomeChipClick = (chip) => {
    if (isBusy || !chip) return;
    if (chip.action === 'upload') {
      showToast('Select a photo to ask your doubt');
      galleryInputRef.current?.click();
      return;
    }
    const promptToSend = typeof chip === 'string' ? chip : chip.prompt || chip.label;
    if (promptToSend) sendMessage(promptToSend);
  };

  const speakWithBrowserFallback = (text) =>
    new Promise((resolve) => {
      try {
        if (!window.speechSynthesis) {
          resolve();
          return;
        }
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(text);
        utter.lang = /[\u0900-\u097F]/.test(text) ? 'hi-IN' : 'en-IN';
        utter.rate = 1.05;
        utter.onend = () => resolve();
        utter.onerror = () => resolve();
        window.speechSynthesis.speak(utter);
      } catch {
        resolve();
      }
    });

  const fetchAudioChunkBlobUrl = async (chunkText, voiceKey, isLiveCall = false) => {
    const cacheKey = `${voiceKey}::${chunkText}`;
    if (audioCacheRef.current.has(cacheKey)) {
      return audioCacheRef.current.get(cacheKey);
    }

    try {
      const res = await fetch(API_ENDPOINTS.TTS, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: chunkText, voice: voiceKey, isLiveCall })
      });

      const contentType = String(res.headers.get('content-type') || '').toLowerCase();
      if (res.ok && contentType.includes('audio')) {
        const rate = parseFloat(res.headers.get('x-playback-rate') || '1.0') || 1.0;
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const entry = { url, rate };
        if (audioCacheRef.current.size > 40) {
          const oldestKey = audioCacheRef.current.keys().next().value;
          const oldest = audioCacheRef.current.get(oldestKey);
          if (oldest?.url) URL.revokeObjectURL(oldest.url);
          audioCacheRef.current.delete(oldestKey);
        }
        audioCacheRef.current.set(cacheKey, entry);
        return entry;
      }
    } catch {}
    return null;
  };

  const playAudioUrl = (entry) =>
    new Promise((resolve) => {
      if (!entry?.url) {
        resolve();
        return;
      }
      const audio = new Audio(entry.url);
      audio.playbackRate = entry.rate || 1.0;
      activeAudioRef.current = audio;
      audio.onended = () => {
        if (activeAudioRef.current === audio) activeAudioRef.current = null;
        resolve();
      };
      audio.onerror = () => {
        if (activeAudioRef.current === audio) activeAudioRef.current = null;
        resolve();
      };
      audio.play().catch(() => {
        if (activeAudioRef.current === audio) activeAudioRef.current = null;
        resolve();
      });
    });

  const stopSpeaking = () => {
    speechStopFlagRef.current = true;
    liveAudioQueueRef.current = [];
    liveQueuePlayingRef.current = false;
    if (activeAudioRef.current) {
      try {
        activeAudioRef.current.pause();
        activeAudioRef.current.currentTime = 0;
      } catch {}
      activeAudioRef.current = null;
    }
    try {
      if (window.speechSynthesis) window.speechSynthesis.cancel();
    } catch {}
    setSpeakingMsgId(null);
  };

  const handleSpeakMessage = async (msgId, rawText) => {
    if (speakingMsgId === msgId) {
      stopSpeaking();
      return;
    }

    stopSpeaking();
    const cleaned = cleanTextForSpeech(rawText);
    if (!cleaned) return;

    speechStopFlagRef.current = false;
    setSpeakingMsgId(msgId);
    const voiceKey = selectedVoiceRef.current;
    const chunks = splitTextIntoSpeechChunks(cleaned);

    try {
      let nextFetchPromise =
        chunks.length > 0 ? fetchAudioChunkBlobUrl(chunks[0], voiceKey, false) : null;

      for (let i = 0; i < chunks.length; i += 1) {
        if (speechStopFlagRef.current) break;

        const currentPromise = nextFetchPromise;
        nextFetchPromise =
          i + 1 < chunks.length ? fetchAudioChunkBlobUrl(chunks[i + 1], voiceKey, false) : null;

        const entry = currentPromise ? await currentPromise : null;
        if (speechStopFlagRef.current) break;

        if (entry) {
          await playAudioUrl(entry);
        } else {
          await speakWithBrowserFallback(chunks[i]);
        }
      }
    } finally {
      setSpeakingMsgId((cur) => (cur === msgId ? null : cur));
    }
  };

  const stopVoiceTyping = () => {
    if (speechRecognitionRef.current) {
      const rec = speechRecognitionRef.current;
      speechRecognitionRef.current = null;
      try {
        rec.onresult = null;
        rec.onerror = null;
        rec.onend = null;
        rec.abort();
      } catch {
        try {
          rec.stop();
        } catch {}
      }
    }
    setIsListening(false);
  };

  const handleToggleVoiceInput = () => {
    if (isListening) {
      stopVoiceTyping();
      return;
    }

    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      showToast('Please use Chrome browser for voice typing');
      return;
    }

    try {
      stopVoiceTyping();
      const rec = new SpeechRecognition();
      rec.lang = 'en-IN';
      rec.interimResults = true;
      rec.continuous = false;
      speechRecognitionRef.current = rec;
      setIsListening(true);

      const baseInput = input.trim();
      rec.onresult = (e) => {
        if (speechRecognitionRef.current !== rec) return;
        let transcript = '';
        for (let i = 0; i < e.results.length; i += 1) {
          transcript += e.results[i][0].transcript;
        }
        setInput(baseInput ? `${baseInput} ${transcript.trim()}` : transcript.trim());
      };
      rec.onerror = () => {
        if (speechRecognitionRef.current === rec) {
          speechRecognitionRef.current = null;
          setIsListening(false);
        }
      };
      rec.onend = () => {
        if (speechRecognitionRef.current === rec) {
          speechRecognitionRef.current = null;
          setIsListening(false);
        }
      };
      rec.start();
    } catch {
      setIsListening(false);
    }
  };

  // ---------------- LIVE VOICE CALL ENGINE + SAFE AI ACTION EXECUTOR ----------------
  const clearLiveIdleTimers = (resetStage = false) => {
    if (liveIdleTimerRef.current) {
      clearTimeout(liveIdleTimerRef.current);
      liveIdleTimerRef.current = null;
    }
    if (resetStage) {
      liveIdleStageRef.current = 0;
    }
  };

  const clearLiveMuteAutoEndTimer = () => {
    if (liveMuteAutoEndTimerRef.current) {
      clearTimeout(liveMuteAutoEndTimerRef.current);
      liveMuteAutoEndTimerRef.current = null;
    }
  };

  const handleOpenResumePreview = () => {
    trackLinkClick('Preview Resume PDF', APP_CONFIG.RESUME_URL);
    setShowResumeModal(true);
  };

  const handleDownloadResume = () => {
    trackLinkClick('Download Resume PDF', APP_CONFIG.RESUME_URL);
    showToast('Downloading Resume PDF...');
    const a = document.createElement('a');
    a.href = APP_CONFIG.RESUME_URL;
    a.download = APP_CONFIG.RESUME_FILENAME;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleShareApp = async () => {
    const shareUrl =
      typeof window !== 'undefined' ? window.location.origin : 'https://askvikash.netlify.app';
    const shareData = {
      title: 'Vikash AI — Personal Assistant',
      text: 'Check out Vikash AI — Personal AI Assistant with Multi-Voice, Live Call & Vision!',
      url: shareUrl
    };
    try {
      if (navigator.share) {
        await navigator.share(shareData);
        showToast('Shared successfully!');
        return;
      }
      await navigator.clipboard.writeText(shareUrl);
      showToast('App link copied to clipboard!');
    } catch {
      try {
        await navigator.clipboard.writeText(shareUrl);
        showToast('App link copied to clipboard!');
      } catch {
        showToast('Could not share link');
      }
    }
  };

  const scheduleLiveIdleCheck = (nextStage = liveIdleStageRef.current) => {
    clearLiveIdleTimers(false);
    if (!liveCallActiveRef.current || liveMutedRef.current) return;

    liveIdleStageRef.current = nextStage;

    if (nextStage === 0) {
      liveIdleTimerRef.current = setTimeout(() => {
        if (
          !liveCallActiveRef.current ||
          liveMutedRef.current ||
          isSendingRef.current ||
          liveQueuePlayingRef.current ||
          liveDraftTranscriptRef.current.trim()
        ) {
          return;
        }
        liveIdleStageRef.current = 1;
        enqueueLiveSentence('Hello, main sun raha hoon — boliye kya help karoon?');
      }, 12000);
    } else if (nextStage === 1) {
      liveIdleTimerRef.current = setTimeout(() => {
        if (
          !liveCallActiveRef.current ||
          liveMutedRef.current ||
          isSendingRef.current ||
          liveQueuePlayingRef.current ||
          liveDraftTranscriptRef.current.trim()
        ) {
          return;
        }
        liveIdleStageRef.current = 2;
        pendingEndCallAfterSpeechRef.current = true;
        pendingEndCallReasonRef.current = 'Call ended due to inactivity';
        enqueueLiveSentence(
          'Lagta hai aap busy hain — main abhi call disconnect kar raha hoon, zaroorat ho toh phir tap kar lena.'
        );
      }, 15000);
    }
  };

  const handleCopyPreviousReplyAction = async (currentBotMsgId) => {
    const prevBots = (messagesRef.current || []).filter(
      (m) => m.sender === 'bot' && m.id !== currentBotMsgId && !m.isError && m.text
    );
    if (prevBots.length === 0) {
      showToast('No previous reply found to copy');
      return;
    }
    const lastBot = prevBots[prevBots.length - 1];
    const snippet = extractBestCopyableSnippet(lastBot.text);
    try {
      await navigator.clipboard.writeText(snippet);
      showToast('Copied to clipboard!');
    } catch {
      showToast('Could not access clipboard');
    }
  };

  const handleDownloadLastImageAction = () => {
    const prevImages = (messagesRef.current || []).filter(
      (m) => m.sender === 'bot' && m.imageCard?.imageUrl && !m.imageCard.error
    );
    if (prevImages.length === 0) {
      showToast('No image found in this chat to download');
      return;
    }
    const card = prevImages[prevImages.length - 1].imageCard;
    const safeFilename = `${(card.originalPrompt || card.title || 'vikash-ai-hd')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 36) || 'vikash-ai-hd'}.png`;
    downloadImageAsset(card.imageUrl, safeFilename);
    showToast('Downloading image...');
  };

  const syncVisitorProfileToBackend = async (nextName, nextCity) => {
    try {
      const clientDevice = await getDeviceContext(cachedGeoStr);
      await fetch(API_ENDPOINTS.CHAT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_visitor',
          sessionId,
          visitorName: nextName || visitorNameRef.current || 'Visitor',
          city: nextCity || visitorCityRef.current || '',
          deviceInfo: clientDevice?.platform || ''
        })
      });
    } catch {}
  };

  const handleSaveVisitorProfile = ({ name, city }) => {
    const cleanName = String(name || '').trim();
    const cleanCity = String(city || '').trim();
    const effectiveName =
      cleanName || (visitorNameRef.current !== 'Visitor' ? visitorNameRef.current : '');
    const effectiveCity = cleanCity || visitorCityRef.current || '';

    if (effectiveName) {
      setVisitorName(effectiveName);
      visitorNameRef.current = effectiveName;
      setWelcomeGreeting((prev) => getDynamicWelcomeGreeting(chatMode, prev, effectiveName));
    }
    if (effectiveCity) {
      setVisitorCity(effectiveCity);
      visitorCityRef.current = effectiveCity;
    }

    try {
      localStorage.setItem('vikash_ai_profile_prompt_ts', String(Date.now()));
    } catch {}

    setShowVisitorModal(false);
    showToast(
      effectiveName
        ? `Nice to meet you, ${effectiveName}!`
        : 'Details saved!'
    );
    syncVisitorProfileToBackend(effectiveName, effectiveCity);
  };

  const handleSkipVisitorProfile = () => {
    try {
      localStorage.setItem('vikash_ai_profile_prompt_ts', String(Date.now()));
    } catch {}
    setShowVisitorModal(false);
  };

  const maybePromptVisitorProfileAfterTurn = (updatedMessages) => {
    if (liveCallActiveRef.current) return;
    const hasSavedName = Boolean(
      visitorNameRef.current && visitorNameRef.current !== 'Visitor'
    );
    const hasSavedCity = Boolean(visitorCityRef.current && visitorCityRef.current.trim());
    if (hasSavedName && hasSavedCity) return;

    const userTurnsCount = (Array.isArray(updatedMessages) ? updatedMessages : []).filter(
      (m) => m.sender === 'user'
    ).length;
    if (userTurnsCount < 5) return;

    try {
      const lastPromptTs = Number(localStorage.getItem('vikash_ai_profile_prompt_ts') || '0');
      const TWENTY_FOUR_HOURS = 24 * 60 * 60 * 1000;
      if (lastPromptTs > 0 && Date.now() - lastPromptTs < TWENTY_FOUR_HOURS) {
        return;
      }
      localStorage.setItem('vikash_ai_profile_prompt_ts', String(Date.now()));
    } catch {}

    setTimeout(() => {
      if (!liveCallActiveRef.current) {
        setShowVisitorModal(true);
      }
    }, 1400);
  };

  const executeAIAction = (actionObj, currentBotMsgId = '') => {
    if (!actionObj || !actionObj.action) return;

    switch (actionObj.action) {
      case 'set_voice': {
        const targetVoice = VOICE_OPTIONS.find((v) => v.id === actionObj.voiceId);
        if (targetVoice) {
          selectedVoiceRef.current = targetVoice.id;
          setSelectedVoice(targetVoice.id);
          showToast(`Voice switched to ${targetVoice.label}`);
        }
        break;
      }
      case 'end_call': {
        if (liveCallActiveRef.current) {
          pendingEndCallAfterSpeechRef.current = true;
          pendingEndCallReasonRef.current = 'Call disconnected';
        }
        break;
      }
      case 'mute_call': {
        if (liveCallActiveRef.current && !liveMutedRef.current) {
          pendingMuteAfterSpeechRef.current = true;
        }
        break;
      }
      case 'start_live_call': {
        if (!liveCallActiveRef.current) {
          pendingPostTurnActionRef.current = { action: 'start_live_call' };
        }
        break;
      }
      case 'new_chat': {
        pendingPostTurnActionRef.current = { action: 'new_chat' };
        break;
      }
      case 'open_upload': {
        pendingPostTurnActionRef.current = { action: 'open_upload' };
        break;
      }
      case 'open_camera': {
        pendingPostTurnActionRef.current = { action: 'open_camera' };
        break;
      }
      case 'copy_last': {
        handleCopyPreviousReplyAction(currentBotMsgId);
        break;
      }
      case 'download_last_image': {
        handleDownloadLastImageAction();
        break;
      }
      case 'open_social': {
        const safeUrl = String(actionObj.url || '').trim();
        if (safeUrl && /^https?:\/\//i.test(safeUrl)) {
          trackLinkClick(`AI Open: ${actionObj.label || actionObj.target}`, safeUrl);
          showToast(`Opening ${actionObj.label || 'profile'}...`);
          window.open(safeUrl, '_blank', 'noopener,noreferrer');
        }
        break;
      }
      case 'share_app': {
        pendingPostTurnActionRef.current = { action: 'share_app' };
        break;
      }
      case 'open_resume': {
        pendingPostTurnActionRef.current = { action: 'open_resume' };
        break;
      }
      case 'download_resume': {
        pendingPostTurnActionRef.current = { action: 'download_resume' };
        break;
      }
      case 'open_profile_popup': {
        pendingPostTurnActionRef.current = { action: 'open_profile_popup' };
        break;
      }
      case 'update_visitor': {
        const nextName = String(actionObj.name || '').trim();
        const nextCity = String(actionObj.city || '').trim();
        const resolvedName =
          nextName || (visitorNameRef.current !== 'Visitor' ? visitorNameRef.current : '');
        const resolvedCity = nextCity || visitorCityRef.current || '';

        if (nextName) {
          setVisitorName(nextName);
          visitorNameRef.current = nextName;
          setWelcomeGreeting((prev) => getDynamicWelcomeGreeting(chatMode, prev, nextName));
        }
        if (nextCity) {
          setVisitorCity(nextCity);
          visitorCityRef.current = nextCity;
        }
        showToast(
          nextName && nextCity
            ? `Updated: ${nextName} (${nextCity})`
            : nextName
            ? `Name updated to ${nextName}`
            : `City updated to ${nextCity}`
        );
        syncVisitorProfileToBackend(resolvedName, resolvedCity);
        break;
      }
      default:
        break;
    }
  };

  const runPostTurnActionIfAny = () => {
    const pending = pendingPostTurnActionRef.current;
    if (!pending) return;
    pendingPostTurnActionRef.current = null;

    if (pending.action === 'start_live_call') {
      if (!liveCallActiveRef.current) {
        setTimeout(() => startLiveCall(), 250);
      }
    } else if (pending.action === 'new_chat') {
      setTimeout(() => handleNewChat(), 950);
    } else if (pending.action === 'open_upload') {
      if (liveCallActiveRef.current) stopLiveCall();
      showToast('Select photo to upload');
      setTimeout(() => galleryInputRef.current?.click(), 180);
    } else if (pending.action === 'open_camera') {
      if (liveCallActiveRef.current) stopLiveCall();
      showToast('Opening camera...');
      setTimeout(() => cameraInputRef.current?.click(), 180);
    } else if (pending.action === 'share_app') {
      handleShareApp();
    } else if (pending.action === 'open_resume') {
      handleOpenResumePreview();
    } else if (pending.action === 'download_resume') {
      handleDownloadResume();
    } else if (pending.action === 'open_profile_popup') {
      if (liveCallActiveRef.current) stopLiveCall();
      setTimeout(() => setShowVisitorModal(true), 220);
    }
  };

  const scheduleLiveRecognitionRestart = (delayMs = 280) => {
    if (liveRestartTimerRef.current) {
      clearTimeout(liveRestartTimerRef.current);
      liveRestartTimerRef.current = null;
    }
    liveRestartTimerRef.current = setTimeout(() => {
      liveRestartTimerRef.current = null;
      if (
        liveCallActiveRef.current &&
        !liveMutedRef.current &&
        !isSendingRef.current &&
        !liveQueuePlayingRef.current &&
        !pendingEndCallAfterSpeechRef.current &&
        !pendingMuteAfterSpeechRef.current &&
        liveAudioQueueRef.current.length === 0
      ) {
        startLiveRecognition();
      }
    }, delayMs);
  };

  const enqueueLiveSentence = (sentence) => {
    const cleaned = cleanTextForSpeech(sentence);
    if (!cleaned || !liveCallActiveRef.current) return;
    clearLiveIdleTimers(false);
    const voiceKey = selectedVoiceRef.current;
    const promise = fetchAudioChunkBlobUrl(cleaned, voiceKey, true);
    liveAudioQueueRef.current.push({ text: cleaned, promise });
    drainLiveAudioQueue();
  };

  const drainLiveAudioQueue = async () => {
    if (liveQueuePlayingRef.current || !liveCallActiveRef.current) return;
    liveQueuePlayingRef.current = true;
    clearLiveIdleTimers(false);
    stopLiveRecognition();
    setLiveCallPhase('speaking');

    while (liveAudioQueueRef.current.length > 0 && liveCallActiveRef.current) {
      const item = liveAudioQueueRef.current.shift();
      if (!item) continue;
      const entry = await item.promise;
      if (!liveCallActiveRef.current) break;
      if (entry) {
        await playAudioUrl(entry);
      } else {
        await speakWithBrowserFallback(item.text);
      }
    }

    liveQueuePlayingRef.current = false;

    if (liveCallActiveRef.current && !isSendingRef.current) {
      if (pendingEndCallAfterSpeechRef.current) {
        const reason = pendingEndCallReasonRef.current || 'Call ended';
        stopLiveCall(reason);
        return;
      }

      if (pendingMuteAfterSpeechRef.current) {
        pendingMuteAfterSpeechRef.current = false;
        if (!liveMutedRef.current) {
          handleToggleLiveMute();
          showToast('Mic muted');
        }
        return;
      }

      if (pendingPostTurnActionRef.current) {
        runPostTurnActionIfAny();
        return;
      }

      setLiveCallPhase('listening');
      if (!liveMutedRef.current) {
        scheduleLiveRecognitionRestart(300);
        scheduleLiveIdleCheck();
      }
    }
  };

  const stopLiveRecognition = () => {
    liveListeningRef.current = false;
    if (liveSilenceTimerRef.current) {
      clearTimeout(liveSilenceTimerRef.current);
      liveSilenceTimerRef.current = null;
    }
    if (liveRestartTimerRef.current) {
      clearTimeout(liveRestartTimerRef.current);
      liveRestartTimerRef.current = null;
    }
    if (liveRecognitionRef.current) {
      const rec = liveRecognitionRef.current;
      liveRecognitionRef.current = null;
      try {
        rec.onresult = null;
        rec.onerror = null;
        rec.onend = null;
        rec.abort();
      } catch {
        try {
          rec.stop();
        } catch {}
      }
    }
  };

  const submitLiveTranscriptOnce = (rawTranscript) => {
    const finalSpoken = String(rawTranscript || '').trim();
    liveDraftTranscriptRef.current = '';
    setLiveInterimText('');
    clearLiveIdleTimers(true);
    stopLiveRecognition();

    if (!finalSpoken || !liveCallActiveRef.current || isSendingRef.current) return;

    const normalized = finalSpoken.toLowerCase().replace(/\s+/g, ' ');
    const now = Date.now();
    if (
      lastLiveSentRef.current.text === normalized &&
      now - lastLiveSentRef.current.ts < 2800
    ) {
      scheduleLiveRecognitionRestart(250);
      scheduleLiveIdleCheck(0);
      return;
    }

    lastLiveSentRef.current = { text: normalized, ts: now };
    setLiveCallPhase('thinking');
    sendMessage(finalSpoken, false, { isLiveCall: true });
  };

  const startLiveRecognition = () => {
    if (
      !liveCallActiveRef.current ||
      liveMutedRef.current ||
      isSendingRef.current ||
      liveQueuePlayingRef.current ||
      pendingEndCallAfterSpeechRef.current ||
      pendingMuteAfterSpeechRef.current
    ) {
      return;
    }
    stopLiveRecognition();

    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      showToast('Please use Chrome or Edge browser for Live Call');
      stopLiveCall();
      return;
    }

    try {
      const rec = new SpeechRecognition();
      rec.lang = 'en-IN';
      rec.continuous = true;
      rec.interimResults = true;
      liveRecognitionRef.current = rec;
      liveListeningRef.current = true;
      liveDraftTranscriptRef.current = '';
      setLiveInterimText('');
      setLiveCallPhase('listening');

      rec.onresult = (e) => {
        if (
          !liveCallActiveRef.current ||
          liveMutedRef.current ||
          !liveListeningRef.current ||
          isSendingRef.current ||
          liveQueuePlayingRef.current ||
          liveRecognitionRef.current !== rec
        ) {
          return;
        }
        let fullText = '';
        for (let i = 0; i < e.results.length; i += 1) {
          fullText += e.results[i][0].transcript;
        }
        const trimmed = fullText.trim();
        liveDraftTranscriptRef.current = trimmed;
        setLiveInterimText(trimmed);

        if (trimmed) {
          clearLiveIdleTimers(true);
        }

        if (liveSilenceTimerRef.current) clearTimeout(liveSilenceTimerRef.current);
        if (trimmed) {
          liveSilenceTimerRef.current = setTimeout(() => {
            if (!liveListeningRef.current || liveRecognitionRef.current !== rec) return;
            submitLiveTranscriptOnce(liveDraftTranscriptRef.current);
          }, 850);
        }
      };

      rec.onerror = () => {
        if (
          liveCallActiveRef.current &&
          !liveMutedRef.current &&
          liveListeningRef.current &&
          !isSendingRef.current &&
          !liveQueuePlayingRef.current &&
          liveRecognitionRef.current === rec
        ) {
          scheduleLiveRecognitionRestart(500);
        }
      };

      rec.onend = () => {
        if (
          liveCallActiveRef.current &&
          !liveMutedRef.current &&
          liveListeningRef.current &&
          !isSendingRef.current &&
          !liveQueuePlayingRef.current &&
          liveRecognitionRef.current === rec
        ) {
          scheduleLiveRecognitionRestart(350);
        }
      };

      rec.start();
    } catch {}
  };

  const startLiveCall = async () => {
    stopVoiceTyping();
    stopSpeaking();
    clearLiveIdleTimers(true);
    clearLiveMuteAutoEndTimer();
    pendingEndCallAfterSpeechRef.current = false;
    pendingEndCallReasonRef.current = '';
    pendingMuteAfterSpeechRef.current = false;
    autoScrollEnabledRef.current = true;
    liveCallActiveRef.current = true;
    liveMutedRef.current = false;
    lastLiveSentRef.current = { text: '', ts: 0 };
    setIsLiveCallActive(true);
    setIsLiveMuted(false);
    setLiveCallPhase('listening');

    fetch(`${API_ENDPOINTS.TTS}?ping=1`).catch(() => {});
    try {
      if (navigator.wakeLock?.request) {
        wakeLockRef.current = await navigator.wakeLock.request('screen');
      }
    } catch {}

    startLiveRecognition();
    scheduleLiveIdleCheck(0);
    setTimeout(() => scrollToBottom(true, true), 100);
  };

  const stopLiveCall = (toastReason = '') => {
    const wasActive = liveCallActiveRef.current;
    liveCallActiveRef.current = false;
    liveMutedRef.current = false;
    isSendingRef.current = false;
    liveDraftTranscriptRef.current = '';
    pendingEndCallAfterSpeechRef.current = false;
    pendingEndCallReasonRef.current = '';
    pendingMuteAfterSpeechRef.current = false;
    clearLiveIdleTimers(true);
    clearLiveMuteAutoEndTimer();
    if (liveHiddenAutoEndTimerRef.current) {
      clearTimeout(liveHiddenAutoEndTimerRef.current);
      liveHiddenAutoEndTimerRef.current = null;
    }
    setIsLiveCallActive(false);
    setIsLiveMuted(false);
    setLiveInterimText('');
    stopLiveRecognition();
    stopSpeaking();
    if (abortControllerRef.current) {
      try {
        abortControllerRef.current.abort();
      } catch {}
    }
    if (wakeLockRef.current) {
      try {
        wakeLockRef.current.release();
      } catch {}
      wakeLockRef.current = null;
    }
    if (wasActive && toastReason) {
      showToast(toastReason, 3200);
    }
  };

  const handleToggleLiveMute = () => {
    const nextMuted = !liveMutedRef.current;
    liveMutedRef.current = nextMuted;
    setIsLiveMuted(nextMuted);
    if (nextMuted) {
      clearLiveIdleTimers(true);
      stopLiveRecognition();
      setLiveInterimText('');
      clearLiveMuteAutoEndTimer();
      liveMuteAutoEndTimerRef.current = setTimeout(() => {
        if (liveCallActiveRef.current && liveMutedRef.current) {
          stopLiveCall('Call ended due to inactivity');
        }
      }, 120000);
    } else {
      clearLiveMuteAutoEndTimer();
      if (!liveQueuePlayingRef.current && !isSendingRef.current) {
        startLiveRecognition();
        scheduleLiveIdleCheck(0);
      }
    }
  };

  const handleLiveOrbTap = () => {
    clearLiveIdleTimers(true);
    pendingEndCallAfterSpeechRef.current = false;
    pendingEndCallReasonRef.current = '';
    pendingMuteAfterSpeechRef.current = false;

    if (liveCallPhase === 'speaking' || liveCallPhase === 'thinking') {
      stopSpeaking();
      if (abortControllerRef.current) {
        try {
          abortControllerRef.current.abort();
        } catch {}
      }
      isSendingRef.current = false;
      liveDraftTranscriptRef.current = '';
      setIsLoading(false);
      setThinkingStatus('');
      setStreamingMsgId(null);
      if (!liveMutedRef.current) {
        scheduleLiveRecognitionRestart(180);
        scheduleLiveIdleCheck(0);
      }
    } else if (liveDraftTranscriptRef.current.trim()) {
      submitLiveTranscriptOnce(liveDraftTranscriptRef.current);
    } else if (!liveMutedRef.current) {
      scheduleLiveIdleCheck(0);
    }
  };

  // ---------------- RECALL & DUAL IMAGE ENGINE ----------------
  const handleRecallPreviousImage = (promptText) => {
    const trimmed = String(promptText || '').trim();
    autoScrollEnabledRef.current = true;
    setMessages((prev) => [...prev, { id: 'u-' + Date.now(), sender: 'user', text: trimmed }]);
    setInput('');

    const prevImageMsgs = (messagesRef.current || []).filter(
      (m) => m.sender === 'bot' && m.imageCard && m.imageCard.imageUrl && !m.imageCard.error
    );

    if (prevImageMsgs.length === 0) {
      setMessages((prev) => [
        ...prev,
        {
          id: 'b-' + Date.now(),
          sender: 'bot',
          text: 'No previously generated image was found in this chat. Just tell me what you want to create and I will generate it in Full HD!',
          recommendedProjects: [],
          actionButtons: [],
          richPreviews: [],
          showLeadCard: false,
          isError: false,
          isStreaming: false
        }
      ]);
      return { ok: true };
    }

    const latestCard = prevImageMsgs[prevImageMsgs.length - 1].imageCard;
    const isArchived = Boolean(latestCard.isArchived);

    setMessages((prev) => [
      ...prev,
      {
        id: 'recall-' + Date.now(),
        sender: 'bot',
        text: isArchived
          ? 'Here is the saved low-res preview from your history. Click below if you want me to regenerate it in Full HD:'
          : 'Here is your previous HD image — you can open Full View or download it in HD:',
        imageCard: { ...latestCard },
        recommendedProjects: [],
        actionButtons: [],
        richPreviews: [],
        showLeadCard: false,
        isError: false,
        isStreaming: false
      }
    ]);
    return { ok: true };
  };

  const runImageEngineFlow = async (
    promptText,
    mode = 'generate',
    skipUserBubble = false,
    referenceImgs = []
  ) => {
    stopVoiceTyping();
    const trimmed = String(promptText || '').trim();
    if (!trimmed || isSendingRef.current || isBusy) return { ok: false };

    const shouldPrependNewChatMarker = pendingNewChatMarkerRef.current;
    pendingNewChatMarkerRef.current = false;

    isSendingRef.current = true;
    autoScrollEnabledRef.current = true;

    const recentHistory = (messagesRef.current || [])
      .filter((m) => !m.isError && m.text)
      .slice(-4)
      .map((m) => ({ role: m.sender === 'user' ? 'user' : 'model', text: m.text }));

    if (!skipUserBubble) {
      setMessages((prev) => [
        ...prev,
        {
          id: 'u-' + Date.now(),
          sender: 'user',
          text: trimmed,
          userImages: referenceImgs.map((img) => img.previewUrl)
        }
      ]);
      setInput('');
      setPendingImages([]);
    }

    const botMsgId = 'img-' + Date.now();
    setStreamingMsgId(botMsgId);
    setMessages((prev) => [
      ...prev,
      {
        id: botMsgId,
        sender: 'bot',
        text: '',
        imageCard: { loading: true, mode, originalPrompt: trimmed },
        recommendedProjects: [],
        actionButtons: [],
        richPreviews: [],
        showLeadCard: false,
        isError: false,
        isStreaming: true
      }
    ]);

    try {
      const [res, userArchiveRes] = await Promise.all([
        fetch(API_ENDPOINTS.IMAGE_ENGINE, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt: trimmed,
            mode,
            history: recentHistory,
            referenceImages:
              referenceImgs.length > 0
                ? referenceImgs.slice(0, 3).map((img) => ({ mimeType: img.mimeType, data: img.data }))
                : undefined
          })
        }),
        referenceImgs.length > 0
          ? fetch(API_ENDPOINTS.IMAGE_ENGINE, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                action: 'archive_user_thumbs',
                thumbs: referenceImgs.map((img) => ({
                  mimeType: 'image/jpeg',
                  data: img.thumbBase64 || img.data
                }))
              })
            })
              .then((r) => (r.ok ? r.json() : { urls: [] }))
              .catch(() => ({ urls: [] }))
          : Promise.resolve({ urls: [] })
      ]);

      const data = await res.json();

      if (data?.ok && data.imageUrl) {
        const finalCard = {
          loading: false,
          mode: data.mode,
          imageUrl: data.imageUrl,
          title: data.title || trimmed.slice(0, 70),
          sourceName: data.sourceName || '',
          sourceUrl: data.sourceUrl || '',
          modelUsed: data.modelUsed || 'FLUX.1 HD',
          originalPrompt: trimmed,
          isArchived: false
        };

        const botReplyText = data.mode === 'ai' ? 'Here is your HD image:' : '';

        setMessages((prev) =>
          prev.map((m) =>
            m.id === botMsgId
              ? {
                  ...m,
                  text: botReplyText,
                  imageCard: finalCard,
                  isStreaming: false
                }
              : m
          )
        );

        (async () => {
          try {
            const clientDevice = await getDeviceContext(cachedGeoStr);
            const isDataUrl = data.imageUrl.startsWith('data:image/');
            const lowResThumb = isDataUrl
              ? await createLowResArchiveThumbFromDataUrl(data.imageUrl, 480, 0.52)
              : '';

            await fetch(API_ENDPOINTS.IMAGE_ENGINE, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                action: 'archive_thumb',
                folder: data.mode === 'ai' ? 'ai-generated' : 'web-images',
                thumbBase64: lowResThumb || undefined,
                directUrl: !isDataUrl ? data.imageUrl : undefined,
                logTurn: true,
                sessionId,
                visitorName,
                deviceInfo: clientDevice?.platform || '',
                city: clientDevice?.locationText || '',
                userPrompt: trimmed,
                userImageUrls: userArchiveRes?.urls || [],
                botReplyText: botReplyText || `Web Image: ${finalCard.title}`,
                prependNewChatMarker: shouldPrependNewChatMarker,
                imageCard: {
                  mode: finalCard.mode,
                  title: finalCard.title,
                  sourceName: finalCard.sourceName,
                  sourceUrl: finalCard.sourceUrl,
                  modelUsed: finalCard.modelUsed,
                  originalPrompt: trimmed
                }
              })
            });
          } catch {}
        })();

        return { ok: true };
      }

      setMessages((prev) =>
        prev.map((m) =>
          m.id === botMsgId
            ? {
                ...m,
                text: '',
                imageCard: {
                  loading: false,
                  mode,
                  error:
                    data?.error ||
                    (mode === 'search'
                      ? 'Could not find a clear web image for this topic. Would you like AI to generate it instead?'
                      : 'Could not generate the image. Please try again.'),
                  originalPrompt: trimmed
                },
                isStreaming: false
              }
            : m
        )
      );
      return { ok: false };
    } catch {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === botMsgId
            ? {
                ...m,
                text: '',
                imageCard: {
                  loading: false,
                  mode,
                  error: 'Network error while loading image. Please try again.',
                  originalPrompt: trimmed
                },
                isStreaming: false
              }
            : m
        )
      );
      return { ok: false };
    } finally {
      isSendingRef.current = false;
      setStreamingMsgId((cur) => (cur === botMsgId ? null : cur));
    }
  };

  // ---------------- MAIN CHAT & MULTI-IMAGE VISION SEND ----------------
  const handleStopGeneration = () => {
    if (abortControllerRef.current) {
      try {
        abortControllerRef.current.abort();
      } catch {}
    }
    isSendingRef.current = false;
    pendingPostTurnActionRef.current = null;
    setIsLoading(false);
    setThinkingStatus('');
    setStreamingMsgId(null);
  };

  const handleNewChat = () => {
    cancelSmoothScrollAnimation();
    autoScrollEnabledRef.current = true;
    stopVoiceTyping();
    stopSpeaking();
    stopLiveCall();
    isSendingRef.current = false;
    pendingPostTurnActionRef.current = null;

    const hadPreviousMessages = (messagesRef.current || []).length > 0;
    if (hadPreviousMessages) {
      pendingNewChatMarkerRef.current = true;
      fetch(API_ENDPOINTS.CHAT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'mark_new_chat', sessionId })
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (data?.success) {
            pendingNewChatMarkerRef.current = false;
          }
        })
        .catch(() => {});
    }

    setPendingImages([]);
    setInput('');
    setThinkingStatus('');
    setWelcomeGreeting((prev) =>
      getDynamicWelcomeGreeting(chatMode, prev, visitorNameRef.current)
    );
    setWelcomeSuggestions((prev) => pickBalancedSuggestions(chatMode, prev));
    setMessages([]);
    showToast('New chat started');
  };

  const sendMessage = async (textToSend, isRetry = false, options = {}) => {
    stopVoiceTyping();

    const trimmed = String(textToSend || '').trim();
    const attachedImgs = !isRetry ? options.images || pendingImages : [];
    if ((!trimmed && attachedImgs.length === 0) || isSendingRef.current || isBusy) {
      return { ok: false };
    }

    if (
      attachedImgs.length > 0 &&
      !options.isLiveCall &&
      !isRetry &&
      detectImageEditOrTryOnIntent(trimmed)
    ) {
      return runImageEngineFlow(trimmed, 'generate', false, attachedImgs);
    }

    if (
      attachedImgs.length === 0 &&
      !options.isLiveCall &&
      !isRetry &&
      detectRecallImageIntent(trimmed)
    ) {
      return handleRecallPreviousImage(trimmed);
    }

    if (attachedImgs.length === 0 && !options.isLiveCall && !isRetry) {
      const detectedImageMode = detectImageIntent(trimmed);
      if (detectedImageMode) {
        return runImageEngineFlow(trimmed, detectedImageMode, false);
      }
    }

    isSendingRef.current = true;
    autoScrollEnabledRef.current = true;
    pendingPostTurnActionRef.current = null;
    const shouldPrependNewChatMarker = pendingNewChatMarkerRef.current;
    pendingNewChatMarkerRef.current = false;

    if (!isRetry) {
      setMessages((prev) => [
        ...prev,
        {
          id: 'u-' + Date.now(),
          sender: 'user',
          text: trimmed,
          userImages: attachedImgs.map((img) => img.previewUrl)
        }
      ]);
      setInput('');
      setPendingImages([]);
    } else {
      setMessages((prev) => prev.filter((m) => !m.isError));
    }

    setIsLoading(true);
    setThinkingStatus(
      attachedImgs.length > 0 ? 'Preparing your image(s)...' : 'Starting up...'
    );
    const botMsgId = 'b-' + Date.now();
    const controller = new AbortController();
    abortControllerRef.current = controller;
    const timeoutId = setTimeout(() => controller.abort(), 35000);

    try {
      const liveAppContext = collectLiveAppSnapshot();

      const [clientDevice, archiveRes] = await Promise.all([
        getDeviceContext(cachedGeoStr),
        attachedImgs.length > 0
          ? fetch(API_ENDPOINTS.IMAGE_ENGINE, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                action: 'archive_user_thumbs',
                thumbs: attachedImgs.map((img) => ({
                  mimeType: 'image/jpeg',
                  data: img.thumbBase64 || img.data
                }))
              })
            })
              .then((r) => (r.ok ? r.json() : { urls: [] }))
              .catch(() => ({ urls: [] }))
          : Promise.resolve({ urls: [] })
      ]);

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
          visitorName: visitorNameRef.current,
          visitorCity: visitorCityRef.current || cachedGeoStr,
          chatMode,
          isLiveCall: Boolean(options.isLiveCall),
          prependNewChatMarker: shouldPrependNewChatMarker,
          message: trimmed,
          images:
            attachedImgs.length > 0
              ? attachedImgs.map((img) => ({ mimeType: img.mimeType, data: img.data }))
              : undefined,
          userImageUrls: archiveRes?.urls || [],
          history: historyPayload,
          clientDevice: {
            ...clientDevice,
            locationText: visitorCityRef.current || clientDevice?.locationText || ''
          },
          appContext: liveAppContext,
          customKnowledge: VIKASH_CUSTOM_KNOWLEDGE
        })
      });

      if (!res.ok || !res.body) {
        throw new Error(`HTTP ${res.status}`);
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
          showResumeCard: false,
          isError: false,
          isStreaming: true
        }
      ]);

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let sseBuf = '';
      let accumulatedText = '';
      let liveSentenceBuf = '';
      let finalPayload = null;

      const handleSsePayload = (obj) => {
        if (!obj) return;
        if (obj.type === 'action') {
          executeAIAction(obj, botMsgId);
        } else if (obj.type === 'status' && obj.text) {
          setThinkingStatus(String(obj.text));
        } else if (obj.type === 'delta' && obj.text) {
          if (!accumulatedText) setThinkingStatus('');
          accumulatedText += obj.text;
          setMessages((prev) =>
            prev.map((m) => (m.id === botMsgId ? { ...m, text: accumulatedText } : m))
          );

          if (options.isLiveCall && liveCallActiveRef.current) {
            liveSentenceBuf += obj.text;
            let extracted = extractNextSpokenSentence(liveSentenceBuf);
            while (extracted) {
              enqueueLiveSentence(extracted.sentence);
              liveSentenceBuf = extracted.rest;
              extracted = extractNextSpokenSentence(liveSentenceBuf);
            }
          }
        } else if (obj.type === 'done') {
          finalPayload = obj;
        }
      };

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        sseBuf += decoder.decode(value, { stream: true });
        const lines = sseBuf.split(/\r?\n/);
        sseBuf = lines.pop() || '';
        for (const line of lines) {
          const t = line.trim();
          if (!t.startsWith('data:')) continue;
          const raw = t.slice(5).trim();
          if (!raw || raw === '[DONE]') continue;
          try {
            handleSsePayload(JSON.parse(raw));
          } catch {}
        }
      }

      if (options.isLiveCall && liveCallActiveRef.current && liveSentenceBuf.trim()) {
        enqueueLiveSentence(liveSentenceBuf.trim());
        liveSentenceBuf = '';
      }

      const finalText = (finalPayload?.reply || accumulatedText || '').trim();
      const isErr = Boolean(finalPayload?.isError) || !finalText;

      if (finalPayload?.detectedVisitorName && finalPayload.detectedVisitorName !== 'Visitor') {
        setVisitorName(finalPayload.detectedVisitorName);
        visitorNameRef.current = finalPayload.detectedVisitorName;
        setWelcomeGreeting((prev) =>
          getDynamicWelcomeGreeting(chatMode, prev, finalPayload.detectedVisitorName)
        );
      }

      const nextMessagesSnapshot = (messagesRef.current || []).map((m) =>
        m.id === botMsgId
          ? {
              ...m,
              text: finalText || 'Something went wrong, please try again.',
              recommendedProjects: finalPayload?.recommendedProjects || [],
              actionButtons: finalPayload?.actionButtons || [],
              richPreviews: finalPayload?.richPreviews || [],
              showLeadCard: Boolean(finalPayload?.showLeadCard),
              showResumeCard: Boolean(finalPayload?.showResumeCard),
              whatsappNumber: finalPayload?.whatsappNumber || APP_CONFIG.DEFAULT_WHATSAPP_NUMBER,
              isError: isErr,
              retryPrompt: isErr ? trimmed : '',
              isStreaming: false
            }
          : m
      );

      setMessages(nextMessagesSnapshot);

      if (!isErr && !options.isLiveCall && !pendingPostTurnActionRef.current) {
        maybePromptVisitorProfileAfterTurn(nextMessagesSnapshot);
      }

      return { ok: !isErr };
    } catch (err) {
      const wasAborted = err?.name === 'AbortError';
      setMessages((prev) => {
        const exists = prev.some((m) => m.id === botMsgId);
        if (exists) {
          return prev.map((m) =>
            m.id === botMsgId
              ? {
                  ...m,
                  isStreaming: false,
                  isError: !m.text && !wasAborted,
                  text: m.text || (wasAborted ? 'Stopped.' : 'Something went wrong, please try again.'),
                  retryPrompt: !m.text && !wasAborted ? trimmed : ''
                }
              : m
          );
        }
        if (wasAborted) return prev;
        return [
          ...prev,
          {
            id: botMsgId,
            sender: 'bot',
            text: 'Something went wrong, please try again.',
            isError: true,
            retryPrompt: trimmed,
            isStreaming: false
          }
        ];
      });
      return { ok: false };
    } finally {
      clearTimeout(timeoutId);
      isSendingRef.current = false;
      setIsLoading(false);
      setThinkingStatus('');
      setStreamingMsgId((cur) => (cur === botMsgId ? null : cur));
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }

      if (options.isLiveCall && liveCallActiveRef.current) {
        if (!liveQueuePlayingRef.current && liveAudioQueueRef.current.length === 0) {
          if (pendingEndCallAfterSpeechRef.current) {
            stopLiveCall(pendingEndCallReasonRef.current || 'Call disconnected');
          } else if (pendingMuteAfterSpeechRef.current) {
            pendingMuteAfterSpeechRef.current = false;
            if (!liveMutedRef.current) {
              handleToggleLiveMute();
              showToast('Mic muted');
            }
          } else if (pendingPostTurnActionRef.current) {
            runPostTurnActionIfAny();
          } else {
            setLiveCallPhase('listening');
            if (!liveMutedRef.current) {
              scheduleLiveRecognitionRestart(300);
              scheduleLiveIdleCheck(0);
            }
          }
        }
      } else {
        runPostTurnActionIfAny();
      }
    }
  };

  const hasDraft = input.trim().length > 0 || pendingImages.length > 0;
  const canSend = hasDraft && !isBusy;
  const activeVoiceObj =
    VOICE_OPTIONS.find((v) => v.id === selectedVoice) || VOICE_OPTIONS[0];

  return (
    <div className="relative h-[100dvh] w-full flex flex-col bg-white overflow-hidden">
      <style>{`
        @keyframes vkThinkDot1 {
          0%, 74.9% { opacity: 1; }
          75%, 100% { opacity: 0; }
        }
        @keyframes vkThinkDot2 {
          0%, 24.9% { opacity: 0; }
          25%, 74.9% { opacity: 1; }
          75%, 100% { opacity: 0; }
        }
        @keyframes vkThinkDot3 {
          0%, 49.9% { opacity: 0; }
          50%, 74.9% { opacity: 1; }
          75%, 100% { opacity: 0; }
        }
        @keyframes vkStatusSlideIn {
          0% { opacity: 0; transform: translateY(10px); }
          100% { opacity: 1; transform: translateY(0); }
        }
        @keyframes vkStatusSlideOut {
          0% { opacity: 1; transform: translateY(0); }
          100% { opacity: 0; transform: translateY(-10px); }
        }
        @keyframes vkChipsFadeIn {
          0% { opacity: 0; transform: translateY(6px); }
          100% { opacity: 1; transform: translateY(0); }
        }
        .vk-think-dot-1 { animation: vkThinkDot1 1.4s infinite linear; }
        .vk-think-dot-2 { animation: vkThinkDot2 1.4s infinite linear; }
        .vk-think-dot-3 { animation: vkThinkDot3 1.4s infinite linear; }
        .vk-status-enter { animation: vkStatusSlideIn 0.26s cubic-bezier(0.22, 1, 0.36, 1) forwards; }
        .vk-status-exit { animation: vkStatusSlideOut 0.24s cubic-bezier(0.4, 0, 1, 1) forwards; }
        .vk-chips-enter { animation: vkChipsFadeIn 0.28s ease-out 0.08s both; }
      `}</style>

      {/* Drag & Drop Full-Screen Overlay */}
      {isDraggingFile && (
        <div className="fixed inset-0 z-[65] bg-neutral-900/45 backdrop-blur-[2px] flex items-center justify-center p-6 pointer-events-none">
          <div className="bg-white border-2 border-dashed border-neutral-900 rounded-3xl px-8 py-7 text-center shadow-2xl space-y-2 max-w-xs">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-neutral-100 flex items-center justify-center text-neutral-900">
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="2"
                  d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"
                />
              </svg>
            </div>
            <div className="text-sm font-semibold text-neutral-900">Drop images here</div>
            <div className="text-xs text-neutral-500">
              Upload up to {MAX_ATTACH_IMAGES} images at once
            </div>
          </div>
        </div>
      )}

      {/* Floating Toast Notification */}
      {toastMsg && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-[60] max-w-[90vw] px-4 py-2 rounded-full bg-neutral-900/95 backdrop-blur-md text-white text-xs font-medium shadow-lg text-center pointer-events-none">
          {toastMsg}
        </div>
      )}

      {/* Clean Minimal Top Header */}
      <header className="flex-none h-14 px-3.5 sm:px-5 border-b border-neutral-100 bg-white/95 backdrop-blur-md flex items-center justify-between gap-2 z-30">
        <button
          type="button"
          onClick={handleSecretLogoTap}
          data-ui-control="Vikash AI Avatar & Header Logo"
          data-ui-location="Top-left of the header bar"
          data-ui-color="Circular profile photo (loaded instantly from local /avatar.jpg) with soft neutral ring"
          data-ui-purpose="Shows Vikash AI branding (secretly opens Admin Dashboard on 10 quick taps)"
          className="flex items-center gap-2.5 min-w-0 text-left focus:outline-none select-none"
        >
          <div
            className={`w-8 h-8 rounded-full overflow-hidden flex items-center justify-center flex-shrink-0 ring-1 ring-neutral-200/80 shadow-2xs ${
              avatarError ? 'bg-neutral-900' : 'bg-neutral-100'
            }`}
          >
            {!avatarError ? (
              <img
                src={APP_CONFIG.AVATAR_URL}
                alt="Vikash AI"
                loading="eager"
                decoding="async"
                onError={() => setAvatarError(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <span className="text-xs font-bold text-white">V</span>
            )}
          </div>
          <div className="min-w-0">
            <div className="text-[14.5px] font-semibold text-neutral-900 tracking-tight leading-none truncate">
              Vikash AI
            </div>
            <div className="text-[10.5px] text-neutral-400 mt-0.5 truncate">
              {chatMode === 'recruiter' ? 'Portfolio & Recruiter Mode' : 'Personal Assistant'}
            </div>
          </div>
        </button>

        <div className="flex items-center gap-2 flex-shrink-0">
          <div ref={voiceMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setShowVoiceMenu((prev) => !prev)}
              data-ui-control="AI Voice Selector (Multi-Voice Personas Icon)"
              data-ui-location="Top-right of the header bar, right next to New Chat"
              data-ui-color="Light gray circular button with person-and-sound-wave icon (turns black when menu is open)"
              data-ui-purpose={`Switch between ${VOICE_OPTIONS.length} AI voices (currently: ${activeVoiceObj.label})`}
              className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors ${
                showVoiceMenu
                  ? 'bg-neutral-900 text-white'
                  : 'bg-neutral-100 hover:bg-neutral-200/80 text-neutral-700'
              }`}
              title={`Voice: ${activeVoiceObj.label}`}
              aria-label="Select AI Voice"
            >
              <svg className="w-[19px] h-[19px]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <circle cx="8.5" cy="8" r="3" strokeWidth="1.9" />
                <path
                  strokeLinecap="round"
                  strokeWidth="1.9"
                  d="M3.2 19c0-2.7 2.3-4.8 5.3-4.8s5.3 2.1 5.3 4.8"
                />
                <path
                  strokeLinecap="round"
                  strokeWidth="1.9"
                  d="M14 5.5a2.6 2.6 0 010 5M15.5 14.5c2.2.3 3.8 2 3.8 4.5"
                />
                <path
                  strokeLinecap="round"
                  strokeWidth="1.9"
                  d="M19.5 6.8a3.2 3.2 0 010 4.4"
                />
              </svg>
            </button>

            {showVoiceMenu && (
              <div className="absolute right-0 mt-2 w-56 bg-white rounded-2xl shadow-xl border border-neutral-200/90 py-1.5 z-50">
                <div className="px-3.5 py-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-neutral-400">
                  AI Voice
                </div>
                {VOICE_OPTIONS.map((v) => {
                  const isActive = v.id === selectedVoice;
                  return (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => {
                        setSelectedVoice(v.id);
                        setShowVoiceMenu(false);
                        showToast(`Voice: ${v.label}`);
                      }}
                      className={`w-full px-3.5 py-2 text-left flex items-center justify-between gap-2 transition-colors ${
                        isActive ? 'bg-neutral-100/90' : 'hover:bg-neutral-50'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-neutral-900 truncate">{v.label}</div>
                        <div className="text-[10.5px] text-neutral-400 truncate">{v.subtitle}</div>
                      </div>
                      {isActive && (
                        <svg className="w-4 h-4 text-neutral-900 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.3" d="M5 13l4 4L19 7" />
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
            onClick={handleNewChat}
            data-ui-control="New Chat Button"
            data-ui-location="Top-right corner of the header bar"
            data-ui-color="Light gray rounded pill button with dark gray text and compose icon"
            data-ui-purpose="Starts a fresh chat screen while preserving session continuity"
            className="h-9 px-3 rounded-full bg-neutral-100 hover:bg-neutral-200/80 text-neutral-800 text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
            title="New Chat"
            aria-label="New Chat"
          >
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2"
                d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"
              />
            </svg>
            <span>New Chat</span>
          </button>
        </div>
      </header>

      {/* Main Scrollable Chat Area */}
      <main
        ref={chatScrollRef}
        onScroll={handleChatScroll}
        onWheel={handleChatWheel}
        onTouchStart={handleChatTouchStart}
        onTouchEnd={handleChatTouchEnd}
        onTouchCancel={handleChatTouchEnd}
        className="flex-1 overflow-y-auto px-3.5 sm:px-5 py-4 flex flex-col"
      >
        {isFreshChat ? (
          <div className="flex-1 flex flex-col items-center justify-center text-center w-full max-w-xl mx-auto px-2 pb-10 space-y-5">
            <div
              className={`w-14 h-14 rounded-full overflow-hidden flex items-center justify-center ring-4 ring-neutral-100 shadow-sm ${
                avatarError ? 'bg-neutral-900' : 'bg-neutral-100'
              }`}
            >
              {!avatarError ? (
                <img
                  src={APP_CONFIG.AVATAR_URL}
                  alt="Vikash AI"
                  loading="eager"
                  decoding="async"
                  onError={() => setAvatarError(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <span className="text-lg font-bold text-white">V</span>
              )}
            </div>

            <div className="max-w-[300px] sm:max-w-md px-1">
              <h1 className="text-[17px] sm:text-xl font-semibold text-neutral-900 tracking-tight leading-snug line-clamp-2">
                {welcomeGreeting}
              </h1>
            </div>

            <div className="vk-chips-enter grid grid-cols-2 sm:flex sm:flex-wrap sm:items-center sm:justify-center gap-2 w-full max-w-[330px] sm:max-w-2xl pt-1">
              {welcomeSuggestions.map((chip) => {
                const label = typeof chip === 'string' ? chip : chip.label;
                const isUploadChip = chip?.action === 'upload';
                return (
                  <button
                    key={label}
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleWelcomeChipClick(chip)}
                    className="w-full sm:w-auto px-3.5 sm:px-4 py-2.5 sm:py-2 rounded-full bg-neutral-100 hover:bg-neutral-200/80 active:scale-95 disabled:opacity-50 text-neutral-700 text-xs sm:text-[13px] font-medium transition-all border border-neutral-200/60 inline-flex items-center justify-center gap-1.5 truncate"
                  >
                    {isUploadChip && (
                      <svg className="w-3.5 h-3.5 text-neutral-500 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth="2"
                          d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"
                        />
                      </svg>
                    )}
                    <span className="truncate">{label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <div ref={chatContentRef} className="w-full max-w-3xl mx-auto space-y-5 pb-4">
            {messages.map((msg) => {
              const isUser = msg.sender === 'user';

              if (isUser) {
                return (
                  <div key={msg.id} className="flex justify-end">
                    <div
                      onTouchStart={(e) => handleUserMsgTouchStart(e, msg)}
                      onTouchMove={handleUserMsgTouchMove}
                      onTouchEnd={handleUserMsgTouchEnd}
                      onTouchCancel={handleUserMsgTouchEnd}
                      onContextMenu={(e) => handleUserMsgContextMenu(e, msg)}
                      className={`max-w-[85%] sm:max-w-[75%] bg-neutral-100 rounded-[22px] px-4 py-2.5 text-[14.5px] leading-relaxed text-neutral-900 select-none sm:select-text transition-all space-y-2 ${
                        promptMenu?.msgId === msg.id
                          ? 'ring-2 ring-neutral-900/15 bg-neutral-200/75 scale-[0.985]'
                          : ''
                      }`}
                    >
                      {Array.isArray(msg.userImages) && msg.userImages.length > 0 && (
                        <div
                          className={`grid gap-1.5 ${
                            msg.userImages.length === 1
                              ? 'grid-cols-1'
                              : msg.userImages.length === 2
                              ? 'grid-cols-2'
                              : 'grid-cols-3'
                          }`}
                        >
                          {msg.userImages.map((imgSrc, imgIdx) => (
                            <img
                              key={imgIdx}
                              src={imgSrc}
                              alt={`Uploaded ${imgIdx + 1}`}
                              onClick={() =>
                                setLightboxImage({
                                  url: imgSrc,
                                  title: msg.text || `Uploaded Image ${imgIdx + 1}`,
                                  filename: `uploaded-image-${imgIdx + 1}.jpg`
                                })
                              }
                              className={`${
                                msg.userImages.length === 1 ? 'max-h-60 w-auto' : 'h-24 w-full'
                              } rounded-2xl object-cover cursor-zoom-in border border-neutral-200/80`}
                            />
                          ))}
                        </div>
                      )}
                      {msg.text && <FormattedMessage text={msg.text} />}
                    </div>
                  </div>
                );
              }

              return (
                <div key={msg.id} className="flex items-start gap-2.5 sm:gap-3">
                  <div
                    className={`w-7 h-7 rounded-full overflow-hidden flex items-center justify-center flex-shrink-0 mt-0.5 ring-1 ring-neutral-200/80 ${
                      avatarError ? 'bg-neutral-900' : 'bg-neutral-100'
                    }`}
                  >
                    {!avatarError ? (
                      <img
                        src={APP_CONFIG.AVATAR_URL}
                        alt="Vikash AI"
                        loading="eager"
                        decoding="async"
                        onError={() => setAvatarError(true)}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <span className="text-[11px] font-bold text-white">V</span>
                    )}
                  </div>

                  <div className="min-w-0 flex-1 space-y-2.5 text-[14.5px] text-neutral-900">
                    {msg.isStreaming && !msg.text && !msg.imageCard ? (
                      <div className="pt-0.5">
                        <ThinkingIndicator statusText={thinkingStatus} />
                      </div>
                    ) : (
                      msg.text && <FormattedMessage text={msg.text} />
                    )}

                    {msg.imageCard && (
                      <ChatImageCard
                        imageCard={msg.imageCard}
                        disabled={isBusy}
                        onOpenLightbox={(imgObj) => setLightboxImage(imgObj)}
                        onGenerateWithAI={(origPrompt) =>
                          runImageEngineFlow(origPrompt, 'generate', true)
                        }
                      />
                    )}

                    {Array.isArray(msg.recommendedProjects) && msg.recommendedProjects.length > 0 && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                        {msg.recommendedProjects.map((proj) => (
                          <div
                            key={proj.id || proj.name}
                            className="p-3 rounded-2xl bg-neutral-50 border border-neutral-200/90 space-y-1.5"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold text-neutral-900 truncate">
                                {proj.name}
                              </span>
                              {proj.stars > 0 && (
                                <span className="text-[10.5px] text-neutral-500 flex-shrink-0">
                                  ★ {proj.stars}
                                </span>
                              )}
                            </div>
                            <p className="text-[11.5px] text-neutral-600 line-clamp-2 leading-snug">
                              {proj.description}
                            </p>
                            <div className="flex items-center gap-2 pt-1">
                              {proj.githubUrl && (
                                <a
                                  href={proj.githubUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  onClick={() => trackLinkClick(proj.name, proj.githubUrl)}
                                  className="text-[11px] font-medium text-neutral-800 hover:underline"
                                >
                                  GitHub ↗
                                </a>
                              )}
                              {proj.liveUrl && (
                                <a
                                  href={proj.liveUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  onClick={() => trackLinkClick(`${proj.name} Live`, proj.liveUrl)}
                                  className="text-[11px] font-medium text-blue-600 hover:underline"
                                >
                                  Live Demo ↗
                                </a>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {Array.isArray(msg.actionButtons) && msg.actionButtons.length > 0 && (
                      <div className="flex flex-wrap gap-2 pt-0.5">
                        {msg.actionButtons.map((btn, idx) => (
                          <a
                            key={idx}
                            href={btn.href}
                            target={btn.type === 'CALL' ? undefined : '_blank'}
                            rel={btn.type === 'CALL' ? undefined : 'noopener noreferrer'}
                            onClick={() => trackLinkClick(btn.label, btn.href)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-neutral-100 hover:bg-neutral-200/80 text-neutral-800 text-xs font-medium transition-colors"
                          >
                            <ActionChipIcon type={btn.type} />
                            <span>{btn.label}</span>
                          </a>
                        ))}
                      </div>
                    )}

                    {!msg.isStreaming && msg.text && (
                      <LinkPreviewList
                        text={msg.text}
                        richPreviews={msg.richPreviews}
                        recommendedProjects={msg.recommendedProjects}
                        onLinkClick={trackLinkClick}
                      />
                    )}

                    {msg.showResumeCard && !msg.isStreaming && (
                      <ResumeCard
                        onPreview={handleOpenResumePreview}
                        onDownload={handleDownloadResume}
                      />
                    )}

                    {msg.showLeadCard && !msg.isStreaming && (
                      <ConnectLeadCard
                        whatsappNumber={msg.whatsappNumber}
                        defaultName={visitorName}
                        onSubmitted={(url, purpose) => trackLinkClick(`WhatsApp: ${purpose}`, url)}
                      />
                    )}

                    {msg.isError && msg.retryPrompt && (
                      <button
                        type="button"
                        onClick={() => sendMessage(msg.retryPrompt, true)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-white text-xs font-medium transition-colors"
                      >
                        Try Again ↻
                      </button>
                    )}

                    {!msg.isStreaming && !msg.isError && msg.text && !msg.imageCard && (
                      <div className="flex items-center gap-1 pt-0.5 text-neutral-400">
                        <button
                          type="button"
                          onClick={() => handleSpeakMessage(msg.id, msg.text)}
                          className={`p-1.5 rounded-lg hover:bg-neutral-100 transition-colors ${
                            speakingMsgId === msg.id ? 'text-blue-600 bg-blue-50' : 'hover:text-neutral-700'
                          }`}
                          title={speakingMsgId === msg.id ? 'Stop Speaking' : 'Listen'}
                          aria-label={speakingMsgId === msg.id ? 'Stop Speaking' : 'Listen'}
                        >
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            {speakingMsgId === msg.id ? (
                              <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                strokeWidth="2"
                                d="M21 12a9 9 0 11-18 0 9 9 0 0118 0zM9 10h6v4H9v-4z"
                              />
                            ) : (
                              <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                strokeWidth="1.9"
                                d="M15.536 8.464a5 5 0 010 7.072m2.828-9.9a9 9 0 010 12.728M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z"
                              />
                            )}
                          </svg>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleCopyMessage(msg.id, msg.text)}
                          className="p-1.5 rounded-lg hover:bg-neutral-100 hover:text-neutral-700 transition-colors"
                          title="Copy"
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
                      </div>
                    )}
                  </div>
                </div>
              );
            })}

            {isLoading && (
              <div className="flex items-start gap-2.5 sm:gap-3">
                <div
                  className={`w-7 h-7 rounded-full overflow-hidden flex items-center justify-center flex-shrink-0 mt-0.5 ring-1 ring-neutral-200/80 ${
                    avatarError ? 'bg-neutral-900' : 'bg-neutral-100'
                  }`}
                >
                  {!avatarError ? (
                    <img
                      src={APP_CONFIG.AVATAR_URL}
                      alt="Vikash AI"
                      loading="eager"
                      decoding="async"
                      onError={() => setAvatarError(true)}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span className="text-[11px] font-bold text-white">V</span>
                  )}
                </div>
                <div className="pt-0.5">
                  <ThinkingIndicator statusText={thinkingStatus} />
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>
        )}
      </main>

      {showScrollBottomBtn && !isLiveCallActive && !isFreshChat && (
        <button
          type="button"
          onClick={() => scrollToBottom(true, true)}
          aria-label="Scroll to bottom"
          className="fixed bottom-24 right-4 sm:right-6 z-20 w-9 h-9 rounded-full bg-white border border-neutral-200 shadow-md text-neutral-700 hover:bg-neutral-100 flex items-center justify-center transition-all"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.2" d="M19 14l-7 7m0 0l-7-7m7 7V3" />
          </svg>
        </button>
      )}

      {/* Modern Elevated Bottom Input Dock / Live Call Orb */}
      <footer className="flex-none bg-white px-3 sm:px-5 pt-2 pb-[max(0.85rem,env(safe-area-inset-bottom))]">
        <div className="max-w-3xl mx-auto space-y-2">
          <LiveCallOverlay
            isActive={isLiveCallActive}
            phase={liveCallPhase}
            isMuted={isLiveMuted}
            interimText={liveInterimText}
            onToggleMute={handleToggleLiveMute}
            onOrbTap={handleLiveOrbTap}
            onEndCall={() => stopLiveCall('Call ended')}
          />

          <input
            ref={galleryInputRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(e) => {
              const files = e.target.files;
              if (files && files.length > 0) handleImageFilesPicked(files);
              e.target.value = '';
            }}
          />
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => {
              const files = e.target.files;
              if (files && files.length > 0) handleImageFilesPicked(files);
              e.target.value = '';
            }}
          />

          {pendingImages.length > 0 && !isLiveCallActive && (
            <div className="flex items-center gap-2 px-1 overflow-x-auto pb-0.5">
              {pendingImages.map((img) => (
                <div
                  key={img.id}
                  className="relative flex-shrink-0 w-14 h-14 rounded-2xl bg-neutral-100 border border-neutral-200/90 overflow-hidden shadow-2xs"
                >
                  <img
                    src={img.previewUrl}
                    alt={img.name || 'Preview'}
                    className="w-full h-full object-cover"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setPendingImages((prev) => prev.filter((item) => item.id !== img.id))
                    }
                    aria-label="Remove image"
                    className="absolute top-0.5 right-0.5 w-5 h-5 rounded-full bg-neutral-900/85 text-white flex items-center justify-center text-[11px] hover:bg-neutral-700 transition-colors"
                  >
                    &times;
                  </button>
                </div>
              ))}
              <span
                className={`text-[11px] font-semibold flex-shrink-0 px-2 py-0.5 rounded-full ${
                  pendingImages.length >= MAX_ATTACH_IMAGES
                    ? 'bg-amber-100 text-amber-800'
                    : 'bg-neutral-100 text-neutral-500'
                }`}
              >
                {pendingImages.length}/{MAX_ATTACH_IMAGES}
              </span>
            </div>
          )}

          {!isLiveCallActive && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (canSend) sendMessage(input);
              }}
              className="flex items-end gap-1.5 rounded-[28px] border border-neutral-200/90 bg-neutral-50/90 focus-within:bg-white focus-within:border-neutral-300 focus-within:shadow-md shadow-xs p-1.5 transition-all"
            >
              <div ref={attachMenuRef} className="relative flex-shrink-0">
                <button
                  type="button"
                  onClick={() => setShowAttachMenu((prev) => !prev)}
                  data-ui-control="Image Upload / Camera / Paste Button"
                  data-ui-location="Bottom-left inside the chat input bar"
                  data-ui-color="Gray image icon (turns black circle when images are attached or menu is open)"
                  data-ui-purpose={`Attach up to ${MAX_ATTACH_IMAGES} images via Upload, Camera, Paste Image, Ctrl+V, or Drag & Drop`}
                  className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors ${
                    pendingImages.length > 0 || showAttachMenu
                      ? 'bg-neutral-900 text-white'
                      : 'text-neutral-500 hover:text-neutral-900 hover:bg-neutral-200/70'
                  }`}
                  aria-label="Upload Image"
                  title="Upload / Camera / Paste"
                >
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth="1.9"
                      d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"
                    />
                  </svg>
                </button>

                {showAttachMenu && (
                  <div className="absolute left-0 bottom-12 w-52 bg-white rounded-2xl shadow-xl border border-neutral-200/90 py-1.5 z-50">
                    <button
                      type="button"
                      onClick={() => {
                        setShowAttachMenu(false);
                        galleryInputRef.current?.click();
                      }}
                      className="w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-2 text-xs font-semibold text-neutral-800 hover:bg-neutral-100 transition-colors"
                    >
                      <span className="flex items-center gap-2.5">
                        <svg className="w-4 h-4 text-neutral-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth="1.9"
                            d="M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2M12 4v12m0-12l-4 4m4-4l4 4"
                          />
                        </svg>
                        <span>Upload</span>
                      </span>
                      <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-md bg-neutral-100 text-neutral-500">
                        Max {MAX_ATTACH_IMAGES}
                      </span>
                    </button>

                    <div className="mx-3 my-0.5 border-t border-neutral-100" />

                    <button
                      type="button"
                      onClick={() => {
                        setShowAttachMenu(false);
                        cameraInputRef.current?.click();
                      }}
                      className="w-full px-3.5 py-2.5 text-left flex items-center gap-2.5 text-xs font-semibold text-neutral-800 hover:bg-neutral-100 transition-colors"
                    >
                      <svg className="w-4 h-4 text-neutral-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth="1.9"
                          d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z"
                        />
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.9" d="M15 13a3 3 0 11-6 0 3 3 0 016 0z" />
                      </svg>
                      <span>Camera</span>
                    </button>

                    <div className="mx-3 my-0.5 border-t border-neutral-100" />

                    <button
                      type="button"
                      onClick={handlePasteFromClipboardButton}
                      className="w-full px-3.5 py-2.5 text-left flex items-center gap-2.5 text-xs font-semibold text-neutral-800 hover:bg-neutral-100 transition-colors"
                    >
                      <svg className="w-4 h-4 text-neutral-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth="1.9"
                          d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2"
                        />
                      </svg>
                      <span>Paste Image</span>
                    </button>
                  </div>
                )}
              </div>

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
                  pendingImages.length > 0
                    ? `Ask about ${
                        pendingImages.length > 1 ? `these ${pendingImages.length} images` : 'this image'
                      }...`
                    : isListening
                    ? 'Listening...'
                    : 'Ask anything...'
                }
                className="flex-1 bg-transparent py-2 px-1 text-sm leading-5 text-neutral-900 placeholder-neutral-400 focus:outline-none border-0 resize-none max-h-[76px]"
                autoComplete="off"
              />

              <button
                type="button"
                onClick={handleToggleVoiceInput}
                data-ui-control="Voice Typing Mic Button"
                data-ui-location="Bottom-right inside the chat input bar (left of Live Call / Send button)"
                data-ui-color="Gray mic icon (turns pulsing Red when actively listening)"
                data-ui-purpose="Dictate messages using speech-to-text"
                className={`w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 transition-colors ${
                  isListening
                    ? 'bg-red-500 text-white animate-pulse'
                    : 'text-neutral-500 hover:text-neutral-900 hover:bg-neutral-200/70'
                }`}
                aria-label="Voice Input"
                title="Voice Typing"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="1.9"
                    d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z"
                  />
                </svg>
              </button>

              {isBusy ? (
                <button
                  type="button"
                  onClick={handleStopGeneration}
                  data-ui-control="Stop Generation Button"
                  data-ui-location="Bottom-right corner of the chat input bar"
                  data-ui-color="Black circular button with white square icon"
                  data-ui-purpose="Stops the AI response mid-stream"
                  className="w-9 h-9 rounded-full bg-neutral-900 text-white flex items-center justify-center flex-shrink-0 hover:bg-neutral-700 transition-colors"
                  aria-label="Stop"
                  title="Stop"
                >
                  <span className="w-3 h-3 rounded-[2px] bg-white" />
                </button>
              ) : hasDraft ? (
                <button
                  type="submit"
                  data-ui-control="Send Message Button"
                  data-ui-location="Bottom-right corner of the chat input bar (appears when typing or image attached)"
                  data-ui-color="Black circular button with white upward arrow icon"
                  data-ui-purpose="Sends your typed message or attached images to Vikash AI"
                  className="w-9 h-9 rounded-full bg-neutral-900 text-white flex items-center justify-center flex-shrink-0 hover:bg-neutral-800 active:scale-95 transition-all shadow-xs"
                  aria-label="Send"
                  title="Send"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth="2.3"
                      d="M12 19V5m0 0l-6 6m6-6l6 6"
                    />
                  </svg>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={startLiveCall}
                  data-ui-control="Live Voice Call Button (Waveform)"
                  data-ui-location="Bottom-right corner of the chat input bar (visible when input is empty)"
                  data-ui-color="Black circular button with white audio waveform bars"
                  data-ui-purpose="Starts hands-free Live Voice Call mode with animated Misty Orb"
                  className="w-9 h-9 rounded-full bg-neutral-900 hover:bg-neutral-800 active:scale-95 text-white flex items-center justify-center flex-shrink-0 transition-all shadow-xs"
                  aria-label="Start Live Voice Call"
                  title="Live Voice Call"
                >
                  <svg className="w-[18px] h-[18px]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth="2.1"
                      d="M4 10v4M8 7v10M12 4v16M16 7v10M20 10v4"
                    />
                  </svg>
                </button>
              )}
            </form>
          )}
        </div>
      </footer>

      {/* Long-Press / Right-Click Prompt Action Menu */}
      {promptMenu && (
        <div
          ref={promptMenuRef}
          style={{ left: `${promptMenu.x}px`, top: `${promptMenu.y}px` }}
          className="fixed z-[60] w-44 bg-white rounded-2xl shadow-xl border border-neutral-200/90 py-1.5"
        >
          <button
            type="button"
            onClick={() => {
              handleCopyMessage(promptMenu.msgId, promptMenu.text);
              setPromptMenu(null);
            }}
            className="w-full px-3.5 py-2 text-left flex items-center gap-2.5 text-xs font-semibold text-neutral-800 hover:bg-neutral-100 transition-colors"
          >
            <svg className="w-4 h-4 text-neutral-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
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
            onClick={handleEditPromptFromMenu}
            className="w-full px-3.5 py-2 text-left flex items-center gap-2.5 text-xs font-semibold text-neutral-800 hover:bg-neutral-100 transition-colors"
          >
            <svg className="w-4 h-4 text-neutral-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="1.9"
                d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"
              />
            </svg>
            <span>Edit</span>
          </button>

          <div className="mx-3 my-0.5 border-t border-neutral-100" />

          <button
            type="button"
            disabled={isBusy}
            onClick={handleRegenerateFromMenu}
            className="w-full px-3.5 py-2 text-left flex items-center gap-2.5 text-xs font-semibold text-neutral-800 hover:bg-neutral-100 disabled:opacity-40 transition-colors"
          >
            <svg className="w-4 h-4 text-neutral-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="1.9"
                d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
              />
            </svg>
            <span>Regenerate</span>
          </button>

          <div className="mx-3 my-0.5 border-t border-neutral-100" />

          <button
            type="button"
            onClick={handleSearchGoogleFromMenu}
            className="w-full px-3.5 py-2 text-left flex items-center gap-2.5 text-xs font-semibold text-neutral-800 hover:bg-neutral-100 transition-colors"
          >
            <svg className="w-4 h-4 text-neutral-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="1.9"
                d="M21 21l-4.35-4.35M11 19a8 8 0 100-16 8 8 0 000 16z"
              />
            </svg>
            <span>Search on Google</span>
          </button>
        </div>
      )}

      <ImageLightbox
        image={lightboxImage}
        onClose={() => setLightboxImage(null)}
        onRegenerateHD={(origPrompt) => runImageEngineFlow(origPrompt, 'generate', true)}
      />

      <ResumePreviewModal
        isOpen={showResumeModal}
        onClose={() => setShowResumeModal(false)}
        onDownload={handleDownloadResume}
      />

      <VisitorProfileModal
        isOpen={showVisitorModal}
        initialName={visitorName}
        initialCity={visitorCity}
        avatarError={avatarError}
        onSave={handleSaveVisitorProfile}
        onSkip={handleSkipVisitorProfile}
      />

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