// Supabase Edge Function: get-turn-credentials
// Issues short-lived WebRTC ICE/TURN server credentials for authenticated classroom participants.
// Supported configurations (in priority order):
//   1. Cloudflare Realtime TURN: CF_TURN_TOKEN_ID + CF_TURN_API_TOKEN
//   2. Static / self-hosted TURN: TURN_URLS (comma-separated) + TURN_USERNAME + TURN_CREDENTIAL
//   3. Graceful STUN-only fallback (never crashes while secrets are being configured)

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

interface IceServer {
  urls: string | string[];
  username?: string;
  credential?: string;
}

const ALLOWED_ORIGINS = new Set([
  'https://teachmelearn.netlify.app',
  'https://teach-me-app-one.vercel.app',
  'https://teach-me-web.vercel.app',
  'http://localhost:5173',
  'http://localhost:3000',
  'http://127.0.0.1:5173',
  'capacitor://localhost',
  'https://localhost',
]);

const DEFAULT_STUN_SERVERS: IceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
];

const TURN_TTL_SECONDS = 86400;

function isAllowedOrigin(origin: string): boolean {
  if (!origin) return false;
  if (ALLOWED_ORIGINS.has(origin)) return true;
  return /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin);
}

function buildCorsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get('origin') ?? '';
  const allowOrigin = isAllowedOrigin(origin) ? origin : 'https://teachmelearn.netlify.app';
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Vary': 'Origin',
  };
}

function jsonResponse(
  body: Record<string, unknown>,
  status: number,
  corsHeaders: Record<string, string>
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    },
  });
}

async function fetchCloudflareTurnServers(
  tokenId: string,
  apiToken: string
): Promise<IceServer[] | null> {
  try {
    const endpoint = `https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(tokenId)}/credentials/generate-ice-servers`;
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ ttl: TURN_TTL_SECONDS }),
    });

    if (!res.ok) {
      return null;
    }

    const data = await res.json();
    const raw = data?.iceServers;
    const servers: IceServer[] = Array.isArray(raw) ? raw : raw ? [raw] : [];
    return servers.length > 0 ? servers : null;
  } catch {
    return null;
  }
}

Deno.serve(async (req: Request) => {
  const corsHeaders = buildCorsHeaders(req);

  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'GET' && req.method !== 'POST') {
    return jsonResponse({ error: 'method_not_allowed' }, 405, corsHeaders);
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const supabaseKey =
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? Deno.env.get('SUPABASE_ANON_KEY') ?? '';

    const authHeader = req.headers.get('authorization') ?? '';
    const bearerMatch = authHeader.match(/^Bearer\s+(.+)$/i);
    const jwt = bearerMatch ? bearerMatch[1].trim() : '';
    if (!jwt) {
      return jsonResponse({ error: 'Unauthorized: missing bearer token' }, 401, corsHeaders);
    }

    const supabase = createClient(supabaseUrl, supabaseKey);
    const { data: userData, error: authErr } = await supabase.auth.getUser(jwt);
    if (authErr || !userData?.user) {
      return jsonResponse({ error: 'Unauthorized: invalid token' }, 401, corsHeaders);
    }

    // 1. Cloudflare Realtime TURN (preferred)
    const cfTokenId = (Deno.env.get('CF_TURN_TOKEN_ID') ?? '').trim();
    const cfApiToken = (Deno.env.get('CF_TURN_API_TOKEN') ?? '').trim();
    if (cfTokenId && cfApiToken) {
      const cfServers = await fetchCloudflareTurnServers(cfTokenId, cfApiToken);
      if (cfServers) {
        return jsonResponse(
          {
            iceServers: [...DEFAULT_STUN_SERVERS, ...cfServers],
            turnConfigured: true,
            provider: 'cloudflare',
            ttl: TURN_TTL_SECONDS,
          },
          200,
          corsHeaders
        );
      }
    }

    // 2. Static / self-hosted TURN fallback
    const turnUrlsRaw = (Deno.env.get('TURN_URLS') ?? '').trim();
    const turnUsername = (Deno.env.get('TURN_USERNAME') ?? '').trim();
    const turnCredential = (Deno.env.get('TURN_CREDENTIAL') ?? '').trim();
    if (turnUrlsRaw && turnUsername && turnCredential) {
      const urls = turnUrlsRaw
        .split(',')
        .map((u) => u.trim())
        .filter(Boolean);
      if (urls.length > 0) {
        return jsonResponse(
          {
            iceServers: [
              ...DEFAULT_STUN_SERVERS,
              {
                urls: urls.length === 1 ? urls[0] : urls,
                username: turnUsername,
                credential: turnCredential,
              },
            ],
            turnConfigured: true,
            provider: 'static',
            ttl: TURN_TTL_SECONDS,
          },
          200,
          corsHeaders
        );
      }
    }

    // 3. Graceful STUN-only fallback while TURN secrets are being provisioned
    return jsonResponse(
      {
        iceServers: DEFAULT_STUN_SERVERS,
        turnConfigured: false,
        provider: 'stun-fallback',
      },
      200,
      corsHeaders
    );
  } catch (err: any) {
    return jsonResponse(
      { error: err?.message || 'Unexpected error' },
      500,
      corsHeaders
    );
  }
});
