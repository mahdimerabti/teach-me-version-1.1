import { educationCatalog } from '../lib/db';
import { translateItem } from '../lib/config';
import type { Lang } from './router';

/**
 * Bilingual subject labels.
 *
 * Tutors on the platform store their subjects as free text, and the catalogue
 * mixes English ("Mathematics") with Arabic ("لغة انجليزية"). The public site is
 * Arabic-first, so raw values are mapped through the same curriculum catalogue
 * the rest of the product ships (`educationCatalog` in `src/lib/db.ts`) to get a
 * French/Arabic label, and the same aliases feed search so that typing "رياض"
 * finds a tutor whose stored subject is "Mathematics".
 *
 * No new data source: this only reads constants that already ship in the bundle.
 */

type SubjectEntry = { en: string; ar: string };

const entries: SubjectEntry[] = [];
const seenEntry = new Set<string>();

function walk(node: unknown) {
  if (Array.isArray(node)) {
    node.forEach(walk);
    return;
  }
  if (!node || typeof node !== 'object') return;
  const record = node as Record<string, unknown>;
  const en = typeof record.name === 'string' ? record.name.trim() : '';
  const ar = typeof record.nameAr === 'string' ? record.nameAr.trim() : '';
  if (en && ar) {
    const key = `${en.toLowerCase()}|${ar}`;
    if (!seenEntry.has(key)) {
      seenEntry.add(key);
      entries.push({ en, ar });
    }
  }
  for (const value of Object.values(record)) {
    if (value && typeof value === 'object') walk(value);
  }
}

walk(educationCatalog);

/** Extra terms people actually type, which are not catalog node names. */
const EXTRA_ALIASES: SubjectEntry[] = [
  { en: 'Mathematics', ar: 'الرياضيات' },
  { en: 'Math', ar: 'رياضيات' },
  { en: 'Maths', ar: 'رياضيات' },
  { en: 'Physics', ar: 'الفيزياء' },
  { en: 'Chemistry', ar: 'الكيمياء' },
  { en: 'Biology', ar: 'علوم الطبيعة والحياة' },
  { en: 'Natural Sciences', ar: 'علوم الطبيعة والحياة' },
  { en: 'Science', ar: 'العلوم' },
  { en: 'English', ar: 'الإنجليزية' },
  { en: 'French', ar: 'الفرنسية' },
  { en: 'Arabic', ar: 'العربية' },
  { en: 'Philosophy', ar: 'الفلسفة' },
  { en: 'History', ar: 'التاريخ' },
  { en: 'Geography', ar: 'الجغرافيا' },
  { en: 'Programming', ar: 'البرمجة' },
  { en: 'Computer Science', ar: 'الإعلام الآلي' },
  { en: 'Accounting', ar: 'المحاسبة' },
  { en: 'Economics', ar: 'الاقتصاد' },
  { en: 'Law', ar: 'القانون' },
  { en: 'Medicine', ar: 'الطب' },
  { en: 'Engineering', ar: 'الهندسة' },
  { en: 'Nursing', ar: 'التمريض' },
  { en: 'Pharmacy', ar: 'الصيدلة' },
  { en: 'Architecture', ar: 'الهندسة المعمارية' },
  { en: 'Psychology', ar: 'علم النفس' },
  { en: 'Quran', ar: 'القرآن الكريم' },
  { en: 'Islamic Education', ar: 'التربية الإسلامية' },
  { en: 'Civil Engineering', ar: 'الهندسة المدنية' },
  { en: 'Electrical Engineering', ar: 'الهندسة الكهربائية' },
  { en: 'Mechanical Engineering', ar: 'الهندسة الميكانيكية' },
];
for (const alias of EXTRA_ALIASES) {
  const key = `${alias.en.toLowerCase()}|${alias.ar}`;
  if (!seenEntry.has(key)) {
    seenEntry.add(key);
    entries.push(alias);
  }
}

/**
 * Case-, accent- and diacritic-insensitive form used for both the search needle
 * and the haystack. Arabic alef/ya/ta-marbuta variants are folded so that
 * keyboard differences never hide a result.
 */
export function normalizeSearch(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\u064b-\u065f\u0670]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .toLowerCase();
}

const byAlias = new Map<string, SubjectEntry>();
for (const entry of entries) {
  byAlias.set(normalizeSearch(entry.en), entry);
  byAlias.set(normalizeSearch(entry.ar), entry);
}

function stripPrefix(value: string): string {
  return value
    .replace(/^specialty:/i, '')
    .replace(/[-_]+/g, ' ')
    .trim();
}

function lookup(raw: string): SubjectEntry | null {
  const cleaned = stripPrefix(raw);
  if (!cleaned) return null;
  const key = normalizeSearch(cleaned);
  const direct = byAlias.get(key);
  if (direct) return direct;

  const withoutLanguage = key.replace(/\b(language|langue|اللغه)\b/g, '').trim();
  const withoutArticle = key.replace(/^ال/, '').trim();
  const candidates = [withoutLanguage, withoutArticle, key.replace(/s$/, ''), `ال${withoutArticle}`];
  for (const candidate of candidates) {
    const match = byAlias.get(candidate);
    if (match) return match;
  }

  // "English Language" <> "English", "اللغة الإنجليزية" <> "الإنجليزية".
  let partial: SubjectEntry | null = null;
  for (const entry of entries) {
    const en = normalizeSearch(entry.en);
    const ar = normalizeSearch(entry.ar);
    if (key.length < 3) break;
    if (en.startsWith(key) || key.startsWith(en) || ar.startsWith(key) || key.startsWith(ar)) {
      if (!partial || normalizeSearch(partial.en).length > en.length) partial = entry;
    }
  }
  return partial;
}

function prettify(raw: string): string {
  const cleaned = stripPrefix(raw);
  if (!cleaned) return '';
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

/** Localised label for a stored subject or category value. */
export function localizeSubject(lang: Lang, raw: string): string {
  const entry = lookup(raw);
  if (!entry) return prettify(raw);
  if (lang === 'ar') return entry.ar;
  if (lang === 'fr') return translateItem('fr', entry.en, entry.ar);
  return entry.en;
}

/**
 * Every string a search for this subject should hit: the stored value plus its
 * English, Arabic and French names.
 */
export function subjectSearchTerms(raw: string): string[] {
  const terms = new Set<string>([raw]);
  const entry = lookup(raw);
  if (entry) {
    terms.add(entry.en);
    terms.add(entry.ar);
    terms.add(translateItem('fr', entry.en, entry.ar));
  }
  return [...terms].filter(Boolean);
}

export function localizeSubjects(lang: Lang, values: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of values) {
    const label = localizeSubject(lang, value);
    if (!label) continue;
    const key = label.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(label);
  }
  return result;
}
