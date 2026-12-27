import type { ProfileKey } from '../types/gymie';

export interface HouseholdAuthConfig {
  maleEmail: string | null;
  femaleEmail: string | null;
  allowedEmails: string[];
}

export interface HouseholdMemberContext {
  email: string;
  // Legacy API compatibility. This is now an individual record partition.
  householdUid: string;
  householdPrimaryEmail: string;
  allowedProfileKeys: ProfileKey[];
  defaultProfileKey: ProfileKey;
  mode: 'two-partner-isolated-writes' | 'single-household-account';
}

export type HouseholdAuthDecision =
  | { allowed: true; member: HouseholdMemberContext }
  | { allowed: false; status: 401 | 403 | 503; error: string };

export function normalizeEmail(email: string | null | undefined): string | null {
  if (typeof email !== 'string') return null;
  const clean = email.trim().toLowerCase();
  return /^[^@\s,]+@[^@\s,]+\.[^@\s,]+$/.test(clean) && clean.length <= 254 ? clean : null;
}

export function parseHouseholdAuthConfig(env: Record<string, string | undefined>): HouseholdAuthConfig {
  const maleEmail = normalizeEmail(env.HOUSEHOLD_MALE_EMAIL);
  const femaleEmail = normalizeEmail(env.HOUSEHOLD_FEMALE_EMAIL);
  const entries = [maleEmail, femaleEmail, ...(env.HOUSEHOLD_ALLOWED_EMAILS ?? '').split(',').map(normalizeEmail)];
  return { maleEmail, femaleEmail, allowedEmails: [...new Set(entries.filter((v): v is string => !!v))] };
}

// Never use mutable email addresses or their order in a list as record ownership.
export function evaluateHouseholdAccess(
  token: { uid?: string; email?: string; email_verified?: boolean },
  config: HouseholdAuthConfig,
): HouseholdAuthDecision {
  if (!config.allowedEmails.length) return {allowed:false, status:503, error:'Private access has not been configured.'};
  const email = normalizeEmail(token.email);
  if (!email || !token.uid?.trim() || token.uid.length > 128) return {allowed:false, status:401, error:'Sign in again.'};
  if (token.email_verified !== true || !config.allowedEmails.includes(email)) {
    return {allowed:false, status:403, error:'Use a verified account on the private invitation list.'};
  }
  const assigned = config.maleEmail !== config.femaleEmail
    ? (email === config.maleEmail ? 'male' : email === config.femaleEmail ? 'female' : null)
    : null;
  return {allowed:true, member:{
    email, householdUid: 'firebase:' + token.uid, householdPrimaryEmail: email,
    allowedProfileKeys: assigned ? [assigned] : ['male','female','member-3','member-4','member-5','member-6'],
    defaultProfileKey: assigned ?? 'male',
    mode: assigned ? 'two-partner-isolated-writes' : 'single-household-account',
  }};
}

export function canWriteProfileKey(member: HouseholdMemberContext, requested: ProfileKey) {
  return member.allowedProfileKeys.includes(requested);
}

export interface HouseholdPublicStatus {
  cloudSyncConfigured: boolean;
  mode: 'unconfigured' | 'shared_household' | 'partner_account';
}
export function getHouseholdPublicStatus(env: Record<string, string | undefined>): HouseholdPublicStatus {
  const cfg = parseHouseholdAuthConfig(env);
  if (!cfg.allowedEmails.length) return { cloudSyncConfigured: false, mode: 'unconfigured' };
  return {cloudSyncConfigured:true, mode:cfg.allowedEmails.length > 1 ? 'partner_account' : 'shared_household'};
}
