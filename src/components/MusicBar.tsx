import React, { useState } from 'react';
import { ChevronDown, ChevronUp, ExternalLink, Music2, SkipForward } from 'lucide-react';
import { MUSIC_TRACKS } from '../data/gymieData';

export const MusicBar: React.FC = () => {
  const [trackIndex, setTrackIndex] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const [customUrl, setCustomUrl] = useState('');
  const [savedCustomUrl, setSavedCustomUrl] = useState<string | null>(null);
  const [urlError, setUrlError] = useState<string | null>(null);

  const track = MUSIC_TRACKS[trackIndex];

  const handleNext = () => {
    setTrackIndex((prev) => (prev + 1) % MUSIC_TRACKS.length);
  };

  const handleSaveCustom = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = customUrl.trim();
    if (!trimmed) return;
    if (trimmed.startsWith('https://')) {
      setSavedCustomUrl(trimmed);
      setCustomUrl('');
      setUrlError(null);
    } else {
      setUrlError('Enter a valid https:// Apple Music or Spotify playlist URL.');
    }
  };

  const activeLink = savedCustomUrl || track.playlistUrl;

  return (
    <section
      aria-label="Workout music launcher"
      className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#111827]"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 to-violet-700 text-white">
            <Music2 className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">{track.title}</p>
            <p className="truncate text-xs text-slate-500 dark:text-slate-400">
              {track.provider === 'apple' ? 'Apple Music' : 'Spotify'} · {track.artist} ·{' '}
              <span className="font-mono-num">{track.bpm} BPM</span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleNext}
            aria-label="Next training mix"
            className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <SkipForward className="h-4 w-4" />
          </button>
          <a
            href={activeLink}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Open ${track.title} in ${track.provider === 'apple' ? 'Apple Music' : 'Spotify'}`}
            className="flex h-11 items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 text-xs font-semibold text-white hover:bg-blue-700 whitespace-nowrap shrink-0"
          >
            <span>Open {track.provider === 'apple' ? 'Apple Music' : 'Spotify'}</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
          <button
            type="button"
            onClick={() => setExpanded((e) => !e)}
            aria-label={expanded ? 'Collapse playlist selector' : 'Expand playlist selector'}
            aria-expanded={expanded}
            className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            {expanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {expanded && (
        <div className="space-y-4 border-t border-slate-200 bg-slate-50 px-4 py-4 dark:border-slate-800 dark:bg-slate-900/60">
          <div className="flex flex-wrap items-center gap-2">
            {MUSIC_TRACKS.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTrackIndex(idx)}
                className={`min-h-[44px] rounded-xl px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  idx === trackIndex
                    ? 'bg-blue-600 text-white'
                    : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                }`}
              >
                {item.provider === 'apple' ? 'Apple Music' : 'Spotify'} · {item.title}
              </button>
            ))}
          </div>

          <form onSubmit={handleSaveCustom} className="flex flex-col gap-2 sm:flex-row">
            <label htmlFor="custom-playlist-url" className="sr-only">
              Link your Apple Music or Spotify playlist URL
            </label>
            <input
              id="custom-playlist-url"
              type="url"
              value={customUrl}
              onChange={(e) => setCustomUrl(e.target.value)}
              placeholder="Paste Apple Music or Spotify https:// playlist URL…"
              className="flex-1 min-h-[44px] rounded-xl border border-slate-200 bg-white px-3.5 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
            <button
              type="submit"
              className="min-h-[44px] rounded-xl bg-violet-700 px-4 text-xs font-semibold text-white hover:bg-violet-800 whitespace-nowrap shrink-0"
            >
              Link Playlist
            </button>
          </form>

          {urlError && (
            <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">
              {urlError}
            </p>
          )}

          {savedCustomUrl && (
            <p className="break-all text-xs text-blue-700 dark:text-blue-400">
              Custom playlist linked: <span className="underline">{savedCustomUrl}</span>
            </p>
          )}
        </div>
      )}
    </section>
  );
};
