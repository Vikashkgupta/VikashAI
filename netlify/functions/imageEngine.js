// File: netlify/functions/imageEngine.js
// Vikash AI — Dual Image Engine + Safe Supabase Archiver (Zero History Overwrite)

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

async function fetchWithTimeout(url, options = {}, timeoutMs = 12000) {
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

async function supabaseRest(path, options = {}, timeoutMs = 4500) {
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

// SAFE image turn logger: NEVER overwrites existing session if GET fails or times out
async function logImageTurnToSupabase({
  sessionId,
  visitorName,
  deviceInfo,
  city,
  userPrompt,
  userImageUrls = [],
  botReplyText,
  imageCard,
  prependNewChatMarker = false
}) {
  if (!sessionId) return { ok: false };
  const nowIso = new Date().toISOString();
  const queryPath = `personal_chat_sessions?session_id=eq.${encodeURIComponent(sessionId)}&select=session_id,visitor_name,conversation,message_count`;

  let existingRes = await supabaseRest(queryPath, { method: 'GET' }, 4500);
  if (!existingRes.ok) {
    await new Promise((r) => setTimeout(r, 300));
    existingRes = await supabaseRest(queryPath, { method: 'GET' }, 4500);
  }
  if (!existingRes.ok) {
    console.log('[Vikash AI SafeGuard] Image turn skipped write after GET failure:', existingRes.error);
    return { ok: false };
  }

  const existingRow =
    Array.isArray(existingRes.data) && existingRes.data.length > 0 ? existingRes.data[0] : null;

  const userTurn = { role: 'user', text: userPrompt, ts: nowIso };
  if (Array.isArray(userImageUrls) && userImageUrls.length > 0) {
    userTurn.images = userImageUrls.slice(0, 10);
  }

  const botTurn = {
    role: 'model',
    text: botReplyText || (imageCard?.mode === 'ai' ? 'AI Image Generated' : 'Web Image Shown'),
    imageCard: {
      mode: imageCard?.mode || 'ai',
      imageUrl: imageCard?.imageUrl || '',
      title: imageCard?.title || '',
      sourceName: imageCard?.sourceName || '',
      sourceUrl: imageCard?.sourceUrl || '',
      modelUsed: imageCard?.modelUsed || 'FLUX.1 HD',
      originalPrompt: imageCard?.originalPrompt || userPrompt,
      isArchived: true
    },
    ts: nowIso
  };

  if (existingRow) {
    const prevConv = Array.isArray(existingRow.conversation) ? existingRow.conversation : [];
    const lastEntry = prevConv.length > 0 ? prevConv[prevConv.length - 1] : null;
    const needsMarker =
      prependNewChatMarker &&
      prevConv.length > 0 &&
      lastEntry?.type !== 'new_chat' &&
      lastEntry?.role !== 'system';

    const updatedConv = needsMarker
      ? [
          ...prevConv,
          { role: 'system', type: 'new_chat', text: 'New Chat Started', ts: nowIso },
          userTurn,
          botTurn
        ]
      : [...prevConv, userTurn, botTurn];

    const savedName =
      visitorName && visitorName !== 'Visitor' ? visitorName : existingRow.visitor_name || 'Visitor';
    const nextCount = Number(existingRow.message_count || 0) + 1;

    return supabaseRest(
      `personal_chat_sessions?session_id=eq.${encodeURIComponent(sessionId)}`,
      {
        method: 'PATCH',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({
          visitor_name: savedName,
          device_info: deviceInfo || '',
          city: city || '',
          message_count: nextCount,
          conversation: updatedConv,
          last_active: nowIso
        })
      },
      4500
    );
  }

  return supabaseRest(
    'personal_chat_sessions',
    {
      method: 'POST',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({
        session_id: sessionId,
        visitor_name: visitorName && visitorName !== 'Visitor' ? visitorName : 'Visitor',
        device_info: deviceInfo || '',
        city: city || '',
        message_count: 1,
        conversation: [userTurn, botTurn],
        last_active: nowIso
      })
    },
    4500
  );
}

async function refinePromptWithGemini(userPrompt, mode = 'generate', history = [], referenceImages = []) {
  const apiKey = String(process.env.GEMINI_API_KEY || '').trim();
  const fallbackClean = String(userPrompt || '').trim();
  if (!apiKey || !fallbackClean) return fallbackClean;

  const validRefs = (Array.isArray(referenceImages) ? referenceImages : [])
    .filter((img) => img && img.data && img.mimeType)
    .slice(0, 3);

  const contextLines = (Array.isArray(history) ? history : [])
    .filter((h) => h && h.text)
    .slice(-4)
    .map((h) => `${h.role === 'user' ? 'User' : 'Assistant'}: ${String(h.text).slice(0, 180)}`)
    .join('\n');

  const promptInput = contextLines
    ? `RECENT CHAT CONTEXT:\n${contextLines}\n\nCURRENT USER REQUEST:\n${fallbackClean}`
    : fallbackClean;

  const instruction =
    mode === 'search'
      ? `Convert the user's Hindi/Hinglish/English image request (resolving pronouns like "इसे/यह" using RECENT CHAT CONTEXT if provided) into a concise 2 to 6 word English Wikipedia/Wikimedia image search query. Output ONLY the clean English search query, nothing else.`
      : `You are an expert visual prompt engineer for FLUX.1 image generation. Translate and expand the user's Hindi/Hinglish/English request into a concrete, visually accurate English prompt (60 to 85 words).

CRITICAL VISUAL REALISM & ACCURACY RULES:
1. REFERENCE PHOTO HANDLING (if an image is attached): Carefully examine the attached photo (clothing item, shirt, pants, product, or person) and describe EVERY visible visual detail precisely — exact color shade, fabric texture (cotton/linen/denim/knit), collar type, buttons, chest pockets, pattern/print, fit, and cuffs — then place that EXACT item naturally on the requested person/scene (e.g., an authentic Indian young man wearing that exact shirt with dark jeans in natural daylight).
2. TRUE CANDID PHOTOGRAPHY FOR HUMANS (ANTI-PLASTIC / ANTI-AI LOOK): Whenever generating a human, boy, girl, portrait, or outfit photo, NEVER use buzzwords like "ultra-realistic", "4k", "8k", "cinematic golden glow", "flawless skin", or "studio perfection" (those create fake waxy AI faces). Instead, ALWAYS describe: "raw candid unposed photograph shot on a 35mm DSLR camera with 50mm f/2.2 lens, overcast natural outdoor daylight, authentic natural human skin texture with subtle pores and minor natural imperfections, slight organic film grain, realistic hair strands, true-to-life fabric creases, natural relaxed expression, unedited real-world photo".
3. AUTHENTIC INDIAN ICONOGRAPHY (when deities/mythology are requested):
   - Lord Hanuman (हनुमान जी): Divine Hindu Vanara (monkey-faced) deity with authentic noble simian facial features, clean-shaven face (NO human beard or mustache), ornate golden crown (mukut), sacred red tilak, traditional orange saffron dhoti, sacred thread (janeu), golden mace (gada), long curved tail, heroic muscular build.
   - Lord Shiva / Krishna / Ram / Ganesha / Durga: Explicitly describe exact traditional attributes and serene iconography.
4. EXACT ACTION & PERSPECTIVE: If asked for "flying / उड़ता हुआ" over ocean/mountains, specify an aerial wide-angle view soaring HIGH in the sky among clouds with feet far above the water. Fix voice-to-text typos ("पंत" -> "track pant").
5. Zero text overlays, zero watermarks. Output ONLY the final English prompt.`;

  const userParts = [{ text: promptInput }];
  for (const ref of validRefs) {
    userParts.push({
      inlineData: {
        mimeType: String(ref.mimeType),
        data: String(ref.data)
      }
    });
  }

  const models = ['gemini-flash-latest', 'gemini-flash-lite-latest'];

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
            contents: [{ role: 'user', parts: userParts }],
            generationConfig: { temperature: 0.35, maxOutputTokens: 240 }
          })
        },
        validRefs.length > 0 ? 8000 : 4500
      );

      if (res.ok) {
        const data = await res.json();
        const text =
          data?.candidates?.[0]?.content?.parts
            ?.map((p) => p.text || '')
            .join('')
            .replace(/^["'`]+|["'`]+$/g, '')
            .replace(/\s+/g, ' ')
            .trim() || '';
        if (text) return text;
      }
    } catch {}
  }

  return fallbackClean;
}

async function searchWebImage(rawQuery, history = []) {
  const searchQuery = await refinePromptWithGemini(rawQuery, 'search', history);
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

async function generateWithCloudflareFlux(refinedPrompt, originalPrompt) {
  const accountId = String(process.env.CF_ACCOUNT_ID || '').trim();
  const apiToken = String(process.env.CF_API_TOKEN || '').trim();
  if (!accountId || !apiToken) return null;

  try {
    const endpoint = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(
      accountId
    )}/ai/run/@cf/black-forest-labs/flux-1-schnell`;

    const res = await fetchWithTimeout(
      endpoint,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          prompt: refinedPrompt,
          steps: 8
        })
      },
      15000
    );

    const contentType = String(res.headers.get('content-type') || '').toLowerCase();

    if (res.ok && contentType.includes('application/json')) {
      const data = await res.json();
      const base64Img = data?.result?.image || data?.image || '';
      if (base64Img) {
        return {
          ok: true,
          mode: 'ai',
          imageUrl: base64Img.startsWith('data:image/')
            ? base64Img
            : `data:image/jpeg;base64,${base64Img}`,
          title: originalPrompt,
          promptUsed: refinedPrompt,
          modelUsed: 'FLUX.1 HD'
        };
      }
    } else if (res.ok && contentType.startsWith('image/')) {
      const buf = await res.arrayBuffer();
      if (buf && buf.byteLength > 1500) {
        const mime = contentType.split(';')[0] || 'image/jpeg';
        return {
          ok: true,
          mode: 'ai',
          imageUrl: `data:${mime};base64,${arrayBufferToBase64(buf)}`,
          title: originalPrompt,
          promptUsed: refinedPrompt,
          modelUsed: 'FLUX.1 HD'
        };
      }
    } else {
      const errTxt = await res.text().catch(() => '');
      console.log(`[Vikash AI Fallback] Cloudflare FLUX HTTP ${res.status}: ${errTxt.slice(0, 140)}`);
    }
  } catch (err) {
    console.log('[Vikash AI Fallback] Cloudflare FLUX error:', err?.name || err?.message);
  }

  return null;
}

async function generateAIImage(rawPrompt, history = [], referenceImages = []) {
  const refinedPrompt = await refinePromptWithGemini(rawPrompt, 'generate', history, referenceImages);

  const cfResult = await generateWithCloudflareFlux(refinedPrompt, rawPrompt);
  if (cfResult?.ok) return cfResult;

  const seed = Math.floor(Math.random() * 999999) + 1;
  const encodedPrompt = encodeURIComponent(refinedPrompt.slice(0, 380));
  const legacyPollinationsUrl = `https://image.pollinations.ai/prompt/${encodedPrompt}?width=1024&height=1024&model=flux&nologo=true&seed=${seed}`;

  try {
    const res = await fetchWithTimeout(
      legacyPollinationsUrl,
      {
        method: 'GET',
        headers: {
          'User-Agent': 'VikashAI/1.0 (https://vikashaiai.netlify.app)',
          Accept: 'image/jpeg,image/png,image/webp,*/*'
        }
      },
      7500
    );

    const contentType = String(res.headers.get('content-type') || '').toLowerCase();
    if (res.ok && contentType.startsWith('image/')) {
      const buf = await res.arrayBuffer();
      if (buf && buf.byteLength > 1500) {
        const mime = contentType.split(';')[0] || 'image/jpeg';
        return {
          ok: true,
          mode: 'ai',
          imageUrl: `data:${mime};base64,${arrayBufferToBase64(buf)}`,
          title: rawPrompt,
          promptUsed: refinedPrompt,
          modelUsed: 'FLUX (Backup)'
        };
      }
    }
  } catch {}

  return {
    ok: true,
    mode: 'ai',
    imageUrl: legacyPollinationsUrl,
    title: rawPrompt,
    promptUsed: refinedPrompt,
    modelUsed: 'FLUX (Backup)'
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
        userImageUrls: Array.isArray(body.userImageUrls) ? body.userImageUrls : [],
        botReplyText: body.botReplyText || '',
        prependNewChatMarker: Boolean(body.prependNewChatMarker),
        imageCard: {
          ...(body.imageCard || {}),
          imageUrl: uploadedUrl
        }
      });
    }

    return jsonResponse(200, { ok: Boolean(uploadedUrl), url: uploadedUrl });
  }

  if (body.action === 'archive_user_thumbs') {
    const thumbs = Array.isArray(body.thumbs) ? body.thumbs.slice(0, 10) : [];
    const results = await Promise.all(
      thumbs.map((t) => uploadThumbnailToSupabase(t?.data, t?.mimeType || 'image/jpeg', 'user-uploads'))
    );
    const urls = results.filter((r) => r.ok && r.url).map((r) => r.url);
    return jsonResponse(200, { ok: true, urls });
  }

  const prompt = String(body.prompt || '').trim();
  const mode = body.mode === 'search' ? 'search' : 'generate';
  const history = Array.isArray(body.history) ? body.history : [];
  const referenceImages = Array.isArray(body.referenceImages) ? body.referenceImages : [];

  if (!prompt) {
    return jsonResponse(400, { ok: false, error: 'Empty image prompt' });
  }

  if (mode === 'search') {
    const webResult = await searchWebImage(prompt, history);
    return jsonResponse(200, webResult);
  }

  const aiResult = await generateAIImage(prompt, history, referenceImages);
  return jsonResponse(200, aiResult);
};