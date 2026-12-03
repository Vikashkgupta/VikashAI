// File: src/components/ImageWidgets.jsx
// Vikash AI — Image Intent & Recall Detector, Multi-Image Compressor, Low-Res Archiver, Mini-Game Loader, HD Image Card & Lightbox

import React, { useState, useEffect, useRef } from 'react';

export const MAX_ATTACH_IMAGES = 10;

/**
 * Detect whether the user is asking to recall / re-download a previously generated image
 * (e.g., "पिछली बार जो इमेज जनरेट की थी वो दोबारा दिखाओ", "last generated image download karni hai")
 */
export function detectRecallImageIntent(text) {
  const m = String(text || '').trim().toLowerCase();
  if (!m || m.length > 220) return false;
  const mentionsImage = /(?:image|photo|picture|pic|wallpaper|logo|इमेज|फोटो|फ़ोटो|तस्वीर|नक्शा|वॉलपेपर)/i.test(m);
  const mentionsPrevious =
    /(?:पिछली|पिछला|पुरानी|पहले वाली|पहली वाली|लास्ट|last|previous|earlier|pehle|pichli|pichla|dobara dikhao|दोबारा दिखाओ|दोबारा डाउनलोड|re-?download|phir se dikhao|फिर से दिखाओ)/i.test(
      m
    );
  return mentionsImage && mentionsPrevious;
}

/**
 * Detect whether a text prompt is asking for:
 * - 'generate': Create / draw / design a brand-new AI image (hits Hugging Face FLUX HD)
 * - 'search': Show / find an existing real-world image, map, or diagram from the web (fast Wikimedia/Wikipedia)
 * - null: Normal text chat
 */
export function detectImageIntent(text) {
  const raw = String(text || '').trim();
  const m = raw.toLowerCase();
  if (!m || m.length > 320) return null;

  if (detectRecallImageIntent(m)) return null;

  // Never hijack Vikash's personal Instagram / Facebook / GitHub / LinkedIn photo queries
  if (
    /instagram|insta|इंस्टा|facebook|fb|फेसबुक|linkedin|लिंक्डइन|github|vikash|विकास|tumhari|tumhara|aapki|apni|meri photo|profile photo|dp\b/i.test(
      m
    ) &&
    !/generate|जनरेट|ai image|ai से|wallpaper|logo|लोगो|draw|बनाओ|बना दो|बना के दो/i.test(m)
  ) {
    return null;
  }

  // Never hijack coding / CSS / HTML questions that just mention "image tag" or "background image"
  if (
    /\b(html|css|react|javascript|python|code|error|bug|tag|img src|component|api)\b/i.test(m) &&
    !/generate|जनरेट|draw|wallpaper|logo|बनाओ|बना दो/i.test(m)
  ) {
    return null;
  }

  const hasImageNoun =
    /(?:image|photo|picture|pic|wallpaper|logo|poster|art|artwork|sketch|illustration|cartoon|avatar|banner|thumbnail|diagram|map|नक्शा|मानचित्र|इमेज|फोटो|फ़ोटो|तस्वीर|चित्र|पिक्चर|वॉलपेपर|लोगो|पोस्टर|स्केच|डायग्राम)/i.test(
      m
    );

  // 1. Explicit AI Generation Verbs
  const hasGenerateVerb =
    /(?:generate|create|make|draw|design|paint|render|imagine|बनाओ|बना दो|बना के दो|बनाकर दो|बनाइए|जनरेट|बना दे|ड्रॉ|डिज़ाइन)/i.test(
      m
    );

  if (
    (hasImageNoun && hasGenerateVerb) ||
    /^(?:draw|paint|sketch|generate|imagine)\s+/i.test(m) ||
    /(?:ai से|ai se)\s*(?:image|photo|फोटो|इमेज|तस्वीर|नक्शा)?\s*(?:बनाओ|बना दो|banao|bana do|generate)/i.test(m)
  ) {
    return 'generate';
  }

  // 2. Web Image Fetch Verbs (show/find/give an existing photo, map, or diagram)
  const hasShowVerb =
    /(?:show|dikhao|dikha do|dikha|bhejo|bhej do|la do|lao|find|search|give me|दिखाओ|दिखा दो|दिखाइए|भेजो|भेज दो|लाओ|ला दो|चाहिए|दो)/i.test(
      m
    );

  const isMapOrDiagram = /(?:map|diagram|नक्शा|मानचित्र|डायग्राम)/i.test(m);

  if ((hasImageNoun && hasShowVerb) || (isMapOrDiagram && m.length <= 90)) {
    return 'search';
  }

  return null;
}

/**
 * Compress an uploaded/dropped/pasted image for Gemini Vision + also produce a tiny (~35KB) archive thumbnail for Supabase Storage.
 * Even 10 images combined stay ~2–2.5 MB (safely below Netlify's 6 MB limit).
 */
export function compressImageFile(file, batchCount = 1) {
  const maxDimension = batchCount >= 5 ? 960 : batchCount >= 3 ? 1120 : 1280;
  const visionQuality = batchCount >= 5 ? 0.68 : 0.78;

  return new Promise((resolve, reject) => {
    if (!file || !file.type?.startsWith('image/')) {
      reject(new Error('Please select a valid image file.'));
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image format.'));
      img.onload = () => {
        try {
          // 1. Readable Vision Image (for Gemini Vision)
          let { width, height } = img;
          if (width > maxDimension || height > maxDimension) {
            if (width >= height) {
              height = Math.round((height * maxDimension) / width);
              width = maxDimension;
            } else {
              width = Math.round((width * maxDimension) / height);
              height = maxDimension;
            }
          }

          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, width, height);
          ctx.drawImage(img, 0, 0, width, height);

          const dataUrl = canvas.toDataURL('image/jpeg', visionQuality);
          const base64 = dataUrl.split(',')[1] || '';

          // 2. Low-Res Archive Thumbnail (~30-50KB, 480px) for Supabase Storage (Admin & History)
          const thumbMax = 480;
          let tw = img.width;
          let th = img.height;
          if (tw > thumbMax || th > thumbMax) {
            if (tw >= th) {
              th = Math.round((th * thumbMax) / tw);
              tw = thumbMax;
            } else {
              tw = Math.round((tw * thumbMax) / th);
              th = thumbMax;
            }
          }
          const tCanvas = document.createElement('canvas');
          tCanvas.width = tw;
          tCanvas.height = th;
          const tCtx = tCanvas.getContext('2d');
          tCtx.fillStyle = '#ffffff';
          tCtx.fillRect(0, 0, tw, th);
          tCtx.drawImage(img, 0, 0, tw, th);
          const thumbDataUrl = tCanvas.toDataURL('image/jpeg', 0.55);
          const thumbBase64 = thumbDataUrl.split(',')[1] || '';

          resolve({
            id: `img-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            mimeType: 'image/jpeg',
            data: base64,
            thumbBase64,
            previewUrl: dataUrl,
            name: file.name || 'image.jpg'
          });
        } catch (err) {
          reject(err);
        }
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Create a lightweight ~35KB low-res thumbnail from an AI-generated HD data URL for Supabase Storage archiving.
 */
export function createLowResArchiveThumbFromDataUrl(dataUrl, maxDim = 480, quality = 0.52) {
  return new Promise((resolve) => {
    if (!dataUrl || !dataUrl.startsWith('data:image/')) {
      resolve('');
      return;
    }
    const img = new Image();
    img.onerror = () => resolve('');
    img.onload = () => {
      try {
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width >= height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        const out = canvas.toDataURL('image/jpeg', quality);
        resolve(out.split(',')[1] || '');
      } catch {
        resolve('');
      }
    };
    img.src = dataUrl;
  });
}

/**
 * Trigger a crisp full-quality HD download for both base64 data URLs and remote URLs
 */
export async function downloadImageAsset(imageUrl, filename = 'vikash-ai-hd-image.png') {
  if (!imageUrl) return;
  try {
    if (imageUrl.startsWith('data:')) {
      const mimeMatch = imageUrl.match(/^data:image\/([a-z0-9+]+);/i);
      const ext = mimeMatch?.[1]?.includes('png') ? 'png' : 'jpg';
      const finalName = filename.replace(/\.[a-z0-9]+$/i, '') + '.' + ext;
      const a = document.createElement('a');
      a.href = imageUrl;
      a.download = finalName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      return;
    }
    const res = await fetch(imageUrl);
    if (!res.ok) throw new Error('Fetch failed');
    const blob = await res.blob();
    const blobUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(blobUrl), 3000);
  } catch {
    window.open(imageUrl, '_blank', 'noopener,noreferrer');
  }
}

/**
 * Lightweight Interactive Mini-Game Card shown while AI image is generating
 * (Falling bouncing ball + draggable bottom slider paddle — mouse & touch friendly)
 */
export function PaddleBounceLoader({ mode = 'generate' }) {
  const canvasRef = useRef(null);
  const [score, setScore] = useState(0);
  const [bestScore, setBestScore] = useState(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');

    const W = 280;
    const H = 190;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    ctx.scale(dpr, dpr);

    let paddleX = W / 2 - 34;
    const paddleW = 68;
    const paddleH = 9;
    const paddleY = H - 20;

    let ballX = W / 2;
    let ballY = 36;
    let vx = (Math.random() > 0.5 ? 1 : -1) * 2.1;
    let vy = 2.35;
    const ballR = 7;

    let currentScore = 0;
    let localBest = 0;
    let flashFrames = 0;
    let animId = 0;

    const movePaddleToClientX = (clientX) => {
      const rect = canvas.getBoundingClientRect();
      if (!rect.width) return;
      const relX = ((clientX - rect.left) / rect.width) * W;
      paddleX = Math.max(6, Math.min(W - paddleW - 6, relX - paddleW / 2));
    };

    const onMouseMove = (e) => movePaddleToClientX(e.clientX);
    const onTouchMove = (e) => {
      if (e.touches?.[0]) {
        e.preventDefault();
        movePaddleToClientX(e.touches[0].clientX);
      }
    };
    const onTouchStart = (e) => {
      if (e.touches?.[0]) movePaddleToClientX(e.touches[0].clientX);
    };

    canvas.addEventListener('mousemove', onMouseMove);
    canvas.addEventListener('touchstart', onTouchStart, { passive: true });
    canvas.addEventListener('touchmove', onTouchMove, { passive: false });

    const loop = () => {
      const bg = ctx.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, '#f8fafc');
      bg.addColorStop(1, '#eef2ff');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      ctx.fillStyle = 'rgba(148, 163, 184, 0.22)';
      for (let gx = 20; gx < W; gx += 28) {
        for (let gy = 20; gy < H - 24; gy += 28) {
          ctx.beginPath();
          ctx.arc(gx, gy, 1.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      ballX += vx;
      ballY += vy;

      if (ballX - ballR <= 6) {
        ballX = 6 + ballR;
        vx = Math.abs(vx);
      } else if (ballX + ballR >= W - 6) {
        ballX = W - 6 - ballR;
        vx = -Math.abs(vx);
      }

      if (ballY - ballR <= 6) {
        ballY = 6 + ballR;
        vy = Math.abs(vy);
      }

      if (
        vy > 0 &&
        ballY + ballR >= paddleY &&
        ballY - ballR <= paddleY + paddleH &&
        ballX + ballR >= paddleX - 3 &&
        ballX - ballR <= paddleX + paddleW + 3
      ) {
        ballY = paddleY - ballR;
        const hitOffset = (ballX - (paddleX + paddleW / 2)) / (paddleW / 2);
        vx = Math.max(-3.8, Math.min(3.8, hitOffset * 3.2 + (Math.random() - 0.5) * 0.4));
        vy = -Math.min(4.2, Math.abs(vy) * 1.04 + 0.08);
        currentScore += 1;
        setScore(currentScore);
        if (currentScore > localBest) {
          localBest = currentScore;
          setBestScore(localBest);
        }
        flashFrames = 8;
      }

      if (ballY - ballR > H + 6) {
        currentScore = 0;
        setScore(0);
        ballX = W / 2 + (Math.random() - 0.5) * 80;
        ballY = 28;
        vx = (Math.random() > 0.5 ? 1 : -1) * 2.1;
        vy = 2.35;
      }

      ctx.fillStyle = flashFrames > 0 ? '#2563eb' : '#171717';
      if (flashFrames > 0) flashFrames -= 1;
      ctx.beginPath();
      ctx.roundRect(paddleX, paddleY, paddleW, paddleH, 5);
      ctx.fill();

      ctx.save();
      ctx.shadowColor = 'rgba(37, 99, 235, 0.35)';
      ctx.shadowBlur = 10;
      ctx.fillStyle = '#2563eb';
      ctx.beginPath();
      ctx.arc(ballX, ballY, ballR, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      animId = requestAnimationFrame(loop);
    };

    animId = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(animId);
      canvas.removeEventListener('mousemove', onMouseMove);
      canvas.removeEventListener('touchstart', onTouchStart);
      canvas.removeEventListener('touchmove', onTouchMove);
    };
  }, []);

  return (
    <div className="w-[296px] max-w-full rounded-2xl border border-neutral-200/90 bg-white shadow-sm overflow-hidden select-none">
      <div className="flex items-center justify-between px-3 py-2 bg-neutral-50 border-b border-neutral-100">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-2 h-2 rounded-full bg-blue-600 animate-ping flex-shrink-0" />
          <span className="text-[11.5px] font-semibold text-neutral-800 truncate">
            {mode === 'search' ? 'इमेज खोज रहा हूँ...' : 'HD इमेज बना रहा है...'}
          </span>
        </div>
        <div className="flex items-center gap-1.5 text-[10.5px] font-semibold text-neutral-500 flex-shrink-0">
          <span className="px-2 py-0.5 rounded-full bg-white border border-neutral-200 text-neutral-800">
            Score: {score}
          </span>
          {bestScore > 0 && <span className="text-neutral-400">Best {bestScore}</span>}
        </div>
      </div>

      <div className="p-2 flex flex-col items-center">
        <canvas
          ref={canvasRef}
          className="w-[280px] h-[190px] max-w-full rounded-xl border border-neutral-200/70 touch-none cursor-ew-resize"
        />
        <p className="text-[10.5px] text-neutral-400 mt-1.5">
          इमेज तैयार होने तक स्लाइडर हिलाकर बॉल को नीचे गिरने से बचाएँ
        </p>
      </div>
    </div>
  );
}

/**
 * Rendered Image Card inside Bot Message (Supports Full HD AI, Web Fetch & Low-Res Archived Recall)
 */
export function ChatImageCard({ imageCard, onOpenLightbox, onGenerateWithAI, disabled }) {
  const [imgError, setImgError] = useState(false);

  if (!imageCard) return null;

  if (imageCard.loading) {
    return <PaddleBounceLoader mode={imageCard.mode} />;
  }

  if (imageCard.error || imgError) {
    return (
      <div className="max-w-sm rounded-2xl border border-neutral-200 bg-neutral-50 p-3.5 space-y-2">
        <p className="text-xs text-neutral-700 leading-relaxed">
          {imageCard.error || 'इमेज लोड नहीं हो सकी।'}
        </p>
        {imageCard.originalPrompt && onGenerateWithAI && (
          <button
            type="button"
            disabled={disabled}
            onClick={() => onGenerateWithAI(imageCard.originalPrompt)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-white text-xs font-medium disabled:opacity-40 transition-colors"
          >
            <span>HD में AI से बनवाएँ ✨</span>
          </button>
        )}
      </div>
    );
  }

  const isWeb = imageCard.mode === 'web';
  const isArchivedAI = !isWeb && Boolean(imageCard.isArchived);
  const safeFilename = `${(imageCard.title || 'vikash-ai-hd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 40)}.png`;

  return (
    <div className="max-w-sm rounded-2xl border border-neutral-200/90 bg-white shadow-sm overflow-hidden">
      {/* Clickable Image Preview */}
      <div
        onClick={() =>
          onOpenLightbox?.({
            url: imageCard.imageUrl,
            title: imageCard.title || (isWeb ? 'Web Image' : 'AI HD Image'),
            filename: safeFilename,
            isArchivedAI,
            originalPrompt: imageCard.originalPrompt || ''
          })
        }
        className="relative group cursor-zoom-in bg-neutral-100 overflow-hidden"
      >
        <img
          src={imageCard.imageUrl}
          alt={imageCard.title || 'Vikash AI Image'}
          onError={() => setImgError(true)}
          className="w-full max-h-80 object-contain bg-neutral-100 transition-transform duration-300 group-hover:scale-[1.015]"
        />
        <span className="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-full bg-black/65 backdrop-blur-sm text-white text-[10px] font-medium">
          {isWeb
            ? `Web HD • ${imageCard.sourceName || 'Internet'}`
            : isArchivedAI
            ? 'Saved Preview (Low-Res)'
            : `AI HD • ${imageCard.modelUsed || 'FLUX'}`}
        </span>
        <span className="absolute bottom-2.5 right-2.5 px-2 py-1 rounded-lg bg-black/60 text-white text-[10px] font-medium opacity-0 group-hover:opacity-100 transition-opacity">
          Full View ⤢
        </span>
      </div>

      {/* Footer Actions & Attribution */}
      <div className="p-3 space-y-2.5">
        {imageCard.title && (
          <div className="text-xs font-semibold text-neutral-900 line-clamp-2 leading-snug">
            {imageCard.title}
          </div>
        )}

        {isWeb && (
          <p className="text-[11.5px] text-neutral-600 leading-relaxed">
            यह इमेज मैंने{' '}
            {imageCard.sourceUrl ? (
              <a
                href={imageCard.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-blue-600 hover:underline font-medium"
              >
                {imageCard.sourceName || 'Wikimedia'}
              </a>
            ) : (
              <span className="font-medium">{imageCard.sourceName || 'Internet'}</span>
            )}{' '}
            से लाकर दिखाई है। अगर आप चाहते हैं कि मैं इसे AI से खुद बनाकर दूँ, तो नीचे क्लिक करें या बताएं!
          </p>
        )}

        {isArchivedAI && (
          <p className="text-[11.5px] text-amber-800 bg-amber-50 border border-amber-200/70 rounded-xl px-2.5 py-2 leading-relaxed">
            मेरे पास इस पुरानी इमेज का अभी लो-क्वालिटी प्रीव्यू ही सेव है। क्या यही वाली इमेज चाहिए? कन्फ़र्म करें तो मैं इसे अभी <strong>Full HD</strong> में रीजेनरेट कर दूँ!
          </p>
        )}

        <div className="flex flex-wrap items-center gap-2 pt-0.5">
          <button
            type="button"
            onClick={() =>
              onOpenLightbox?.({
                url: imageCard.imageUrl,
                title: imageCard.title || 'Image Preview',
                filename: safeFilename,
                isArchivedAI,
                originalPrompt: imageCard.originalPrompt || ''
              })
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-neutral-100 hover:bg-neutral-200/80 text-neutral-800 text-xs font-medium transition-colors"
          >
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2"
                d="M4 8V4m0 0h4M4 4l5 5m11-1V4m0 0h-4m4 0l-5 5M4 16v4m0 0h4m-4 0l5-5m11 5l-5-5m5 5v-4m0 4h-4"
              />
            </svg>
            <span>Full View</span>
          </button>

          {!isArchivedAI ? (
            <button
              type="button"
              onClick={() => downloadImageAsset(imageCard.imageUrl, safeFilename)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-white text-xs font-medium transition-colors"
            >
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="2"
                  d="M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2M7 10l5 5m0 0l5-5m-5 5V4"
                />
              </svg>
              <span>Download HD</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => downloadImageAsset(imageCard.imageUrl, safeFilename)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-neutral-100 hover:bg-neutral-200 text-neutral-700 text-xs font-medium transition-colors"
            >
              <span>Download Preview</span>
            </button>
          )}

          {(isWeb || isArchivedAI) && imageCard.originalPrompt && onGenerateWithAI && (
            <button
              type="button"
              disabled={disabled}
              onClick={() => onGenerateWithAI(imageCard.originalPrompt)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold disabled:opacity-40 transition-colors ${
                isArchivedAI
                  ? 'bg-neutral-900 hover:bg-neutral-800 text-white'
                  : 'bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200/80'
              }`}
            >
              <span>{isArchivedAI ? 'हाँ, HD में रीजेनरेट करें ✨' : 'AI से बनवाएँ ✨'}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * Clean Full-Screen Image Lightbox Viewer (HD Download directly from Full View)
 */
export function ImageLightbox({ image, onClose, onRegenerateHD }) {
  useEffect(() => {
    if (!image) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [image, onClose]);

  if (!image) return null;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[70] bg-black/90 backdrop-blur-sm flex flex-col items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-4xl flex items-center justify-between gap-3 mb-3 text-white"
      >
        <span className="text-xs sm:text-sm font-medium truncate text-neutral-200">
          {image.title || 'Image Preview'}
        </span>
        <div className="flex items-center gap-2 flex-shrink-0">
          {image.isArchivedAI && image.originalPrompt && onRegenerateHD && (
            <button
              type="button"
              onClick={() => {
                onClose?.();
                onRegenerateHD(image.originalPrompt);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-blue-600 text-white text-xs font-semibold hover:bg-blue-500 transition-colors"
            >
              <span>HD में रीजेनरेट करें ✨</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => downloadImageAsset(image.url, image.filename || 'vikash-ai-hd.png')}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white text-neutral-900 text-xs font-semibold hover:bg-neutral-200 transition-colors"
          >
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2"
                d="M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2M7 10l5 5m0 0l5-5m-5 5V4"
              />
            </svg>
            <span>{image.isArchivedAI ? 'Download Preview' : 'Download HD'}</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Full View"
            className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center text-lg transition-colors"
          >
            &times;
          </button>
        </div>
      </div>

      <img
        src={image.url}
        alt={image.title || 'Full view'}
        onClick={(e) => e.stopPropagation()}
        className="max-h-[84dvh] max-w-full rounded-2xl object-contain shadow-2xl"
      />
    </div>
  );
}