// File: src/components/LiveCallOverlay.jsx
// Vikash AI — Hands-Free Live Voice Call Misty Orb & Controls

import React from 'react';

export default function LiveCallOverlay({
  isActive,
  phase,
  isMuted,
  interimText,
  onToggleMute,
  onOrbTap,
  onEndCall
}) {
  if (!isActive) return null;

  return (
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

      {/* Calm Status Indicator */}
      <div className="mb-3 flex flex-col items-center gap-1 max-w-[85%]">
        <div className="inline-flex items-center gap-1.5 text-[11px] font-medium tracking-wide text-neutral-500">
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              isMuted
                ? 'bg-neutral-400'
                : phase === 'listening'
                ? 'bg-sky-500 animate-pulse'
                : phase === 'thinking'
                ? 'bg-violet-500 animate-pulse'
                : 'bg-blue-600 animate-ping'
            }`}
          />
          <span>
            {isMuted
              ? 'Muted'
              : phase === 'listening'
              ? 'Listening'
              : phase === 'thinking'
              ? 'Thinking'
              : 'Speaking'}
          </span>
        </div>
        {interimText && !isMuted && (
          <p className="text-xs text-neutral-400 text-center line-clamp-1 px-3">{interimText}</p>
        )}
      </div>

      {/* Center Misty Orb + Side Mute & End Controls */}
      <div className="flex items-center justify-center gap-6">
        <button
          type="button"
          onClick={onToggleMute}
          className={`w-11 h-11 rounded-full flex items-center justify-center border shadow-sm active:scale-95 transition-all ${
            isMuted
              ? 'bg-amber-500 border-amber-500 text-white'
              : 'bg-neutral-100 hover:bg-neutral-200/80 border-neutral-200/80 text-neutral-700'
          }`}
          title={isMuted ? 'Unmute Mic' : 'Mute Mic'}
          aria-label={isMuted ? 'Unmute Mic' : 'Mute Mic'}
        >
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            {isMuted ? (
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

        <div className="relative flex items-center justify-center">
          <div
            className={`absolute inset-0 rounded-full blur-2xl transition-all duration-500 pointer-events-none ${
              isMuted
                ? 'bg-neutral-400/25 scale-95'
                : phase === 'speaking'
                ? 'bg-sky-400/55 scale-125'
                : phase === 'thinking'
                ? 'bg-indigo-400/50 scale-115'
                : 'bg-sky-300/45 scale-110'
            }`}
          />

          {!isMuted && (phase === 'speaking' || phase === 'listening') && (
            <>
              <span
                className={`vk-ring-1 absolute w-24 h-24 rounded-full border-2 pointer-events-none ${
                  phase === 'speaking' ? 'border-sky-400/60' : 'border-sky-300/45'
                }`}
              />
              <span
                className={`vk-ring-2 absolute w-24 h-24 rounded-full border pointer-events-none ${
                  phase === 'speaking' ? 'border-blue-400/50' : 'border-sky-200/40'
                }`}
              />
            </>
          )}

          <button
            type="button"
            onClick={onOrbTap}
            aria-label="Tap to interrupt or speak"
            title={
              phase === 'speaking' || phase === 'thinking'
                ? 'Tap to Interrupt'
                : 'Tap to Send / Speak'
            }
            className={`relative w-24 h-24 rounded-full overflow-hidden cursor-pointer active:scale-90 transition-transform duration-200 focus:outline-none shadow-[0_10px_35px_-5px_rgba(56,189,248,0.55)] ring-2 ring-white/80 ${
              isMuted ? '' : phase === 'speaking' ? 'vk-orb-speak' : 'vk-orb-float'
            }`}
            style={{
              background: isMuted
                ? 'radial-gradient(circle at 30% 25%, #e5e7eb 0%, #9ca3af 55%, #4b5563 100%)'
                : phase === 'thinking'
                ? 'radial-gradient(circle at 30% 25%, #e0e7ff 0%, #818cf8 48%, #4f46e5 100%)'
                : phase === 'speaking'
                ? 'radial-gradient(circle at 30% 20%, #f0f9ff 0%, #38bdf8 45%, #2563eb 100%)'
                : 'radial-gradient(circle at 35% 22%, #ffffff 0%, #7dd3fc 42%, #3b82f6 100%)'
            }}
          >
            <span
              className={`pointer-events-none absolute -inset-4 rounded-full blur-md opacity-90 ${
                phase === 'speaking' || phase === 'thinking' ? 'vk-cloud-fast-a' : 'vk-cloud-a'
              }`}
              style={{
                background: isMuted
                  ? 'radial-gradient(circle at 40% 60%, rgba(255,255,255,0.65) 0%, rgba(209,213,219,0.2) 55%, transparent 75%)'
                  : phase === 'thinking'
                  ? 'radial-gradient(circle at 35% 65%, rgba(255,255,255,0.85) 0%, rgba(196,181,253,0.6) 45%, transparent 72%)'
                  : 'radial-gradient(circle at 35% 65%, rgba(255,255,255,0.95) 0%, rgba(224,242,254,0.75) 42%, transparent 72%)'
              }}
            />

            <span
              className={`pointer-events-none absolute -inset-3 rounded-full blur-lg opacity-80 ${
                phase === 'speaking' || phase === 'thinking' ? 'vk-cloud-fast-b' : 'vk-cloud-b'
              }`}
              style={{
                background: isMuted
                  ? 'radial-gradient(circle at 70% 35%, rgba(255,255,255,0.45) 0%, transparent 65%)'
                  : phase === 'thinking'
                  ? 'radial-gradient(circle at 70% 30%, rgba(103,232,249,0.75) 0%, rgba(99,102,241,0.35) 50%, transparent 72%)'
                  : 'radial-gradient(circle at 70% 35%, rgba(255,255,255,0.85) 0%, rgba(56,189,248,0.5) 48%, transparent 72%)'
              }}
            />

            <span
              className="pointer-events-none absolute inset-0 rounded-full"
              style={{
                boxShadow:
                  'inset 0 6px 14px rgba(255,255,255,0.75), inset 0 -10px 18px rgba(30,64,175,0.32)'
              }}
            />

            {(phase === 'speaking' || phase === 'thinking') && !isMuted && (
              <span className="relative z-10 flex items-center justify-center drop-shadow-[0_1px_4px_rgba(0,0,0,0.35)]">
                <span className="w-3.5 h-3.5 rounded-[3px] bg-white/90" />
              </span>
            )}
          </button>
        </div>

        <button
          type="button"
          onClick={onEndCall}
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
  );
}