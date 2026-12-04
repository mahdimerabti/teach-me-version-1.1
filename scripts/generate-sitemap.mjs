#!/usr/bin/env node
/**
 * Generates public/sitemap.xml from the public routes plus the real,
 * approved tutor profiles (read-only anon query, same RLS contract as the site).
 *
 * Best-effort by design: if the network or Supabase is unavailable the sitemap
 * still lists every public page, so a build never fails because of this script.
 */
import { writeFileSync } from 'node:fs';

const SITE = process.env.SITE_URL || 'https://teachmelearn.netlify.app';
const SUPABASE_URL = process.env.VITE_SUPABASE_URL || 'https://priqushrcnedrtkpmbzu.supabase.co';
const SUPABASE_KEY = process.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_1eYu1ny3h-eTvmtT6WSwOA_hDfO_vyo';
const LANGS = ['ar', 'fr', 'en'];

const PAGES = [
  { path: '/', priority: '1.0', changefreq: 'weekly' },
  { path: '/tutors', priority: '0.9', changefreq: 'daily' },
  { path: '/pricing', priority: '0.8', changefreq: 'monthly' },
  { path: '/about', priority: '0.6', changefreq: 'yearly' },
  { path: '/contact', priority: '0.5', changefreq: 'yearly' },
  { path: '/legal/privacy', priority: '0.3', changefreq: 'yearly' },
  { path: '/legal/terms', priority: '0.3', changefreq: 'yearly' },
];

function urlFor(lang, path) {
  return path === '/' ? `${SITE}/${lang}` : `${SITE}/${lang}${path}`;
}

function alternates(path) {
  return [
    ...LANGS.map(
      (lang) => `    <xhtml:link rel="alternate" hreflang="${lang}" href="${urlFor(lang, path)}"/>`
    ),
    `    <xhtml:link rel="alternate" hreflang="x-default" href="${urlFor('ar', path)}"/>`,
  ].join('\n');
}

async function approvedTutorIds() {
  try {
    const response = await fetch(`${SUPABASE_URL}/rest/v1/approved_tutors_public?select=id`, {
      headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` },
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) return [];
    const rows = await response.json();
    return Array.isArray(rows) ? rows.map((row) => row.id).filter(Boolean) : [];
  } catch {
    return [];
  }
}

const today = new Date().toISOString().slice(0, 10);
const tutorIds = await approvedTutorIds();
const allPages = [...PAGES, ...tutorIds.map((id) => ({ path: `/tutors/${id}`, priority: '0.7', changefreq: 'weekly' }))];

const entries = [];
for (const page of allPages) {
  for (const lang of LANGS) {
    entries.push(`  <url>
    <loc>${urlFor(lang, page.path)}</loc>
    <lastmod>${today}</lastmod>
    <changefreq>${page.changefreq}</changefreq>
    <priority>${page.priority}</priority>
${alternates(page.path)}
  </url>`);
  }
}

const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:xhtml="http://www.w3.org/1999/xhtml">
${entries.join('\n')}
</urlset>
`;

writeFileSync('public/sitemap.xml', xml, 'utf8');
console.log(`sitemap.xml written: ${entries.length} URLs (${tutorIds.length} tutor profiles).`);
