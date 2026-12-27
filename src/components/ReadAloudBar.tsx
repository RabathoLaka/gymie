import React, { useEffect, useState } from 'react';
import { Pause, Play, Square, Volume2 } from 'lucide-react';
import {
  isSpeechSynthesisSupported,
  loadAppPreferences,
  pauseSpeechAloud,
  resumeSpeechAloud,
  speakTextAloud,
  stopSpeechAloud,
  type GymieLocale,
  type GymieSpeechRate,
} from '../utils/appPreferences';

interface ReadAloudBarProps {
  text: string;
  label?: string;
  defaultRate?: GymieSpeechRate;
  locale?: GymieLocale;
  compact?: boolean;
}

export const ReadAloudBar: React.FC<ReadAloudBarProps> = ({
  text,
  label = 'Read aloud',
  defaultRate = loadAppPreferences().speechRate,
  locale = loadAppPreferences().locale,
  compact = false,
}) => {
  const supported = isSpeechSynthesisSupported();
  const [state, setState] = useState<'idle' | 'speaking' | 'paused'>('idle');
  const [rate, setRate] = useState<GymieSpeechRate>(defaultRate);

  useEffect(() => {
    setRate(defaultRate);
  }, [defaultRate]);

  useEffect(() => {
    return () => {
      stopSpeechAloud();
    };
  }, []);

  if (!supported || !text.trim()) return null;

  const handlePlay = () => {
    if (state === 'paused') {
      resumeSpeechAloud();
      setState('speaking');
      return;
    }
    const ok = speakTextAloud(text, {
      rate,
      lang: locale,
      onEnd: () => setState('idle'),
    });
    if (ok) setState('speaking');
  };

  const handlePause = () => {
    pauseSpeechAloud();
    setState('paused');
  };

  const handleStop = () => {
    stopSpeechAloud();
    setState('idle');
  };

  return (
    <div
      className={`inline-flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-900 ${
        compact ? 'text-[11px]' : 'text-xs'
      }`}
      role="group"
      aria-label={`${label} audio controls`}
    >
      <Volume2 className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
      {state === 'speaking' ? (
        <button
          type="button"
          onClick={handlePause}
          aria-label="Pause reading aloud"
          className="inline-flex min-h-11 items-center gap-1 rounded-lg bg-blue-50 px-2 font-bold text-blue-700 hover:bg-blue-100 dark:bg-blue-950/60 dark:text-blue-300"
        >
          <Pause className="h-3 w-3" />
          <span>Pause</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={handlePlay}
          aria-label={state === 'paused' ? 'Resume reading aloud' : label}
          className="inline-flex min-h-11 items-center gap-1 rounded-lg bg-blue-600 px-2.5 font-bold text-white hover:bg-blue-700"
        >
          <Play className="h-3 w-3" />
          <span>{state === 'paused' ? 'Resume' : label}</span>
        </button>
      )}

      {state !== 'idle' && (
        <button
          type="button"
          onClick={handleStop}
          aria-label="Stop reading aloud"
          className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-slate-200 px-2 font-semibold text-slate-600 hover:text-rose-600 dark:border-slate-700 dark:text-slate-300"
        >
          <Square className="h-3 w-3" />
          <span>Stop</span>
        </button>
      )}

      {(
        <div className="flex items-center gap-1 border-l border-slate-200 pl-2 dark:border-slate-700">
          {([0.85, 1.0, 1.25] as const).map((speed) => (
            <button
              key={speed}
              type="button"
              onClick={() => {
                setRate(speed);
                if (state === 'speaking') {
                  speakTextAloud(text, { rate: speed, lang: locale, onEnd: () => setState('idle') });
                }
              }}
              aria-label={`Speech speed ${speed} times`}
              className={`min-h-11 rounded-md px-1.5 font-mono-num text-[11px] font-bold ${
                rate === speed
                  ? 'bg-slate-900 text-white dark:bg-blue-600'
                  : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              {speed}×
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
