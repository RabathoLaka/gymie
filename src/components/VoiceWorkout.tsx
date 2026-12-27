import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, Mic, MicOff, X } from 'lucide-react';
import { parseCommand, type TrainerCommand } from '../utils/trainer';
import { speakTextAloud, stopSpeechAloud, loadAppPreferences } from '../utils/appPreferences';
import { D3_PANEL_TRANSITION, D3_PRESS_TRANSITION } from '../utils/screenTransitions';

interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onerror: (e?: { error?: string }) => void;
  onend: () => void;
  onresult: (e: {
    resultIndex: number;
    results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal?: boolean }>;
  }) => void;
  start(): void;
  abort(): void;
}

interface Props {
  sessionKey: string;
  hasActiveWorkout?: boolean;
  run: (command: TrainerCommand) => string;
}

const ACTIVE_COMMANDS: Array<{ command: TrainerCommand; label: string }> = [
  { command: 'log set', label: 'Log set' },
  { command: 'pause workout', label: 'Pause' },
  { command: 'resume workout', label: 'Resume' },
  { command: 'finish workout', label: 'Finish' },
];

const IDLE_COMMANDS: Array<{ command: TrainerCommand; label: string }> = [
  { command: 'start workout', label: 'Start workout' },
];

export function VoiceWorkout({ sessionKey, hasActiveWorkout = true, run }: Props) {
  const quickCommands = hasActiveWorkout ? ACTIVE_COMMANDS : IDLE_COMMANDS;
  const [enabled, setEnabled] = useState(false);
  const [starting, setStarting] = useState(false);
  const [micReady, setMicReady] = useState<'unknown' | 'granted' | 'denied' | 'unsupported'>('unknown');
  const [heard, setHeard] = useState('');
  const [message, setMessage] = useState('');
  const [pending, setPending] = useState<TrainerCommand>();

  const current = useRef({ sessionKey, run });
  current.current = { sessionKey, run };
  const recognition = useRef<Recognition | null>(null);
  const confirmation = useRef<{ command: TrainerCommand; session: string; expires: number } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const messageTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  function clearPending() {
    confirmation.current = null;
    setPending(undefined);
    clearTimeout(timer.current);
  }

  function showStatus(text: string, autoClear = true) {
    clearTimeout(messageTimer.current);
    setMessage(text);
    if (autoClear && text) {
      messageTimer.current = setTimeout(() => setMessage(''), 4000);
    }
  }

  function say(text: string) {
    showStatus(text);
    speakTextAloud(text, { rate: loadAppPreferences().speechRate });
  }

  function stop() {
    clearPending();
    const rec = recognition.current;
    recognition.current = null;
    try {
      rec?.abort();
    } catch {
      // Ignore abort on already stopped recognition
    }
    setEnabled(false);
    setStarting(false);
    setHeard('');
    stopSpeechAloud();
  }

  // Check microphone permission state on mount so status is honest immediately
  useEffect(() => {
    const w = window as unknown as {
      SpeechRecognition?: new () => Recognition;
      webkitSpeechRecognition?: new () => Recognition;
    };
    if (!w.SpeechRecognition && !w.webkitSpeechRecognition) {
      setMicReady('unsupported');
      return;
    }
    if (navigator.permissions?.query) {
      navigator.permissions
        .query({ name: 'microphone' as PermissionName })
        .then((status) => {
          if (status.state === 'granted') setMicReady('granted');
          else if (status.state === 'denied') setMicReady('denied');
          status.onchange = () => {
            if (status.state === 'granted') setMicReady('granted');
            else if (status.state === 'denied') setMicReady('denied');
          };
        })
        .catch(() => {
          // Permissions API not supported for microphone in this browser
        });
    }
  }, []);

  useEffect(() => {
    const hide = () => {
      if (document.hidden) stop();
    };
    document.addEventListener('visibilitychange', hide);
    return () => {
      document.removeEventListener('visibilitychange', hide);
      clearTimeout(messageTimer.current);
      stop();
    };
  }, []);

  function handleCommand(c: TrainerCommand, directTap = false) {
    const pendingAction = confirmation.current;
    clearPending();
    if (c === 'cancel') return say('Cancelled.');
    if (c === 'confirm') {
      if (
        !pendingAction ||
        Date.now() > pendingAction.expires ||
        pendingAction.session !== current.current.sessionKey
      ) {
        return say('Please repeat your command.');
      }
      return say(current.current.run(pendingAction.command));
    }
    // Direct tap or pause/resume executes immediately without extra confirmation friction
    if (directTap || c === 'pause workout' || c === 'resume workout') {
      return say(current.current.run(c));
    }
    confirmation.current = {
      command: c,
      session: current.current.sessionKey,
      expires: Date.now() + 12_000,
    };
    setPending(c);
    timer.current = setTimeout(() => {
      clearPending();
      showStatus('Voice request timed out.');
    }, 12_000);
    say(`Say confirm to ${c}, or cancel.`);
  }

  async function start() {
    if (starting) return;
    const w = window as unknown as {
      SpeechRecognition?: new () => Recognition;
      webkitSpeechRecognition?: new () => Recognition;
    };
    const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Ctor) {
      setMicReady('unsupported');
      showStatus('Voice recognition is unavailable in this browser. Tap a quick command instead.');
      return;
    }

    setStarting(true);
    setMessage('');
    try {
      // Request microphone access explicitly so browser prompts & unlocks the mic cleanly
      if (navigator.mediaDevices?.getUserMedia) {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        stream.getTracks().forEach((track) => track.stop());
      }
      setMicReady('granted');

      const rec = new Ctor();
      recognition.current = rec;
      rec.lang = 'en-GB';
      rec.continuous = true;
      rec.interimResults = true;
      rec.onresult = (e) => {
        if (recognition.current !== rec) return;
        const result = e.results[e.resultIndex];
        const transcript = result?.[0]?.transcript?.trim() || '';
        if (!transcript) return;
        setHeard(transcript);
        if (result.isFinal !== false) {
          const parsed = parseCommand(transcript);
          if (parsed) {
            handleCommand(parsed, false);
          } else {
            showStatus(`Heard “${transcript}” — try Log set, Pause, Resume or Finish.`);
          }
        }
      };
      rec.onerror = (e) => {
        if (recognition.current !== rec) return;
        const code = e?.error;
        if (code === 'not-allowed' || code === 'service-not-allowed') {
          setMicReady('denied');
          stop();
          showStatus('Microphone blocked. Allow mic access in your browser bar and tap again.');
          return;
        }
        if (code === 'no-speech') return;
        stop();
        showStatus('Listening paused. Tap Mic to restart.');
      };
      rec.onend = () => {
        if (recognition.current !== rec) return;
        // Auto-restart while user intentionally keeps hands-free listening active
        try {
          rec.start();
        } catch {
          stop();
        }
      };
      rec.start();
      setEnabled(true);
      setStarting(false);
    } catch {
      setMicReady('denied');
      stop();
      showStatus('Allow microphone access in your browser to use hands-free voice.');
    }
  }

  return (
    <section
      aria-label="Hands-free voice controls"
      data-testid="voice-workout-bar"
      className="space-y-2.5 rounded-2xl border border-slate-200 bg-white p-3.5 text-slate-900 shadow-xs dark:border-slate-800 dark:bg-[#111827] dark:text-white"
    >
      <div className="flex items-center justify-between gap-2.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            className={`relative inline-flex size-9 shrink-0 items-center justify-center rounded-xl transition-colors ${
              enabled
                ? 'bg-rose-600 text-white'
                : 'bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400'
            }`}
          >
            {enabled && (
              <span className="absolute inset-0 animate-ping rounded-xl bg-rose-500/35" />
            )}
            {enabled ? <Mic className="relative h-4 w-4" /> : <Mic className="h-4 w-4" />}
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold leading-tight text-slate-900 dark:text-white">
              Hands-free voice
            </p>
            <p className="truncate text-[11px] font-medium text-slate-500 dark:text-slate-400">
              {enabled
                ? heard
                  ? `Listening · “${heard}”`
                  : 'Listening · Speak a command'
                : micReady === 'denied'
                  ? 'Mic blocked in browser settings'
                  : micReady === 'unsupported'
                    ? 'Tap any command below'
                    : 'Speak or tap a command'}
            </p>
          </div>
        </div>

        <motion.button
          type="button"
          whileTap={{ scale: 0.96 }}
          transition={D3_PRESS_TRANSITION}
          disabled={starting}
          data-testid="voice-mic-toggle"
          onClick={() => {
            if (enabled) stop();
            else void start();
          }}
          className={`inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 rounded-xl px-3.5 text-xs font-bold shadow-xs transition-colors disabled:opacity-60 ${
            enabled
              ? 'bg-rose-600 text-white hover:bg-rose-500'
              : 'bg-blue-600 text-white hover:bg-blue-500'
          }`}
        >
          {enabled ? (
            <>
              <MicOff className="h-3.5 w-3.5" />
              <span>Stop</span>
            </>
          ) : (
            <>
              <Mic className="h-3.5 w-3.5" />
              <span>{starting ? 'Starting…' : 'Start Mic'}</span>
            </>
          )}
        </motion.button>
      </div>

      {/* Always-visible floor command chips (speak OR tap directly) */}
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Voice commands">
        {quickCommands.map((item) => (
          <motion.button
            key={item.command}
            type="button"
            whileTap={{ scale: 0.96 }}
            transition={D3_PRESS_TRANSITION}
            onClick={() => handleCommand(item.command, true)}
            className="min-h-[36px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 hover:border-blue-300 hover:bg-blue-50/70 hover:text-blue-700 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:border-blue-500"
          >
            “{item.label}”
          </motion.button>
        ))}
      </div>

      {/* Inline confirmation bar for voice-triggered actions */}
      <AnimatePresence initial={false}>
        {pending && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={D3_PANEL_TRANSITION}
            className="flex items-center justify-between gap-2 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 dark:border-blue-800 dark:bg-blue-950/50"
          >
            <span className="text-xs font-semibold text-blue-900 dark:text-blue-100">
              Confirm “{pending}”?
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => handleCommand('confirm', true)}
                className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-emerald-600 px-3 text-xs font-bold text-white hover:bg-emerald-500"
              >
                <Check className="h-3.5 w-3.5" />
                <span>Confirm</span>
              </button>
              <button
                type="button"
                onClick={() => handleCommand('cancel', true)}
                className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-white px-2.5 text-xs font-semibold text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100 dark:bg-slate-800 dark:text-slate-200 dark:ring-slate-700"
              >
                <X className="h-3.5 w-3.5" />
                <span>Cancel</span>
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {message && (
        <p
          role="status"
          className="text-xs font-medium text-slate-600 dark:text-slate-300"
        >
          {message}
        </p>
      )}
    </section>
  );
}
