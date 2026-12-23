import test from 'node:test';
import assert from 'node:assert/strict';
import { generateIssue, joburgDate } from './publish-journal.mjs';

const { topics, validIssue, validArticles } = globalThis.GymieJournal;
const articles = Object.fromEntries(topics.map(topic => [topic, {
  title: 'Johannesburg ' + topic,
  body: 'A Johannesburg guide to ' + topic + '. Choose something you enjoy and put it in the diary. Make a second plan for a rainy day and talk it through with your walking partner.'
}]));
const now = new Date('2020-09-27T19:17:00Z');
const options = { key: 'local-test-value', previous: { issue: null }, now };
const mockResponse = (text, finishReason = 'STOP') => Response.json({
  candidates: [{ finishReason, content: { parts: [{ text }] } }]
});

test('uses the correct South African publication date', () => {
  assert.equal(joburgDate(now), '2020-09-27');
  assert.equal(joburgDate(new Date('2020-12-31T22:01:00Z')), '2021-01-01');
});

test('sends no existing article or key in the prompt, accepts all five topics', async () => {
  const request = async (url, init) => {
    assert.equal(url, 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent');
    assert.equal(init.headers['x-goog-api-key'], options.key);
    assert.equal(init.body.includes(options.key), false);
    assert.equal(init.body.includes('previous-publication'), false);
    assert.equal(init.redirect, 'error');
    assert.deepEqual(JSON.parse(init.body).generationConfig.responseJsonSchema.required,
      ['smoothies', 'recipes', 'blood_types', 'gear', 'walking']);
    return mockResponse(JSON.stringify(articles));
  };
  const previous = {
    date: '2020-09-20', articles: Object.fromEntries(topics.map(key =>
      [key, { title: articles[key].title, body: 'previous-publication ' + articles[key].body }]
    ))
  };
  const issue = await generateIssue({ ...options, previous, request });
  assert.deepEqual(issue, { date: '2020-09-27', articles });
  assert.ok(validIssue(issue));
});

test('rejects malformed, inappropriate or unlocalised output', () => {
  for (const patch of [
    { gear: null }, { gear: { ...articles.gear, html: '<img>' } }, { unknown: {} },
    { gear: { ...articles.gear, title: '<script>alert(1)</script>' } },
    { gear: { ...articles.gear, title: 'a'.repeat(100) } },
    { gear: { ...articles.gear, body: 'https://example.org/' + articles.gear.body } },
    { gear: { ...articles.gear, body: 'Guaranteed fat burning' + articles.gear.body } },
    { blood_types: { ...articles.blood_types, title: 'Type O diet' } },
    { blood_types: { ...articles.blood_types, title: 'Type AB tips' } },
    { walking: { ...articles.walking, body: 'A walk in the park. '.repeat(12).trim() } }
  ]) assert.equal(validArticles({ ...articles, ...patch }), false);
  assert.equal(validIssue({ date: '2020-02-30', articles }), false);
  assert.equal(validIssue({ date: '2020-09-27', articles, extra: true }), false);
});

test('fails early on a missing key or invalid model without spending a request', async () => {
  const request = () => assert.fail('Unexpected network call');
  await assert.rejects(generateIssue({ ...options, request, key: '' }), /Missing/);
  await assert.rejects(generateIssue({ ...options, request, model: 'outside/path' }), /Invalid/);
  assert.equal(await generateIssue({
    ...options, request, previous: { date: '2020-09-27', articles }
  }), null);
});

test('keeps prior issue on API error, incomplete generation, duplicates or bad JSON', async () => {
  const previous = { date: '2020-09-20', articles };
  for (const reply of [
    new Response('quota', { status: 429 }), mockResponse('{}', 'SAFETY'),
    mockResponse('{'), mockResponse('[]'), mockResponse(JSON.stringify(articles))
  ]) {
    await assert.rejects(generateIssue({ ...options, previous, request: async () => reply }));
    assert.equal(previous.date, '2020-09-20');
  }
});
