import React, { useEffect, useState } from 'react';
import { Check, UserCheck, X } from 'lucide-react';
import type { HouseholdProfile, ProfileKey } from '../types/gymie';

interface FirstRunSetupModalProps {
  open: boolean;
  profiles: Record<ProfileKey, HouseholdProfile>;
  initialProfileKey: ProfileKey;
  onClose: () => void;
  onSaveSetup: (params: {
    ownerKey: ProfileKey;
    name: string;
    clubBranch: string;
    targetCalories: number;
    targetProtein: number;
  }) => void;
}

export const FirstRunSetupModal: React.FC<FirstRunSetupModalProps> = ({
  open,
  profiles,
  initialProfileKey,
  onClose,
  onSaveSetup,
}) => {
  const [ownerKey, setOwnerKey] = useState<ProfileKey>(initialProfileKey);
  const [name, setName] = useState(profiles[initialProfileKey].name);
  const [clubBranch, setClubBranch] = useState(profiles[initialProfileKey].clubBranch);
  const [targetCalories, setTargetCalories] = useState(String(profiles[initialProfileKey].targetCalories));
  const [targetProtein, setTargetProtein] = useState(String(profiles[initialProfileKey].targetProtein));

  useEffect(() => {
    if (!open) return;
    setOwnerKey(initialProfileKey);
    const current = profiles[initialProfileKey];
    setName(current.name);
    setClubBranch(current.clubBranch);
    setTargetCalories(String(current.targetCalories));
    setTargetProtein(String(current.targetProtein));
  }, [open, initialProfileKey, profiles]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleSelectOwner = (key: ProfileKey) => {
    setOwnerKey(key);
    const chosen = profiles[key];
    setName(chosen.name);
    setClubBranch(chosen.clubBranch);
    setTargetCalories(String(chosen.targetCalories));
    setTargetProtein(String(chosen.targetProtein));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const chosen = profiles[ownerKey];
    onSaveSetup({
      ownerKey,
      name: name.trim() || chosen.name,
      clubBranch: clubBranch.trim() || chosen.clubBranch,
      targetCalories: Math.max(1200, Math.min(6000, Math.round(Number(targetCalories) || chosen.targetCalories))),
      targetProtein: Math.max(50, Math.min(350, Math.round(Number(targetProtein) || chosen.targetProtein))),
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/75 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="first-run-setup-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto overscroll-contain rounded-t-3xl border border-slate-200 bg-white p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] shadow-2xl sm:rounded-3xl sm:p-6 dark:border-slate-800 dark:bg-[#111827]">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-blue-600 dark:text-blue-400">
              30-Second Device Setup · Saved Locally
            </p>
            <h2
              id="first-run-setup-title"
              className="mt-1 font-display text-xl font-bold text-slate-900 dark:text-white"
            >
              Personalise Gymie for This Device
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close device setup"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div>
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              Default Partner on This Phone / iPad
            </p>
            <div className="mt-1.5 grid grid-cols-2 gap-2">
              {(['male', 'female'] as const).map((key) => {
                const selected = ownerKey === key;
                return (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => handleSelectOwner(key)}
                    className={`flex min-h-[48px] items-center justify-center gap-2 rounded-xl border px-3 text-sm font-semibold transition-colors ${
                      selected
                        ? 'border-blue-600 bg-blue-600 text-white shadow-sm'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-blue-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                    }`}
                  >
                    <UserCheck className="h-4 w-4 shrink-0" />
                    <span className="truncate">{profiles[key].name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label htmlFor="setup-display-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Display Name
              </label>
              <input
                id="setup-display-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Partner 1"
                className="mt-1 w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-base sm:text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="setup-club-branch" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Home Club Branch
              </label>
              <input
                id="setup-club-branch"
                type="text"
                value={clubBranch}
                onChange={(e) => setClubBranch(e.target.value)}
                placeholder="e.g. Virgin Active Sandton"
                className="mt-1 w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-base sm:text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>

            <div>
              <label htmlFor="setup-kcal" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Daily Calories (kcal)
              </label>
              <input
                id="setup-kcal"
                type="number"
                inputMode="numeric"
                min={1200}
                max={6000}
                value={targetCalories}
                onChange={(e) => setTargetCalories(e.target.value)}
                className="mt-1 w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 font-mono-num text-base sm:text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>

            <div>
              <label htmlFor="setup-protein" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Daily Protein (g)
              </label>
              <input
                id="setup-protein"
                type="number"
                inputMode="numeric"
                min={50}
                max={350}
                value={targetProtein}
                onChange={(e) => setTargetProtein(e.target.value)}
                className="mt-1 w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 font-mono-num text-base sm:text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>
          </div>

          <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            Stored privately on this device. You can switch partners anytime or update your club pass ID in Progress.
          </p>

          <div className="flex flex-col gap-2 sm:flex-row">
            <button
              type="submit"
              className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 text-sm font-semibold text-white hover:bg-blue-700 transition-colors"
            >
              <Check className="h-4 w-4" />
              <span>Save & Continue</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[48px] rounded-xl border border-slate-200 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Later
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
