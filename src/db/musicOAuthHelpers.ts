import crypto from 'node:crypto';

const STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const MAX_PENDING_STATES = 1000;
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const MAX_SESSIONS = 5000;

export interface PendingSpotifyStateEntry {
  nonceHash: string;
  codeVerifier: string;
  expiresAt: number;
}

export interface SpotifySessionEntry {
  accessToken: string;
  refreshToken?: string;
  tokenExpiresAt: number;
  expiresAt: number;
}

const globalStore = globalThis as typeof globalThis & {
  __gymieSpotifyPendingStates?: Map<string, PendingSpotifyStateEntry>;
  __gymieSpotifySessions?: Map<string, SpotifySessionEntry>;
};

const pendingStates = (globalStore.__gymieSpotifyPendingStates ??= new Map());
const sessions = (globalStore.__gymieSpotifySessions ??= new Map());

export const SPOTIFY_STATE_COOKIE_NAME = 'gymie_spotify_state_nonce';
export const SPOTIFY_SESSION_COOKIE_NAME = 'gymie_spotify_session';
export const SPOTIFY_CALLBACK_PATH = '/api/music/spotify/callback';

export function getMusicAppUrl(env: NodeJS.ProcessEnv = process.env): string {
  const raw = env['APP_URL'] || env['MUSIC_ORIGIN'] || 'http://localhost:3000';
  return raw.trim().replace(/\/+$/, '');
}

export function getMusicExpectedOrigin(env: NodeJS.ProcessEnv = process.env): string {
  return new URL(getMusicAppUrl(env)).origin;
}

export function isAllowedMusicOrigin(
  originHeader: string | undefined,
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  if (!originHeader) return false;
  try {
    return originHeader === getMusicExpectedOrigin(env);
  } catch {
    return false;
  }
}

export function getSpotifyRedirectUri(env: NodeJS.ProcessEnv = process.env): string {
  return `${getMusicAppUrl(env)}${SPOTIFY_CALLBACK_PATH}`;
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

function sha256Base64Url(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('base64url');
}

export function createSpotifyOAuthState(): {
  state: string;
  nonce: string;
  codeVerifier: string;
  codeChallenge: string;
} {
  const now = Date.now();
  for (const [key, entry] of pendingStates.entries()) {
    if (entry.expiresAt <= now) pendingStates.delete(key);
  }
  while (pendingStates.size >= MAX_PENDING_STATES) {
    const oldestKey = pendingStates.keys().next().value;
    if (!oldestKey) break;
    pendingStates.delete(oldestKey);
  }
  const state = crypto.randomBytes(32).toString('hex');
  const nonce = crypto.randomBytes(32).toString('hex');
  const codeVerifier = crypto.randomBytes(32).toString('base64url');
  const codeChallenge = sha256Base64Url(codeVerifier);
  pendingStates.set(state, {
    nonceHash: sha256Hex(nonce),
    codeVerifier,
    expiresAt: now + STATE_TTL_MS,
  });
  return { state, nonce, codeVerifier, codeChallenge };
}

export function consumeSpotifyOAuthState(
  incomingState: string | undefined,
  cookieNonce: string | undefined,
): { codeVerifier: string } | null {
  if (!incomingState || !cookieNonce) return null;
  const entry = pendingStates.get(incomingState);
  if (!entry) return null;
  pendingStates.delete(incomingState); // Single-use
  if (entry.expiresAt <= Date.now()) return null;

  const expectedBuf = Buffer.from(entry.nonceHash, 'utf8');
  const actualBuf = Buffer.from(sha256Hex(cookieNonce), 'utf8');
  if (
    expectedBuf.length !== actualBuf.length ||
    !crypto.timingSafeEqual(expectedBuf, actualBuf)
  ) {
    return null;
  }
  return { codeVerifier: entry.codeVerifier };
}

export function saveSpotifySession(
  sessionId: string,
  tokens: { accessToken: string; refreshToken?: string; expiresInSec?: number },
): void {
  const now = Date.now();
  for (const [key, entry] of sessions.entries()) {
    if (entry.expiresAt <= now) sessions.delete(key);
  }
  while (sessions.size >= MAX_SESSIONS) {
    const oldestKey = sessions.keys().next().value;
    if (!oldestKey) break;
    sessions.delete(oldestKey);
  }
  const expiresInMs = Math.max(60, Number(tokens.expiresInSec) || 3600) * 1000;
  sessions.set(sessionId, {
    accessToken: tokens.accessToken,
    refreshToken: tokens.refreshToken,
    tokenExpiresAt: now + expiresInMs,
    expiresAt: now + SESSION_TTL_MS,
  });
}

export function getSpotifySession(sessionId: string | undefined): SpotifySessionEntry | null {
  if (!sessionId) return null;
  const entry = sessions.get(sessionId);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    sessions.delete(sessionId);
    return null;
  }
  return entry;
}

export function deleteSpotifySession(sessionId: string | undefined): void {
  if (sessionId) sessions.delete(sessionId);
}

export function renderSpotifyCallbackHtml(
  success: boolean,
  errorMessage?: string,
): string {
  const payload = success
    ? { type: 'OAUTH_AUTH_SUCCESS', provider: 'spotify' }
    : {
        type: 'OAUTH_AUTH_ERROR',
        provider: 'spotify',
        error: errorMessage || 'Spotify connection failed',
      };
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const statusText = success
    ? 'Spotify connected. Returning to Gymie…'
    : 'Could not connect Spotify. You can close this window and try again.';

  return `<!doctype html>
<html lang="en">
  <head><meta charset="utf-8" /><title>Spotify · Gymie</title></head>
  <body style="font-family:system-ui,-apple-system,sans-serif;padding:24px;color:#0f172a">
    <script>
      (function () {
        var msg = ${safeJson};
        if (window.opener) {
          window.opener.postMessage(msg, window.location.origin);
          window.close();
        } else {
          window.location.href = '/';
        }
      })();
    </script>
    <p>${statusText}</p>
  </body>
</html>`;
}
