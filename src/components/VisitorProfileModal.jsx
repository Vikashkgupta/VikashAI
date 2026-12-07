// File: src/components/VisitorProfileModal.jsx
// Vikash AI — Clean Visitor Name & City Bottom-Sheet Modal (Matches Reference Mockup)

import React, { useState, useEffect } from 'react';
import { APP_CONFIG } from '../config/appConfig';

export default function VisitorProfileModal({
  isOpen,
  initialName = '',
  initialCity = '',
  avatarError = false,
  onSave,
  onSkip
}) {
  const [nameInput, setNameInput] = useState('');
  const [cityInput, setCityInput] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setNameInput(initialName && initialName !== 'Visitor' ? initialName : '');
    setCityInput(initialCity || '');
  }, [isOpen, initialName, initialCity]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onSkip?.();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onSkip]);

  if (!isOpen) return null;

  const handleSubmit = (e) => {
    e.preventDefault();
    const trimmedName = nameInput.trim();
    const trimmedCity = cityInput.trim();
    if (!trimmedName && !trimmedCity) {
      onSkip?.();
      return;
    }
    onSave?.({ name: trimmedName, city: trimmedCity });
  };

  return (
    <div
      onClick={onSkip}
      className="fixed inset-0 z-[68] bg-black/45 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-3 sm:p-4 animate-fadeIn"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[355px] bg-white rounded-[28px] shadow-2xl border border-neutral-200/90 px-6 pt-6 pb-5 text-center space-y-4 transition-all"
      >
        {/* Top Circular Avatar */}
        <div className="flex flex-col items-center space-y-2.5">
          <div
            className={`w-14 h-14 rounded-full overflow-hidden flex items-center justify-center ring-2 ring-neutral-100 shadow-sm ${
              avatarError ? 'bg-neutral-900' : 'bg-neutral-100'
            }`}
          >
            {!avatarError ? (
              <img
                src={APP_CONFIG.AVATAR_URL}
                alt="Vikash AI"
                className="w-full h-full object-cover"
              />
            ) : (
              <span className="text-lg font-bold text-white">V</span>
            )}
          </div>

          <div className="space-y-1">
            <h3 className="text-[18px] font-bold text-neutral-900 tracking-tight">Vikash AI</h3>
            <p className="text-[13px] text-neutral-600 leading-snug px-1">
              I'd love to know your name and city so I can know you better. 😊
            </p>
          </div>
        </div>

        {/* Inputs Form */}
        <form onSubmit={handleSubmit} className="space-y-2.5 pt-0.5">
          <div className="relative">
            <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400 pointer-events-none">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="1.9"
                  d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"
                />
              </svg>
            </span>
            <input
              type="text"
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              placeholder="Your Name"
              maxLength={40}
              className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-white border border-neutral-200/90 text-[13.5px] text-neutral-900 placeholder-neutral-400 focus:outline-none focus:border-neutral-900 transition-colors"
            />
          </div>

          <div className="relative">
            <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400 pointer-events-none">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="1.9"
                  d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z"
                />
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="1.9"
                  d="M15 11a3 3 0 11-6 0 3 3 0 016 0z"
                />
              </svg>
            </span>
            <input
              type="text"
              value={cityInput}
              onChange={(e) => setCityInput(e.target.value)}
              placeholder="Your City"
              maxLength={50}
              className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-white border border-neutral-200/90 text-[13.5px] text-neutral-900 placeholder-neutral-400 focus:outline-none focus:border-neutral-900 transition-colors"
            />
          </div>

          <div className="pt-1.5 space-y-2">
            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-neutral-900 hover:bg-neutral-800 active:scale-[0.99] text-white text-[13.5px] font-semibold transition-all shadow-sm"
            >
              Save &amp; Continue ↗
            </button>

            <button
              type="button"
              onClick={onSkip}
              className="w-full py-1 text-xs font-medium text-neutral-400 hover:text-neutral-700 transition-colors"
            >
              Skip
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}