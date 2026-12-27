import { ArrowLeft, ArrowRight, Eye, EyeOff, LockKeyhole, Mail, MailCheck, UserRound } from 'lucide-react';
import { BRAND_ASSETS } from '../data/gymieData';
import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  authFetch,
  connectHousehold,
  getActiveUser,
  logOut,
  observeUser,
  providerLogin,
  registerWithEmail,
  reloadCurrentUser,
  requestPasswordReset,
  resendVerificationEmail,
  signInWithEmail,
  type GymieUser,
} from '../lib/firebase';
import {
  accountStorage as store,
  bindAccount,
  privateBuild,
  readSnapshot,
  storagePrefix,
  storeSnapshot,
  type AccountSnapshot,
} from '../utils/accountStorage';
import { progressFor, usernamePattern, validGoal, type Group, type GroupGoal, type GroupRecords } from '../utils/accountCommunity';
import { getLocalIsoDate } from '../utils/workoutSession';

const primary = 'min-h-12 rounded-2xl bg-blue-700 px-4 py-3 font-bold text-white disabled:opacity-60';
const secondary = 'min-h-11 rounded-xl border border-slate-400 px-3 py-2 font-semibold text-slate-800 dark:text-white';
const authSecondary = 'min-h-11 rounded-xl border border-slate-300 bg-white px-3 py-2 font-semibold text-slate-900';
const field = 'block w-full min-w-0 min-h-12 rounded-xl border border-slate-400 bg-white px-3 py-2 text-base text-slate-950 dark:bg-slate-900 dark:text-white';
const panel = 'my-5 space-y-4 rounded-3xl border border-slate-300 bg-white p-5 text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white';
const notice = 'text-sm leading-6 text-slate-700 dark:text-slate-200';
type Copy = { pairOnSync?: boolean; revision: number; snapshot: AccountSnapshot | null; username?: string; profile?: string };
const offline = 'Unable to reach your account. Your local copy is safe.';

// Hold the original active session as well as the UID. Signing out and back
// into the same profile invalidates pending responses from the old session.
function isCurrent(owner: GymieUser | null): owner is GymieUser {
  const active = getActiveUser();
  return !!owner && owner.emailVerified && active === owner && active.uid === owner.uid;
}
function requireCurrent(owner: GymieUser | null): asserts owner is GymieUser {
  if (!isCurrent(owner)) throw new Error('Account changed. Try again.');
}
async function api(owner: GymieUser | null, path: string, method = 'GET', data?: unknown) {
  requireCurrent(owner);
  const response = await authFetch('/api/account' + path, {
    method,
    body: data === undefined ? undefined : JSON.stringify(data),
  });
  requireCurrent(owner);
  const result = await response.json().catch(() => null);
  requireCurrent(owner);
  if (!response.ok) {
    const err = new Error(result?.error || offline) as Error & { status?: number };
    err.status = response.status;
    throw err;
  }
  return result;
}
function saveJson(data: unknown, filename: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }));
  a.download = filename + '.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
function formatAuthError(error: any, providerLabel?: string): string {
  switch (error?.code) {
    case 'auth/popup-blocked':
      return 'Allow the sign-in window or open Gymie in Safari.';
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'Sign-in was cancelled before finishing. Try again when ready.';
    case 'auth/operation-not-allowed':
      return providerLabel
        ? `${providerLabel} sign-in is not enabled on this host. Use email and password or Google instead.`
        : 'This sign-in provider is not enabled on this host. Use email and password or Google instead.';
    case 'auth/unauthorized-domain':
      return 'This preview domain is not authorised for pop-up sign-in yet. Sign in with email and password instead.';
    case 'auth/account-exists-with-different-credential':
      return 'An account with this email already exists using a different sign-in method.';
    case 'auth/too-many-requests':
      return 'Too many sign-in attempts. Wait a moment and try again.';
    case 'auth/network-request-failed':
      return 'Unable to reach the sign-in service. Check your connection and try again.';
    default:
      if (error instanceof Error && error.message && !error.message.startsWith('Firebase:')) {
        return error.message;
      }
      return 'Check your details or try another sign-in option.';
  }
}

function Login({ user, check, error }: { user: GymieUser | null; check: (user: GymieUser) => Promise<void>; error: string }) {
  const [mode, change] = useState<'register' | 'login' | 'recover'>('login');
  const [message, say] = useState('');
  const [busy, setBusy] = useState(false);
  const [reveal, setReveal] = useState(false);
  const [resetSent, setResetSent] = useState(false);

  const go = (page: typeof mode) => {
    say('');
    setResetSent(false);
    setReveal(false);
    change(page);
  };

  const submit = async (run: () => Promise<unknown>, providerLabel?: string) => {
    setBusy(true);
    say('');
    try {
      await run();
    } catch (e: any) {
      say(formatAuthError(e, providerLabel));
    } finally {
      setBusy(false);
    }
  };

  const recovery = mode === 'recover';
  const registering = mode === 'register';
  const title = user
    ? (user.emailVerified ? 'Account access' : 'Check your inbox')
    : registering
      ? 'Create your account'
      : recovery
        ? (resetSent ? 'Check your inbox' : 'Reset your password')
        : 'Welcome back';

  return (
    <main className="gy-auth">
      <div className="gy-auth-frame">
        <div className="gy-auth-picture" aria-hidden="true">
          <img src={BRAND_ASSETS.virtualStudio} alt="" fetchPriority="high" />
        </div>
        <section className="gy-auth-sheet" aria-labelledby="auth-heading">
          <div className="gy-auth-brand">
            {recovery || (user && !user.emailVerified) ? (
              <span>{resetSent || user ? <MailCheck size={38} /> : <LockKeyhole size={36} />}</span>
            ) : (
              <img src={BRAND_ASSETS.logo} width="48" height="48" alt="" />
            )}
            <span className="font-display">Gymie<span className="text-gymie-accent">.</span></span>
          </div>
          <h1 id="auth-heading">{title}</h1>
          {user ? (
            <>
              <p>
                {user.emailVerified
                  ? 'Could not finish opening your account. Retry below or sign in with another account.'
                  : 'Open the verification link we sent to ' + (user.email || 'your email address') + ', then return here.'}
              </p>
              <div className="flex flex-wrap justify-center gap-2">
                <button
                  type="button"
                  className={primary}
                  disabled={busy}
                  onClick={() =>
                    submit(async () => {
                      if ((await reloadCurrentUser()) && isCurrent(user)) await check(user);
                      else say('Your email has not been verified yet.');
                    })
                  }
                >
                  {user.emailVerified ? 'Try again' : 'I verified my email'}
                </button>
                {!user.emailVerified && (
                  <button
                    type="button"
                    className={authSecondary}
                    disabled={busy}
                    onClick={() =>
                      submit(async () => {
                        await resendVerificationEmail();
                        say('Verification link sent.');
                      })
                    }
                  >
                    Resend link
                  </button>
                )}
                <button type="button" className={authSecondary} onClick={() => void logOut()}>
                  Use another account
                </button>
              </div>
            </>
          ) : (
            <>
              {resetSent ? (
                <div className="gy-auth-reset" role="status">
                  <p>If this address is registered, use the reset link in your email.</p>
                  <button type="button" className="gy-auth-submit" onClick={() => go('login')}>
                    Back to sign in <ArrowRight size={18} />
                  </button>
                  <button type="button" onClick={() => go('recover')}>
                    Use another email
                  </button>
                </div>
              ) : (
                <>
                  <p className="gy-auth-intro">
                    {recovery
                      ? 'Enter your email to receive a password reset link.'
                      : 'Your records sync automatically. Your partner can see activity summaries and community photos in Reports.'}
                  </p>
                  <form
                    key={mode}
                    onSubmit={(e) => {
                      e.preventDefault();
                      const form = new FormData(e.currentTarget);
                      const email = String(form.get('email') || '').trim();
                      const password = String(form.get('password') || '');
                      void submit(async () => {
                        if (mode === 'recover') {
                          await requestPasswordReset(email);
                          setResetSent(true);
                        } else if (mode === 'login') {
                          await signInWithEmail(email, password);
                        } else {
                          const username = String(form.get('username') || '').trim().toLowerCase();
                          if (!usernamePattern.test(username)) {
                            return say('Use 3 to 24 letters, digits or underscores. Start with a letter or digit.');
                          }
                          if (password !== String(form.get('confirm') || '')) {
                            return say('The passwords must match.');
                          }
                          await registerWithEmail(email, password, username);
                        }
                      }, 'Email and password');
                    }}
                  >
                    {registering && (
                      <label>
                        Username
                        <span>
                          <UserRound size={17} aria-hidden />
                          <input
                            name="username"
                            autoComplete="username"
                            required
                            maxLength={24}
                            autoCapitalize="none"
                            spellCheck={false}
                            placeholder="Choose a username"
                          />
                        </span>
                      </label>
                    )}
                    <label>
                      {mode === 'login' ? 'Email or username' : 'Email address'}
                      <span>
                        <Mail size={17} aria-hidden />
                        <input
                          name="email"
                          type={mode === 'login' ? 'text' : 'email'}
                          autoComplete={mode === 'login' ? 'username' : 'email'}
                          autoCapitalize="none"
                          spellCheck={false}
                          required
                        />
                      </span>
                    </label>
                    {!recovery&&<>
                    <label>
                      Password
                      <span>
                        <LockKeyhole size={17} aria-hidden />
                        <input
                          name="password"
                          type={reveal ? 'text' : 'password'}
                          minLength={registering ? 8 : 1}
                          autoComplete={registering ? 'new-password' : 'current-password'}
                          placeholder={registering ? 'At least 8 characters' : undefined}
                          required
                        />
                      </span>
                    </label>
                    {(registering) && (
                      <label>
                        Confirm password
                        <span>
                          <LockKeyhole size={17} aria-hidden />
                          <input
                            name="confirm"
                            type={reveal ? 'text' : 'password'}
                            autoComplete="new-password"
                            required
                          />
                        </span>
                      </label>
                    )}
                    <div className="gy-auth-options">
                      <button type="button" aria-pressed={reveal} onClick={() => setReveal((v) => !v)}>
                        {reveal ? <EyeOff size={16} aria-hidden /> : <Eye size={16} aria-hidden />}
                        {reveal ? 'Hide' : 'Show'} password
                      </button>
                      {mode === 'login' && (
                        <button type="button" disabled={busy} onClick={() => go('recover')}>
                          Forgot password?
                        </button>
                      )}
                    </div>
                    </>}
                    <button type="submit" className="gy-auth-submit" disabled={busy}>
                      {recovery ? 'Send reset link' : registering ? 'Create account & sync' : 'Sign in'}{' '}
                      <ArrowRight size={18} aria-hidden />
                    </button>
                  </form>
                  {!recovery && (
                    <>
                      <p className="gy-auth-divider">Or continue with</p>
                      <div className="gy-providers">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => submit(() => providerLogin('Google'), 'Google')}
                        >
                          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                            <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.45a5.52 5.52 0 0 1-2.39 3.62v3h3.87c2.26-2.08 3.56-5.15 3.56-8.65z" />
                            <path fill="#34A853" d="M12 24c3.24 0 5.95-1.07 7.93-2.9l-3.87-3c-1.07.72-2.44 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.96H1.28v3.1A12 12 0 0 0 12 24z" />
                            <path fill="#FBBC05" d="M5.28 14.29A7.2 7.2 0 0 1 4.9 12c0-.8.14-1.57.38-2.29V6.61H1.28A12 12 0 0 0 0 12c0 1.94.46 3.77 1.28 5.39l4-3.1z" />
                            <path fill="#EA4335" d="M12 4.75c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.61l4 3.1C6.23 6.86 8.88 4.75 12 4.75z" />
                          </svg>
                          Continue with Google
                        </button>
                      </div>
                    </>
                  )}
                  <button
                    type="button"
                    className="gy-switch"
                    disabled={busy}
                    onClick={() => go(mode === 'login' ? 'register' : 'login')}
                  >
                    {mode === 'login' ? (
                      <>
                        New to Gymie? <strong>Create account</strong>
                      </>
                    ) : (
                      <>
                        <ArrowLeft size={16} aria-hidden />
                        Back to sign in
                      </>
                    )}
                  </button>
                </>
              )}
            </>
          )}
          <p className="gy-auth-status" role="status">
            {busy ? 'Please wait…' : message || error}
          </p>
        </section>
      </div>
    </main>
  );
}

function mergeAccountCopies(remote:AccountSnapshot|null, device:AccountSnapshot):AccountSnapshot {
  const merged={...remote,...device};
  if(!remote)return merged;
  const join=(cloud:any,local:any)=>{
    if(!Array.isArray(cloud)||!Array.isArray(local))return local;
    const ids=new Set(local.map(v=>v?.id).filter(Boolean));
    return [...local,...cloud.filter(v=>v?.id&&!ids.has(v.id))];
  };
  for(const key of Object.keys(device)){
    if(!remote[key]||remote[key]===device[key])continue;
    if(key==='gymie_v14_state'){
      const cloud=JSON.parse(remote[key]), local=JSON.parse(device[key]);
      for(const field of ['workouts','meals','trailSessions','bodyMetrics','bookings','communityPhotos','customExercises']){
        local[field]=join(cloud[field],local[field]??[]);
      }
      local.profiles={...cloud.profiles,...local.profiles};
      merged[key]=JSON.stringify(local);
    }else if(/^gymie_(recovery_logs|hydration_logs|daily_steps|scheduled_sessions|challenges|personal_goals)_/.test(key)){
      merged[key]=JSON.stringify(join(JSON.parse(remote[key]),JSON.parse(device[key])));
    }
  }
  return merged;
}

const SyncContext = createContext({
  owner: null as GymieUser | null,
  message: '',
  sync: async () => {},
  allow: (_enabled: boolean) => {},
  enabled: true,
});

function Workspace({ children, user }: { children: React.ReactNode; user: GymieUser }) {
  // Cloud sync is ON by default unless the user explicitly pauses it.
  const [enabled, setEnabled] = useState(() => {
    const saved = store.getItem('sync');
    if (saved === null) {
      store.setItem('sync', 'yes');
      return true;
    }
    return saved !== 'no';
  });
  const [message, say] = useState('');
  const working = React.useRef(false);

  const sync = React.useCallback(async () => {
    if (working.current || !isCurrent(user) || store.getItem('sync') === 'no') return;
    working.current = true;
    try {
      const marker = store.getItem('dirty');
      let revision = Number(store.getItem('revision') || 0);
      const localSnapshot = readSnapshot();
      const hasLocalData = Object.keys(localSnapshot).length > 0;

      if (!marker) {
        const remote: Copy = await api(user, '/snapshot');
        if (!isCurrent(user) || store.getItem('sync') === 'no') return;
        if (store.getItem('dirty')!==marker || Number(store.getItem('revision')||0)!==revision) return;
        if (remote.snapshot && remote.revision > revision) {
          storeSnapshot(remote.snapshot, remote.revision);
          say(`Synced from cloud (revision ${remote.revision}).`);
        } else if (remote.pairOnSync && remote.snapshot && remote.revision===revision) {
          await api(user, '/partner-sharing', 'PUT', {enabled:true,initial:true});
          if (isCurrent(user)) {
            window.dispatchEvent(new Event('gymie-cloud-saved'));
            say('Synced to your household.');
          }
        } else if (!remote.snapshot && hasLocalData) {
          const pushed = await api(user, '/snapshot', 'PUT', { revision: remote.revision, snapshot: localSnapshot });
          if (!isCurrent(user)) return;
          store.setItem('revision', String(pushed.revision));
          if (store.getItem('dirty')===marker) store.removeItem('dirty');
          say('Synced to your account.');
        } else {
          if (remote.revision > revision) {
            store.setItem('revision', String(remote.revision));
          }
          say('Synced · Up to date.');
        }
      } else {
        try {
          const result = await api(user, '/snapshot', 'PUT', { revision, snapshot: localSnapshot });
          if (!isCurrent(user)) return;
          if (Number(store.getItem('revision') || 0) !== revision) return;
          store.setItem('revision', String(result.revision));
          window.dispatchEvent(new Event('gymie-cloud-saved'));
          const unchanged = store.getItem('dirty') === marker;
          if (unchanged) store.removeItem('dirty');
          if (store.getItem('sync') !== 'no') {
            say(unchanged ? `Synced to cloud (revision ${result.revision}).` : 'Syncing latest changes…');
          }
        } catch (err: any) {
          if (err?.status === 409 && isCurrent(user)) {
            const latest: Copy = await api(user, '/snapshot');
            if (!isCurrent(user) || store.getItem('sync')==='no' || store.getItem('dirty')!==marker) return;
            // Preserve records from the other device during concurrent changes.
            const merged = mergeAccountCopies(latest.snapshot, readSnapshot());
            revision = latest.revision;
            const retryResult = await api(user, '/snapshot', 'PUT', { revision, snapshot: merged });
            if (!isCurrent(user)) return;
            store.setItem('revision', String(retryResult.revision));
            if (store.getItem('dirty') === marker) storeSnapshot(merged,retryResult.revision);
            say(`Synced to cloud (revision ${retryResult.revision}).`);
          } else {
            throw err;
          }
        }
      }
    } catch (e) {
      if (isCurrent(user) && store.getItem('sync') !== 'no') {
        say(e instanceof Error ? e.message : offline);
      }
    } finally {
      working.current = false;
    }
  }, [user]);

  useEffect(() => {
    if (!enabled) return;
    let timer: number;
    function schedule(delay = 1500) {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => void sync(), delay);
    }
    schedule(400);
    const onUpdate = () => schedule(1500);
    window.addEventListener('gymie-private-update', onUpdate);
    window.addEventListener('online', onUpdate);
    window.addEventListener('pageshow', onUpdate);
    const id = window.setInterval(() => {
      if (!document.hidden && navigator.onLine) void sync();
    }, 30000);
    return () => {
      window.clearTimeout(timer);
      window.clearInterval(id);
      window.removeEventListener('gymie-private-update', onUpdate);
      window.removeEventListener('online', onUpdate);
      window.removeEventListener('pageshow', onUpdate);
    };
  }, [enabled, sync]);

  const allow = (on: boolean) => {
    if (!isCurrent(user)) return;
    store.setItem('sync', on ? 'yes' : 'no');
    setEnabled(on);
    say(on ? 'Automatic cloud sync enabled.' : 'Cloud sync paused. Existing cloud copies remain saved.');
  };

  return <SyncContext.Provider value={{ owner: user, message, sync, enabled, allow }}>{children}</SyncContext.Provider>;
}

function PrivateGate({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<GymieUser | null>(null);
  const [phase, setPhase] = useState<'loading' | 'login' | 'ready' | 'unavailable'>('loading');
  const [error, say] = useState('');
  const [attempt, retry] = useState(0);
  const generation = React.useRef(0);

  const pendingNotice = React.useRef('');

  const check = React.useCallback(async (person: GymieUser | null) => {
    if (getActiveUser() !== person) return;
    generation.current++;
    setPhase('loading');
    setUser(person);
    if (!person && pendingNotice.current) {
      say(pendingNotice.current);
      pendingNotice.current = '';
    } else {
      say('');
    }
    retry((n) => n + 1);
  }, []);

  useEffect(() => {
    if (!attempt) return;
    const request = generation.current;
    let live = true;
    const current = () => live && request === generation.current && isCurrent(user);
    bindAccount('');
    if (!user?.emailVerified) {
      setPhase('login');
      return;
    }
    const verify = async (person: GymieUser) => {
      try {
        if (!current()) return;
        if (!navigator.onLine) {
          bindAccount(person.uid);
          if (Number(store.getItem('approvedUntil') || 0) <= Date.now()) {
            throw new Error('Go online to verify this device.');
          }
        } else {
          const copy: Copy = await api(person, '/snapshot');
          if (!current()) return;
          bindAccount(person.uid);
          if (store.getItem('sync') === null) {
            store.setItem('sync', 'yes');
          }
          const localRevision = Number(store.getItem('revision') || 0);
          const hasDirty = Boolean(store.getItem('dirty'));
          if (store.getItem('sync') !== 'no' && copy.snapshot && (!Object.keys(readSnapshot()).length || (copy.revision > localRevision && !hasDirty))) {
            storeSnapshot(copy.snapshot, copy.revision);
          } else if (!hasDirty && !copy.snapshot && copy.revision > localRevision) {
            store.setItem('revision', String(copy.revision));
          }
          if (!store.getItem('gymie_device_prefs_v1') && copy.profile) {
            store.setItem('gymie_device_prefs_v1', JSON.stringify({ setupDone: false, defaultProfileKey: copy.profile }));
          }
          if (
            !copy.username &&
            person.providerData.some((p) => p.providerId === 'password') &&
            person.displayName &&
            usernamePattern.test(person.displayName)
          ) {
            await api(person, '/username', 'PUT', { username: person.displayName }).catch(() => {});
          }
          if (!current()) return;
          store.setItem('approvedUntil', String(Date.now() + 86400000));
        }
        setPhase('ready');
      } catch (e: any) {
        if (!current()) return;
        bindAccount('');
        if (e?.status === 401) {
          pendingNotice.current = 'Your previous session expired. Sign in again to continue.';
          await logOut();
          return;
        }
        setPhase('login');
        say(e instanceof Error ? e.message : offline);
      }
    };
    void verify(user);
    return () => {
      live = false;
    };
  }, [attempt, user]);

  useEffect(() => {
    let stop: (() => void) | undefined;
    let live = true;
    void connectHousehold()
      .then((ok) => {
        if (!live) return;
        if (!ok) {
          setPhase('unavailable');
          return;
        }
        stop = observeUser((person) => {
          if (live) void check(person);
        });
      })
      .catch(() => {
        if (live) setPhase('unavailable');
      });
    return () => {
      live = false;
      stop?.();
    };
  }, [check]);

  if (phase === 'loading') {
    return (
      <main className="gy-auth flex items-center justify-center px-5">
        <p className="rounded-3xl border border-slate-200 bg-white px-6 py-5 text-slate-900 shadow-sm" role="status">
          Opening your account…
        </p>
      </main>
    );
  }
  if (phase === 'unavailable') {
    return (
      <main className="gy-auth flex items-center justify-center px-5">
        <section className="max-w-md space-y-4 rounded-3xl border border-slate-200 bg-white p-6 text-slate-900 shadow-sm">
          <div className="gy-auth-brand">
            <img src={BRAND_ASSETS.logo} width="44" height="44" alt="" />
            <span className="font-display">Gymie<span className="text-gymie-accent">.</span></span>
          </div>
          <h1 className="text-xl font-bold text-center">Account service is unavailable</h1>
          <p className="text-sm text-slate-600 text-center">
            Check the network connection and try again. Your local records are safe.
          </p>
          <button type="button" className={primary + ' w-full'} onClick={() => location.reload()}>
            Retry
          </button>
        </section>
      </main>
    );
  }
  if (phase === 'ready' && user) return <Workspace key={user.uid} user={user}>{children}</Workspace>;
  return <Login user={user} check={check} error={error} />;
}

export function AccountGate({ children }: { children: React.ReactNode }) {
  return privateBuild ? <PrivateGate>{children}</PrivateGate> : <>{children}</>;
}

function GroupControls({ records }: { records: GroupRecords }) {
  const { owner } = useContext(SyncContext);
  const [groups, setGroups] = useState<Group[]>([]);
  const [alias, setAlias] = useState(() => owner?.displayName || owner?.email?.split('@')[0] || 'Member');
  const [msg, say] = useState('');
  const [busy, wait] = useState(false);
  const today = getLocalIsoDate();

  useEffect(() => {
    if (!alias.trim() && owner) {
      setAlias(owner.displayName || owner.email?.split('@')[0] || 'Member');
    }
  }, [owner, alias]);

  async function refresh(body?: Record<string, unknown>) {
    wait(true);
    say('');
    try {
      if (body) await api(owner, '/groups', 'POST', body);
      const next = await api(owner, '/groups');
      if (!isCurrent(owner)) return;
      setGroups(next);
      if (body) say('Challenge updated.');
    } catch (e) {
      say(e instanceof Error ? e.message : offline);
    } finally {
      wait(false);
    }
  }

  useEffect(() => {
    void refresh();
  }, []);

  return (
    <details className={panel} open>
      <summary className="cursor-pointer py-3 text-lg font-bold">Shared challenges</summary>
      <p className={notice}>
        Create a challenge or join with an invitation code to share your workout, route, or recovery progress with your group.
      </p>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          const goal: GroupGoal = {
            title: String(data.get('title')),
            starts: String(data.get('starts')),
            ends: String(data.get('ends')),
            target: Number(data.get('target')),
            metric: data.get('metric') as GroupGoal['metric'],
          };
          if (!validGoal(goal)) return say('Check your challenge dates, name and target.');
          void refresh({ ...goal, action: 'create' });
        }}
      >
        <label className="block">
          Challenge name
          <input className={field} name="title" required minLength={2} maxLength={70} />
        </label>
        <label className="block">
          Measure
          <select className={field} name="metric">
            <option value="sessions">Saved sessions</option>
            <option value="distance">Route kilometres</option>
            <option value="recovery">Recovery days</option>
          </select>
        </label>
        <label className="block">
          Target
          <input className={field} type="number" name="target" min={1} max={9999} required />
        </label>
        <label className="block">
          Starts
          <input className={field} type="date" name="starts" defaultValue={today} required />
        </label>
        <label className="block">
          Ends
          <input
            className={field}
            type="date"
            name="ends"
            defaultValue={getLocalIsoDate(new Date(Date.now() + 6 * 86400000))}
            required
          />
        </label>
        <button className={primary} disabled={busy}>
          Create challenge
        </button>
      </form>
      <form
        className="space-y-2"
        onSubmit={(e) => {
          e.preventDefault();
          void refresh({ action: 'join', invitation: String(new FormData(e.currentTarget).get('code')).trim() });
        }}
      >
        <label className="block">
          Invitation code
          <input className={field} name="code" required autoCapitalize="none" />
        </label>
        <button className={secondary} disabled={busy}>
          Join challenge
        </button>
      </form>
      <label className="block">
        Board nickname
        <input className={field} value={alias} maxLength={24} onChange={(e) => setAlias(e.target.value)} />
      </label>
      <button type="button" className={secondary} disabled={busy} onClick={() => void refresh()}>
        Refresh comparisons
      </button>
      <p role="status">{msg}</p>
      {groups.map((g) => {
        const value = progressFor(g, records, today);
        const action = (name: string, payload: Record<string, unknown> = {}) =>
          void refresh({ id: g.id, action: name, ...payload });
        return (
          <article key={g.id} className="space-y-3 border-t border-slate-300 pt-4">
            <h3 className="break-words text-lg font-bold">{g.title}</h3>
            <p>
              {g.starts} to {g.ends}
            </p>
            <p>
              {value} / {g.target} {g.metric === 'distance' ? 'km' : g.metric === 'recovery' ? 'recovery days' : 'sessions'}
              {value >= g.target ? ' · Goal badge earned' : ''}
            </p>
            <progress className="w-full" aria-label={g.title} value={Math.min(g.target, value)} max={g.target} />
            {g.invitation && (
              <label className="block">
                Share this invite code with members
                <input readOnly className={field} onFocus={(e) => e.target.select()} value={g.invitation} />
              </label>
            )}
            <div className="flex flex-wrap gap-2">
              {g.host && (
                <button
                  type="button"
                  disabled={busy}
                  className={secondary}
                  onClick={() => action(g.invitation ? 'revoke' : 'invite')}
                >
                  {g.invitation ? 'Revoke invite' : 'Create invite code'}
                </button>
              )}
              <button
                type="button"
                className={secondary}
                disabled={busy || !alias.trim()}
                onClick={() => action('share', { alias, progress: value, milestone: value >= g.target })}
              >
                Share {value} with group
              </button>
              {g.progress != null && (
                <button type="button" className={secondary} disabled={busy} onClick={() => action('hide')}>
                  Withdraw my total
                </button>
              )}
              <button
                type="button"
                className={secondary}
                disabled={busy}
                onClick={() => {
                  if (
                    confirm(
                      g.host
                        ? 'Close the challenge and remove its shared totals for everyone?'
                        : 'Leave and withdraw your total?',
                    )
                  ) {
                    action(g.host ? 'close' : 'leave');
                  }
                }}
              >
                {g.host ? 'Close challenge' : 'Leave'}
              </button>
            </div>
            {g.progress != null ? (
              <ol>
                {g.board.map((person, i) => (
                  <li className="break-words" key={i}>
                    {person.alias} · {person.progress} {person.milestone}
                  </li>
                ))}
              </ol>
            ) : (
              <p className={notice}>Tap Share to post your total and view group comparisons.</p>
            )}
          </article>
        );
      })}
    </details>
  );
}

export function AccountAccess(records: GroupRecords) {
  const { owner, sync, enabled, allow, message } = useContext(SyncContext);
  const [noticeText, say] = useState('');
  const [username, setUsername] = useState('');
  const [busy, setBusy] = useState(false);
  const [phrase, setPhrase] = useState('');

  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    say('');
    try {
      requireCurrent(owner);
      await fn();
    } catch (e) {
      say(e instanceof Error ? e.message : offline);
    } finally {
      setBusy(false);
    }
  }

  async function forgetDevice() {
    requireCurrent(owner);
    const prefix = storagePrefix(owner.uid);
    await logOut();
    if (getActiveUser()) return;
    for (const key of Object.keys(window.localStorage)) {
      if (key.startsWith(prefix)) window.localStorage.removeItem(key);
    }
    location.reload();
  }

  if (!privateBuild) {
    return (
      <section className={panel}>
        <h2 className="text-lg font-bold">On this device</h2>
        <p className={notice}>
          This installation stores your records locally. Cloud sync and group challenges require the Gymie server.
        </p>
      </section>
    );
  }

  return (
    <>
      <section className={panel}>
        <h2 className="text-xl font-bold">Account & cloud sync</h2>
        <p className="break-all">{owner?.email}</p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void run(async () => {
              const saved = await api(owner, '/username', 'PUT', { username });
              say('Sign-in username saved as ' + saved.username + '.');
            });
          }}
        >
          <label>
            Set or change username
            <input
              value={username}
              autoComplete="username"
              required
              minLength={3}
              maxLength={24}
              onChange={(e) => setUsername(e.target.value)}
              className={field}
            />
          </label>
          <button className={secondary + ' mt-2'} disabled={busy}>
            Save username
          </button>
        </form>
        <p className={notice}>
          Automatic cloud sync is on for all profiles, workouts, nutrition logs, routes, photos, coaching notes and unfinished sessions.
        </p>
        <label className="flex min-h-12 items-center gap-3">
          <input
            type="checkbox"
            className="h-5 w-5"
            checked={enabled}
            onChange={(e) => allow(e.target.checked)}
          />
          Sync this device automatically
        </label>
        <p role="status">{message}</p>
        <div className="flex flex-wrap gap-2">
          {enabled && (
            <button type="button" className={primary} disabled={busy} onClick={() => void sync()}>
              Sync now
            </button>
          )}
          <button
            type="button"
            className={secondary}
            disabled={busy}
            onClick={() =>
              void run(async () => {
                const marker = store.getItem('dirty');
                const revision = store.getItem('revision');
                const data: Copy = await api(owner, '/snapshot');
                requireCurrent(owner);
                if (marker !== store.getItem('dirty') || revision !== store.getItem('revision')) {
                  return say('Your records changed while loading. Review the cloud copy again.');
                }
                if (!data.snapshot) return say('No saved cloud copy yet.');
                if (
                  !confirm(
                    'Replace this device’s records, including any active session, with cloud revision ' +
                      data.revision +
                      '?',
                  )
                ) {
                  return;
                }
                requireCurrent(owner);
                storeSnapshot(data.snapshot, data.revision);
                location.reload();
              })
            }
          >
            Restore cloud copy
          </button>
          <button
            type="button"
            className={secondary}
            disabled={busy}
            onClick={() =>
              void run(async () => {
                if (!confirm('Download a file containing your health, location and account data?')) return;
                const cloud: Copy = await api(owner, '/snapshot');
                const groups: Group[] = await api(owner, '/groups');
                requireCurrent(owner);
                const ownMemberships = groups.map(({ board, invitation, ...own }) => own);
                saveJson({ format: 'gymie-account-15', local: readSnapshot(), cloud, ownMemberships }, 'gymie-export');
              })
            }
          >
            Export my account
          </button>
          <button type="button" className={secondary} disabled={busy} onClick={() => void run(logOut)}>
            Sign out
          </button>
        </div>
        <details>
          <summary className="cursor-pointer py-3 font-semibold">Remove records</summary>
          <p className={notice}>
            Clear only this device, or delete your account, synced records and challenges you host. Account deletion requires a recent sign-in.
          </p>
          <button
            type="button"
            className={secondary + ' my-3'}
            disabled={busy}
            onClick={() =>
              void run(async () => {
                if (!confirm('Remove the offline records for this account on this device and sign out?')) return;
                allow(false);
                await forgetDevice();
              })
            }
          >
            Clear this device
          </button>
          <label className="block">
            Type DELETE to remove your account
            <input value={phrase} onChange={(e) => setPhrase(e.target.value)} className={field} />
          </label>
          <button
            type="button"
            className="mt-2 min-h-12 rounded-xl bg-red-700 px-4 font-bold text-white disabled:opacity-50"
            disabled={busy || phrase !== 'DELETE'}
            onClick={() =>
              void run(async () => {
                if (!confirm('Permanently delete this account? This cannot be undone.')) return;
                allow(false);
                await api(owner, '', 'DELETE', { confirm: phrase });
                await forgetDevice();
              })
            }
          >
            Delete account permanently
          </button>
        </details>
        <p role="status">{noticeText}</p>
      </section>
      <GroupControls records={records} />
    </>
  );
}
