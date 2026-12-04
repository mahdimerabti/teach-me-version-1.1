import { supabase } from '../lib/supabase';

/**
 * Read-only access to the public tutor catalogue.
 *
 * The shipped app already exposes approved tutors through the
 * `approved_tutors_public` view (RLS: "Public can view approved tutors").
 * The public site reuses exactly that contract — no new tables, no writes.
 * See docs/DECISIONS.md D4.
 */

export type PublicTutor = {
  id: string;
  name: string;
  nameAr: string;
  bio: string;
  bioAr: string;
  subjects: string[];
  category: string;
  hourlyRate: number;
  rating: number | null;
  reviewCount: number;
  studentsCount: number;
  experienceYears: number;
  languages: string[];
  avatarUrl: string;
  videoUrl?: string;
  isVerified: boolean;
  isLive: boolean;
};

export type PublicPackage = {
  code: string;
  name: string;
  nameAr: string;
  /** Whole Algerian dinars, as stored by the Chargily edge function. */
  priceDzd: number;
  credits: number;
  bonusCredits: number;
  gift: string;
  giftAr: string;
};

const VIEW_FIELDS =
  'id, name, name_ar, bio, bio_ar, subjects, hourly_rate, rating, review_count, students_count, experience_years, languages, avatar_url, video_url, is_live, active_session_url, is_verified, category';

const TABLE_FIELDS =
  'id, name, name_ar, bio, bio_ar, subjects, hourly_rate, rating, review_count, experience_years, languages, avatar_url, video_url, is_live, active_session_url, is_verified, category';

function toList(raw: unknown): string[] {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw.map(String).filter(Boolean);
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) return parsed.map(String).filter(Boolean);
      } catch {
        /* fall through to comma split */
      }
    }
    return trimmed
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);
  }
  return [];
}

function initials(name: string): string {
  return encodeURIComponent(name.trim().slice(0, 2) || 'TM');
}

function mapTutor(row: Record<string, unknown>): PublicTutor {
  const name = String(row.name || '').trim() || 'Teach Me tutor';
  const reviewCount = Number(row.review_count || 0);
  const rawRating = row.rating == null ? null : Number(row.rating);
  return {
    id: String(row.id),
    name,
    nameAr: String(row.name_ar || name),
    bio: String(row.bio || ''),
    bioAr: String(row.bio_ar || ''),
    subjects: toList(row.subjects),
    category: String(row.category || ''),
    hourlyRate: Number(row.hourly_rate || 0),
    rating: reviewCount > 0 && rawRating != null && !Number.isNaN(rawRating) ? rawRating : null,
    reviewCount,
    studentsCount: Number(row.students_count || 0),
    experienceYears: Number(row.experience_years || 0),
    languages: toList(row.languages),
    avatarUrl:
      String(row.avatar_url || '') ||
      `https://ui-avatars.com/api/?name=${initials(name)}&background=2563EB&color=fff&size=200`,
    videoUrl: row.video_url ? String(row.video_url) : undefined,
    isVerified: Boolean(row.is_verified),
    isLive: Boolean(row.is_live && row.active_session_url),
  };
}

let tutorsPromise: Promise<PublicTutor[]> | null = null;

export function fetchApprovedTutors(): Promise<PublicTutor[]> {
  if (!tutorsPromise) {
    tutorsPromise = (async () => {
      const view = await supabase.from('approved_tutors_public').select(VIEW_FIELDS);
      if (!view.error && view.data) return view.data.map(mapTutor);

      const table = await supabase.from('tutors').select(TABLE_FIELDS).eq('status', 'approved');
      if (table.error) throw new Error(table.error.message);
      if (!table.data) return [];
      return table.data.map((row) => ({ ...row, students_count: 0 }) as Record<string, unknown>).map(mapTutor);
    })().catch((error) => {
      tutorsPromise = null;
      throw error;
    });
  }
  return tutorsPromise;
}

export function fetchTutor(id: string): Promise<PublicTutor | null> {
  return fetchApprovedTutors().then((tutors) => tutors.find((tutor) => tutor.id === id) ?? null);
}

/** Only approved, active packages are shown; paid checkout stays disabled (D5). */
export function fetchPackages(): Promise<PublicPackage[]> {
  return (async () => {
    const { data, error } = await supabase
      .from('packages')
      .select('code, name, name_ar, price_cents, credits, bonus_credits, gift_description, gift_description_ar, is_active')
      .eq('is_active', true)
      .order('price_cents', { ascending: true });
    if (error) throw new Error(error.message);
    return (data ?? []).map((row) => ({
      code: String(row.code),
      name: String(row.name || row.code),
      nameAr: String(row.name_ar || row.name || row.code),
      priceDzd: Number(row.price_cents || 0),
      credits: Number(row.credits || 0),
      bonusCredits: Number(row.bonus_credits || 0),
      gift: String(row.gift_description || ''),
      giftAr: String(row.gift_description_ar || ''),
    }));
  })();
}

export function tutorDisplayName(tutor: PublicTutor, lang: string): string {
  return lang === 'ar' && tutor.nameAr ? tutor.nameAr : tutor.name;
}

export function tutorDisplayBio(tutor: PublicTutor, lang: string): string {
  return lang === 'ar' && tutor.bioAr ? tutor.bioAr : tutor.bio;
}
