import type { Express, RequestHandler } from 'express';
import { createPrivateKey, randomBytes, sign } from 'node:crypto';
import { requireAuth } from '../middleware/auth.ts';

// Only a configured, exact HTTPS origin may receive callbacks and MusicKit developer tokens.
function configuration() {
  const origin = process.env.MUSIC_ORIGIN?.replace(/\/$/, '');
  if (!origin || !origin.startsWith('https://')) return null;
  try { if (new URL(origin).origin !== origin) return null; } catch { return null; }
  const { SPOTIFY_CLIENT_ID: id, APPLE_MUSIC_TEAM_ID: team, APPLE_MUSIC_KEY_ID: kid, APPLE_MUSIC_PRIVATE_KEY: pem } = process.env;
  const spotifyId = id && /^[a-zA-Z0-9]{32}$/.test(id) ? id : null;
  let apple = null;
  if (team && kid && pem && /^[A-Z0-9]{10}$/.test(team) && /^[A-Z0-9]{10}$/.test(kid)) {
    try {
      const key = createPrivateKey(pem.replace(/\\n/g, '\n'));
      if (key.asymmetricKeyType === 'ec' && key.asymmetricKeyDetails?.namedCurve === 'prime256v1') apple = { team, kid, key };
    } catch { /* Invalid or missing credentials leave the official player available. */ }
  }
  return { origin, spotifyId, apple };
}

const encoded = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');

export function installMusicRoutes(app: Express, limit: (n:number, ms:number) => RequestHandler) {
  const config = configuration();
  // An OAuth popup cannot supply Firebase credentials. This fixed page only returns a
  // single-use code to the matching browser channel. The verifier never leaves Gymie.
  app.get('/api/music/spotify/callback', limit(20,60_000), (_req,res) => {
    if (!config?.spotifyId) return res.sendStatus(404);
    const nonce = randomBytes(20).toString('base64');
    res.set({
      'Cache-Control':'no-store',
      'Referrer-Policy':'no-referrer',
      'Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'; base-uri 'none'; script-src 'nonce-"+nonce+"'",
    }).type('html').send(`<!doctype html><html lang="en"><meta charset="utf-8">
      <title>Spotify · Gymie</title><p>Return to Gymie to check your connection.</p>
      <script nonce="${nonce}">
        const query=new URLSearchParams(location.search), state=query.get('state');
        history.replaceState(null,'',location.pathname);
        if (location.origin===${JSON.stringify(config.origin)} && /^[a-f0-9]{64}$/.test(state)) {
          const channel=new BroadcastChannel('gymie-music-'+state);
          channel.postMessage({state, code:query.get('code')});
          channel.close();
          setTimeout(()=>window.close(),200);
        }
      </script></html>`);
  });
  app.use('/api/music', requireAuth, limit(30,60_000));
  app.get('/api/music/config', (_req,res) => {
    res.json({ origin: config?.origin, spotifyId: config?.spotifyId, apple: Boolean(config?.apple) });
  });
  app.post('/api/music/apple', (_req,res) => {
    if (!config?.apple) return res.sendStatus(503);
    const { team, kid, key } = config.apple;
    const iat = Math.floor(Date.now()/1000);
    const body = encoded({alg:'ES256', kid})+'.'+encoded({iss:team,iat,exp:iat+4*3600,origin:[config.origin]});
    const signature = sign('sha256', Buffer.from(body), {key, dsaEncoding:'ieee-p1363'}).toString('base64url');
    res.json({ developerToken: body+'.'+signature });
  });
}
