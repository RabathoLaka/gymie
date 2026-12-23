import { readFile, rename, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import '../journal.js';

const { topics, validArticles, validIssue } = globalThis.GymieJournal;
const articleSchema = {
  type: 'object', additionalProperties: false,
  required: ['title', 'body'],
  properties: {
    title: { type: 'string', description: 'A short headline of 4 to 85 characters' },
    body: { type: 'string', description: 'One plain paragraph of 120 to 900 characters' }
  }
};
const responseJsonSchema = {
  type: 'object', additionalProperties: false, required: topics,
  properties: Object.fromEntries(topics.map(key => [key, articleSchema]))
};

export function joburgDate(now) {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Africa/Johannesburg', year: 'numeric', month: '2-digit', day: '2-digit'
  }).format(now);
}

export async function generateIssue({
  key, model = 'gemini-3.1-flash-lite', previous, now = new Date(), request = fetch
}) {
  const date = joburgDate(now);
  if (!key?.trim()) throw new Error('Missing GEMINI_API_KEY');
  if (!/^gemini-[a-z0-9][a-z0-9.-]{1,60}$/.test(model)) throw new Error('Invalid Gemini model ID');
  if (previous?.issue !== null && !validIssue(previous)) throw new Error('Unexpected existing issue');
  if (previous.date && previous.date >= date) return null;
  const prompt = `Write five original short features for Gymie's Johannesburg edition dated ${date}.
Use UK English, metric units and everyday South African details. Each needs a distinct, short
headline and a single paragraph of 60 to 100 words. Give one practical example and an alternative.
Use plain text. Omit links, contacts, prices, forecasts, current conditions, brand endorsements,
numerical nutrition estimates, disease, weight or health claims, medical advice, supplements,
and prescriptions. Never recommend diet or exercise based on genetics or blood group.
smoothies: A seasonal local fruit smoothie with exact portions and a dairy-free swap.
recipes: A budget-friendly plant-based lunch, using cooked or ready-to-eat ingredients and clear steps.
blood_types: The app already shows the research on blood groups. Write ONLY a practical example of
two people choosing meals by preferences and schedule. Do not mention blood, groups, types or genetics.
gear: How to check fit or comfort of one gym accessory in a local shop before buying.
walking: Explicitly mention Johannesburg in the paragraph. Suggest an outing with a friend, an indoor
alternative and a reminder to check access and conditions. Do not assert routes are safe or open.`;
  const response = await request(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(90000),
    headers: { 'content-type': 'application/json', 'x-goog-api-key': key.trim() },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { responseMimeType: 'application/json', responseJsonSchema, maxOutputTokens: 6144 }
    })
  });
  if (!response.ok) throw new Error('Gemini returned HTTP ' + response.status);
  const result = await response.json().catch(() => null);
  const candidate = result?.candidates?.[0];
  if (candidate?.finishReason !== 'STOP' || !Array.isArray(candidate.content?.parts)) {
    throw new Error('Gemini did not deliver a complete edition');
  }
  const text = candidate.content.parts.filter(part => !part.thought).map(part => part.text).join('');
  let articles;
  try { articles = JSON.parse(text); } catch { throw new Error('Invalid journal JSON'); }
  if (!validArticles(articles) || text.includes(key.trim())) throw new Error('Journal validation failed');
  if (previous.articles && topics.some(key =>
    previous.articles[key].body.toLowerCase() === articles[key].body.toLowerCase()
  )) throw new Error('Duplicate article from the previous issue');
  return { date, articles };
}

async function publish() {
  const target = new URL('../journal.json', import.meta.url);
  const previous = JSON.parse(await readFile(target, 'utf8'));
  const next = await generateIssue({
    key: process.env.GEMINI_API_KEY, model: process.env.GEMINI_MODEL || undefined, previous
  });
  if (!next) {
    console.log('Today’s issue is already present.');
    return;
  }
  if (!validIssue(next)) throw new Error('Invalid edition');
  const pending = new URL('../journal.json.pending', import.meta.url);
  await writeFile(pending, JSON.stringify(next, null, 2) + '\n', { flag: 'wx' });
  await rename(pending, target);
  console.log('Prepared issue for ' + next.date);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  publish().catch(error => {
    console.error('Journal publication stopped. ' + error.message);
    process.exitCode = 1;
  });
}
