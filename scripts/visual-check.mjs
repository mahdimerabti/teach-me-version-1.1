/**
 * Visual + layout verification harness.
 *
 * Drives a headless Chrome over the DevTools Protocol (no extra dependencies)
 * to load public routes at real viewport sizes, capture full-page screenshots
 * and collect objective layout/a11y measurements:
 *   - horizontal overflow (document and per-element offenders)
 *   - text smaller than 12px
 *   - interactive targets smaller than 24x24 / 44x44
 *   - controls without an accessible name
 *   - images without alt text
 *   - heading structure
 *
 * Usage:
 *   node scripts/visual-check.mjs                        # defaults below
 *   node scripts/visual-check.mjs --base http://127.0.0.1:5173 --out .artifacts/visual
 *   node scripts/visual-check.mjs --routes /ar,/ar/pricing --widths 390,1280
 *
 * Exit code is 1 when a hard problem is found (overflow, unlabeled controls),
 * so it can gate CI once a headless Chrome is available on the runner.
 */

import { spawn } from 'node:child_process';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const argv = process.argv.slice(2);
const arg = (name, fallback) => {
  const index = argv.indexOf(`--${name}`);
  return index === -1 ? fallback : argv[index + 1] ?? fallback;
};

const BASE = arg('base', 'http://127.0.0.1:5173').replace(/\/$/, '');
const OUT = resolve(arg('out', '.artifacts/visual'));
const STUDENT = argv.includes('--student');
const TABS = argv.includes('--tabs');
const ROUTES = arg(
  'routes',
  STUDENT ? '/app' : '/ar,/ar/tutors,/ar/pricing,/ar/about,/ar/contact,/ar/legal/privacy',
).split(',');
const WIDTHS = arg('widths', '390,768,1280,1440').split(',').map(Number);
const HEIGHTS = { 390: 844, 768: 1024, 1024: 768, 1280: 800, 1440: 900, 1920: 1080 };
// Force one viewport height for every width, e.g. `--height 687` to mimic a
// 1366x768 laptop whose real inner height is ~687px.
const HEIGHT_OVERRIDE = Number(arg('height', '0')) || 0;
const PORT = Number(arg('port', '9333'));
const SETTLE_MS = Number(arg('settle', '1400'));
const LANG = arg('lang', null);
const THEME = arg('theme', null);
const TAB_LIST = ['home', 'dashboard', 'schedule', 'profile', 'packages', 'credits'];
// Optional fixture size, e.g. `--tutors 3`, to exercise odd/even grid rows.
const TUTOR_COUNT = Number(arg('tutors', '0')) || 0;

/* ------------------------------------------------------- demo session fixtures */

// Screenshots of the signed-in app need a session. Rather than touch production
// auth, every Supabase request is answered by the DevTools Fetch domain below.
const SUPABASE_ORIGIN = 'https://priqushrcnedrtkpmbzu.supabase.co';
const DEMO_USER_ID = '11111111-1111-4111-8111-111111111111';

const avatar = (initials, background = '2563EB') =>
  `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160"><rect width="160" height="160" rx="40" fill="#${background}"/><text x="80" y="103" font-family="Arial,Helvetica,sans-serif" font-size="58" font-weight="700" fill="#ffffff" text-anchor="middle">${initials}</text></svg>`,
  )}`;

const demoProfile = {
  id: '22222222-2222-4222-8222-222222222222',
  user_id: DEMO_USER_ID,
  full_name: 'Amina Bensalem',
  role: 'student',
  avatar_url: null,
  created_at: '2026-02-11T09:15:00Z',
};

const demoTutors = [
  {
    id: '5c4fb154-d38b-4e6b-a927-8b47c384d769',
    user_id: '33333333-3333-4333-8333-333333333331',
    name: 'Mimi Mahdi',
    name_ar: 'ميمي مهدي',
    bio: 'Mathematics teacher with 9 years of classroom experience.',
    bio_ar: 'أستاذة رياضيات بخبرة 9 سنوات في التعليم.',
    subjects: ['Mathematics', 'Physics'],
    hourly_rate: 1800,
    rating: 4.9,
    review_count: 34,
    students_count: 120,
    experience_years: 9,
    languages: ['Arabic', 'French'],
    avatar_url: avatar('MM'),
    video_url: null,
    is_online: true,
    is_live: false,
    active_session_url: null,
    active_session_subject: null,
    live_started_at: null,
    is_verified: true,
    status: 'approved',
    category: 'science',
    created_at: '2025-09-01T08:00:00Z',
  },
  {
    id: '7a1d2c3b-4e5f-4a6b-8c9d-0e1f2a3b4c5d',
    user_id: '33333333-3333-4333-8333-333333333332',
    name: 'Yacine Belkacem',
    name_ar: 'ياسين بلقاسم',
    bio: 'Bilingual English tutor focused on conversation and exam prep.',
    bio_ar: 'أستاذ إنجليزية ثنائي اللغة متخصص في المحادثة والتحضير للامتحانات.',
    subjects: ['English'],
    hourly_rate: 1500,
    rating: 4.7,
    review_count: 21,
    students_count: 64,
    experience_years: 6,
    languages: ['Arabic', 'English'],
    avatar_url: avatar('YB', '0F766E'),
    video_url: null,
    is_online: false,
    is_live: false,
    active_session_url: null,
    active_session_subject: null,
    live_started_at: null,
    is_verified: true,
    status: 'approved',
    category: 'languages',
    created_at: '2025-10-12T08:00:00Z',
  },
  {
    id: '9b8c7d6e-5f4a-4b3c-8d2e-1f0a9b8c7d6e',
    user_id: '33333333-3333-4333-8333-333333333333',
    name: 'Sara Haddad',
    name_ar: 'سارة حداد',
    bio: 'Former university lecturer, now teaching programming and algorithms.',
    bio_ar: 'أستاذة جامعية سابقة، تدرّس البرمجة والخوارزميات.',
    subjects: ['Computer Science', 'Mathematics'],
    hourly_rate: 2200,
    rating: 5,
    review_count: 12,
    students_count: 38,
    experience_years: 11,
    languages: ['Arabic', 'English', 'French'],
    avatar_url: avatar('SH', '7C3AED'),
    video_url: null,
    is_online: true,
    is_live: false,
    active_session_url: null,
    active_session_subject: null,
    live_started_at: null,
    is_verified: true,
    status: 'approved',
    category: 'technology',
    created_at: '2025-11-20T08:00:00Z',
  },
  {
    id: 'c1d2e3f4-a5b6-4c7d-8e9f-0a1b2c3d4e5f',
    user_id: '33333333-3333-4333-8333-333333333334',
    name: 'Omar Cherif',
    name_ar: 'عمر شريف',
    bio: 'Arabic language and literature tutor for all levels.',
    bio_ar: 'أستاذ اللغة العربية وآدابها لجميع المستويات.',
    subjects: ['Arabic'],
    hourly_rate: 1200,
    rating: 4.5,
    review_count: 8,
    students_count: 27,
    experience_years: 4,
    languages: ['Arabic'],
    avatar_url: avatar('OC', 'B45309'),
    video_url: null,
    is_online: false,
    is_live: false,
    active_session_url: null,
    active_session_subject: null,
    live_started_at: null,
    is_verified: false,
    status: 'approved',
    category: 'languages',
    created_at: '2026-01-05T08:00:00Z',
  },
];

const demoNotifications = [
  {
    id: '44444444-4444-4444-8444-444444444441',
    user_id: DEMO_USER_ID,
    session_id: null,
    title: 'Session reminder',
    title_ar: 'تذكير بالحصة',
    body: 'Your mathematics session starts in one hour.',
    body_ar: 'تبدأ حصتك في الرياضيات بعد ساعة.',
    kind: 'reminder',
    is_read: false,
    created_at: '2026-12-05T08:00:00Z',
  },
  {
    id: '44444444-4444-4444-8444-444444444442',
    user_id: DEMO_USER_ID,
    session_id: null,
    title: 'Free trial credits',
    title_ar: 'رصيد التجربة المجانية',
    body: 'You received your welcome credits. Book your first session.',
    body_ar: 'حصلت على رصيد الترحيب. احجز حصتك الأولى.',
    kind: 'credit',
    is_read: false,
    created_at: '2026-12-04T15:30:00Z',
  },
];

const demoSession = {
  access_token: 'demo-access-token',
  refresh_token: 'demo-refresh-token',
  token_type: 'bearer',
  expires_in: 2592000,
  expires_at: Math.floor(Date.now() / 1000) + 2592000,
  user: {
    id: DEMO_USER_ID,
    aud: 'authenticated',
    role: 'authenticated',
    email: 'amina.bensalem@example.com',
    email_confirmed_at: '2026-02-11T09:15:00Z',
    created_at: '2026-02-11T09:15:00Z',
    updated_at: '2026-12-01T10:00:00Z',
    app_metadata: { provider: 'email', providers: ['email'] },
    user_metadata: { full_name: 'Amina Bensalem' },
    identities: [],
  },
};

const demoBookedSessions = [
  {
    id: '55555555-5555-4555-8555-555555555551',
    booking_group_id: '66666666-6666-4666-8666-666666666661',
    tutor_id: demoTutors[0].id,
    date: '2026-12-05',
    start_time: '16:00:00',
    end_time: '17:00:00',
    status: 'confirmed',
    credit_cost: 2,
    live_room_id: null,
    created_at: '2026-12-01T10:20:00Z',
    subject: 'Mathematics',
    tutors: { name: 'Mimi Mahdi', name_ar: 'ميمي مهدي', status: 'approved' },
  },
  {
    id: '55555555-5555-4555-8555-555555555552',
    booking_group_id: '66666666-6666-4666-8666-666666666662',
    tutor_id: demoTutors[1].id,
    date: '2026-12-08',
    start_time: '18:30:00',
    end_time: '19:30:00',
    status: 'confirmed',
    credit_cost: 2,
    live_room_id: null,
    created_at: '2026-12-02T14:05:00Z',
    subject: 'English',
    tutors: { name: 'Yacine Belkacem', name_ar: 'ياسين بلقاسم', status: 'approved' },
  },
  {
    id: '55555555-5555-4555-8555-555555555553',
    booking_group_id: '66666666-6666-4666-8666-666666666663',
    tutor_id: demoTutors[2].id,
    date: '2026-11-28',
    start_time: '17:00:00',
    end_time: '18:00:00',
    status: 'completed',
    credit_cost: 2,
    live_room_id: null,
    created_at: '2026-11-24T09:40:00Z',
    subject: 'Computer Science',
    tutors: { name: 'Sara Haddad', name_ar: 'سارة حداد', status: 'approved' },
  },
];

const demoCreditHistory = [
  {
    id: '77777777-7777-4777-8777-777777777771',
    amount: 6,
    type: 'bonus',
    created_at: '2026-11-20T09:00:00Z',
    expires_at: '2027-02-20T09:00:00Z',
    package_id: null,
    session_id: null,
    packages: null,
    sessions: null,
  },
  {
    id: '77777777-7777-4777-8777-777777777772',
    amount: -2,
    type: 'spend',
    created_at: '2026-11-28T18:05:00Z',
    expires_at: null,
    package_id: null,
    session_id: demoBookedSessions[2].id,
    packages: null,
    sessions: { tutors: { name: 'Sara Haddad', name_ar: 'سارة حداد' } },
  },
];

function fixtureFor(url) {
  const parsed = new URL(url);
  const path = parsed.pathname;
  if (path === '/auth/v1/user') return demoSession.user;
  if (path.startsWith('/auth/v1/')) return {};
  if (path === '/rest/v1/profiles') return [demoProfile];
  if (path === '/rest/v1/tutors') return [];
  if (path === '/rest/v1/approved_tutors_public') {
    return TUTOR_COUNT > 0 ? demoTutors.slice(0, TUTOR_COUNT) : demoTutors;
  }
  if (path === '/rest/v1/notifications') return demoNotifications;
  if (path === '/rest/v1/credit_transactions') return demoCreditHistory;
  if (path === '/rest/v1/packages') return [];
  if (path === '/rest/v1/rpc/credit_balance') return 12;
  // Two callers read `sessions`: the booking store (nested tutors relation) and
  // the availability probe for one tutor. Only the former gets demo rows.
  if (path === '/rest/v1/sessions') {
    return parsed.searchParams.get('select')?.includes('tutors') ? demoBookedSessions : [];
  }
  return [];
}


const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].filter(Boolean);

const chromePath = CHROME_CANDIDATES.find((candidate) => existsSync(candidate));
if (!chromePath) {
  console.error('No Chrome/Edge binary found. Set CHROME_PATH to the executable.');
  process.exit(2);
}

/* ---------------------------------------------------------------- CDP client */

class Cdp {
  constructor(socket) {
    this.socket = socket;
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Map();
    socket.addEventListener('message', (event) => {
      const message = JSON.parse(event.data);
      if (message.id && this.pending.has(message.id)) {
        const { resolve: done, reject } = this.pending.get(message.id);
        this.pending.delete(message.id);
        if (message.error) reject(new Error(`${message.error.message} (${message.error.code})`));
        else done(message.result);
        return;
      }
      if (message.method) {
        for (const handler of this.listeners.get(message.method) ?? []) handler(message.params);
      }
    });
  }

  send(method, params = {}, sessionId) {
    const id = this.nextId++;
    const payload = JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) });
    return new Promise((done, reject) => {
      this.pending.set(id, { resolve: done, reject });
      this.socket.send(payload);
    });
  }

  on(method, handler) {
    if (!this.listeners.has(method)) this.listeners.set(method, []);
    this.listeners.get(method).push(handler);
  }

  once(method, timeoutMs = 15000) {
    return new Promise((done, reject) => {
      const timer = setTimeout(() => reject(new Error(`timed out waiting for ${method}`)), timeoutMs);
      const handler = (params) => {
        clearTimeout(timer);
        const list = this.listeners.get(method) ?? [];
        this.listeners.set(method, list.filter((item) => item !== handler));
        done(params);
      };
      this.on(method, handler);
    });
  }
}

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

/**
 * The app renders client-side, so `load` can fire while the tree is still empty.
 * Poll until the root has real content (or the network-backed route settles on
 * an error state), then let fonts and the first paint land.
 */
async function waitForContent(cdp, sessionId, timeoutMs = 10000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const { result } = await cdp.send(
      'Runtime.evaluate',
      {
        expression: `(() => {
          const root = document.getElementById('root');
          if (!root) return false;
          const text = (root.innerText || '').trim();
          const hasSkeleton = !!root.querySelector('[aria-busy="true"], .animate-pulse');
          // Auth screens are short on purpose (a single form); 40 chars is enough
          // to know the app mounted without waiting forever on a marketing page.
          return text.length > 40 && !hasSkeleton;
        })()`,
        returnByValue: true,
      },
      sessionId,
    );
    if (result.value) return;
    await sleep(200);
  }
  throw new Error('Page never rendered content — is the dev server running?');
}

async function waitForEndpoint(url, attempts = 50) {
  for (let i = 0; i < attempts; i += 1) {
    try {
      const response = await fetch(url);
      if (response.ok) return await response.json();
    } catch {
      /* keep waiting */
    }
    await sleep(200);
  }
  throw new Error(`DevTools endpoint never came up: ${url}`);
}

/* --------------------------------------------------------------- measurements */

/** Runs inside the page. Must stay dependency-free and serializable. */
function collectMetrics() {
  const root = document.documentElement;
  const viewportWidth = root.clientWidth;
  const viewportHeight = window.innerHeight;
  const describe = (el) => {
    const tag = el.tagName.toLowerCase();
    const cls = typeof el.className === 'string' ? el.className.split(/\s+/).slice(0, 3).join('.') : '';
    return `${tag}${cls ? '.' + cls : ''}`;
  };
  const isVisible = (el) => {
    const rect = el.getBoundingClientRect();
    const style = getComputedStyle(el);
    return rect.width > 0 && rect.height > 0 && style.visibility !== 'hidden' && style.display !== 'none';
  };

  const all = [...document.querySelectorAll('body *')].filter(isVisible);

  const overflowOffenders = all
    .filter((el) => {
      if (getComputedStyle(el).position === 'fixed') return false;
      const rect = el.getBoundingClientRect();
      return rect.right > viewportWidth + 1 || rect.left < -1;
    })
    .slice(0, 12)
    .map((el) => `${describe(el)} [${Math.round(el.getBoundingClientRect().left)}, ${Math.round(el.getBoundingClientRect().right)}]`);

  const tinyText = all
    .filter((el) => el.childElementCount === 0 && el.textContent.trim() && parseFloat(getComputedStyle(el).fontSize) < 12)
    .map((el) => `${describe(el)} "${el.textContent.trim().slice(0, 24)}" ${getComputedStyle(el).fontSize}`);

  const interactive = all.filter((el) => ['A', 'BUTTON', 'INPUT', 'SELECT', 'TEXTAREA', 'SUMMARY'].includes(el.tagName));
  const accessibleName = (el) =>
    (el.innerText || '').trim() ||
    el.getAttribute('aria-label') ||
    el.getAttribute('title') ||
    (el.labels && el.labels.length ? el.labels[0].innerText : '') ||
    el.getAttribute('placeholder') ||
    '';

  const smallTargets = interactive
    .filter((el) => {
      const rect = el.getBoundingClientRect();
      // The skip link is intentionally 1x1 until focused.
      if (el.matches('.sr-only, [class*="sr-only"]')) return false;
      return rect.height < 24 || rect.width < 24;
    })
    .map((el) => `${describe(el)} "${accessibleName(el).slice(0, 20)}" ${Math.round(el.getBoundingClientRect().width)}x${Math.round(el.getBoundingClientRect().height)}`);

  const under44 = interactive.filter((el) => {
    const rect = el.getBoundingClientRect();
    if (el.matches('.sr-only, [class*="sr-only"]')) return false;
    return rect.height < 44 || rect.width < 44;
  }).length;

  const unnamedControls = interactive.filter((el) => !accessibleName(el)).map(describe);

  const tinyTextAll = tinyText.length;

  /* ------------------------------------------------ contrast (WCAG 2.1 AA) */

  const parseRgb = (value) => {
    const match = String(value).match(/rgba?\(([^)]+)\)/);
    if (!match) return null;
    const parts = match[1].split(/[,\s/]+/).filter(Boolean).map(Number);
    if (parts.length < 3) return null;
    return { r: parts[0], g: parts[1], b: parts[2], a: parts.length > 3 ? parts[3] : 1 };
  };
  const over = (top, bottom) => ({
    r: top.r * top.a + bottom.r * (1 - top.a),
    g: top.g * top.a + bottom.g * (1 - top.a),
    b: top.b * top.a + bottom.b * (1 - top.a),
    a: 1,
  });
  const luminance = (color) => {
    const channel = (value) => {
      const c = value / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * channel(color.r) + 0.7152 * channel(color.g) + 0.0722 * channel(color.b);
  };
  const contrast = (a, b) => {
    const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (light + 0.05) / (dark + 0.05);
  };
  /** Returns the flattened background behind `el`, or null when it cannot be known. */
  const backgroundBehind = (el) => {
    // Some labels sit on a positioned sibling (e.g. the sliding bottom-nav pill).
    // Those opt in with the colour they are actually painted on.
    const hint = el.closest('[data-contrast-bg]');
    if (hint) {
      const raw = hint.getAttribute('data-contrast-bg') ?? '';
      const hex = raw.startsWith('#') ? raw.slice(1) : '';
      const full = hex.length === 3 ? hex.split('').map((c) => c + c).join('') : hex;
      if (full.length === 6) {
        return {
          r: parseInt(full.slice(0, 2), 16),
          g: parseInt(full.slice(2, 4), 16),
          b: parseInt(full.slice(4, 6), 16),
          a: 1,
        };
      }
    }
    const layers = [];
    let node = el;
    while (node && node !== document.documentElement) {
      const style = getComputedStyle(node);
      if (style.backgroundImage && style.backgroundImage !== 'none') return null;
      const color = parseRgb(style.backgroundColor);
      if (color && color.a > 0) {
        layers.push(color);
        if (color.a >= 0.995) break;
      }
      node = node.parentElement;
    }
    let base = { r: 255, g: 255, b: 255, a: 1 };
    for (let i = layers.length - 1; i >= 0; i -= 1) base = over(layers[i], base);
    return base;
  };

  const contrastFailures = [];
  let contrastChecked = 0;
  let contrastSkipped = 0;
  for (const el of all) {
    if (el.childElementCount > 0 || !el.textContent.trim()) continue;
    if (el.closest('[aria-hidden="true"]')) continue;
    const style = getComputedStyle(el);
    const color = parseRgb(style.color);
    if (!color || color.a === 0) continue;
    const background = backgroundBehind(el);
    if (!background) {
      contrastSkipped += 1;
      continue;
    }
    const ratio = contrast(over(color, background), background);
    const size = parseFloat(style.fontSize);
    const weight = Number(style.fontWeight) || 400;
    const large = size >= 24 || (size >= 18.66 && weight >= 700);
    const minimum = large ? 3 : 4.5;
    contrastChecked += 1;
    if (ratio < minimum) {
      contrastFailures.push({
        text: el.textContent.trim().replace(/\s+/g, ' ').slice(0, 32),
        ratio: Math.round(ratio * 100) / 100,
        minimum,
        size: `${size}px/${weight}`,
        foreground: style.color,
        background: `rgb(${Math.round(background.r)}, ${Math.round(background.g)}, ${Math.round(background.b)})`,
        target: describe(el),
      });
    }
  }
  contrastFailures.sort((a, b) => a.ratio - b.ratio);

  /* --------------------------------------------------- section / grid probe */

  /** Auth pages are a single centered card on mobile and a split page on desktop. */
  const authProbe = (() => {
    const card = document.querySelector('.tm-auth-card');
    if (!card) return null;
    const rect = (node) => {
      if (!node) return null;
      const r = node.getBoundingClientRect();
      return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
    };
    const columns = getComputedStyle(card).gridTemplateColumns.split(' ').map((value) => Math.round(parseFloat(value)));
    const panel = card.querySelector('aside');
    const form = card.children[1] ?? null;
    const sheet = card.querySelector('.tm-auth-glass-sheet');
    const sheetKids = sheet ? [...sheet.children] : [];
    const lastKid = sheetKids[sheetKids.length - 1] ?? null;
    // The Google button is labelled "Continue with Google" in Latin script but
    // "المتابعة بجوجل" in Arabic; match the four-colour G glyph instead.
    const google = [...card.querySelectorAll('button')].find(
      (b) => /google/i.test(b.textContent ?? '') || b.querySelector('path[fill="#4285F4"]'),
    );
    return {
      card: rect(card),
      columns,
      brandPanel: rect(panel),
      brandFooter: rect(panel?.lastElementChild ?? null),
      brandOverflowY: panel ? panel.scrollHeight - panel.clientHeight : null,
      formPanel: rect(form),
      h1: rect(document.querySelector('h1')),
      primaryAction: rect([...document.querySelectorAll('button')].find((b) => b.type === 'submit') ?? null),
      googleButton: rect(google ?? null),
      sheet: sheet
        ? {
            ...rect(sheet),
            client: sheet.clientHeight,
            scroll: sheet.scrollHeight,
            overflow: Math.max(0, sheet.scrollHeight - sheet.clientHeight),
            lastChildBottom: lastKid ? Math.round(lastKid.getBoundingClientRect().bottom) : null,
          }
        : null,
    };
  })();

  /** Signed-in shell: sidebar on the left of the content from 1024px up. */
  const studentProbe = (() => {
    const main = document.querySelector('.tm-student-main');
    if (!main) return null;
    const rect = (node) => {
      if (!node) return null;
      const r = node.getBoundingClientRect();
      return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
    };
    const aside = document.querySelector('aside');
    const shell = main.querySelector(':scope > .tm-app-shell');
    const scroller = main.querySelector('.overflow-y-auto');
    return {
      sidebar: rect(aside),
      sidebarVisible: aside ? getComputedStyle(aside).display !== 'none' && aside.getBoundingClientRect().width > 0 : false,
      activeTab: aside?.querySelector('[aria-current="page"]')?.getAttribute('data-tab') ?? null,
      navItems: aside ? aside.querySelectorAll('[data-tab]').length : 0,
      asideHeight: aside ? { client: aside.clientHeight, scroll: aside.scrollHeight } : null,
      asideNav: (() => {
        const nav = aside?.querySelector('nav');
        if (!nav) return null;
        return {
          client: nav.clientHeight,
          scroll: nav.scrollHeight,
          overflow: Math.max(0, nav.scrollHeight - nav.clientHeight),
          // scrollbar gutter width: >0 means a bar is reserving space
          barWidth: nav.offsetWidth - nav.clientWidth,
          itemCount: nav.querySelectorAll('button').length,
          lastItemBottom: (() => {
            const items = nav.querySelectorAll('button');
            const last = items[items.length - 1];
            return last ? Math.round(last.getBoundingClientRect().bottom) : null;
          })(),
        };
      })(),
      gutter: aside && main
        ? Math.max(
            Math.round(main.getBoundingClientRect().left - aside.getBoundingClientRect().right),
            Math.round(aside.getBoundingClientRect().left - main.getBoundingClientRect().right),
          )
        : null,
      bottomNavVisible: (() => {
        const nav = document.querySelector('[data-bottom-nav]');
        return nav ? getComputedStyle(nav).display !== 'none' && nav.getBoundingClientRect().height > 0 : false;
      })(),
      bottomNavDisplay: (() => {
        const nav = document.querySelector('[data-bottom-nav]');
        if (!nav) return 'absent';
        return `${getComputedStyle(nav).display} ${Math.round(nav.getBoundingClientRect().height)}px`;
      })(),
      main: rect(main),
      shell: rect(shell),
      shellMaxWidth: shell ? getComputedStyle(shell).maxWidth : null,
      scrollerHeight: scroller ? scroller.scrollHeight : null,
      tabHeading: main.querySelector('h1')?.innerText.replace(/\s+/g, ' ').trim().slice(0, 48) ?? null,
      blocks: shell
        ? [...shell.children].slice(0, 14).map((node) => {
            const r = node.getBoundingClientRect();
            return {
              tag: node.tagName.toLowerCase(),
              cls: typeof node.className === 'string' ? node.className.split(/\s+/).slice(0, 2).join('.') : '',
              y: Math.round(r.y),
              h: Math.round(r.height),
              text: (node.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 40),
            };
          })
        : [],
      // Grids are the most common source of layout drift (uneven cards, odd
      // last rows, RTL column order). Report columns + card boxes directly.
      grids: main
        ? [...main.querySelectorAll('.grid')].slice(0, 6).map((grid) => {
            const style = getComputedStyle(grid);
            return {
              cols: style.gridTemplateColumns.split(' ').length,
              gap: style.gap,
              rect: rect(grid),
              cards: [...grid.children].slice(0, 8).map((card) => {
                const r = card.getBoundingClientRect();
                return {
                  x: Math.round(r.x),
                  y: Math.round(r.y),
                  w: Math.round(r.width),
                  h: Math.round(r.height),
                  text: (card.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 20),
                };
              }),
            };
          })
        : [],
    };
  })();

  const sections = [...document.querySelectorAll('main section')].slice(0, 14).map((section, index) => {
    const rect = section.getBoundingClientRect();
    const grids = [...section.querySelectorAll('*')]
      .filter((node) => getComputedStyle(node).display.includes('grid'))
      .slice(0, 2)
      .map((node) => getComputedStyle(node).gridTemplateColumns.split(' ').length);
    return {
      index,
      top: Math.round(rect.top + window.scrollY),
      height: Math.round(rect.height),
      heading: section.querySelector('h1, h2')?.innerText.replace(/\s+/g, ' ').trim().slice(0, 40) ?? null,
      gridColumns: grids,
    };
  });

  return {
    viewportWidth,
    viewportHeight,
    documentWidth: root.scrollWidth,
    documentHeight: root.scrollHeight,
    overflowX: root.scrollWidth - viewportWidth,
    overflowOffenders,
    lang: root.lang,
    dir: root.dir,
    title: document.title,
    description: document.querySelector('meta[name="description"]')?.content ?? null,
    canonical: document.querySelector('link[rel="canonical"]')?.getAttribute('href') ?? null,
    hreflang: [...document.querySelectorAll('link[rel="alternate"][hreflang]')].map((link) => link.hreflang),
    robots: document.querySelector('meta[name="robots"]')?.content ?? null,
    jsonLd: [...document.querySelectorAll('script[type="application/ld+json"]')].map((node) => {
      try {
        return JSON.parse(node.textContent)['@type'] ?? 'unknown';
      } catch {
        return 'invalid';
      }
    }),
    headings: [...document.querySelectorAll('h1, h2')].map((el) => `${el.tagName} ${el.innerText.replace(/\s+/g, ' ').trim().slice(0, 48)}`).slice(0, 12),
    h1Count: document.querySelectorAll('h1').length,
    imagesWithoutAlt: [...document.querySelectorAll('img')].filter((img) => img.getAttribute('alt') === null).length,
    tinyText: tinyTextAll,
    tinyTextSamples: tinyText.slice(0, 8),
    smallTargets: smallTargets.length,
    smallTargetSamples: smallTargets.slice(0, 8),
    targetsUnder44: under44,
    unnamedControls: unnamedControls.length,
    unnamedControlSamples: unnamedControls.slice(0, 8),
    leakedPlaceholders: ['undefined', 'NaN', '[object Object]', '{{', 'Lorem ipsum', 'lorem ipsum'].filter((needle) =>
      (document.body.innerText || '').includes(needle),
    ),
    contrastChecked,
    contrastSkipped,
    contrastFailures: contrastFailures.slice(0, 10),
    contrastFailureCount: contrastFailures.length,
    auth: authProbe,
    student: studentProbe,
    sections,
    scroller: root.scrollHeight > root.clientHeight + 1 ? 'document' : 'nested-or-none',
  };
}

/* --------------------------------------------------------------------- runner */

async function main() {
  await mkdir(OUT, { recursive: true });
  // Keep the browser profile out of the repo: Vite watches the project tree and
  // crashes with EBUSY when Chrome holds a lock on its cookie database.
  const profileDir = join(tmpdir(), `visual-check-chrome-${process.pid}`);

  const chrome = spawn(
    chromePath,
    [
      '--headless',
      '--disable-gpu',
      '--no-sandbox',
      '--no-first-run',
      '--no-default-browser-check',
      '--hide-scrollbars',
      '--force-device-scale-factor=1',
      '--font-render-hinting=none',
      `--remote-debugging-port=${PORT}`,
      `--user-data-dir=${profileDir}`,
      'about:blank',
    ],
    { stdio: 'ignore' },
  );

  const cleanup = () => {
    try {
      chrome.kill();
    } catch {
      /* already gone */
    }
  };
  process.on('exit', cleanup);

  const version = await waitForEndpoint(`http://127.0.0.1:${PORT}/json/version`);
  const socket = new WebSocket(version.webSocketDebuggerUrl);
  await new Promise((done, reject) => {
    socket.addEventListener('open', done, { once: true });
    socket.addEventListener('error', () => reject(new Error('CDP socket failed')), { once: true });
  });
  const cdp = new Cdp(socket);

  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });

  await cdp.send('Page.enable', {}, sessionId);
  await cdp.send('Runtime.enable', {}, sessionId);
  await cdp.send('Network.enable', {}, sessionId);

  const fixtureHits = new Map();

  if (STUDENT) {
    // Seed the same storage key @supabase/supabase-js derives from the project URL.
    await cdp.send(
      'Page.addScriptToEvaluateOnNewDocument',
      {
        source: `try {
          localStorage.setItem('sb-priqushrcnedrtkpmbzu-auth-token', ${JSON.stringify(JSON.stringify(demoSession))});${
            LANG ? `\n          localStorage.setItem('tm_lang', ${JSON.stringify(LANG)});` : ''
          }${THEME ? `\n          localStorage.setItem('tm_theme', ${JSON.stringify(THEME)});` : ''}
        } catch (error) { /* storage unavailable */ }`,
      },
      sessionId,
    );

    // Realtime uses a WebSocket, which Fetch cannot fulfil. Block it outright so
    // the demo session never opens a socket to the live project.
    await cdp.send('Network.setBlockedURLs', { urls: ['wss://*supabase.co/*'] }, sessionId);

    await cdp.send(
      'Fetch.enable',
      { patterns: [{ urlPattern: `${SUPABASE_ORIGIN}/*`, requestStage: 'Request' }] },
      sessionId,
    );

    cdp.on('Fetch.requestPaused', ({ requestId, request }) => {
      const path = new URL(request.url).pathname;
      fixtureHits.set(path, (fixtureHits.get(path) ?? 0) + 1);
      const headers = [
        { name: 'content-type', value: 'application/json; charset=utf-8' },
        { name: 'access-control-allow-origin', value: '*' },
        { name: 'access-control-allow-headers', value: '*' },
        { name: 'access-control-allow-methods', value: 'GET, POST, PATCH, PUT, DELETE, OPTIONS' },
        { name: 'cache-control', value: 'no-store' },
      ];
      // Preflights are frequent (apikey + authorization headers); answer them locally.
      const params =
        request.method === 'OPTIONS'
          ? { requestId, responseCode: 204, responseHeaders: headers }
          : {
              requestId,
              responseCode: 200,
              responseHeaders: headers,
              body: Buffer.from(JSON.stringify(fixtureFor(request.url))).toString('base64'),
            };
      cdp.send('Fetch.fulfillRequest', params, sessionId).catch(() => {});
    });
  }

  const consoleErrors = [];
  const requestUrls = new Map();
  cdp.on('Network.requestWillBeSent', (event) => {
    requestUrls.set(event.requestId, event.request.url);
  });
  cdp.on('Runtime.consoleAPICalled', (event) => {
    if (event.type === 'error') {
      consoleErrors.push(event.args.map((argument) => argument.value ?? argument.description ?? '').join(' ').slice(0, 200));
    }
  });
  cdp.on('Runtime.exceptionThrown', (event) => {
    consoleErrors.push(String(event.exceptionDetails.exception?.description ?? event.exceptionDetails.text).slice(0, 200));
  });
  cdp.on('Network.loadingFailed', (event) => {
    if (event.errorText !== 'net::ERR_ABORTED') {
      consoleErrors.push(`network: ${event.errorText} ${event.type} ${requestUrls.get(event.requestId) ?? ''}`.trim());
    }
  });

  const report = [];

  const clickTab = async (tab) => {
    const { result } = await cdp.send(
      'Runtime.evaluate',
      {
        expression: `(() => {
          const button = document.querySelector('aside [data-tab="${tab}"]');
          if (!button) return 'missing';
          button.click();
          return 'clicked';
        })()`,
        returnByValue: true,
      },
      sessionId,
    );
    return result.value;
  };

  for (const route of ROUTES) {
    for (const width of WIDTHS) {
      const height = HEIGHT_OVERRIDE > 0 ? HEIGHT_OVERRIDE : (HEIGHTS[width] ?? 900);
      consoleErrors.length = 0;

      await cdp.send(
        'Emulation.setDeviceMetricsOverride',
        { width, height, deviceScaleFactor: 1, mobile: width <= 768 },
        sessionId,
      );

      const loaded = cdp.once('Page.loadEventFired').catch(() => null);
      await cdp.send('Page.navigate', { url: `${BASE}${route}` }, sessionId);
      await loaded;
      await waitForContent(cdp, sessionId);
      await sleep(SETTLE_MS);

      // Desktop tabs are reached through the sidebar; phones keep the bottom bar.
      const tabs = STUDENT && TABS && width >= 1024 ? TAB_LIST : [null];
      for (const tab of tabs) {
        if (tab) {
          const clicked = await clickTab(tab);
          if (clicked === 'missing') {
            consoleErrors.push(`sidebar tab "${tab}" missing`);
            console.log(`  ! sidebar tab "${tab}" not found at ${width}px`);
            continue;
          }
          await sleep(700);
        }

        const { result } = await cdp.send(
          'Runtime.evaluate',
          { expression: `(${collectMetrics.toString()})()`, returnByValue: true, awaitPromise: true },
          sessionId,
        );
        const metrics = result.value ?? { error: result.description };

        const routeSlug = route.replace(/\//g, '_').replace(/^_/, '') || 'root';
        const slug = `${routeSlug}${tab ? `-${tab}` : ''}-${width}`;
        const shot = await cdp.send(
          'Page.captureScreenshot',
          {
            format: 'png',
            captureBeyondViewport: true,
            clip: { x: 0, y: 0, width, height: Math.min(metrics.documentHeight ?? height, 8000), scale: 1 },
          },
          sessionId,
        );
        const file = join(OUT, `${slug}.png`);
        await writeFile(file, Buffer.from(shot.data, 'base64'));

        report.push({
          route,
          tab,
          width,
          height,
          screenshot: file,
          consoleErrors: [...consoleErrors],
          ...metrics,
        });
        const flags = [
          metrics.overflowX > 0 ? `OVERFLOW +${metrics.overflowX}` : null,
          metrics.unnamedControls ? `${metrics.unnamedControls} unnamed` : null,
          metrics.imagesWithoutAlt ? `${metrics.imagesWithoutAlt} img/no-alt` : null,
          metrics.contrastFailureCount ? `${metrics.contrastFailureCount} contrast` : null,
          consoleErrors.length ? `${consoleErrors.length} console errors` : null,
        ].filter(Boolean);
        console.log(
          `${route}${tab ? `#${tab}` : ''} @ ${width}x${height} — ${metrics.documentHeight}px tall${
            flags.length ? ' — ' + flags.join(', ') : ' — clean'
          }`,
        );
      }
    }
  }

  const summary = {
    base: BASE,
    generatedAt: new Date().toISOString(),
    results: report.length,
    overflow: report.filter((item) => item.overflowX > 0).map((item) => `${item.route}@${item.width}: +${item.overflowX}px`),
    unnamedControls: report.reduce((total, item) => total + (item.unnamedControls ?? 0), 0),
    imagesWithoutAlt: report.reduce((total, item) => total + (item.imagesWithoutAlt ?? 0), 0),
    contrastFailures: report.reduce((total, item) => total + (item.contrastFailureCount ?? 0), 0),
    consoleErrorCount: report.reduce((total, item) => total + item.consoleErrors.length, 0),
    // Evidence that the demo session stayed offline: every Supabase call was
    // answered by the Fetch handler, so the counts below can be audited.
    fixtureRequests: STUDENT ? Object.fromEntries([...fixtureHits].sort()) : null,
  };

  await writeFile(join(OUT, 'report.json'), JSON.stringify({ summary, results: report }, null, 2));
  console.log(`\nWrote ${report.length} screenshots + report.json to ${OUT}`);

  await cdp.send('Target.closeTarget', { targetId });
  socket.close();
  cleanup();
  await sleep(300);
  await rm(profileDir, { recursive: true, force: true }).catch(() => {});

  const failed = summary.overflow.length > 0 || summary.unnamedControls > 0 || summary.consoleErrorCount > 0;
  process.exit(failed ? 1 : 0);
}

main().catch((error) => {
  console.error(error);
  process.exit(2);
});
