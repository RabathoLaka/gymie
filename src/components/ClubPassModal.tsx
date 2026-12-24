import React, { useEffect, useState } from 'react';
import { Edit3, QrCode, Sun, X } from 'lucide-react';
import type { HouseholdProfile } from '../types/gymie';

interface ClubPassModalProps {
  profile: HouseholdProfile;
  open: boolean;
  onClose: () => void;
  onSaveClubDetails: (clubBranch: string, clubMemberId: string) => void;
}

export const ClubPassModal: React.FC<ClubPassModalProps> = ({
  profile,
  open,
  onClose,
  onSaveClubDetails,
}) => {
  const [highBrightness, setHighBrightness] = useState(true);
  const [editing, setEditing] = useState(false);
  const [branchInput, setBranchInput] = useState(profile.clubBranch);
  const [memberIdInput, setMemberIdInput] = useState(profile.clubMemberId);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setBranchInput(profile.clubBranch);
      setMemberIdInput(profile.clubMemberId);
      setEditing(!profile.clubMemberId.trim());
      setFormError(null);
    }
  }, [open, profile.clubBranch, profile.clubMemberId]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const hasMemberId = Boolean(profile.clubMemberId.trim());
  if (!open) return null;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedId = memberIdInput.trim();
    const cleanedBranch = branchInput.trim() || 'Virgin Active SA';
    if (!cleanedId) {
      setFormError('Enter your club membership number to display your quick pass.');
      return;
    }
    setFormError(null);
    onSaveClubDetails(cleanedBranch, cleanedId);
    setEditing(false);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/75 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="club-pass-heading"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md max-h-[92dvh] overflow-y-auto overscroll-contain rounded-t-3xl border border-slate-200 bg-white shadow-2xl pb-[calc(1rem+env(safe-area-inset-bottom,0px))] sm:rounded-3xl sm:pb-0 dark:border-slate-800 dark:bg-[#111827]">
        <div className="flex items-center justify-between bg-gradient-to-r from-blue-600 to-violet-700 px-5 py-4 text-white">
          <div className="flex min-w-0 items-center gap-2.5">
            <QrCode className="h-5 w-5 shrink-0" />
            <div className="min-w-0">
              <h2 id="club-pass-heading" className="truncate text-base font-bold leading-tight">
                Club Quick Pass
              </h2>
              <p className="truncate text-xs text-blue-100">{profile.clubBranch}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Club Quick Pass"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-white/95 hover:bg-white/15"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-5 sm:p-6">
          {editing || !hasMemberId ? (
            <form onSubmit={handleSave} className="space-y-4">
              <div>
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                  {hasMemberId ? 'Update Club Pass Details' : `Add ${profile.name}’s Club Number`}
                </p>
                <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  Enter your real Virgin Active or Planet Fitness membership number to keep it one tap away at reception.
                </p>
              </div>

              <div>
                <label htmlFor="pass-branch" className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Home Club Branch
                </label>
                <input
                  id="pass-branch"
                  type="text"
                  value={branchInput}
                  onChange={(e) => setBranchInput(e.target.value)}
                  placeholder="e.g. Virgin Active Sandton"
                  className="mt-1 w-full min-h-[46px] rounded-xl border border-slate-200 bg-white px-3.5 text-base sm:text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>

              <div>
                <label htmlFor="pass-member-id" className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Membership Number
                </label>
                <input
                  id="pass-member-id"
                  type="text"
                  value={memberIdInput}
                  onChange={(e) => setMemberIdInput(e.target.value)}
                  placeholder="Your membership number"
                  className="mt-1 w-full min-h-[46px] rounded-xl border border-slate-200 bg-white px-3.5 font-mono-num text-base sm:text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>

              {formError && (
                <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">
                  {formError}
                </p>
              )}

              <div className="flex items-center gap-2.5 pt-1">
                {hasMemberId && (
                  <button
                    type="button"
                    onClick={() => setEditing(false)}
                    className="min-h-[46px] flex-1 rounded-xl border border-slate-200 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    Cancel
                  </button>
                )}
                <button
                  type="submit"
                  className="min-h-[46px] flex-1 rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-700"
                >
                  Save Club Number
                </button>
              </div>
            </form>
          ) : (
            <div className="text-center">
              <div className="flex items-center justify-between gap-2 text-left">
                <div>
                  <p className="text-sm font-bold text-slate-900 dark:text-white">{profile.name}</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Member ID · <span className="font-mono-num font-semibold text-slate-800 dark:text-slate-200">{profile.clubMemberId}</span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setEditing(true)}
                  aria-label="Edit club membership number"
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  <span>Edit</span>
                </button>
              </div>

              <div
                className={`mx-auto mt-5 flex aspect-square w-56 max-w-full items-center justify-center rounded-2xl border p-4 ${
                  highBrightness
                    ? 'border-slate-200 bg-white shadow-md'
                    : 'border-slate-300 bg-slate-100 dark:border-slate-700 dark:bg-slate-200'
                }`}
              >
                <div className="text-slate-950">
                  <p className="text-sm font-medium">Member number</p>
                  <strong className="font-mono-num text-2xl break-all">{profile.clubMemberId}</strong>
                </div>
              </div>

              <p className="mt-3 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                Use this number at reception. Open your official club app for the entry code at the turnstile.
              </p>

              <div className="mt-5 flex items-center justify-between gap-2.5">
                <button
                  type="button"
                  onClick={() => setHighBrightness((v) => !v)}
                  className="flex flex-1 min-h-[46px] items-center justify-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <Sun className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0" />
                  <span>{highBrightness ? 'Max Contrast On' : 'Boost Contrast'}</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[46px] rounded-xl bg-blue-600 px-5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                >
                  Done
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
