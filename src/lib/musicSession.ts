import { authFetch, getActiveUser, observeUser } from './firebase';
import { privateBuild } from '../utils/accountStorage';
import type { Provider, Transport } from '../utils/musicTransport';

interface AppleNowPlayingItem {
  title?: string;
  artistName?: string;
}

interface AppleInstance {
  authorize(): Promise<string>;
  unauthorize(): Promise<void>;
  play(): Promise<void>;
  pause(): Promise<void>;
  skipToNextItem(): Promise<void>;
  skipToPreviousItem(): Promise<void>;
  volume: number;
  isPlaying?: boolean;
  nowPlayingItem?: AppleNowPlayingItem | null;
  addEventListener?: (event: string, cb: () => void) => void;
}

interface AppleSDK {
  configure(options: { developerToken: string; app: { name: string; build: string } }): Promise<unknown>;
  getInstance(): AppleInstance;
}

export interface MusicState {
  ready: boolean;
  spotifyConfigured: boolean;
  appleConfigured: boolean;
  spotify: boolean;
  apple: boolean;
  busy: boolean;
  isPlaying: boolean;
  trackName: string | null;
  artistName: string | null;
  deviceName: string | null;
  volumePercent: number | null;
  redirectUri: string | null;
  notice: string | null;
}

const INITIAL_STATE: MusicState = {
  ready: false,
  spotifyConfigured: false,
  appleConfigured: false,
  spotify: false,
  apple: false,
  busy: false,
  isPlaying: false,
  trackName: null,
  artistName: null,
  deviceName: null,
  volumePercent: null,
  redirectUri: null,
  notice: null,
};

let state: MusicState = { ...INITIAL_STATE };
let owner = '';
let apple: AppleInstance | undefined;
let cancelPopup: (() => void) | undefined;
let observed = false;
let loading = false;
const listeners = new Set<() => void>();

export const musicSnapshot = () => state;

export function subscribeMusic(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function update(changes: Partial<MusicState>) {
  state = { ...state, ...changes };
  for (const fn of listeners) fn();
}

export function clearMusicNotice() {
  if (state.notice) update({ notice: null });
}

function reset() {
  owner = '';
  cancelPopup?.();
  if (apple && state.apple) {
    const current = apple;
    void Promise.resolve().then(() => current.pause()).catch(() => {});
    void Promise.resolve().then(() => current.unauthorize()).catch(() => {});
  }
  apple = undefined;
  state = { ...INITIAL_STATE };
  update({});
}

function isTrustedOAuthOrigin(origin: string): boolean {
  return origin === window.location.origin;
}

export async function refreshSpotifyState() {
  const user = getActiveUser();
  if (!privateBuild || !user || user.uid !== owner) return;
  try {
    const res = await authFetch('/api/music/spotify/state', {
      credentials: 'include',
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) return;
    const data = (await res.json()) as {
      connected?: boolean;
      isPlaying?: boolean;
      trackName?: string | null;
      artistName?: string | null;
      deviceName?: string | null;
      volumePercent?: number | null;
    };
    if (owner !== user.uid) return;
    update({
      spotify: Boolean(data.connected),
      isPlaying: Boolean(data.isPlaying),
      trackName: data.trackName ?? null,
      artistName: data.artistName ?? null,
      deviceName: data.deviceName ?? null,
      volumePercent: typeof data.volumePercent === 'number' ? data.volumePercent : state.volumePercent,
    });
  } catch {
    // Silent refresh failure keeps current UI responsive
  }
}

export async function initialiseMusic() {
  const user = getActiveUser();
  if (!privateBuild || !user || loading) return;
  if (!observed) {
    observeUser((nextUser) => {
      if (owner && nextUser?.uid !== owner) reset();
      if (nextUser && !owner) void initialiseMusic();
    });
    observed = true;
  }
  const uid = user.uid;
  if (owner && owner !== uid) reset();
  owner = uid;
  loading = true;
  try {
    const res = await authFetch('/api/music/config', {
      credentials: 'include',
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) {
      if (uid === owner) update({ ready: true });
      return;
    }
    const config = (await res.json()) as {
      spotifyConfigured?: boolean;
      appleConfigured?: boolean;
      spotifyConnected?: boolean;
      redirectUri?: string;
    };
    if (uid === owner) {
      update({
        ready: true,
        spotifyConfigured: Boolean(config.spotifyConfigured),
        appleConfigured: Boolean(config.appleConfigured),
        spotify: Boolean(config.spotifyConnected),
        redirectUri: config.redirectUri || null,
      });
      if (config.spotifyConnected) {
        void refreshSpotifyState();
      }
    }
  } catch {
    if (uid === owner) update({ ready: true });
  } finally {
    loading = false;
  }
}

async function openSpotifyOAuthPopup(): Promise<void> {
  const res = await authFetch('/api/music/spotify/url', {
    credentials: 'include',
    signal: AbortSignal.timeout(8_000),
  });
  const payload = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
  if (!res.ok || !payload.url) {
    throw new Error(
      payload.error ||
        'Add SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET in Settings > Secrets to link Spotify.',
    );
  }

  // Open Spotify's authorization URL directly (never a container route)
  const popup = window.open(payload.url, 'spotify_oauth_popup', 'width=600,height=700');
  if (!popup) {
    throw new Error('Allow popups in your browser to connect Spotify.');
  }

  await new Promise<void>((resolve, reject) => {
    let settled = false;
    const cleanup = () => {
      window.removeEventListener('message', onMessage);
      window.clearInterval(pollTimer);
      window.clearTimeout(timeoutTimer);
      cancelPopup = undefined;
    };

    const finishOk = () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve();
    };

    const finishErr = (msg: string) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error(msg));
    };

    const onMessage = (event: MessageEvent) => {
      if (!isTrustedOAuthOrigin(event.origin)) return;
      if (event.source !== popup) return;
      if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
        finishOk();
      } else if (event.data?.type === 'OAUTH_AUTH_ERROR') {
        finishErr(typeof event.data?.error === 'string' ? event.data.error : 'Spotify sign-in cancelled.');
      }
    };

    const pollTimer = window.setInterval(async () => {
      if (!popup.closed) return;
      // Re-check status in case COOP severed window.opener
      try {
        const statusRes = await authFetch('/api/music/spotify/status', {
          credentials: 'include',
          signal: AbortSignal.timeout(5_000),
        });
        if (statusRes.ok) {
          const { connected } = (await statusRes.json()) as { connected?: boolean };
          if (connected) {
            finishOk();
            return;
          }
        }
      } catch {
        // Fall through to cancelled
      }
      finishErr('Spotify sign-in window closed before connecting.');
    }, 500);

    const timeoutTimer = window.setTimeout(() => {
      if (!popup.closed) popup.close();
      finishErr('Spotify sign-in timed out. Tap Connect Spotify to try again.');
    }, 180_000);

    cancelPopup = () => {
      if (!popup.closed) popup.close();
      finishErr('Spotify sign-in cancelled.');
    };

    window.addEventListener('message', onMessage);
  });
}

async function prepareAndAuthorizeApple(): Promise<AppleInstance> {
  const res = await authFetch('/api/music/apple', {
    method: 'POST',
    credentials: 'include',
    signal: AbortSignal.timeout(8_000),
  });
  const payload = (await res.json().catch(() => ({}))) as { developerToken?: string; error?: string };
  if (!res.ok || !payload.developerToken) {
    throw new Error(
      payload.error ||
        'Add APPLE_MUSIC_TEAM_ID, APPLE_MUSIC_KEY_ID and APPLE_MUSIC_PRIVATE_KEY in Settings > Secrets to link Apple Music.',
    );
  }

  const w = window as Window & { MusicKit?: AppleSDK };
  if (!w.MusicKit) {
    await new Promise<void>((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://js-cdn.music.apple.com/musickit/v3/musickit.js';
      script.async = true;
      const cleanup = () => {
        window.clearTimeout(timeout);
        document.removeEventListener('musickitloaded', ready);
      };
      const fail = () => {
        cleanup();
        script.remove();
        reject(new Error('Apple MusicKit could not load in this browser.'));
      };
      const ready = () => {
        cleanup();
        resolve();
      };
      const timeout = window.setTimeout(fail, 15_000);
      document.addEventListener('musickitloaded', ready, { once: true });
      script.onerror = fail;
      document.head.append(script);
    });
  }
  if (!w.MusicKit) throw new Error('Apple MusicKit is unavailable in this browser.');

  await w.MusicKit.configure({
    developerToken: payload.developerToken,
    app: { name: 'Gymie', build: '15' },
  });
  const instance = w.MusicKit.getInstance();
  const userToken = await instance.authorize();
  if (!userToken) throw new Error('Apple Music authorisation was cancelled.');

  instance.addEventListener?.('playbackStateDidChange', () => {
    update({
      isPlaying: Boolean(instance.isPlaying),
      trackName: instance.nowPlayingItem?.title ?? null,
      artistName: instance.nowPlayingItem?.artistName ?? null,
    });
  });

  return instance;
}

async function runMusicAction(fn: (uid: string) => Promise<string | null>) {
  const user = getActiveUser();
  if (!user) {
    update({ notice: 'Sign in to connect your music account.' });
    return;
  }
  if (!owner) owner = user.uid;
  const uid = owner;
  if (user.uid !== uid || state.busy) return;

  update({ busy: true, notice: null });
  try {
    const notice = await fn(uid);
    if (owner === uid) update({ notice });
  } catch (err) {
    if (owner === uid) {
      update({
        notice:
          err instanceof Error && err.message
            ? err.message
            : 'Could not reach the music service right now.',
      });
    }
  } finally {
    if (owner === uid) update({ busy: false });
  }
}

export function connectMusic(provider: Provider) {
  return runMusicAction(async (uid) => {
    if (provider === 'spotify') {
      await openSpotifyOAuthPopup();
      if (uid === owner) {
        update({ spotify: true });
        await refreshSpotifyState();
      }
      return null;
    }

    const instance = apple ?? (await prepareAndAuthorizeApple());
    if (uid !== owner) {
      await instance.unauthorize().catch(() => {});
      return null;
    }
    apple = instance;
    update({
      apple: true,
      isPlaying: Boolean(instance.isPlaying),
      trackName: instance.nowPlayingItem?.title ?? null,
      artistName: instance.nowPlayingItem?.artistName ?? null,
    });
    return null;
  });
}

export function disconnectMusic(provider: Provider) {
  return runMusicAction(async () => {
    if (provider === 'spotify') {
      await authFetch('/api/music/spotify/disconnect', {
        method: 'POST',
        credentials: 'include',
        signal: AbortSignal.timeout(8_000),
      }).catch(() => {});
      update({
        spotify: false,
        isPlaying: false,
        trackName: null,
        artistName: null,
        deviceName: null,
      });
      return null;
    }

    if (apple) {
      try {
        await apple.pause();
      } catch {
        // Ignore if already idle
      }
      await apple.unauthorize().catch(() => {});
      apple = undefined;
    }
    update({
      apple: false,
      isPlaying: false,
      trackName: null,
      artistName: null,
    });
    return null;
  });
}

export function transport(provider: Provider, action: Transport, volume: number) {
  return runMusicAction(async (uid) => {
    if (provider === 'apple') {
      if (!apple || !state.apple) throw new Error('Connect Apple Music first.');
      const player = apple;
      if (action === 'volume') {
        player.volume = Math.max(0, Math.min(1, volume / 100));
      } else if (action === 'next') {
        await player.skipToNextItem();
      } else if (action === 'previous') {
        await player.skipToPreviousItem();
      } else if (action === 'pause') {
        await player.pause();
        update({ isPlaying: false });
      } else {
        await player.play();
        update({ isPlaying: true });
      }
      if (owner === uid) {
        update({
          trackName: player.nowPlayingItem?.title ?? state.trackName,
          artistName: player.nowPlayingItem?.artistName ?? state.artistName,
        });
      }
      return null;
    }

    const res = await authFetch('/api/music/spotify/control', {
      method: 'POST',
      credentials: 'include',
      body: JSON.stringify({ action, volume }),
      signal: AbortSignal.timeout(10_000),
    });
    const payload = (await res.json().catch(() => ({}))) as { error?: string };
    if (res.status === 401) {
      if (owner === uid) update({ spotify: false, isPlaying: false });
      throw new Error(payload.error || 'Spotify session expired. Tap Connect Spotify again.');
    }
    if (!res.ok) {
      throw new Error(payload.error || 'Spotify could not apply that control right now.');
    }
    if (action === 'play') update({ isPlaying: true });
    if (action === 'pause') update({ isPlaying: false });
    if (action === 'volume') update({ volumePercent: volume });
    window.setTimeout(() => {
      void refreshSpotifyState();
    }, 350);
    return null;
  });
}
