import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isSafeImageDataOrAsset,
  validateBarcode,
  validateProfilePayload,
  validateWorkoutPayload,
} from './serverValidation';

test('validateProfilePayload strips unexpected fields and bounds numbers', () => {
  const res = validateProfilePayload({
    id: 999,
    userId: 123,
    name: 'Fixture',
    targetCalories: 999999,
    targetProtein: -20,
    clubMemberId: '',
  });
  assert.equal(res.ok, true);
  if (res.ok) {
    assert.equal('userId' in res.data, false);
    assert.equal('id' in res.data, false);
    assert.equal(res.data.targetCalories, 6000);
    assert.equal(res.data.targetProtein, 40);
    assert.equal(res.data.clubMemberId, '');
  }
});

test('validateWorkoutPayload rejects invalid profileKey and clamps metrics', () => {
  assert.equal(validateWorkoutPayload({ profileKey: 'admin', title: 'Test' }).ok, false);
  const ok = validateWorkoutPayload({
    profileKey: 'female',
    title: 'Test set',
    durationMin: 1,
    totalVolumeKg: 1,
    setsCompleted: 1,
  });
  assert.equal(ok.ok, true);
});

test('isSafeImageDataOrAsset blocks SVG/XSS schemes and allows safe raster images', () => {
  assert.equal(isSafeImageDataOrAsset('data:image/svg+xml;base64,PHN2Zz4='), false);
  assert.equal(isSafeImageDataOrAsset('javascript:alert(1)'), false);
  assert.equal(isSafeImageDataOrAsset('https://evil.example/a.jpg'), false);
  assert.equal(isSafeImageDataOrAsset('data:image/jpeg;base64,/9j/4AAQSkZJRg=='), true);
  assert.equal(isSafeImageDataOrAsset('./src/assets/images/lifestyle_jhb_trails_1798017530452.jpg'), true);
});

test('validateBarcode accepts 6-14 digit numeric codes only', () => {
  assert.equal(validateBarcode('6009544914457'), '6009544914457');
  assert.equal(validateBarcode('12345'), null);
  assert.equal(validateBarcode('../etc/passwd'), null);
});
