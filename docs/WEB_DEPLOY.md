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
4. Verified zero modifications to `android/`, `capacitor.config.json`, `supabase/`, RLS policies, or secrets.

---

## 2. What Requires User Authorization / Action

### A. Vercel Authentication (Blocker for Automated Deploy)
- The `vercel-plugin_vercel` MCP OAuth refresh token returned `invalid_grant (Refresh token is invalid)`, and no local Vercel CLI session (`auth.json`) was found.
- **Option 1 (Automated):** Reconnect **Vercel** in the Antigravity Plugins/MCP Manager (or run `npx vercel login`) so the agent can create the independent project `teach-me-web` linked to branch `web/desktop` and deploy immediately.
- **Option 2 (1-Click Manual):**
  1. Open https://vercel.com/new
  2. Import `mahdimerabti/teach-me-version-1.1`
  3. Set **Project Name** to a new independent name (e.g. `teach-me-web`) — do **not** overwrite any existing site
  4. Under **Settings → Git**, set **Production Branch** to `web/desktop`
  5. Keep **Framework Preset:** `Vite`, **Build Command:** `npm run build`, **Output Directory:** `dist`
  6. Add any required `VITE_*` environment variables (if not using defaults in `src/lib/supabase.ts`) and click **Deploy**.

### B. Post-Deploy Auth Configuration (Required After Vercel URL Is Live)
Once Vercel assigns your new domain (e.g. `https://teach-me-web.vercel.app`), add it to:

1. **Supabase Dashboard → Authentication → URL Configuration:**
   - **Redirect URLs** (append — do not remove existing Android/Netlify URLs):
     - `https://<your-vercel-domain>.vercel.app`
     - `https://<your-vercel-domain>.vercel.app/**`
2. **Google Cloud Console → APIs & Services → Credentials → OAuth 2.0 Client ID:**
   - **Authorized JavaScript origins:**
     - `https://<your-vercel-domain>.vercel.app`
   - *(Supabase callback URL `https://<project-ref>.supabase.co/auth/v1/callback` stays unchanged.)*

> **Security Note:** Do **not** alter any Supabase RLS policy or rotate existing secrets during this rollout.
