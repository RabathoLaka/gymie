import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canWriteProfileKey,
  evaluateHouseholdAccess,
  getHouseholdPublicStatus,
  parseHouseholdAuthConfig,
} from './householdAuth';

test('fails closed and reports unconfigured local-only status when no household emails are set in env', () => {
  const status = getHouseholdPublicStatus({});
  assert.deepEqual(status, { cloudSyncConfigured: false, mode: 'unconfigured' });

  const cfg = parseHouseholdAuthConfig({});
  const decision = evaluateHouseholdAccess(
    { uid: 'u1', email: 'someone@example.com', email_verified: true },
    cfg,
  );
  assert.equal(decision.allowed, false);
  if (!decision.allowed) {
    assert.equal(decision.status, 503);
  }
});

test('authorises two separate partner accounts with isolated private workspaces and scoped writes', () => {
  const env = {
    HOUSEHOLD_MALE_EMAIL: 'Member.One@example.com',
    HOUSEHOLD_FEMALE_EMAIL: 'Member.Two@example.com',
  };
  assert.deepEqual(getHouseholdPublicStatus(env), {
    cloudSyncConfigured: true,
    mode: 'partner_account',
  });

  const cfg = parseHouseholdAuthConfig(env);

  const maleDecision = evaluateHouseholdAccess(
    { uid: 'uid-member-1', email: 'member.one@example.com', email_verified: true },
    cfg,
  );
  const femaleDecision = evaluateHouseholdAccess(
    { uid: 'uid-member-2', email: 'member.two@example.com', email_verified: true },
    cfg,
  );
  const outsider = evaluateHouseholdAccess(
    { uid: 'uid-stranger', email: 'outsider@example.com', email_verified: true },
    cfg,
  );
  const unverified = evaluateHouseholdAccess(
    { uid: 'uid-member-1', email: 'member.one@example.com', email_verified: false },
    cfg,
  );

  assert.equal(maleDecision.allowed, true);
  assert.equal(femaleDecision.allowed, true);
  assert.equal(outsider.allowed, false);
  assert.equal(unverified.allowed, false);

  if (maleDecision.allowed && femaleDecision.allowed) {
    // Partners see only explicitly shared milestones.
    assert.notEqual(maleDecision.member.householdUid, femaleDecision.member.householdUid);
    assert.equal(canWriteProfileKey(maleDecision.member, 'male'), true);
    assert.equal(canWriteProfileKey(maleDecision.member, 'female'), false);
    assert.equal(canWriteProfileKey(femaleDecision.member, 'female'), true);
    assert.equal(canWriteProfileKey(femaleDecision.member, 'male'), false);
  }
});

test('single configured household account can manage both profiles', () => {
  const env = {
    HOUSEHOLD_ALLOWED_EMAILS: 'household-owner@example.com',
  };
  assert.deepEqual(getHouseholdPublicStatus(env), {
    cloudSyncConfigured: true,
    mode: 'shared_household',
  });

  const cfg = parseHouseholdAuthConfig(env);
  const decision = evaluateHouseholdAccess(
    { uid: 'uid-1', email: 'household-owner@example.com', email_verified: true },
    cfg,
  );
  assert.equal(decision.allowed, true);
  if (decision.allowed) {
    assert.equal(decision.member.mode, 'single-household-account');
    assert.equal(canWriteProfileKey(decision.member, 'male'), true);
    assert.equal(canWriteProfileKey(decision.member, 'female'), true);
  }
});

test('large invitation lists do not share storage or assign one partner role to everyone', () => {
  const emails = Array.from({ length: 52 }, (_, index) => 'fixture' + index + '@example.org');
  const cfg = parseHouseholdAuthConfig({ HOUSEHOLD_ALLOWED_EMAILS: [...emails, ...emails].join(',') });
  assert.equal(cfg.allowedEmails.length, emails.length);
  const keys = emails.map((email, index) => {
    const decision = evaluateHouseholdAccess({uid: String(index), email, email_verified: true}, cfg);
    assert.ok(decision.allowed);
    return decision.member.householdUid;
  });
  assert.equal(new Set(keys).size, emails.length);
  assert.equal(evaluateHouseholdAccess({email: emails[0], email_verified: true}, cfg).allowed, false);
  assert.equal(evaluateHouseholdAccess({uid: 'test', email: emails[0], email_verified: false}, cfg).allowed, false);
});
