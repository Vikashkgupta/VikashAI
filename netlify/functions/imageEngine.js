// File: netlify/functions/imageEngine.js
// Vikash AI — Dual Image Engine (Wikimedia Web Fetch + Hugging Face FLUX HD Generation) + Low-Res Supabase Storage Archiver

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400'
};

const STORAGE_BUCKET = 'chat-images';

function jsonResponse(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...CORS_HEADERS }
  });
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 15000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToUint8Array(base64) {
  const clean = String(base64 || '').replace(/^data:[^;]+;base64,/, '');
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function getSupabaseCredentials() {
  const url = String(process.env.SUPABASE_URL || '').trim().replace(/\/$/, '');
  const key = String(
    process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY || ''
  ).trim();
  return { url, key };
}

async function supabaseRest(path, options = {}, timeoutMs = 2500) {
  const { url, key } = getSupabaseCredentials();
  if (!url || !key) return { ok: false, data: null, error: 'Supabase not configured' };

  const headers = {
    apikey: key,
    'Content-Type': 'application/json',
    ...(options.headers || {})
  };
  if (key.startsWith('eyJ')) headers.Authorization = `Bearer ${key}`;

  try {
    const res = await fetchWithTimeout(`${url}/rest/v1/${path}`, { ...options, headers }, timeoutMs);
    const txt = await res.text().catch(() => '');
    let parsed = null;
    try {
      parsed = txt ? JSON.parse(txt) : null;
    } catch {}
    return { ok: res.ok, status: res.status, data: parsed, error: res.ok ? null : txt.slice(0, 140) };
  } catch (err) {
    return { ok: false, data: null, error: err?.message || 'Supabase fetch failed' };
  }
}

// Upload a small low-quality thumbnail (~30-60KB) to Supabase Storage bucket `chat-images`
async function uploadThumbnailToSupabase(base64Data, mimeType = 'image/jpeg', folder = 'uploads') {
  const { url, key } = getSupabaseCredentials();
  if (!url || !key || !base64Data) {
    return { ok: false, url: '', error: 'Missing Supabase credentials or data' };
  }

  const ext = mimeType.includes('png') ? 'png' : mimeType.includes('webp') ? 'webp' : 'jpg';
  const safeFolder = String(folder || 'uploads').replace(/[^a-z0-9_-]/gi, '');
  const filePath = `${safeFolder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;

  try {
    const bytes = base64ToUint8Array(base64Data);
    const headers = {
      apikey: key,
      'Content-Type': mimeType || 'image/jpeg',
      'x-upsert': 'true'
    };
    if (key.startsWith('eyJ')) headers.Authorization = `Bearer ${key}`;

    const res = await fetchWithTimeout(
      `${url}/storage/v1/object/${STORAGE_BUCKET}/${filePath}`,
      {
        method: 'POST',
        headers,
        body: bytes
      },
      6000
    );

    if (!res.ok) {
      const errTxt = await res.text().catch(() => '');
      console.log(`[Vikash AI Fallback] Supabase Storage upload failed (${res.status}): ${errTxt.slice(0, 140)}`);
      return { ok: false, url: '', error: `HTTP ${res.status}` };
    }

    const publicUrl = `${url}/storage/v1/object/public/${STORAGE_BUCKET}/${filePath}`;
    return { ok: true, url: publicUrl };
  } catch (err) {
    console.log('[Vikash AI Fallback] Supabase Storage upload exception:', err?.message || 'error');
    return { ok: false, url: '', error: err?.message || 'Upload failed' };
  }
}

// Log an AI/Web image turn into personal_chat_sessions so Admin & Page Refresh can see the low-res archive
async function logImageTurnToSupabase({
  sessionId,
  visitorName,
  deviceInfo,
  city,
  userPrompt,
  botReplyText,
  imageCard
}) {
  if (!sessionId) return { ok: false };
  const nowIso = new Date().toISOString();

  const existingRes = await supabaseRest(
    `personal_chat_sessions?session_id=eq.${encodeURIComponent(sessionId)}&select=session_id,visitor_name,conversation,message_count`,
    { method: 'GET' },
    2000
  );
  const existingRow =
    existingRes.ok && Array.isArray(existingRes.data) && existingRes.data.length > 0
      ? existingRes.data[0]
      : null;

  const prevConv = existingRow && Array.isArray(existingRow.conversation) ? existingRow.conversation : [];
  const updatedConv = [
    ...prevConv,
    { role: 'user', text: userPrompt, ts: nowIso },
    {
      role: 'model',
      text: botReplyText || (imageCard?.mode === 'ai' ? 'AI Image Generated' : 'Web Image Shown'),
      imageCard: {
        mode: imageCard?.mode || 'ai',
        imageUrl: imageCard?.imageUrl || '',
        title: imageCard?.title || '',
        sourceName: imageCard?.sourceName || '',
        sourceUrl: imageCard?.sourceUrl || '',
        modelUsed: imageCard?.modelUsed || 'FLUX',
        originalPrompt: imageCard?.originalPrompt || userPrompt,
        isArchived: true
      },
      ts: nowIso
    }
  ];

  const savedName =
    visitorName && visitorName !== 'Visitor' ? visitorName : existingRow?.visitor_name || 'Visitor';
  const nextCount = (existingRow ? Number(existingRow.message_count || 0) : 0) + 1;

  return supabaseRest(
    'personal_chat_sessions?on_conflict=session_id',
    {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify({
        session_id: sessionId,
        visitor_name: savedName,
        device_info: deviceInfo || '',
        city: city || '',
        message_count: nextCount,
        conversation: updatedConv,
        last_active: nowIso
      })
    },
    2200
  );
}

// Convert Hindi/Hinglish user request into a clean English search query or vivid AI image prompt
async function refinePromptWithGemini(userPrompt, mode = 'generate') {
  const apiKey = String(process.env.GEMINI_API_KEY || '').trim();
  const fallbackClean = String(userPrompt || '').trim();
  if (!apiKey || !fallbackClean) return fallbackClean;

  const instruction =
    mode === 'search'
      ? `Convert the user's Hindi/Hinglish/English image request into a concise 2 to 6 word English Wikipedia/Wikimedia image search query. Output ONLY the clean English search query, nothing else. Examples: "भारत का राजनीतिक नक्शा दिखाओ" -> "Political map of India", "human heart diagram dikhao" -> "Human heart anatomy diagram", "ताज महल की फोटो" -> "Taj Mahal Agra".`
      : `Convert the user's Hindi/Hinglish/English request into a vivid, detailed, high-definition English prompt for FLUX AI image generation (max 45 words). Include crisp lighting, sharp focus, and high detail. Output ONLY the English prompt, no quotes or extra explanation.`;

  const models = ['gemini-flash-lite-latest', 'gemini-flash-latest'];

  for (const model of models) {
    try {
      const res = await fetchWithTimeout(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey
          },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: instruction }] },
            contents: [{ role: 'user', parts: [{ text: fallbackClean }] }],
            generationConfig: { temperature: 0.3, maxOutputTokens: 120 }
          })
        },
        4500
      );

      if (res.ok) {
        const data = await res.json();
        const text =
          data?.candidates?.[0]?.content?.parts
            ?.map((p) => p.text || '')
            .join('')
            .replace(/^["'`]+|["'`]+$/g, '')
            .trim() || '';
        if (text) return text;
      }
    } catch {}
  }

  return fallbackClean;
}

// 1. Fast Web Image Search via Wikimedia Commons & Wikipedia (HD 1600px)
async function searchWebImage(rawQuery) {
  const searchQuery = await refinePromptWithGemini(rawQuery, 'search');
  const headers = {
    'User-Agent': 'VikashAI/1.0 (https://vikashaiai.netlify.app; contact@vikash.ai)'
  };
  const isRenderableMime = (mime) => /^image\/(jpeg|jpg|png|webp|svg\+xml)$/i.test(String(mime || ''));

  try {
    const commonsUrl =
      `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrlimit=8` +
      `&gsrsearch=${encodeURIComponent(searchQuery)}&prop=imageinfo&iiprop=url|mime|size&iiurlwidth=1600&format=json&origin=*`;

    const res = await fetchWithTimeout(commonsUrl, { headers }, 5500);
    if (res.ok) {
      const data = await res.json();
      const pages = Object.values(data?.query?.pages || {}).sort(
        (a, b) => (a.index || 99) - (b.index || 99)
      );

      for (const page of pages) {
        const info = page?.imageinfo?.[0];
        if (!info || !isRenderableMime(info.mime)) continue;
        const imgUrl = info.thumburl || info.url;
        if (!imgUrl) continue;
        if (info.width && info.height && (info.width < 200 || info.height < 180)) continue;

        const cleanTitle = String(page.title || searchQuery)
          .replace(/^File:/i, '')
          .replace(/\.[a-z0-9]+$/i, '')
          .replace(/_/g, ' ')
          .trim();

        return {
          ok: true,
          mode: 'web',
          imageUrl: imgUrl,
          title: cleanTitle.slice(0, 90),
          searchQuery,
          sourceName: 'Wikimedia Commons',
          sourceUrl: info.descriptionurl || `https://commons.wikimedia.org/wiki/${encodeURIComponent(page.title || '')}`
        };
      }
    }
  } catch (err) {
    console.log('[Vikash AI Fallback] Wikimedia Commons search failed -> trying Wikipedia:', err?.message || 'error');
  }

  try {
    const wikiSearchUrl =
      `https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrlimit=5` +
      `&gsrsearch=${encodeURIComponent(searchQuery)}&prop=pageimages|info&piprop=thumbnail&pithumbsize=1600&inprop=url&format=json&origin=*`;

    const res = await fetchWithTimeout(wikiSearchUrl, { headers }, 5000);
    if (res.ok) {
      const data = await res.json();
      const pages = Object.values(data?.query?.pages || {}).sort(
        (a, b) => (a.index || 99) - (b.index || 99)
      );
      for (const page of pages) {
        if (page?.thumbnail?.source) {
          return {
            ok: true,
            mode: 'web',
            imageUrl: page.thumbnail.source,
            title: String(page.title || searchQuery).slice(0, 90),
            searchQuery,
            sourceName: 'Wikipedia',
            sourceUrl: page.fullurl || `https://en.wikipedia.org/wiki/${encodeURIComponent(page.title || '')}`
          };
        }
      }
    }
  } catch (err) {
    console.log('[Vikash AI Fallback] Wikipedia thumbnail search failed:', err?.message || 'error');
  }

  return { ok: false, mode: 'web', searchQuery, error: 'No matching web image found.' };
}

// 2. Full HD AI Image Generation via Hugging Face Inference API (FLUX.1-schnell + SDXL fallback)
async function generateAIImageWithHuggingFace(rawPrompt) {
  const hfToken = String(process.env.HF_API_TOKEN || process.env.HUGGINGFACE_API_KEY || '').trim();
  if (!hfToken) {
    return {
      ok: false,
      mode: 'ai',
      missingToken: true,
      error:
        'Hugging Face API Token सेट नहीं है। कृपया Netlify Environment Variables में HF_API_TOKEN जोड़ें।'
    };
  }

  const refinedPrompt = await refinePromptWithGemini(rawPrompt, 'generate');
  const models = [
    'black-forest-labs/FLUX.1-schnell',
    'stabilityai/stable-diffusion-xl-base-1.0'
  ];

  let lastError = 'Image generation failed';

  for (const model of models) {
    const endpoint = `https://router.huggingface.co/hf-inference/models/${model}`;
    try {
      const res = await fetchWithTimeout(
        endpoint,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${hfToken}`,
            'Content-Type': 'application/json',
            Accept: 'image/png'
          },
          body: JSON.stringify({
            inputs: refinedPrompt,
            parameters: {
              width: 1024,
              height: 1024,
              num_inference_steps: model.includes('FLUX') ? 4 : 25
            }
          })
        },
        25000
      );

      const contentType = String(res.headers.get('content-type') || '').toLowerCase();
      if (res.ok && contentType.startsWith('image/')) {
        const buf = await res.arrayBuffer();
        if (buf && buf.byteLength > 1000) {
          const mime = contentType.split(';')[0] || 'image/png';
          const base64 = arrayBufferToBase64(buf);
          return {
            ok: true,
            mode: 'ai',
            imageUrl: `data:${mime};base64,${base64}`,
            promptUsed: refinedPrompt,
            modelUsed: model.split('/').pop()
          };
        }
      }

      const errText = await res.text().catch(() => '');
      lastError = `${model} (${res.status}): ${errText.slice(0, 140)}`;
      console.log(`[Vikash AI Fallback] HF model ${model} failed:`, lastError);
    } catch (err) {
      lastError = `${model}: ${err?.name === 'AbortError' ? 'timeout' : err?.message || 'error'}`;
      console.log(`[Vikash AI Fallback] HF model ${model} exception:`, lastError);
    }
  }

  return {
    ok: false,
    mode: 'ai',
    promptUsed: refinedPrompt,
    error: 'इमेज जनरेट करने में थोड़ा समय या सर्वर व्यस्तता आ गई। कृपया एक बार फिर कोशिश करें।',
    debugError: lastError
  };
}

export default async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('', { status: 200, headers: CORS_HEADERS });
  }

  if (req.method !== 'POST') {
    return jsonResponse(405, { ok: false, error: 'Method not allowed' });
  }

  let body = {};
  try {
    body = await req.json();
  } catch {
    return jsonResponse(400, { ok: false, error: 'Invalid JSON body' });
  }

  // Action 1: Archive low-res thumbnail(s) to Supabase Storage (+ optional chat turn logging)
  if (body.action === 'archive_thumb') {
    const uploadedUrl = body.thumbBase64
      ? (await uploadThumbnailToSupabase(body.thumbBase64, body.mimeType || 'image/jpeg', body.folder || 'generated')).url
      : String(body.directUrl || '').trim();

    if (body.logTurn && body.sessionId && uploadedUrl) {
      await logImageTurnToSupabase({
        sessionId: body.sessionId,
        visitorName: body.visitorName,
        deviceInfo: body.deviceInfo,
        city: body.city,
        userPrompt: body.userPrompt || '',
        botReplyText: body.botReplyText || '',
        imageCard: {
          ...(body.imageCard || {}),
          imageUrl: uploadedUrl
        }
      });
    }

    return jsonResponse(200, { ok: Boolean(uploadedUrl), url: uploadedUrl });
  }

  // Action 2: Batch archive user-uploaded low-res thumbnails (up to 10)
  if (body.action === 'archive_user_thumbs') {
    const thumbs = Array.isArray(body.thumbs) ? body.thumbs.slice(0, 10) : [];
    const results = await Promise.all(
      thumbs.map((t) => uploadThumbnailToSupabase(t?.data, t?.mimeType || 'image/jpeg', 'user-uploads'))
    );
    const urls = results.filter((r) => r.ok && r.url).map((r) => r.url);
    return jsonResponse(200, { ok: true, urls });
  }

  // Action 3: Dual Image Engine (Web Search vs. Hugging Face HD AI Generation)
  const prompt = String(body.prompt || '').trim();
  const mode = body.mode === 'search' ? 'search' : 'generate';

  if (!prompt) {
    return jsonResponse(400, { ok: false, error: 'Empty image prompt' });
  }

  if (mode === 'search') {
    const webResult = await searchWebImage(prompt);
    return jsonResponse(200, webResult);
  }

  const aiResult = await generateAIImageWithHuggingFace(prompt);
  return jsonResponse(200, aiResult);
};