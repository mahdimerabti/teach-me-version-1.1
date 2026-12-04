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
const ROUTES = arg('routes', '/ar,/ar/tutors,/ar/pricing,/ar/about,/ar/contact,/ar/legal/privacy').split(',');
const WIDTHS = arg('widths', '390,768,1280,1440').split(',').map(Number);
const HEIGHTS = { 390: 844, 768: 1024, 1024: 768, 1280: 800, 1440: 900 };
const PORT = Number(arg('port', '9333'));
const SETTLE_MS = Number(arg('settle', '1400'));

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
    return {
      card: rect(card),
      columns,
      brandPanel: rect(panel),
      brandFooter: rect(panel?.lastElementChild ?? null),
      brandOverflowY: panel ? panel.scrollHeight - panel.clientHeight : null,
      formPanel: rect(form),
      h1: rect(document.querySelector('h1')),
      primaryAction: rect([...document.querySelectorAll('button')].find((b) => b.type === 'submit') ?? null),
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

  for (const route of ROUTES) {
    for (const width of WIDTHS) {
      const height = HEIGHTS[width] ?? 900;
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

      const { result } = await cdp.send(
        'Runtime.evaluate',
        { expression: `(${collectMetrics.toString()})()`, returnByValue: true, awaitPromise: true },
        sessionId,
      );
      const metrics = result.value ?? { error: result.description };

      const slug = `${route.replace(/\//g, '_').replace(/^_/, '') || 'root'}-${width}`;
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

      report.push({ route, width, height, screenshot: file, consoleErrors: [...consoleErrors], ...metrics });
      const flags = [
        metrics.overflowX > 0 ? `OVERFLOW +${metrics.overflowX}` : null,
        metrics.unnamedControls ? `${metrics.unnamedControls} unnamed` : null,
        metrics.imagesWithoutAlt ? `${metrics.imagesWithoutAlt} img/no-alt` : null,
        metrics.contrastFailureCount ? `${metrics.contrastFailureCount} contrast` : null,
        consoleErrors.length ? `${consoleErrors.length} console errors` : null,
      ].filter(Boolean);
      console.log(
        `${route} @ ${width}x${height} — ${metrics.documentHeight}px tall${flags.length ? ' — ' + flags.join(', ') : ' — clean'}`,
      );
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
