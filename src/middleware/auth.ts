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
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Sign in with an authorised household Google account first.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Authentication token is missing.' });
    return;
  }

  let decoded: DecodedIdToken;
  try {
    decoded = await adminAuth.verifyIdToken(token);
  } catch (error) {
    console.error('Error verifying Firebase ID token:', error);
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
      error: `Signed-in account (${req.household.email}) can only update its own partner profile.`,
    });
    return false;
  }
  return true;
}
