import { accountStorage as localStorage } from './accountStorage';
export type GymieAccentId = 'royal' | 'ocean' | 'emerald' | 'indigo';
export type GymieTextScale = 100 | 115 | 130;
export type GymieLocale = 'en-GB' | 'en-US' | 'en-ZA';
export type GymieSpeechRate = 0.85 | 1.0 | 1.25;

export interface AppPreferences {
  accentId: GymieAccentId;
  highContrast: boolean;
  textScale: GymieTextScale;
  locale: GymieLocale;
  // Independent audio & cue controls (§09 & §25)
  workoutSoundsEnabled: boolean;
  restTimerChimeEnabled: boolean;
  hapticsEnabled: boolean;
  visualAlertFlashEnabled: boolean;
  spokenCuesEnabled: boolean;
  speechRate: GymieSpeechRate;
  closedCaptionsEnabled: boolean;
  // Notification & quiet hours (§10)
  notificationsEnabled: boolean;
  notifyWorkoutReminders: boolean;
  notifyGoalUpdates: boolean;
  notifyPartnerChallenges: boolean;
  reminderTime: string; // HH:MM
  reminderFrequency: 'daily' | 'training_days' | 'weekdays';
  quietHoursEnabled: boolean;
  quietHoursStart: string; // HH:MM
  quietHoursEnd: string; // HH:MM
  // Music connection preferences (§09)
  preferredMusicService: 'apple' | 'spotify';
  appleMusicConnected: boolean;
  spotifyConnected: boolean;
  musicVolume: number; // 0-100
}

export const DEFAULT_APP_PREFERENCES: AppPreferences = {
  accentId: 'royal',
  highContrast: false,
  textScale: 100,
  locale: 'en-GB',
  workoutSoundsEnabled: true,
  restTimerChimeEnabled: true,
  hapticsEnabled: true,
  visualAlertFlashEnabled: true,
  spokenCuesEnabled: false,
  speechRate: 1.0,
  closedCaptionsEnabled: true,
  notificationsEnabled: false,
  notifyWorkoutReminders: true,
  notifyGoalUpdates: true,
  notifyPartnerChallenges: true,
  reminderTime: '07:30',
  reminderFrequency: 'training_days',
  quietHoursEnabled: true,
  quietHoursStart: '22:00',
  quietHoursEnd: '06:30',
  preferredMusicService: 'spotify',
  appleMusicConnected: false,
  spotifyConnected: false,
  musicVolume: 75,
};

export const ACCENT_PALETTES: ReadonlyArray<{
  id: GymieAccentId;
  name: string;
  hex: string;
  deepHex: string;
  description: string;
}> = [
  {
    id: 'royal',
    name: 'Gymie Royal Blue',
    hex: '#2563EB',
    deepHex: '#1D4ED8',
    description: 'Signature crisp royal blue (WCAG AA compliant)',
  },
  {
    id: 'ocean',
    name: 'Deep Ocean',
    hex: '#0284C7',
    deepHex: '#0369A1',
    description: 'Calm sky-ocean blue for bright outdoor visibility',
  },
  {
    id: 'emerald',
    name: 'Trail Emerald',
    hex: '#059669',
    deepHex: '#047857',
    description: 'Grounded natural green for outdoor focus',
  },
  {
    id: 'indigo',
    name: 'Studio Indigo',
    hex: '#4F46E5',
    deepHex: '#4338CA',
    description: 'High-clarity studio indigo',
  },
];

export const LOCALE_OPTIONS: ReadonlyArray<{
  id: GymieLocale;
  label: string;
  unitLabel: string;
}> = [
  { id: 'en-GB', label: 'English (UK — Default)', unitLabel: 'Metric (kg, km, ml)' },
  { id: 'en-ZA', label: 'English (ZA)', unitLabel: 'Metric (kg, km, ml)' },
  { id: 'en-US', label: 'English (US)', unitLabel: 'Metric-first (kg, km)' },
];

// Externalised UI strings foundation for future translations (§26)
export const UI_STRINGS: Record<GymieLocale, Record<string, string>> = {
  'en-GB': {
    nav_home: 'Today',
    nav_train: 'Workouts',
    nav_fuel: 'Food',
    nav_trails: 'Routes',
    nav_progress: 'Reports',
    nav_account: 'Account',
    skip_to_main: 'Skip to main content',
    return_active_workout: 'Return to active workout',
    return_active_route: 'Return to live route',
    read_aloud: 'Read aloud',
    stop_reading: 'Stop',
  },
  'en-ZA': {
    nav_home: 'Today',
    nav_train: 'Workouts',
    nav_fuel: 'Food',
    nav_trails: 'Routes',
    nav_progress: 'Reports',
    nav_account: 'Account',
    skip_to_main: 'Skip to main content',
    return_active_workout: 'Return to active workout',
    return_active_route: 'Return to live route',
    read_aloud: 'Read aloud',
    stop_reading: 'Stop',
  },
  'en-US': {
    nav_home: 'Today',
    nav_train: 'Workouts',
    nav_fuel: 'Food',
    nav_trails: 'Routes',
    nav_progress: 'Reports',
    nav_account: 'Account',
    skip_to_main: 'Skip to main content',
    return_active_workout: 'Return to active workout',
    return_active_route: 'Return to live route',
    read_aloud: 'Read aloud',
    stop_reading: 'Stop',
  },
};

export function tString(locale: GymieLocale, key: string): string {
  return UI_STRINGS[locale]?.[key] ?? UI_STRINGS['en-GB'][key] ?? key;
}

export function formatLocaleNumber(value: number, locale: GymieLocale = 'en-GB', decimals = 0): string {
  if (!Number.isFinite(value)) return '-';
  return value.toLocaleString(locale, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function isWithinQuietHours(
  prefs: Pick<AppPreferences, 'quietHoursEnabled' | 'quietHoursStart' | 'quietHoursEnd'>,
  now: Date = new Date(),
): boolean {
  if (!prefs.quietHoursEnabled) return false;
  const parseMinutes = (hhmm: string): number => {
    const [h, m] = hhmm.split(':').map(Number);
    if (!Number.isFinite(h) || !Number.isFinite(m)) return 0;
    return h * 60 + m;
  };
  const currentMin = now.getHours() * 60 + now.getMinutes();
  const startMin = parseMinutes(prefs.quietHoursStart);
  const endMin = parseMinutes(prefs.quietHoursEnd);

  if (startMin <= endMin) {
    return currentMin >= startMin && currentMin < endMin;
  }
  // Overnight quiet hours (e.g. 22:00 -> 06:30)
  return currentMin >= startMin || currentMin < endMin;
}

export const APP_PREFS_STORAGE_KEY = 'gymie_app_preferences_v1';

export function loadAppPreferences(): AppPreferences {
  try {
    const raw = localStorage.getItem(APP_PREFS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_APP_PREFERENCES };
    const parsed = JSON.parse(raw) as Partial<AppPreferences>;
    return { ...DEFAULT_APP_PREFERENCES, ...parsed };
  } catch {
    return { ...DEFAULT_APP_PREFERENCES };
  }
}

export function saveAppPreferences(prefs: AppPreferences): void {
  try {
    localStorage.setItem(APP_PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Applies appearance, high-contrast, text-scaling, accent CSS tokens, and document language.
 */
export function applyAppPreferencesToDocument(prefs: AppPreferences): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.lang = prefs.locale;
  root.classList.toggle('high-contrast', Boolean(prefs.highContrast));
  root.style.fontSize = `${prefs.textScale}%`;

  const palette = ACCENT_PALETTES.find((p) => p.id === prefs.accentId) ?? ACCENT_PALETTES[0];
  root.style.setProperty('--gymie-accent', palette.hex);
  root.style.setProperty('--gymie-accent-deep', palette.deepHex);
}

/* ============================================================================
 * OPTIONAL TEXT-TO-SPEECH (READ-ALOUD) ENGINE (§21)
 * Never auto-plays or interrupts; user controls play, pause, stop, and speed.
 * ============================================================================ */

export function isSpeechSynthesisSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

export function speakTextAloud(
  text: string,
  options: { rate?: GymieSpeechRate; lang?: GymieLocale; onEnd?: () => void } = {},
): boolean {
  if (!isSpeechSynthesisSupported() || !text.trim()) return false;
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = options.rate ?? 1.0;
    utterance.lang = options.lang ?? 'en-GB';
    if (options.onEnd) {
      utterance.onend = options.onEnd;
      utterance.onerror = options.onEnd;
    }
    window.speechSynthesis.speak(utterance);
    return true;
  } catch {
    return false;
  }
}

export function pauseSpeechAloud(): void {
  if (isSpeechSynthesisSupported()) {
    window.speechSynthesis.pause();
  }
}

export function resumeSpeechAloud(): void {
  if (isSpeechSynthesisSupported()) {
    window.speechSynthesis.resume();
  }
}

export function stopSpeechAloud(): void {
  if (isSpeechSynthesisSupported()) {
    window.speechSynthesis.cancel();
  }
}
