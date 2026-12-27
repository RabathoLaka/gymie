import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { motion } from 'motion/react';
import {
  Link2,
  Loader2,
  Music2,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Unlink,
  Volume2,
  X,
} from 'lucide-react';
import { accountStorage, privateBuild } from '../utils/accountStorage';
import type { Provider } from '../utils/musicTransport';
import { D3_PANEL_TRANSITION, D3_PRESS_TRANSITION } from '../utils/screenTransitions';
import {
  clearMusicNotice,
  connectMusic,
  disconnectMusic,
  initialiseMusic,
  musicSnapshot,
  subscribeMusic,
  transport,
} from '../lib/musicSession';

const KEY = 'gymie_music_bar_prefs_v1';
const PROVIDERS: Record<Provider, string> = {
  spotify: 'Spotify',
  apple: 'Apple Music',
};

function readPrefs(): { provider: Provider; volume: number } {
  try {
    const saved = JSON.parse(accountStorage.getItem(KEY) || '{}');
    return {
      provider: saved.providerFilter === 'apple' ? 'apple' : 'spotify',
      volume:
        Number.isInteger(saved.volume) && saved.volume >= 0 && saved.volume <= 100
          ? Number(saved.volume)
          : 60,
    };
  } catch {
    return { provider: 'spotify', volume: 60 };
  }
}

export function MusicBar() {
  const session = useSyncExternalStore(subscribeMusic, musicSnapshot, musicSnapshot);
  const [prefs, setPrefs] = useState(readPrefs);
  const { provider, volume } = prefs;
  const connected = provider === 'spotify' ? session.spotify : session.apple;

  useEffect(() => {
    if (privateBuild) void initialiseMusic();
  }, []);

  useEffect(() => {
    if (typeof session.volumePercent === 'number' && session.volumePercent !== prefs.volume) {
      setPrefs((prev) => ({ ...prev, volume: session.volumePercent! }));
    }
  }, [session.volumePercent]);

  function updatePrefs(next: Partial<typeof prefs>) {
    const merged = { ...prefs, ...next };
    setPrefs(merged);
    try {
      accountStorage.setItem(
        KEY,
        JSON.stringify({ providerFilter: merged.provider, volume: merged.volume }),
      );
    } catch {
      // Ignore storage quota errors
    }
  }

  function selectProvider(next: Provider) {
    clearMusicNotice();
    updatePrefs({ provider: next });
  }

  return (
    <section
      aria-label="Workout music"
      data-testid="music-bar"
      className="space-y-3 rounded-2xl border border-slate-200 bg-white p-3.5 text-slate-900 shadow-xs dark:border-slate-800 dark:bg-[#111827] dark:text-white"
    >
      {/* Top row: Service identity + Spotify / Apple Music segmented toggle */}
      <div className="flex items-center justify-between gap-2.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            className={`inline-flex size-9 shrink-0 items-center justify-center rounded-xl text-white ${
              provider === 'spotify' ? 'bg-emerald-600' : 'bg-rose-600'
            }`}
          >
            <Music2 className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold leading-tight text-slate-900 dark:text-white">
              {PROVIDERS[provider]}
            </p>
            <p className="truncate text-[11px] font-medium text-slate-500 dark:text-slate-400">
              {connected
                ? session.trackName
                  ? `${session.trackName}${session.artistName ? ` · ${session.artistName}` : ''}`
                  : session.deviceName
                    ? `Ready on ${session.deviceName}`
                    : 'Connected · Press play'
                : 'Link once to play here'}
            </p>
          </div>
        </div>

        <div
          className="grid shrink-0 grid-cols-2 rounded-xl bg-slate-100 p-0.5 dark:bg-slate-800"
          role="group"
          aria-label="Music service"
        >
          {(['spotify', 'apple'] as const).map((p) => {
            const active = provider === p;
            return (
              <button
                key={p}
                type="button"
                aria-pressed={active}
                disabled={session.busy}
                onClick={() => selectProvider(p)}
                className={`relative min-h-[36px] rounded-[10px] px-2.5 text-xs font-bold transition-colors ${
                  active
                    ? 'text-slate-900 dark:text-white'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="music-provider-pill"
                    transition={D3_PANEL_TRANSITION}
                    className="absolute inset-0 rounded-[10px] bg-white shadow-xs dark:bg-slate-700"
                  />
                )}
                <span className="relative z-10 whitespace-nowrap">
                  {p === 'spotify' ? 'Spotify' : 'Apple'}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main floor control: Connect button OR direct playback controls */}
      {!connected ? (
        <motion.button
          type="button"
          whileTap={{ scale: 0.98 }}
          transition={D3_PRESS_TRANSITION}
          disabled={session.busy}
          data-testid={`connect-${provider}`}
          onClick={() => void connectMusic(provider)}
          className={`flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl px-4 text-sm font-bold text-white shadow-xs transition-colors disabled:opacity-60 ${
            provider === 'spotify'
              ? 'bg-emerald-600 hover:bg-emerald-500'
              : 'bg-rose-600 hover:bg-rose-500'
          }`}
        >
          {session.busy ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Connecting {PROVIDERS[provider]}…</span>
            </>
          ) : (
            <>
              <Link2 className="h-4 w-4" />
              <span>Connect {PROVIDERS[provider]}</span>
            </>
          )}
        </motion.button>
      ) : (
        <div className="space-y-2.5" role="group" aria-label={`${PROVIDERS[provider]} playback`}>
          <div className="flex items-center gap-2">
            <motion.button
              type="button"
              whileTap={{ scale: 0.94 }}
              transition={D3_PRESS_TRANSITION}
              aria-label="Previous track"
              disabled={session.busy}
              onClick={() => void transport(provider, 'previous', volume)}
              className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-800 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <SkipBack className="h-4 w-4" />
            </motion.button>

            <motion.button
              type="button"
              whileTap={{ scale: 0.97 }}
              transition={D3_PRESS_TRANSITION}
              aria-label={session.isPlaying ? 'Pause' : 'Play'}
              disabled={session.busy}
              onClick={() =>
                void transport(provider, session.isPlaying ? 'pause' : 'play', volume)
              }
              className={`flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl px-4 text-sm font-bold text-white shadow-xs disabled:opacity-50 ${
                provider === 'spotify'
                  ? 'bg-emerald-600 hover:bg-emerald-500'
                  : 'bg-rose-600 hover:bg-rose-500'
              }`}
            >
              {session.isPlaying ? (
                <>
                  <Pause className="h-4 w-4" />
                  <span>Pause</span>
                </>
              ) : (
                <>
                  <Play className="h-4 w-4" />
                  <span>Play</span>
                </>
              )}
            </motion.button>

            <motion.button
              type="button"
              whileTap={{ scale: 0.94 }}
              transition={D3_PRESS_TRANSITION}
              aria-label="Next track"
              disabled={session.busy}
              onClick={() => void transport(provider, 'next', volume)}
              className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-800 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <SkipForward className="h-4 w-4" />
            </motion.button>

            <motion.button
              type="button"
              whileTap={{ scale: 0.94 }}
              transition={D3_PRESS_TRANSITION}
              aria-label={`Disconnect ${PROVIDERS[provider]}`}
              title={`Disconnect ${PROVIDERS[provider]}`}
              disabled={session.busy}
              onClick={() => void disconnectMusic(provider)}
              className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 hover:border-rose-300 hover:text-rose-600 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400"
            >
              <Unlink className="h-4 w-4" />
            </motion.button>
          </div>

          <label className="flex items-center gap-2.5 rounded-xl bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-600 dark:bg-slate-800/70 dark:text-slate-300">
            <Volume2 className="h-4 w-4 shrink-0 text-slate-400" />
            <input
              aria-label="Volume"
              type="range"
              min="0"
              max="100"
              value={volume}
              onChange={(e) => updatePrefs({ volume: Number(e.target.value) })}
              onMouseUp={() => void transport(provider, 'volume', volume)}
              onTouchEnd={() => void transport(provider, 'volume', volume)}
              className="h-8 w-full min-w-0 accent-blue-600"
            />
            <span className="w-9 text-right font-mono-num tabular-nums">{volume}%</span>
          </label>
        </div>
      )}

      {/* Concise dismissible notice if connection needs attention */}
      {session.notice && (
        <div
          role="status"
          className="flex items-start justify-between gap-2 rounded-xl border border-blue-200 bg-blue-50/90 px-3 py-2 text-xs font-medium text-blue-900 dark:border-blue-800/60 dark:bg-blue-950/40 dark:text-blue-100"
        >
          <span className="leading-relaxed">{session.notice}</span>
          <button
            type="button"
            aria-label="Dismiss notice"
            onClick={clearMusicNotice}
            className="shrink-0 rounded-lg p-0.5 text-blue-700 hover:bg-blue-100 dark:text-blue-200 dark:hover:bg-blue-900/50"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </section>
  );
}
