// File: src/components/FormattedMessage.jsx
// Vikash AI — Rich Message Formatter, Smart Boxes, Resume Card & PDF Preview Modal

import React, { useState, useEffect } from 'react';
import { APP_CONFIG } from '../config/appConfig';

export function ActionChipIcon({ type }) {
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

  const step1 = String(line || '').replace(
    /\[([^\]]+)\]\(((?:https?:\/\/|tel:|mailto:)[^)\s]+)\)/gi,
    (_, label, href) => pushToken(label, href)
  );

  const step2 = step1.replace(
    /\b((?:https?:\/\/|www\.)[^\s<>"'()]+(?:\([^\s<>"']*\))?)/gi,
    (match) => {
      const cleaned = match.replace(/[.,!?;:]+$/, '');
      const trailing = match.slice(cleaned.length);
      const href = /^www\./i.test(cleaned) ? `https://${cleaned}` : cleaned;
      return pushToken(cleaned, href) + trailing;
    }
  );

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
          {renderLinkTokens(part.slice(1, -1), `c-${i}`)}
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

export default function FormattedMessage({ text }) {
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
                <span>{block.title || (isWarn ? 'Note' : 'Pro Tip')}</span>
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

export function ResumeCard({ onPreview, onDownload }) {
  return (
    <div className="mt-2 p-3.5 rounded-2xl bg-neutral-50 border border-neutral-200/90 max-w-sm space-y-3 shadow-2xs">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-red-50 border border-red-200/70 text-red-600 flex items-center justify-center flex-shrink-0">
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="1.9"
              d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z"
            />
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.9" d="M13 3v6h6" />
          </svg>
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-xs font-semibold text-neutral-900 truncate">
            Vikash Kumar Gupta — Resume
          </div>
          <div className="text-[11px] text-neutral-500 truncate">
            B.Tech AIML • MERN Stack Developer • PDF
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onPreview}
          className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-white hover:bg-neutral-100 border border-neutral-200 text-neutral-800 text-xs font-medium transition-colors"
        >
          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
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
          <span>Preview</span>
        </button>

        <button
          type="button"
          onClick={onDownload}
          className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-white text-xs font-medium transition-colors"
        >
          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="2"
              d="M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2M7 10l5 5m0 0l5-5m-5 5V4"
            />
          </svg>
          <span>Download PDF</span>
        </button>
      </div>
    </div>
  );
}

export function ResumePreviewModal({ isOpen, onClose, onDownload }) {
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[75] bg-black/75 backdrop-blur-sm flex items-center justify-center p-2 sm:p-5"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-4xl h-[90dvh] bg-white rounded-2xl sm:rounded-3xl shadow-2xl border border-neutral-200 flex flex-col overflow-hidden"
      >
        <div className="flex-none flex items-center justify-between gap-3 px-4 sm:px-5 py-3 border-b border-neutral-200 bg-neutral-50">
          <div className="min-w-0">
            <div className="text-sm font-semibold text-neutral-900 truncate">
              Vikash Kumar Gupta — Resume
            </div>
            <div className="text-[11px] text-neutral-500 truncate">{APP_CONFIG.RESUME_FILENAME}</div>
          </div>

          <div className="flex items-center gap-2 flex-shrink-0">
            <a
              href={APP_CONFIG.RESUME_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-1.5 rounded-xl bg-white hover:bg-neutral-100 border border-neutral-200 text-neutral-700 text-xs font-medium transition-colors"
            >
              Open Tab ↗
            </a>
            <button
              type="button"
              onClick={onDownload}
              className="px-3.5 py-1.5 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-white text-xs font-medium transition-colors"
            >
              Download PDF
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Resume Preview"
              className="w-8 h-8 rounded-full bg-neutral-200/80 hover:bg-neutral-300 text-neutral-700 flex items-center justify-center text-lg transition-colors"
            >
              &times;
            </button>
          </div>
        </div>

        <div className="flex-1 bg-neutral-100 relative">
          <iframe
            src={`${APP_CONFIG.RESUME_URL}#toolbar=1&view=FitH`}
            title="Vikash Kumar Gupta Resume"
            className="w-full h-full border-0"
          />
        </div>
      </div>
    </div>
  );
}

export function ConnectLeadCard({
  whatsappNumber = APP_CONFIG.DEFAULT_WHATSAPP_NUMBER,
  defaultName = '',
  onSubmitted
}) {
  const [leadName, setLeadName] = useState(defaultName !== 'Visitor' ? defaultName : '');
  const [leadPurpose, setLeadPurpose] = useState('Internship / Job');
  const [leadNote, setLeadNote] = useState('');

  const handleSendLead = (e) => {
    e.preventDefault();
    const cleanNum = String(whatsappNumber || APP_CONFIG.DEFAULT_WHATSAPP_NUMBER).replace(/[^\d]/g, '');
    const msg = `Hi Vikash! I'm ${leadName || 'a visitor'}.\nPurpose: ${leadPurpose}${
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
          placeholder="Your name"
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
        placeholder="Short message (e.g., React project or role details)"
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