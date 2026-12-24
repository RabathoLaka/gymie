import type { ProfileKey } from '../types/gymie';

export interface HouseholdAuthConfig {
  maleEmail: string | null;
  femaleEmail: string | null;
  allowedEmails: string[];
  primaryAnchorEmail: string | null;
}

export interface HouseholdMemberContext {
  email: string;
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
  if (!email || typeof email !== 'string') return null;
  const cleaned = email.trim().toLowerCase();
  return cleaned.includes('@') ? cleaned : null;
}

export function parseHouseholdAuthConfig(
  env: Record<string, string | undefined>,
): HouseholdAuthConfig {
  const maleEmail = normalizeEmail(env.HOUSEHOLD_MALE_EMAIL);
  const femaleEmail = normalizeEmail(env.HOUSEHOLD_FEMALE_EMAIL);

  const listFromCsv = (env.HOUSEHOLD_ALLOWED_EMAILS || '')
    .split(',')
    .map((entry) => normalizeEmail(entry))
    .filter((entry): entry is string => Boolean(entry));

  const unique = new Set<string>();
  if (maleEmail) unique.add(maleEmail);
  if (femaleEmail) unique.add(femaleEmail);
  for (const item of listFromCsv) {
    if (unique.size < 2) {
      unique.add(item);
    }
  }

  const allowedEmails = Array.from(unique);
  const primaryAnchorEmail = maleEmail ?? allowedEmails[0] ?? femaleEmail ?? null;

  return {
    maleEmail,
    femaleEmail,
    allowedEmails,
    primaryAnchorEmail,
  };
}

/**
 * Authorises a verified Firebase user against the private household configuration.
 * - Fails closed (503) if no authorised household email is configured on the server.
 * - Rejects unverified email tokens (403).
 * - Maps up to two separate authorised partner accounts onto one shared household anchor
 *   (`household-shared-anchor`) while scoping profile writes when separate male/female
 *   partner emails are configured.
 */
export function evaluateHouseholdAccess(
  tokenClaims: { uid?: string; email?: string; email_verified?: boolean },
  config: HouseholdAuthConfig,
): HouseholdAuthDecision {
  if (config.allowedEmails.length === 0 || !config.primaryAnchorEmail) {
    return {
      allowed: false,
      status: 503,
      error:
        'Private household sync is locked until HOUSEHOLD_ALLOWED_EMAILS (or HOUSEHOLD_MALE_EMAIL and HOUSEHOLD_FEMALE_EMAIL) is set in server environment secrets.',
    };
  }

  const email = normalizeEmail(tokenClaims.email);
  if (!email) {
    return {
      allowed: false,
      status: 401,
      error: 'Signed-in account does not include a valid email address.',
    };
  }

  if (tokenClaims.email_verified !== true) {
    return {
      allowed: false,
      status: 403,
      error: 'Please use a verified Google account to access this private household.',
    };
  }

  if (!config.allowedEmails.includes(email)) {
    return {
      allowed: false,
      status: 403,
      error: 'This Gymie household is private to its two authorised partner accounts.',
    };
  }

  // Distinct two-partner mode when both male and female partner emails are explicitly configured
  if (config.maleEmail && config.femaleEmail && config.maleEmail !== config.femaleEmail) {
    const role: ProfileKey = email === config.femaleEmail ? 'female' : 'male';
    return {
      allowed: true,
      member: {
        email,
        householdUid: `household:${config.primaryAnchorEmail}`,
        householdPrimaryEmail: config.primaryAnchorEmail,
        allowedProfileKeys: [role],
        defaultProfileKey: role,
        mode: 'two-partner-isolated-writes',
      },
    };
  }

  // Two distinct emails via HOUSEHOLD_ALLOWED_EMAILS -> slot 0 = male, slot 1 = female
  if (config.allowedEmails.length === 2) {
    const role: ProfileKey = email === config.allowedEmails[1] ? 'female' : 'male';
    return {
      allowed: true,
      member: {
        email,
        householdUid: `household:${config.primaryAnchorEmail}`,
        householdPrimaryEmail: config.primaryAnchorEmail,
        allowedProfileKeys: [role],
        defaultProfileKey: role,
        mode: 'two-partner-isolated-writes',
      },
    };
  }

  // Single authorised household account manages both household profiles
  return {
    allowed: true,
    member: {
      email,
      householdUid: `household:${config.primaryAnchorEmail}`,
      householdPrimaryEmail: config.primaryAnchorEmail,
      allowedProfileKeys: ['male', 'female'],
      defaultProfileKey: config.femaleEmail === email ? 'female' : 'male',
      mode: 'single-household-account',
    },
  };
}

export function canWriteProfileKey(
  member: HouseholdMemberContext,
  requestedProfileKey: ProfileKey,
): boolean {
  return member.allowedProfileKeys.includes(requestedProfileKey);
}

export interface HouseholdPublicStatus {
  cloudSyncConfigured: boolean;
  mode: 'unconfigured' | 'shared_household' | 'partner_account';
}

/**
 * Returns non-identifying configuration status so the client stays strictly local
 * by default until private household accounts are configured on the server.
 */
export function getHouseholdPublicStatus(
  env: Record<string, string | undefined>,
): HouseholdPublicStatus {
  const cfg = parseHouseholdAuthConfig(env);
  if (cfg.allowedEmails.length === 0) {
    return { cloudSyncConfigured: false, mode: 'unconfigured' };
  }
  const isTwoPartner =
    (Boolean(cfg.maleEmail) && Boolean(cfg.femaleEmail) && cfg.maleEmail !== cfg.femaleEmail) ||
    cfg.allowedEmails.length === 2;
  return {
    cloudSyncConfigured: true,
    mode: isTwoPartner ? 'partner_account' : 'shared_household',
  };
}
