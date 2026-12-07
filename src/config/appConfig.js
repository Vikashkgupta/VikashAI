// File: src/config/appConfig.js
// Vikash AI — Curated High-Quality Personal & General Suggestion Pools + Instant 1-2 Line Greetings

export const API_ENDPOINTS = {
  CHAT: '/.netlify/functions/personalChat',
  TTS: '/.netlify/functions/tts',
  ADMIN: '/.netlify/functions/adminDashboard',
  LINK_PREVIEW: '/.netlify/functions/linkPreview',
  IMAGE_ENGINE: '/.netlify/functions/imageEngine'
};

export const APP_CONFIG = {
  AVATAR_URL: '/avatar.jpg',
  RESUME_URL: '/Vikash_Kumar_Gupta_Resume.pdf',
  RESUME_FILENAME: 'Vikash_Kumar_Gupta_Resume.pdf',
  DEFAULT_WHATSAPP_NUMBER: '919931890824',
  FALLBACK_WELCOME: 'Namaste! Main Vikash AI hoon — kya help karoon?'
};

// Pool 1: 18 Clean, Zero-Confusion Personal Items about Vikash
// Every label is immediately clear to a first-time visitor
export const VIKASH_SUGGESTION_POOL = [
  {
    label: 'About Vikash',
    prompt: 'Vikash Kumar Gupta ka ek crisp aur professional introduction do.'
  },
  {
    label: 'Vikash Projects',
    prompt: 'Vikash ke top full-stack aur AI projects kaunse hain? Thoda detail mein batao.'
  },
  {
    label: 'Skills & Bio',
    prompt: 'Vikash ki education, technical skills aur bio ke baare mein short mein batao.'
  },
  {
    label: 'Education',
    prompt: 'Vikash ki education, B.Tech aur Polytechnic Diploma ki details batao.'
  },
  {
    label: 'Certificates',
    prompt: 'Vikash ke sabhi verified certificates aur unke verification links dikhao.'
  },
  {
    label: 'Internship',
    prompt: 'Vikash ki Full Stack Development internship ke baare mein batao.'
  },
  {
    label: 'Trainings',
    prompt: 'Vikash ki summer trainings aur tech bootcamps ki details do.'
  },
  {
    label: 'Best Award',
    prompt: 'Vikash ko Best Performer Award kis training mein aur kahan mila tha?'
  },
  {
    label: 'About Vikash AI',
    prompt: 'Vikash ne yeh Vikash AI web app kaise aur kin technologies se banaya hai?'
  },
  {
    label: 'Portfolio',
    prompt: 'Vikash ka portfolio website link aur unke kaam ka quick overview do.'
  },
  {
    label: 'GitHub',
    prompt: 'Vikash ka GitHub profile aur unki latest repositories ke baare mein batao.'
  },
  {
    label: 'LinkedIn',
    prompt: 'Vikash ka LinkedIn profile, headline aur highlights ke baare mein batao.'
  },
  {
    label: 'Instagram',
    prompt: 'Vikash ke Instagram profile, followers aur latest posts ke baare mein batao.'
  },
  {
    label: 'Facebook',
    prompt: 'Vikash ke Facebook page aur latest updates ke baare mein batao.'
  },
  {
    label: 'WhatsApp',
    prompt: 'Vikash ko direct WhatsApp par message karne ka link aur contact details do.'
  },
  {
    label: 'Social Links',
    prompt: 'Vikash ke sabhi verified social media aur portfolio links ek saath do.'
  },
  {
    label: 'Connect',
    prompt: 'Vikash se internship, freelance project ya collaboration ke liye kaise contact karein?'
  },
  {
    label: 'Hire Vikash',
    prompt: 'Kisi recruiter ko Vikash ko MERN Stack ya AI internship ke liye kyun hire karna chahiye?'
  }
];

// Pool 2: 12 Self-Contained General / Feature Prompts (No Image Creation Promotion — Focus on Vision Doubt Solving & Smart AI)
export const GENERAL_SUGGESTION_POOL = [
  {
    label: 'Solve Photo Doubt',
    action: 'upload'
  },
  {
    label: 'Scan & Explain',
    action: 'upload'
  },
  {
    label: 'Trending Tech',
    prompt: 'Aaj ki top 3 trending tech aur AI news short mein batao.'
  },
  {
    label: 'App Features',
    prompt: 'Tum kitni voices mein baat kar sakte ho aur is website ke best features kya hain?'
  },
  {
    label: 'AI vs ML',
    prompt: 'AI aur Machine Learning mein kya farq hai? Real-life example ke saath easy Hinglish mein samjhao.'
  },
  {
    label: 'Web Dev Roadmap',
    prompt: '2026 mein Full-Stack Web Developer banne ka best step-by-step roadmap short mein batao.'
  },
  {
    label: 'Interview Tips',
    prompt: 'Tech internship interview crack karne ke top 5 practical tips batao.'
  },
  {
    label: 'Resume Tips',
    prompt: 'Ek strong tech resume kaise banayein jo recruiters ko turant impress kare?'
  },
  {
    label: 'React vs Next.js',
    prompt: 'React aur Next.js mein main difference kya hai aur beginners ko pehle kya seekhna chahiye?'
  },
  {
    label: 'Smart Study',
    prompt: 'Coding aur college exams dono ko ek saath smartly manage karne ke best tips batao.'
  },
  {
    label: 'Fun Tech Fact',
    prompt: 'Computer science ya AI se juda koi ek mind-blowing fun fact batao.'
  },
  {
    label: 'Space Fact',
    prompt: 'Space aur universe se juda koi ek super interesting fact short mein batao.'
  }
];

function pickRandomItems(pool, count, excludeLabels = new Set()) {
  const fresh = pool.filter((item) => !excludeLabels.has(item.label));
  const source = fresh.length >= count ? [...fresh] : [...pool];
  for (let i = source.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [source[i], source[j]] = [source[j], source[i]];
  }
  return source.slice(0, count);
}

// Always returns 4 balanced chips: 2 Vikash (top row on mobile) + 2 General/Feature (bottom row on mobile)
export function pickBalancedSuggestions(chatMode = 'default', previousChips = []) {
  const prevLabels = new Set(
    (Array.isArray(previousChips) ? previousChips : []).map((c) =>
      typeof c === 'string' ? c : c?.label
    )
  );

  // Prevent both upload-action chips from appearing together in the same 4-chip set
  const pickTwoGeneral = () => {
    const picked = pickRandomItems(GENERAL_SUGGESTION_POOL, 4, prevLabels);
    const result = [];
    let hasUpload = false;
    for (const item of picked) {
      if (item.action === 'upload') {
        if (hasUpload) continue;
        hasUpload = true;
      }
      result.push(item);
      if (result.length === 2) break;
    }
    return result;
  };

  if (chatMode === 'recruiter') {
    const recruiterPool = VIKASH_SUGGESTION_POOL.filter((item) =>
      [
        'Vikash Projects',
        'Skills & Bio',
        'Education',
        'Certificates',
        'GitHub',
        'LinkedIn',
        'Internship',
        'Best Award',
        'Portfolio',
        'Hire Vikash',
        'Connect'
      ].includes(item.label)
    );
    const vikashTwo = pickRandomItems(recruiterPool, 2, prevLabels);
    const generalTwo = pickTwoGeneral();
    return [...vikashTwo, ...generalTwo].filter(Boolean);
  }

  const vikashTwo = pickRandomItems(VIKASH_SUGGESTION_POOL, 2, prevLabels);
  const generalTwo = pickTwoGeneral();

  return [...vikashTwo, ...generalTwo].filter(Boolean);
}

// Instant 0ms, crisp 1 to 1.5-line (max 2 lines on mobile) dynamic Hinglish greeting — zero double-flash
export function getDynamicWelcomeGreeting(chatMode = 'default', prevGreeting = '', visitorName = '') {
  const cleanName =
    visitorName && visitorName !== 'Visitor' ? String(visitorName).trim().split(/\s+/)[0] : '';

  if (chatMode === 'recruiter') {
    const recruiterLines = cleanName
      ? [
          `Hi ${cleanName}! Vikash ke projects dekhein?`,
          `Hello ${cleanName}! Vikash ke skills ya work janna hai?`,
          `Welcome ${cleanName}! Vikash ka portfolio explore karein.`
        ]
      : [
          'Namaste! Vikash ke projects dekhein?',
          'Hello! Vikash ke skills ya work janna hai?',
          'Welcome! Vikash ka portfolio explore karein.'
        ];
    const pool = recruiterLines.filter((l) => l !== prevGreeting);
    return pool[Math.floor(Math.random() * pool.length)] || recruiterLines[0];
  }

  if (cleanName) {
    const personalizedLines = [
      `Hi ${cleanName}, aaj main aapki kya madad karoon?`,
      `Hello ${cleanName}! Aaj aap kya jaanna chahte hain?`,
      `Hi ${cleanName}, boliye aaj kya help karoon?`,
      `Hello ${cleanName}! Koi sawaal ya idea share karein?`
    ];
    const pool = personalizedLines.filter((l) => l !== prevGreeting);
    return pool[Math.floor(Math.random() * pool.length)] || personalizedLines[0];
  }

  const hour = new Date().getHours();
  let timePool = [];

  if (hour >= 5 && hour < 12) {
    timePool = [
      'Good morning! Aaj kya help karoon?',
      'Good morning! Main Vikash AI hoon, boliye.',
      'Subah bakhair! Aaj kya puchhna hai?'
    ];
  } else if (hour >= 12 && hour < 17) {
    timePool = [
      'Good afternoon! Aaj kya help karoon?',
      'Namaste! Main Vikash AI hoon, boliye.',
      'Hey! Aaj kis cheez mein madad karoon?'
    ];
  } else if (hour >= 17 && hour < 22) {
    timePool = [
      'Good evening! Aaj kya help karoon?',
      'Namaste! Shaam ko kya naya jaanna hai?',
      'Hello! Main Vikash AI hoon, boliye.'
    ];
  } else {
    timePool = [
      'Hello! Raat ko kya help karoon?',
      'Hey! Koi doubt ya coding help chahiye?',
      'Namaste! Main Vikash AI hoon, boliye.'
    ];
  }

  const evergreenPool = [
    'Namaste! Main Vikash AI hoon — kya help karoon?',
    'Hello! Main Vikash AI hoon — kuch bhi puchhiye.',
    'Hey! Koi sawaal ya idea share karein?'
  ];

  const combined = [...timePool, ...evergreenPool].filter((l) => l !== prevGreeting);
  return combined[Math.floor(Math.random() * combined.length)] || APP_CONFIG.FALLBACK_WELCOME;
}

export const INITIAL_CHIPS = pickBalancedSuggestions('default');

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