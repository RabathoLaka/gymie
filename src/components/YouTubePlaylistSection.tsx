import { loadAppPreferences } from '../utils/appPreferences';
import React, { useMemo, useState } from 'react';
import { Captions, Play, Youtube } from 'lucide-react';
import { BRAND_ASSETS } from '../data/gymieData';
import {
  buildPrivacyEnhancedYouTubeEmbedUrl,
  CURATED_YOUTUBE_PLAYLISTS,
  type CuratedYouTubeVideo,
} from '../data/youtubePlaylists';

interface YouTubePlaylistSectionProps {
  captionsDefaultOn?: boolean;
  defaultCategory?: 'all' | CuratedYouTubeVideo['category'];
  heading?: string;
}

const CATEGORY_TABS: Array<{ id: 'all' | CuratedYouTubeVideo['category']; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'nutrition', label: 'Food & Prep' },
  { id: 'warm-up', label: 'Warm-Up' },
  { id: 'strength', label: 'Strength' },
  { id: 'mobility', label: 'Mobility' },
  { id: 'recovery', label: 'Recovery' },
  { id: 'cardio', label: 'Cardio' },
];

function posterForCategory(cat: CuratedYouTubeVideo['category']): string {
  if (cat === 'nutrition') return BRAND_ASSETS.smoothiesKitchen;
  if (cat === 'cardio') return BRAND_ASSETS.jhbTrails;
  return BRAND_ASSETS.virtualStudio;
}

export const YouTubePlaylistSection: React.FC<YouTubePlaylistSectionProps> = ({
  captionsDefaultOn = loadAppPreferences().closedCaptionsEnabled,
  defaultCategory = 'all',
  heading = 'Guided Warm-Ups, Strength, Food & Recovery',
}) => {
  const [loaded, setLoaded] = useState(false);
  const [category, setCategory] = useState<'all' | CuratedYouTubeVideo['category']>(defaultCategory);
  const initialVideo = useMemo(
    () =>
      defaultCategory === 'all'
        ? CURATED_YOUTUBE_PLAYLISTS[0]
        : CURATED_YOUTUBE_PLAYLISTS.find((v) => v.category === defaultCategory) ?? CURATED_YOUTUBE_PLAYLISTS[0],
    [defaultCategory],
  );
  const [activeVideoId, setActiveVideoId] = useState<string>(initialVideo.id);
  const [captionsOn, setCaptionsOn] = useState(captionsDefaultOn);

  const filtered = useMemo(
    () =>
      category === 'all'
        ? CURATED_YOUTUBE_PLAYLISTS
        : CURATED_YOUTUBE_PLAYLISTS.filter((v) => v.category === category),
    [category],
  );

  const activeVideo =
    filtered.find((v) => v.id === activeVideoId) ?? filtered[0] ?? CURATED_YOUTUBE_PLAYLISTS[0];

  return (
    <section
      aria-label="Curated workout, food and recovery video playlists"
      className="space-y-4 rounded-3xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-[#111827]"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="flex items-center gap-1.5 text-xs font-bold text-blue-600 dark:text-blue-400">
            <Youtube className="h-4 w-4" />
            <span>Curated Video Guides</span>
          </p>
          <h2 className="mt-0.5 font-display text-lg font-extrabold text-slate-900 sm:text-xl dark:text-white">
            {heading}
          </h2>
        </div>

        <button
          type="button"
          aria-pressed={captionsOn}
          onClick={() => setCaptionsOn((v) => !v)}
          className={`inline-flex min-h-11 items-center gap-1.5 rounded-xl border px-3 text-xs font-bold ${
            captionsOn
              ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/50 dark:text-blue-300'
              : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
          }`}
        >
          <Captions className="h-4 w-4" />
          <span>Captions {captionsOn ? 'On' : 'Off'}</span>
        </button>
      </div>

      {/* Category Filter */}
      <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5" role="tablist" aria-label="Playlist categories">
        {CATEGORY_TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={category === t.id}
            onClick={() => {
              setCategory(t.id);
              const first =
                t.id === 'all'
                  ? CURATED_YOUTUBE_PLAYLISTS[0]
                  : CURATED_YOUTUBE_PLAYLISTS.find((v) => v.category === t.id);
              if (first) setActiveVideoId(first.id);
            }}
            className={`min-h-11 shrink-0 rounded-xl px-3.5 text-xs font-bold transition-colors ${
              category === t.id
                ? 'bg-blue-600 text-white'
                : 'border border-slate-200 bg-slate-50 text-slate-700 hover:border-blue-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Official Embedded Privacy-Enhanced YouTube Player with Photographic Poster Preview */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="space-y-2.5 lg:col-span-7">
          <div className="relative aspect-video w-full overflow-hidden rounded-2xl border border-slate-200 bg-slate-950 dark:border-slate-800">
            {!loaded ? (
              <button
                className="group relative flex h-full w-full items-center justify-center overflow-hidden p-4 text-left text-white"
                onClick={() => setLoaded(true)}
                type="button"
              >
                <img
                  src={posterForCategory(activeVideo.category)}
                  alt=""
                  className="absolute inset-0 h-full w-full object-cover opacity-75 transition-transform duration-500 group-hover:scale-105"
                />
                <span
                  aria-hidden="true"
                  className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/35 to-slate-950/25"
                />
                <span className="relative z-10 inline-flex items-center gap-2.5 rounded-full bg-blue-600/95 px-5 py-3 text-sm font-bold text-white shadow-lg ring-1 ring-white/25 transition-transform group-hover:scale-105">
                  <Play size={18} className="fill-current" />
                  <span>Play video guide</span>
                </span>
              </button>
            ) : (
              <iframe
                referrerPolicy="strict-origin-when-cross-origin"
                key={`${activeVideo.youtubeId}-${captionsOn ? 'cc1' : 'cc0'}`}
                src={buildPrivacyEnhancedYouTubeEmbedUrl(activeVideo.youtubeId, captionsOn)}
                title={activeVideo.title}
                allow="encrypted-media; picture-in-picture"
                allowFullScreen
                loading="lazy"
                className="h-full w-full"
              />
            )}
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              <span>{activeVideo.channel}</span>
              <span>·</span>
              <span>{activeVideo.durationLabel}</span>
              {activeVideo.captionsAvailable && (
                <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                  CC Available
                </span>
              )}
            </div>
            <h3 className="mt-1 font-display text-base font-extrabold text-slate-900 dark:text-white">
              {activeVideo.title}
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              {activeVideo.focusSummary}
            </p>
            <p className="mt-1 text-[11px] text-slate-400 dark:text-slate-500">{activeVideo.sourceNote}</p>
          </div>
        </div>

        {/* Playlist Selector List with Visual Thumbnails */}
        <div className="space-y-2 lg:col-span-5">
          {filtered.map((vid) => {
            const selected = vid.id === activeVideo.id;
            return (
              <button
                key={vid.id}
                type="button"
                onClick={() => {
                  setActiveVideoId(vid.id);
                  setLoaded(true);
                }}
                className={`flex w-full items-center gap-3 rounded-2xl border p-2.5 text-left transition-all ${
                  selected
                    ? 'border-blue-600 bg-blue-50/70 dark:border-blue-500 dark:bg-blue-950/40'
                    : 'border-slate-200 bg-slate-50/60 hover:border-blue-300 dark:border-slate-800 dark:bg-slate-900/50'
                }`}
              >
                <div className="relative h-12 w-16 shrink-0 overflow-hidden rounded-xl bg-slate-900">
                  <img
                    src={posterForCategory(vid.category)}
                    alt=""
                    className="h-full w-full object-cover opacity-80"
                  />
                  <span
                    className={`absolute inset-0 flex items-center justify-center ${
                      selected ? 'bg-blue-600/45 text-white' : 'bg-slate-950/35 text-white'
                    }`}
                  >
                    <Play className="h-4 w-4 fill-current" />
                  </span>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-extrabold text-slate-900 dark:text-white">{vid.title}</p>
                  <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    {vid.channel} · {vid.durationLabel} · {vid.category}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
};
