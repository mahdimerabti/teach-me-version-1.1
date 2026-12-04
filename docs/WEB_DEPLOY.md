# Teach Me — Web Desktop Deployment Guide (`web/desktop` → Vercel)

- **Repository:** `https://github.com/mahdimerabti/teach-me-version-1.1`
- **Branch:** `web/desktop` (completely isolated from `v1.1` Android/Mobile and `teachmelearn.netlify.app`)
- **Framework:** Vite (`npm run build` → `dist/`)
- **Config File:** `vercel.json` (updated to exclude `/brand/*`, `/assets/*`, `/fonts/*`, `/sw.js`, and `/favicon.ico` from SPA rewrites)

---

## 1. What Was Done Automatically
1. Pushed `web/desktop` to GitHub (`origin/web/desktop`).
2. Verified `npm run build` passes cleanly (`dist/`).
3. Updated `vercel.json` rewrite rule so `/brand/*.svg` brand assets are always served directly on Vercel without SPA fallback interference.
4. Created independent Vercel project **`teach-me-web`** (`prj_o4jP53My4aCQLoiPUvAYdEfWRXgO`) linked to `mahdimerabti/teach-me-version-1.1` (without touching `teach-me`, `teach-me-app`, or `teachmelearn.netlify.app`).
5. Deployed branch `web/desktop` (`3bc2dfa`) to production (`dpl_AySs5hFVTZHst6hzXecars1uVVBR`, state: `READY`) and disabled SSO protection so visitors can open the site directly:
   - **Live URL:** `https://teach-me-web.vercel.app`
   - **Branch URL:** `https://teach-me-web-git-web-desktop-mimimahdi997-5503s-projects.vercel.app`
6. Verified zero modifications to `android/`, `capacitor.config.json`, `supabase/`, RLS policies, or secrets.

---

## 2. Post-Deploy Auth Configuration (Required by Owner)

To enable Google OAuth & email magic-link/confirmation redirects on the new Vercel domain, add **`https://teach-me-web.vercel.app`** to:

1. **Supabase Dashboard → Authentication → URL Configuration → Redirect URLs** (append — do not remove existing Android/Netlify URLs):
   - `https://teach-me-web.vercel.app`
   - `https://teach-me-web.vercel.app/**`
2. **Google Cloud Console → APIs & Services → Credentials → OAuth 2.0 Client ID → Authorized JavaScript origins:**
   - `https://teach-me-web.vercel.app`
   - *(Supabase callback URL `https://<project-ref>.supabase.co/auth/v1/callback` stays unchanged.)*

3. **Vercel Dashboard → `teach-me-web` → Settings → Git:**
   - Set **Production Branch** to `web/desktop` if you want future pushes to `web/desktop` to auto-promote to `https://teach-me-web.vercel.app`.

> **Security Note:** Do **not** alter any Supabase RLS policy or rotate existing secrets during this rollout.
