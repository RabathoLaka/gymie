import crypto, { createPrivateKey, sign } from 'node:crypto';
import type { Express, Request, RequestHandler, Response } from 'express';
import { requireAuth } from '../middleware/auth.ts';
import { spotifyCommand, type Transport } from '../utils/musicTransport.ts';
import {
  SPOTIFY_CALLBACK_PATH,
  SPOTIFY_SESSION_COOKIE_NAME,
  SPOTIFY_STATE_COOKIE_NAME,
  consumeSpotifyOAuthState,
  createSpotifyOAuthState,
  deleteSpotifySession,
  getMusicExpectedOrigin,
  getSpotifyRedirectUri,
  getSpotifySession,
  isAllowedMusicOrigin,
  renderSpotifyCallbackHtml,
  saveSpotifySession,
} from './musicOAuthHelpers.ts';

const SPOTIFY_AUTHORIZE_URL = 'https://accounts.spotify.com/authorize';
const SPOTIFY_TOKEN_URL = 'https://accounts.spotify.com/api/token';
const SPOTIFY_SCOPES = [
  'user-modify-playback-state',
  'user-read-playback-state',
  'user-read-currently-playing',
].join(' ');

const VALID_ACTIONS = new Set<Transport>(['play', 'pause', 'next', 'previous', 'volume']);

const BASE_SESSION_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/',
};

const BASE_STATE_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: SPOTIFY_CALLBACK_PATH,
};

function readMusicConfiguration() {
  const origin = getMusicExpectedOrigin(process.env);
  const rawSpotifyId = process.env['SPOTIFY_CLIENT_ID']?.trim() || '';
  const spotifyClientId = /^[a-zA-Z0-9]{20,64}$/.test(rawSpotifyId) ? rawSpotifyId : null;
  const spotifyClientSecret = process.env['SPOTIFY_CLIENT_SECRET']?.trim() || null;

  const team = process.env['APPLE_MUSIC_TEAM_ID']?.trim() || '';
  const kid = process.env['APPLE_MUSIC_KEY_ID']?.trim() || '';
  const pem = process.env['APPLE_MUSIC_PRIVATE_KEY']?.trim() || '';
  let apple: { team: string; kid: string; key: crypto.KeyObject } | null = null;
  if (team && kid && pem && /^[A-Z0-9]{10}$/.test(team) && /^[A-Z0-9]{10}$/.test(kid)) {
    try {
      const key = createPrivateKey(pem.replace(/\\n/g, '\n'));
      if (key.asymmetricKeyType === 'ec' && key.asymmetricKeyDetails?.namedCurve === 'prime256v1') {
        apple = { team, kid, key };
      }
    } catch {
      apple = null;
    }
  }

  return {
    origin,
    redirectUri: getSpotifyRedirectUri(process.env),
    spotifyClientId,
    spotifyClientSecret,
    apple,
  };
}

const encoded = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');

async function exchangeSpotifyTokens(
  params: Record<string, string>,
  cfg: { spotifyClientId: string; spotifyClientSecret: string | null },
) {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'Content-Type': 'application/x-www-form-urlencoded',
  };
  const bodyParams = new URLSearchParams(params);
  if (cfg.spotifyClientSecret) {
    headers['Authorization'] =
      'Basic ' + Buffer.from(`${cfg.spotifyClientId}:${cfg.spotifyClientSecret}`).toString('base64');
  } else {
    bodyParams.set('client_id', cfg.spotifyClientId);
  }
  const resp = await fetch(SPOTIFY_TOKEN_URL, {
    method: 'POST',
    headers,
    body: bodyParams,
    signal: AbortSignal.timeout(12_000),
  });
  const data = (await resp.json().catch(() => ({}))) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    error?: string;
    error_description?: string;
  };
  if (!resp.ok || !data.access_token) {
    throw new Error(data.error_description || data.error || 'Spotify token exchange failed');
  }
  return data;
}

async function ensureFreshSpotifyAccessToken(
  req: Request,
  res: Response,
  cfg: { spotifyClientId: string | null; spotifyClientSecret: string | null },
): Promise<string | null> {
  const sid = req.cookies?.[SPOTIFY_SESSION_COOKIE_NAME] as string | undefined;
  const session = getSpotifySession(sid);
  if (!sid || !session) return null;

  if (session.tokenExpiresAt > Date.now() + 30_000) {
    return session.accessToken;
  }

  if (!session.refreshToken || !cfg.spotifyClientId) {
    deleteSpotifySession(sid);
    res.clearCookie(SPOTIFY_SESSION_COOKIE_NAME, BASE_SESSION_COOKIE_OPTIONS);
    return null;
  }

  try {
    const refreshed = await exchangeSpotifyTokens(
      {
        grant_type: 'refresh_token',
        refresh_token: session.refreshToken,
      },
      {
        spotifyClientId: cfg.spotifyClientId,
        spotifyClientSecret: cfg.spotifyClientSecret,
      },
    );
    saveSpotifySession(sid, {
      accessToken: refreshed.access_token!,
      refreshToken: refreshed.refresh_token || session.refreshToken,
      expiresInSec: refreshed.expires_in,
    });
    return refreshed.access_token!;
  } catch {
    deleteSpotifySession(sid);
    res.clearCookie(SPOTIFY_SESSION_COOKIE_NAME, BASE_SESSION_COOKIE_OPTIONS);
    return null;
  }
}

export function installMusicRoutes(app: Express, limit: (n: number, ms: number) => RequestHandler) {
  // 1. OAuth Callback (register BOTH with and without trailing slash)
  app.get([SPOTIFY_CALLBACK_PATH, `${SPOTIFY_CALLBACK_PATH}/`], limit(20, 60_000), async (req, res) => {
    const cfg = readMusicConfiguration();
    const error = typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
    const code = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
    const state = typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
    const stateNonce = req.cookies?.[SPOTIFY_STATE_COOKIE_NAME] as string | undefined;

    res.clearCookie(SPOTIFY_STATE_COOKIE_NAME, BASE_STATE_COOKIE_OPTIONS);

    if (!cfg.spotifyClientId) {
      res
        .status(400)
        .type('html')
        .send(renderSpotifyCallbackHtml(false, 'Spotify is not configured in Settings > Secrets.'));
      return;
    }

    const verified = consumeSpotifyOAuthState(state, stateNonce);
    if (error || !code || !verified) {
      res
        .status(400)
        .type('html')
        .send(renderSpotifyCallbackHtml(false, error || 'Spotify sign-in expired or was cancelled.'));
      return;
    }

    try {
      const tokenData = await exchangeSpotifyTokens(
        {
          grant_type: 'authorization_code',
          code,
          redirect_uri: cfg.redirectUri,
          code_verifier: verified.codeVerifier,
        },
        {
          spotifyClientId: cfg.spotifyClientId,
          spotifyClientSecret: cfg.spotifyClientSecret,
        },
      );

      const sessionId = crypto.randomBytes(32).toString('hex');
      saveSpotifySession(sessionId, {
        accessToken: tokenData.access_token!,
        refreshToken: tokenData.refresh_token,
        expiresInSec: tokenData.expires_in,
      });

      res.cookie(SPOTIFY_SESSION_COOKIE_NAME, sessionId, {
        ...BASE_SESSION_COOKIE_OPTIONS,
        maxAge: 7 * 24 * 60 * 60 * 1000,
      });
      res.set('Cache-Control', 'no-store').type('html').send(renderSpotifyCallbackHtml(true));
    } catch {
      // Never return 502/503/504 from OAuth callback (Nginx intercepts with warmup.html)
      res
        .status(500)
        .set('Cache-Control', 'no-store')
        .type('html')
        .send(renderSpotifyCallbackHtml(false, 'Could not complete Spotify sign-in. Please try again.'));
    }
  });

  // Protected API routes below
  app.use('/api/music', requireAuth, limit(60, 60_000));

  // 2. Music configuration & connection status
  app.get('/api/music/config', (req, res) => {
    const cfg = readMusicConfiguration();
    const sid = req.cookies?.[SPOTIFY_SESSION_COOKIE_NAME] as string | undefined;
    const spotifyConnected = Boolean(getSpotifySession(sid));
    res.set('Cache-Control', 'no-store').json({
      origin: cfg.origin,
      redirectUri: cfg.redirectUri,
      spotifyConfigured: Boolean(cfg.spotifyClientId),
      appleConfigured: Boolean(cfg.apple),
      spotifyConnected,
    });
  });

  // 3. Spotify OAuth URL generator (returns provider authorize URL directly + sets browser-bound nonce cookie)
  app.get('/api/music/spotify/url', (_req, res) => {
    const cfg = readMusicConfiguration();
    if (!cfg.spotifyClientId) {
      res.set('Cache-Control', 'no-store').json({
        configured: false,
        error: 'Add SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET in Settings > Secrets to link Spotify.',
        missingSecrets: ['SPOTIFY_CLIENT_ID', 'SPOTIFY_CLIENT_SECRET'],
        redirectUri: cfg.redirectUri,
      });
      return;
    }

    const { state, nonce, codeChallenge } = createSpotifyOAuthState();
    res.cookie(SPOTIFY_STATE_COOKIE_NAME, nonce, {
      ...BASE_STATE_COOKIE_OPTIONS,
      maxAge: 10 * 60 * 1000,
    });

    const params = new URLSearchParams({
      client_id: cfg.spotifyClientId,
      response_type: 'code',
      redirect_uri: cfg.redirectUri,
      scope: SPOTIFY_SCOPES,
      state,
      code_challenge_method: 'S256',
      code_challenge: codeChallenge,
    });

    res.set('Cache-Control', 'no-store').json({
      url: `${SPOTIFY_AUTHORIZE_URL}?${params.toString()}`,
    });
  });

  // 4. Spotify connection status
  app.get('/api/music/spotify/status', (req, res) => {
    const sid = req.cookies?.[SPOTIFY_SESSION_COOKIE_NAME] as string | undefined;
    res.set('Cache-Control', 'no-store').json({
      connected: Boolean(getSpotifySession(sid)),
    });
  });

  // 5. Spotify current playback state (Now Playing + active device)
  app.get('/api/music/spotify/state', async (req, res) => {
    const cfg = readMusicConfiguration();
    const accessToken = await ensureFreshSpotifyAccessToken(req, res, cfg);
    if (!accessToken) {
      res.json({ connected: false });
      return;
    }

    try {
      const resp = await fetch('https://api.spotify.com/v1/me/player', {
        headers: { Authorization: `Bearer ${accessToken}` },
        signal: AbortSignal.timeout(8_000),
      });
      if (resp.status === 204) {
        res.json({
          connected: true,
          isPlaying: false,
          trackName: null,
          artistName: null,
          deviceName: null,
          volumePercent: null,
        });
        return;
      }
      if (resp.status === 401) {
        const sid = req.cookies?.[SPOTIFY_SESSION_COOKIE_NAME] as string | undefined;
        deleteSpotifySession(sid);
        res.clearCookie(SPOTIFY_SESSION_COOKIE_NAME, BASE_SESSION_COOKIE_OPTIONS);
        res.json({ connected: false });
        return;
      }
      if (!resp.ok) {
        res.json({ connected: true, isPlaying: false, trackName: null, artistName: null });
        return;
      }
      const data = (await resp.json()) as {
        is_playing?: boolean;
        device?: { name?: string; volume_percent?: number };
        item?: { name?: string; artists?: Array<{ name?: string }> };
      };
      res.json({
        connected: true,
        isPlaying: Boolean(data.is_playing),
        trackName: data.item?.name || null,
        artistName:
          data.item?.artists
            ?.map((a) => a.name)
            .filter(Boolean)
            .join(', ') || null,
        deviceName: data.device?.name || null,
        volumePercent:
          typeof data.device?.volume_percent === 'number' ? data.device.volume_percent : null,
      });
    } catch {
      res.json({ connected: true, isPlaying: false, trackName: null, artistName: null });
    }
  });

  // 6. Spotify direct playback control proxy (enforces strict Origin CSRF validation for SameSite=None cookie)
  app.post('/api/music/spotify/control', async (req, res) => {
    if (!isAllowedMusicOrigin(req.headers.origin, process.env)) {
      res.status(403).json({ error: 'Forbidden origin.' });
      return;
    }
    const body = (req.body ?? {}) as { action?: unknown; volume?: unknown };
    const action = typeof body.action === 'string' ? (body.action as Transport) : null;
    if (!action || !VALID_ACTIONS.has(action)) {
      res.status(400).json({ error: 'Unsupported playback action.' });
      return;
    }
    const volume = typeof body.volume === 'number' && Number.isFinite(body.volume)
      ? Math.max(0, Math.min(100, Math.round(body.volume)))
      : 50;

    const cfg = readMusicConfiguration();
    const accessToken = await ensureFreshSpotifyAccessToken(req, res, cfg);
    if (!accessToken) {
      res.status(401).json({ error: 'Reconnect Spotify to control playback.' });
      return;
    }

    try {
      const cmd = spotifyCommand(action, volume);
      const resp = await fetch(cmd.url, {
        method: cmd.method,
        headers: {
          Authorization: `Bearer ${accessToken}`,
          ...(cmd.body ? { 'Content-Type': 'application/json' } : {}),
        },
        body: cmd.body,
        signal: AbortSignal.timeout(10_000),
      });
      if (resp.status === 401) {
        const sid = req.cookies?.[SPOTIFY_SESSION_COOKIE_NAME] as string | undefined;
        deleteSpotifySession(sid);
        res.clearCookie(SPOTIFY_SESSION_COOKIE_NAME, BASE_SESSION_COOKIE_OPTIONS);
        res.status(401).json({ error: 'Spotify session expired. Tap Connect Spotify again.' });
        return;
      }
      if (resp.status === 404) {
        res.status(404).json({ error: 'Open Spotify on your phone or earbuds so there is an active device to play.' });
        return;
      }
      if (resp.status === 403) {
        res.status(403).json({ error: 'Spotify Premium is required for direct playback controls.' });
        return;
      }
      if (resp.status === 429) {
        res.status(429).json({ error: 'Spotify rate limit reached. Wait a moment and try again.' });
        return;
      }
      if (!resp.ok && resp.status !== 204) {
        res.status(400).json({ error: 'Spotify could not apply that control right now.' });
        return;
      }
      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: 'Could not reach Spotify right now.' });
    }
  });

  // 7. Spotify disconnect (enforces strict Origin CSRF validation)
  app.post('/api/music/spotify/disconnect', (req, res) => {
    if (!isAllowedMusicOrigin(req.headers.origin, process.env)) {
      res.status(403).json({ error: 'Forbidden origin.' });
      return;
    }
    const sid = req.cookies?.[SPOTIFY_SESSION_COOKIE_NAME] as string | undefined;
    deleteSpotifySession(sid);
    res.clearCookie(SPOTIFY_SESSION_COOKIE_NAME, BASE_SESSION_COOKIE_OPTIONS);
    res.json({ ok: true });
  });

  // 8. Apple MusicKit ES256 Developer Token
  app.post('/api/music/apple', (_req, res) => {
    const cfg = readMusicConfiguration();
    if (!cfg.apple) {
      res.set('Cache-Control', 'no-store').json({
        configured: false,
        error:
          'Add APPLE_MUSIC_TEAM_ID, APPLE_MUSIC_KEY_ID and APPLE_MUSIC_PRIVATE_KEY in Settings > Secrets to link Apple Music.',
        missingSecrets: ['APPLE_MUSIC_TEAM_ID', 'APPLE_MUSIC_KEY_ID', 'APPLE_MUSIC_PRIVATE_KEY'],
      });
      return;
    }
    const { team, kid, key } = cfg.apple;
    const iat = Math.floor(Date.now() / 1000);
    const body =
      encoded({ alg: 'ES256', kid }) +
      '.' +
      encoded({ iss: team, iat, exp: iat + 4 * 3600, origin: [cfg.origin] });
    const signature = sign('sha256', Buffer.from(body), { key, dsaEncoding: 'ieee-p1363' }).toString('base64url');
    res.set('Cache-Control', 'no-store').json({ developerToken: `${body}.${signature}` });
  });
}
