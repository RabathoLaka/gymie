// src/middleware/auth.ts
import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../lib/firebase-admin.ts';
import type { ProfileKey } from '../types/gymie.ts';
import {
  canWriteProfileKey,
  evaluateHouseholdAccess,
  parseHouseholdAuthConfig,
  type HouseholdMemberContext,
} from '../utils/householdAuth.ts';

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
  household?: HouseholdMemberContext;
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  res.setHeader('Cache-Control', 'private, no-store');
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Sign in to Gymie first.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Authentication token is missing.' });
    return;
  }

  let decoded: DecodedIdToken;
  try {
    // The Studio runtime can verify Firebase-signed ID tokens without
    // privileged directory access. Both verified email and UID are required.
    decoded = await adminAuth.verifyIdToken(token, process.env.GYMIE_CHECK_REVOKED === 'true');
  } catch {
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
    return;
  }

  const config = parseHouseholdAuthConfig(process.env);
  const decision = evaluateHouseholdAccess(
    {
      uid: decoded.uid,
      email: decoded.email,
      email_verified: decoded.email_verified,
    },
    config,
  );

  if (!decision.allowed) {
    res.status(decision.status).json({ error: decision.error });
    return;
  }

  req.user = decoded;
  req.household = decision.member;
  next();
};

export function enforceProfileWriteAccess(
  req: AuthRequest,
  res: Response,
  profileKey: ProfileKey,
): boolean {
  if (!req.household) {
    res.status(401).json({ error: 'Household authorisation missing.' });
    return false;
  }
  if (!canWriteProfileKey(req.household, profileKey)) {
    res.status(403).json({
      error: `This profile is outside your account.`,
    });
    return false;
  }
  return true;
}
