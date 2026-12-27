import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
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
import { D3_PRESS_TRANSITION } from '../utils/screenTransitions';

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
      className={`flex w-full items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white p-1.5 dark:border-slate-700 dark:bg-slate-900 ${
        compact ? 'text-[11px]' : 'text-xs'
      }`}
      role="group"
      aria-label={`${label} audio controls`}
    >
      <div className="flex min-w-0 flex-1 items-center gap-1.5">
        {state === 'speaking' ? (
          <motion.button
            type="button"
            whileTap={{ scale: 0.97 }}
            transition={D3_PRESS_TRANSITION}
            onClick={handlePause}
            aria-label="Pause reading aloud"
            className="flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-blue-50 px-3 font-bold text-blue-700 hover:bg-blue-100 dark:bg-blue-950/60 dark:text-blue-300"
          >
            <Pause className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">Pause</span>
          </motion.button>
        ) : (
          <motion.button
            type="button"
            whileTap={{ scale: 0.97 }}
            transition={D3_PRESS_TRANSITION}
            onClick={handlePlay}
            aria-label={state === 'paused' ? 'Resume reading aloud' : label}
            className="flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-3 font-bold text-white hover:bg-blue-700"
          >
            {state === 'paused' ? (
              <Play className="h-3.5 w-3.5 shrink-0" />
            ) : (
              <Volume2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            )}
            <span className="truncate">{state === 'paused' ? 'Resume' : label}</span>
          </motion.button>
        )}

        {state !== 'idle' && (
          <motion.button
            type="button"
            whileTap={{ scale: 0.94 }}
            transition={D3_PRESS_TRANSITION}
            onClick={handleStop}
            aria-label="Stop reading aloud"
            className="flex h-[40px] w-[40px] shrink-0 items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:text-rose-600 dark:border-slate-700 dark:text-slate-300"
          >
            <Square className="h-3.5 w-3.5" />
          </motion.button>
        )}
      </div>

      <div
        className="inline-flex shrink-0 items-center gap-0.5 rounded-xl bg-slate-100 p-0.5 dark:bg-slate-800"
        role="group"
        aria-label="Playback speed"
      >
        {([0.85, 1.0, 1.25] as const).map((speed) => (
          <motion.button
            key={speed}
            type="button"
            whileTap={{ scale: 0.94 }}
            transition={D3_PRESS_TRANSITION}
            onClick={() => {
              setRate(speed);
              if (state === 'speaking') {
                speakTextAloud(text, { rate: speed, lang: locale, onEnd: () => setState('idle') });
              }
            }}
            aria-pressed={rate === speed}
            aria-label={`Speech speed ${speed} times`}
            className={`min-h-[36px] rounded-lg px-2 font-mono-num text-[11px] font-bold transition-colors ${
              rate === speed
                ? 'bg-slate-900 text-white shadow-xs dark:bg-blue-600'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
            }`}
          >
            {speed}×
          </motion.button>
        ))}
      </div>
    </div>
  );
};
