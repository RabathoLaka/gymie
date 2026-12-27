export interface CuratedYouTubeVideo {
  id: string;
  youtubeId: string;
  title: string;
  channel: string;
  category: 'warm-up' | 'strength' | 'mobility' | 'recovery' | 'cardio';
  durationLabel: string;
  captionsAvailable: boolean;
  focusSummary: string;
  sourceNote: string;
}

export const CURATED_YOUTUBE_PLAYLISTS: CuratedYouTubeVideo[] = [
  {
    id: 'yt-warmup-full', youtubeId: 'R0mMyV5OtcM', title: 'Easy Warm Up Cardio Workout',
    channel: 'FitnessBlender', category: 'warm-up', durationLabel: 'Follow along',
    captionsAvailable: false, focusSummary: 'Move at an easy pace before the main session.',
    sourceNote: 'YouTube provides captions where available.',
  },
  {
    id: 'yt-strength-db', youtubeId: 'U0bhE67HuDY', title: '15 Minute Beginner Weight Training',
    channel: 'HASfit', category: 'strength', durationLabel: 'Follow along',
    captionsAvailable: false, focusSummary: 'Practise resistance exercises with manageable weights.',
    sourceNote: 'YouTube provides captions where available.',
  },
  {
    id: 'yt-strength-squat-hinge', youtubeId: 'gcNh17Ckjgg', title: 'How to Properly Squat for Growth',
    channel: 'Jeremy Ethier', category: 'strength', durationLabel: 'Follow along',
    captionsAvailable: false, focusSummary: 'Study the four steps before practising your squat.',
    sourceNote: 'YouTube provides captions where available.',
  },
  {
    id: 'yt-mobility-hips', youtubeId: 'jj2AAH6jbHk', title: '12 Minute Hip Mobility Routine',
    channel: 'Tom Merrick', category: 'mobility', durationLabel: 'Follow along',
    captionsAvailable: false, focusSummary: 'Follow the hip mobility sequence within a comfortable range.',
    sourceNote: 'YouTube provides captions where available.',
  },
  {
    id: 'yt-recovery-cooldown', youtubeId: 'y3rJ5AzoQzk', title: 'Cool Down Stretching Routine for Flexibility',
    channel: 'FitnessBlender', category: 'recovery', durationLabel: 'Follow along',
    captionsAvailable: false, focusSummary: 'Wind down with a guided stretch after training.',
    sourceNote: 'YouTube provides captions where available.',
  },
  {
    id: 'yt-cardio-lowimpact', youtubeId: 'bSZj19AUU5I', title: 'Low Impact Cardio Workout for Beginners',
    channel: 'FitnessBlender', category: 'cardio', durationLabel: 'Follow along',
    captionsAvailable: false, focusSummary: 'Try the lower impact options and pause as needed.',
    sourceNote: 'YouTube provides captions where available.',
  },
];

export function buildPrivacyEnhancedYouTubeEmbedUrl(
  youtubeId: string,
  enableCaptions = true,
): string {
  const safeId = youtubeId.replace(/[^a-zA-Z0-9_-]/g, '');
  const params = new URLSearchParams({
    rel: '0',
    modestbranding: '1',
    cc_load_policy: enableCaptions ? '1' : '0',
    hl: 'en-GB',
  });
  return `https://www.youtube-nocookie.com/embed/${safeId}?${params.toString()}`;
}
