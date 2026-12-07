// File: src/components/AdminModal.jsx
// Vikash AI — Admin Dashboard (100% English UI, en-IN Voice Type & Archived Image Viewer)

import React, { useState, useEffect, useRef } from 'react';
import { API_ENDPOINTS, APP_CONFIG } from '../config/appConfig';

export default function AdminModal({
  isOpen,
  onClose,
  avatarError,
  onShowToast,
  onCopyText
}) {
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
  const [previewImgUrl, setPreviewImgUrl] = useState('');
  const adminChatScrollRef = useRef(null);

  const [noteCategory, setNoteCategory] = useState('Project / Update');
  const [noteDraft, setNoteDraft] = useState('');
  const [editingNoteId, setEditingNoteId] = useState(null);
  const [isNoteListening, setIsNoteListening] = useState(false);
  const [isSavingNote, setIsSavingNote] = useState(false);

  useEffect(() => {
    if (!isOpen || !expandedSessionId || !adminAuthorized || adminTab !== 'analytics') return;
    const rafId = requestAnimationFrame(() => {
      const el = adminChatScrollRef.current;
      if (el) {
        el.scrollTop = el.scrollHeight;
      }
    });
    return () => cancelAnimationFrame(rafId);
  }, [isOpen, expandedSessionId, adminAuthorized, adminTab, adminData]);

  if (!isOpen) return null;

  const fetchAdminStats = async (pwd = adminPassword) => {
    setAdminLoading(true);
    setAdminError('');
    try {
      const res = await fetch(API_ENDPOINTS.ADMIN, {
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
      setAdminError('Could not connect to server');
    } finally {
      setAdminLoading(false);
    }
  };

  const handleDeleteSession = async (targetSessionId, e) => {
    e.stopPropagation();
    try {
      const res = await fetch(API_ENDPOINTS.ADMIN, {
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
        onShowToast?.('Session deleted');
        if (expandedSessionId === targetSessionId) setExpandedSessionId(null);
        fetchAdminStats();
      }
    } catch {}
  };

  const handleCopyTranscript = async (session, e) => {
    e.stopPropagation();
    const lines = (session.conversation || []).map((t) => {
      if (t.type === 'new_chat' || t.role === 'system') {
        const timeStr = t.ts
          ? new Date(t.ts).toLocaleString([], {
              day: 'numeric',
              month: 'short',
              hour: '2-digit',
              minute: '2-digit'
            })
          : '';
        return `--- New Chat Started${timeStr ? ` (${timeStr})` : ''} ---`;
      }
      return `${t.role === 'user' ? session.visitorName || 'Visitor' : 'Vikash AI'}: ${t.text}`;
    });
    await onCopyText?.(session.sessionId, lines.join('\n\n'));
    onShowToast?.('Chat transcript copied!');
  };

  const handleDictateNote = () => {
    try {
      const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!SpeechRecognition) {
        onShowToast?.('Please use Chrome browser for voice typing');
        return;
      }
      const recognition = new SpeechRecognition();
      recognition.lang = 'en-IN';
      recognition.interimResults = false;
      setIsNoteListening(true);
      recognition.onresult = (e) => {
        const spoken = String(e.results[0][0].transcript || '').trim();
        setIsNoteListening(false);
        if (spoken) {
          setNoteDraft((prev) => (prev.trim() ? `${prev.trim()} ${spoken}` : spoken));
          onShowToast?.('Transcribed — review and click Save');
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

      const res = await fetch(API_ENDPOINTS.ADMIN, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        onShowToast?.(data.error || 'Failed to save note');
      } else {
        onShowToast?.(editingNoteId ? 'Note updated!' : 'Saved to AI Memory!');
        setNoteDraft('');
        setEditingNoteId(null);
        fetchAdminStats();
      }
    } catch {
      onShowToast?.('Network error occurred');
    } finally {
      setIsSavingNote(false);
    }
  };

  const handleDeleteNote = async (id) => {
    try {
      const res = await fetch(API_ENDPOINTS.ADMIN, {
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
        onShowToast?.('Note deleted');
        fetchAdminStats();
      }
    } catch {}
  };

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
    <div className="fixed inset-0 bg-black/55 backdrop-blur-sm z-50 flex items-center justify-center p-0 sm:p-4">
      <div className="bg-white w-full h-[100dvh] sm:h-[92dvh] sm:max-w-6xl sm:rounded-3xl shadow-2xl border border-neutral-200 flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex-none flex items-center justify-between gap-4 px-5 sm:px-7 py-4 border-b border-neutral-200/80 bg-white">
          <div className="min-w-0">
            <h2 className="font-semibold text-neutral-900 text-base sm:text-lg tracking-tight truncate">
              Vikash AI — Admin Dashboard
            </h2>
            <p className="text-xs text-neutral-500 mt-0.5 truncate">
              {adminAuthorized
                ? 'Monitor visitor conversations, archived photos & live AI memory'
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
              onClick={onClose}
              aria-label="Close Admin Dashboard"
              className="w-9 h-9 rounded-full bg-neutral-100 hover:bg-neutral-200 text-neutral-600 hover:text-neutral-900 flex items-center justify-center text-xl font-medium transition-colors"
            >
              &times;
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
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
                    <div
                      className={`w-16 h-16 rounded-full overflow-hidden ring-4 ring-neutral-100 shadow-sm flex items-center justify-center ${
                        avatarError ? 'bg-neutral-900' : 'bg-neutral-100'
                      }`}
                    >
                      {!avatarError ? (
                        <img
                          src={APP_CONFIG.AVATAR_URL}
                          alt="Vikash"
                          loading="eager"
                          decoding="async"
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
              {/* Top Overview Strip */}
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

              {/* Split-Pane Chat Monitor */}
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

                {/* Right Column: Chat Transcript Reader */}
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
                        Click any session on the left to read the full conversation & view archived images.
                      </p>
                    </div>
                  ) : (
                    <>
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
                            if (turn.type === 'new_chat' || turn.role === 'system') {
                              const formattedTs = turn.ts
                                ? new Date(turn.ts).toLocaleString([], {
                                    day: 'numeric',
                                    month: 'short',
                                    hour: '2-digit',
                                    minute: '2-digit'
                                  })
                                : '';
                              return (
                                <div key={idx} className="flex items-center gap-3 py-2 select-none">
                                  <div className="flex-1 h-px bg-neutral-200" />
                                  <span className="px-3 py-1 rounded-full bg-amber-50 border border-amber-200/90 text-[11px] font-semibold text-amber-800 whitespace-nowrap">
                                    New Chat Started{formattedTs ? ` • ${formattedTs}` : ''}
                                  </span>
                                  <div className="flex-1 h-px bg-neutral-200" />
                                </div>
                              );
                            }

                            const isUserTurn = turn.role === 'user';
                            const userImgs = Array.isArray(turn.images) ? turn.images : [];
                            const botImgUrl = turn.imageCard?.imageUrl || '';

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
                                  className={`max-w-[88%] sm:max-w-[80%] px-4 py-3 rounded-2xl text-sm leading-relaxed whitespace-pre-wrap break-words space-y-2 ${
                                    isUserTurn
                                      ? 'bg-neutral-900 text-white rounded-tr-sm'
                                      : 'bg-neutral-100 text-neutral-900 rounded-tl-sm'
                                  }`}
                                >
                                  {userImgs.length > 0 && (
                                    <div className="flex flex-wrap gap-1.5">
                                      {userImgs.map((u, imgIdx) => (
                                        <img
                                          key={imgIdx}
                                          src={u}
                                          alt={`Visitor upload ${imgIdx + 1}`}
                                          onClick={() => setPreviewImgUrl(u)}
                                          className="w-24 h-24 rounded-xl object-cover cursor-zoom-in border border-white/20"
                                        />
                                      ))}
                                    </div>
                                  )}
                                  {turn.text && <div>{turn.text}</div>}
                                  {botImgUrl && (
                                    <div className="pt-1 space-y-1">
                                      <img
                                        src={botImgUrl}
                                        alt={turn.imageCard?.title || 'Archived image'}
                                        onClick={() => setPreviewImgUrl(botImgUrl)}
                                        className="max-h-48 w-auto rounded-xl object-contain cursor-zoom-in border border-neutral-200 bg-white"
                                      />
                                      <div className="text-[10.5px] text-neutral-500">
                                        {turn.imageCard?.mode === 'web' ? 'Web Image' : 'AI Generated (Low-Res Archive)'}
                                      </div>
                                    </div>
                                  )}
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

      {/* Quick Fullscreen Photo Viewer inside Admin */}
      {previewImgUrl && (
        <div
          onClick={() => setPreviewImgUrl('')}
          className="fixed inset-0 z-[80] bg-black/90 flex items-center justify-center p-4"
        >
          <button
            type="button"
            onClick={() => setPreviewImgUrl('')}
            className="absolute top-4 right-4 w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 text-white text-xl flex items-center justify-center"
          >
            &times;
          </button>
          <img
            src={previewImgUrl}
            alt="Archived preview"
            onClick={(e) => e.stopPropagation()}
            className="max-h-[85dvh] max-w-full rounded-2xl object-contain shadow-2xl"
          />
        </div>
      )}
    </div>
  );
}