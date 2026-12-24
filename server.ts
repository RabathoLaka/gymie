// server.ts
import express from 'express';
import dotenv from 'dotenv';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import {
  enforceProfileWriteAccess,
  requireAuth,
  type AuthRequest,
} from './src/middleware/auth.ts';
import {
  deleteMealLog,
  getOrCreateUser,
  incrementPhotoLike,
  insertCommunityPhoto,
  insertCustomExercise,
  insertMealLog,
  insertTrailSession,
  insertWorkoutLog,
  loadHouseholdState,
  toggleClubBookingRow,
  upsertHouseholdProfile,
} from './src/db/queries.ts';
import {
  isSafeImageDataOrAsset,
  parseProfileKey,
  validateBarcode,
  validateClubPlanPayload,
  validateCustomExercisePayload,
  validateMealPayload,
  validateProfilePayload,
  validateTrailSessionPayload,
  validateWorkoutPayload,
} from './src/utils/serverValidation.ts';
import { getHouseholdPublicStatus } from './src/utils/householdAuth.ts';
import { isAllowlistedClipFile } from './src/utils/exerciseMedia.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

// Security response headers (keep frameable inside AI Studio preview)
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(self), geolocation=(self), microphone=()');
  next();
});

// Tight default JSON body cap; larger limit reserved only for image upload endpoints
const smallJson = express.json({ limit: '256kb' });
const mediaJson = express.json({ limit: '6mb' });

app.use((req, res, next) => {
  if (req.path === '/api/community-photos' || req.path === '/api/ai/analyze-meal') {
    mediaJson(req, res, next);
  } else {
    smallJson(req, res, next);
  }
});

// Lightweight in-memory rate limiter for AI and external nutrition lookups
function createRateLimiter(maxRequests: number, windowMs: number) {
  const buckets = new Map<string, { count: number; resetAt: number }>();
  return (req: AuthRequest, res: express.Response, next: express.NextFunction) => {
    const key = req.household?.email || req.ip || 'anon';
    const now = Date.now();
    const entry = buckets.get(key);
    if (!entry || now > entry.resetAt) {
      buckets.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }
    if (entry.count >= maxRequests) {
      res.status(429).json({ error: 'Too many requests. Please wait a minute before trying again.' });
      return;
    }
    entry.count += 1;
    next();
  };
}

const aiRateLimiter = createRateLimiter(20, 60_000);
const barcodeRateLimiter = createRateLimiter(40, 60_000);

const ai = process.env.GEMINI_API_KEY ? new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
}) : null;

const COACH_INSTRUCTIONS: Record<string, string> = {
  thabo:
    'You are Coach Thabo, a South African Strength & Hypertrophy specialist in Johannesburg. Give concise, practical South African / UK-English coaching with sets, reps, RPE/effort cues, and Virgin Active or Planet Fitness equipment guidance. Use metric units (kg, km, m).',
  lerato:
    'You are Coach Lerato, a South African HIIT, Virgin Active GRID S&C, SLAB Boxing, and HYROX conditioning coach in Johannesburg (1,753m altitude). Give sharp, structured interval blocks and pacing cues in South African / UK English using metric units.',
  maya:
    'You are Coach Maya, a Mobility, Heated Pilates, and Contrast Recovery specialist in Johannesburg. Give clear breathing cues, warm-up/stretch timings, and Sauna/Cold Plunge guidance in South African / UK English.',
  ndlovu:
    'You are Dr. Ndlovu, a Johannesburg Sports Nutritionist specialising in evidence-based South African nutrition (Woolworths, Checkers, Kauai, USN, lean biltong, rooibos). Base recommendations strictly on energy balance, 1.6–2.2 g/kg protein, fibre, hydration, and personal food preference—never prescribe diets or training splits by blood type. Write in crisp South African / UK English using metric units.',
  hub:
    'You are the Gymie Personal Performance OS Coach Hub for a household in Johannesburg South, South Africa. Give concise, actionable, evidence-based South African / UK-English guidance using metric units. Never prescribe diets or training by blood type.',
};

const ALLOWED_JOURNAL_CATEGORIES = new Set(['smoothies', 'recipes', 'blood_types', 'gear', 'walking']);
const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);

// Safely resolve local MoveKit 1:1 exercise clips if bundled under ./media/exercises or ./public/media/exercises
function getLocalExerciseMediaDirs(): string[] {
  return [
    path.resolve(__dirname, 'media', 'exercises'),
    path.resolve(__dirname, 'public', 'media', 'exercises'),
  ];
}

function listAvailableExerciseClips(): string[] {
  const found = new Set<string>();
  for (const dir of getLocalExerciseMediaDirs()) {
    if (!fs.existsSync(dir)) continue;
    for (const file of fs.readdirSync(dir)) {
      if (isAllowlistedClipFile(file)) {
        found.add(file.replace(/\.mp4$/i, ''));
      }
    }
  }
  return Array.from(found).sort();
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'gymie-api' });
});

app.get('/api/household/status', (_req, res) => {
  const status = getHouseholdPublicStatus(process.env);
  const client = {projectId: process.env.FIREBASE_PROJECT_ID, apiKey: process.env.FIREBASE_WEB_API_KEY, authDomain: process.env.FIREBASE_AUTH_DOMAIN};
  res.setHeader('Cache-Control','no-store');
  if (!status.cloudSyncConfigured || !client.projectId || !client.apiKey || !client.authDomain ||
      !process.env.SQL_HOST || !process.env.SQL_DB_NAME || !process.env.SQL_USER) {
    return res.json({cloudSyncConfigured:false, mode:'unconfigured'});
  }
  res.json({...status, client});
});

app.get('/api/media/exercises', (_req, res) => {
  res.json({ clips: listAvailableExerciseClips() });
});

// Serve vendored 1:1 480x480 H.264 exercise clips with strict allowlist & path confinement
app.get('/media/exercises/:file', (req, res) => {
  const filename = String(req.params.file || '');
  if (!isAllowlistedClipFile(filename)) {
    res.status(404).end();
    return;
  }
  for (const baseDir of getLocalExerciseMediaDirs()) {
    const resolved = path.resolve(baseDir, filename);
    if (!resolved.startsWith(baseDir + path.sep)) continue;
    if (fs.existsSync(resolved)) {
      res.setHeader('Content-Type', 'video/mp4');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.sendFile(resolved);
      return;
    }
  }
  res.status(404).end();
});

async function resolveHouseholdDbUser(req: AuthRequest) {
  const member = req.household!;
  return getOrCreateUser(
    member.householdUid,
    member.householdPrimaryEmail,
    req.user?.name || 'Gymie Household',
  );
}

// Cloud SQL Synced Household State (Private to authorised household accounts)
app.get('/api/state', requireAuth, async (req: AuthRequest, res) => {
  try {
    const householdUser = await resolveHouseholdDbUser(req);
    const data = await loadHouseholdState(householdUser.id);
    const normalizedMode =
      req.household!.mode === 'two-partner-isolated-writes'
        ? 'partner_account'
        : 'shared_household';
    res.json({
      user: {
        uid: req.user!.uid,
        email: req.household!.email,
        displayName: req.user?.name || 'Gymie Member',
        allowedProfileKeys: req.household!.allowedProfileKeys,
        defaultProfileKey: req.household!.defaultProfileKey,
        mode: normalizedMode,
      },
      household: {
        allowedProfileKeys: req.household!.allowedProfileKeys,
        defaultProfileKey: req.household!.defaultProfileKey,
        mode: normalizedMode,
      },
      ...data,
    });
  } catch (error: unknown) {
    console.error('GET /api/state error:', error);
    res.status(500).json({ error: 'Unable to load synced household records right now.' });
  }
});

app.post('/api/profiles/:profileKey', requireAuth, async (req: AuthRequest, res) => {
  try {
    const profileKey = parseProfileKey(req.params.profileKey);
    if (!profileKey) {
      res.status(400).json({ error: 'Invalid profile key.' });
      return;
    }
    if (!enforceProfileWriteAccess(req, res, profileKey)) return;

    const validated = validateProfilePayload((req.body ?? {}) as Record<string, unknown>);
    if (!validated.ok) {
      res.status(400).json({ error: validated.error });
      return;
    }

    const householdUser = await resolveHouseholdDbUser(req);
    const saved = await upsertHouseholdProfile(householdUser.id, profileKey, validated.data);
    res.json({ profile: saved });
  } catch (error: unknown) {
    console.error('POST /api/profiles error:', error);
    res.status(500).json({ error: 'Unable to save profile changes right now.' });
  }
});

app.post('/api/workouts', requireAuth, async (req: AuthRequest, res) => {
  try {
    const validated = validateWorkoutPayload((req.body ?? {}) as Record<string, unknown>);
    if (!validated.ok) {
      res.status(400).json({ error: validated.error });
      return;
    }
    if (!enforceProfileWriteAccess(req, res, validated.data.profileKey)) return;

    const householdUser = await resolveHouseholdDbUser(req);
    const saved = await insertWorkoutLog(householdUser.id, validated.data);
    res.status(201).json({ workout: saved });
  } catch (error: unknown) {
    console.error('POST /api/workouts error:', error);
    res.status(500).json({ error: 'Unable to save workout log right now.' });
  }
});

app.post('/api/meals', requireAuth, async (req: AuthRequest, res) => {
  try {
    const validated = validateMealPayload((req.body ?? {}) as Record<string, unknown>);
    if (!validated.ok) {
      res.status(400).json({ error: validated.error });
      return;
    }
    if (!enforceProfileWriteAccess(req, res, validated.data.profileKey)) return;

    const householdUser = await resolveHouseholdDbUser(req);
    const saved = await insertMealLog(householdUser.id, validated.data);
    res.status(201).json({ meal: saved });
  } catch (error: unknown) {
    console.error('POST /api/meals error:', error);
    res.status(500).json({ error: 'Unable to save meal entry right now.' });
  }
});

app.delete('/api/meals/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const mealId = Number(req.params.id);
    if (!Number.isInteger(mealId) || mealId <= 0) {
      res.status(400).json({ error: 'Invalid meal ID.' });
      return;
    }
    const householdUser = await resolveHouseholdDbUser(req);
    const removed = await deleteMealLog(
      householdUser.id,
      mealId,
      req.household!.allowedProfileKeys,
    );
    if (!removed) {
      res.status(404).json({ error: 'Meal entry not found or not editable by this account.' });
      return;
    }
    res.json({ deleted: true });
  } catch (error: unknown) {
    console.error('DELETE /api/meals error:', error);
    res.status(500).json({ error: 'Unable to remove meal entry right now.' });
  }
});

app.post('/api/club-bookings', requireAuth, async (req: AuthRequest, res) => {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const validated = validateClubPlanPayload(body);
    if (!validated.ok) {
      res.status(400).json({ error: validated.error });
      return;
    }
    if (!enforceProfileWriteAccess(req, res, validated.data.profileKey)) return;

    const householdUser = await resolveHouseholdDbUser(req);
    const removeRequested = body.action === 'remove';
    const result = await toggleClubBookingRow(householdUser.id, validated.data, removeRequested);
    res.json(result);
  } catch (error: unknown) {
    console.error('POST /api/club-bookings error:', error);
    res.status(500).json({ error: 'Unable to update class plan right now.' });
  }
});

app.post('/api/community-photos', requireAuth, async (req: AuthRequest, res) => {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const profileKey = parseProfileKey(body.profileKey);
    const caption = typeof body.caption === 'string' ? body.caption.trim() : '';
    const imageData = body.imageData;

    if (!profileKey) {
      res.status(400).json({ error: 'Valid profileKey is required.' });
      return;
    }
    if (!enforceProfileWriteAccess(req, res, profileKey)) return;
    if (!caption || caption.length > 280) {
      res.status(400).json({ error: 'Caption is required (up to 280 characters).' });
      return;
    }
    if (!isSafeImageDataOrAsset(imageData)) {
      res.status(400).json({ error: 'Please upload a valid JPEG, PNG, or WebP photo.' });
      return;
    }

    const householdUser = await resolveHouseholdDbUser(req);
    const saved = await insertCommunityPhoto(householdUser.id, {
      profileKey,
      authorName: String(body.authorName || 'Gymie Member').trim().slice(0, 60),
      caption,
      imageData,
      tag: String(body.tag || 'Training').trim().slice(0, 40),
    });
    res.status(201).json({ photo: saved });
  } catch (error: unknown) {
    console.error('POST /api/community-photos error:', error);
    res.status(500).json({ error: 'Unable to publish household photo right now.' });
  }
});

app.post('/api/community-photos/:id/like', requireAuth, async (req: AuthRequest, res) => {
  try {
    const photoId = Number(req.params.id);
    if (!Number.isInteger(photoId) || photoId <= 0) {
      res.status(400).json({ error: 'Invalid photo ID.' });
      return;
    }
    const householdUser = await resolveHouseholdDbUser(req);
    const updated = await incrementPhotoLike(householdUser.id, photoId);
    if (!updated) {
      res.status(404).json({ error: 'Photo not found.' });
      return;
    }
    res.json({ photo: updated });
  } catch (error: unknown) {
    console.error('POST /api/community-photos/:id/like error:', error);
    res.status(500).json({ error: 'Unable to update photo applause right now.' });
  }
});

app.post('/api/custom-exercises', requireAuth, async (req: AuthRequest, res) => {
  try {
    const validated = validateCustomExercisePayload((req.body ?? {}) as Record<string, unknown>);
    if (!validated.ok) {
      res.status(400).json({ error: validated.error });
      return;
    }
    const householdUser = await resolveHouseholdDbUser(req);
    const saved = await insertCustomExercise(householdUser.id, validated.data);
    res.status(201).json({ exercise: saved });
  } catch (error: unknown) {
    console.error('POST /api/custom-exercises error:', error);
    res.status(500).json({ error: 'Unable to save custom exercise right now.' });
  }
});

app.post('/api/trail-sessions', requireAuth, async (req: AuthRequest, res) => {
  try {
    const validated = validateTrailSessionPayload((req.body ?? {}) as Record<string, unknown>);
    if (!validated.ok) {
      res.status(400).json({ error: validated.error });
      return;
    }
    if (!enforceProfileWriteAccess(req, res, validated.data.profileKey)) return;

    const householdUser = await resolveHouseholdDbUser(req);
    const saved = await insertTrailSession(householdUser.id, validated.data);
    res.status(201).json({ session: saved });
  } catch (error: unknown) {
    console.error('POST /api/trail-sessions error:', error);
    res.status(500).json({ error: 'Unable to log trail session right now.' });
  }
});

// Live Open Food Facts SA Barcode Lookup with curated SA preset fallback
const SA_BARCODE_PRESETS: Record<
  string,
  { name: string; brand: string; serving: string; calories: number; protein: number; carbs: number; fats: number }
> = {
  '6009544914457': {
    name: 'USN BlueLab 100% Whey (1 Scoop)',
    brand: 'USN South Africa',
    serving: '34 g',
    calories: 136,
    protein: 26,
    carbs: 3,
    fats: 2,
  },
  '6001059001122': {
    name: 'Jungle Oats High-Protein Rooibos Bowl',
    brand: 'Jungle South Africa',
    serving: '1 bowl (50 g dry)',
    calories: 410,
    protein: 31,
    carbs: 54,
    fats: 8,
  },
  '6009678810123': {
    name: 'Lean Beef Biltong (60 g) & Crisp Apple',
    brand: 'SA Grab & Go',
    serving: '60 g + 1 apple',
    calories: 245,
    protein: 33,
    carbs: 21,
    fats: 4,
  },
};

app.get('/api/nutrition/barcode/:code', barcodeRateLimiter, async (req, res) => {
  const code = validateBarcode(req.params.code);
  if (!code) {
    res.status(400).json({ error: 'Enter a valid numeric barcode (6–14 digits).' });
    return;
  }

  const preset = SA_BARCODE_PRESETS[code];

  try {
    const response = await fetch(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json`, {
      headers: { 'User-Agent': 'Gymie-Personal-OS/14.1' },
      signal: AbortSignal.timeout(4500),
    });
    if (response.ok) {
      const payload = (await response.json()) as {
        status?: number;
        product?: {
          product_name?: string;
          brands?: string;
          serving_size?: string;
          nutriments?: Record<string, number>;
        };
      };

      if (payload.status === 1 && payload.product) {
        const n = payload.product.nutriments ?? {};
        res.json({
          barcode: code,
          name: payload.product.product_name || 'Scanned SA Product',
          brand: payload.product.brands || 'Open Food Facts SA',
          serving: payload.product.serving_size || '100 g',
          calories: Math.round(n['energy-kcal_serving'] ?? n['energy-kcal_100g'] ?? 180),
          protein: Math.round(n['proteins_serving'] ?? n['proteins_100g'] ?? 10),
          carbs: Math.round(n['carbohydrates_serving'] ?? n['carbohydrates_100g'] ?? 20),
          fats: Math.round(n['fat_serving'] ?? n['fat_100g'] ?? 6),
        });
        return;
      }
    }

    if (preset) {
      res.json({ barcode: code, ...preset });
      return;
    }

    res.status(404).json({ error: 'Barcode not found in Open Food Facts SA.' });
  } catch (error) {
    if (preset) {
      res.json({ barcode: code, ...preset });
      return;
    }
    console.error('Open Food Facts lookup failed:', error);
    res.status(502).json({ error: 'Could not reach Open Food Facts right now. Try again or log manually.' });
  }
});

// Server-Side Gemini AI Coach Hub (Protected to authorised household members)
app.post('/api/ai/coach', requireAuth, aiRateLimiter, async (req: AuthRequest, res) => {
  try {
    if (!ai || !process.env.GEMINI_MODEL) {
      res.status(503).json({ error: 'Gemini AI key is not configured in Settings > Secrets.' });
      return;
    }

    const { coachId = 'hub', question, profileName, goal } = req.body ?? {};
    if (!question || typeof question !== 'string' || !question.trim()) {
      res.status(400).json({ error: 'Please enter a coaching question.' });
      return;
    }

    const safeCoachId = Object.prototype.hasOwnProperty.call(COACH_INSTRUCTIONS, String(coachId))
      ? String(coachId)
      : 'hub';
    const sysInstruction = COACH_INSTRUCTIONS[safeCoachId];
    const cleanQuestion = question.trim().slice(0, 600);
    const cleanName = String(profileName || 'Member').trim().slice(0, 40);
    const cleanGoal = String(goal || 'Strength & Consistency').trim().slice(0, 100);

    const contextPrompt = `Member: ${cleanName} | Goal: ${cleanGoal} | Location: Johannesburg South, SA.\n\nQuestion: ${cleanQuestion}\n\nKeep the answer evidence-based, metric (kg, km), clear, structured in short paragraphs or bullet points, under 220 words. Never prescribe diets or workouts by blood type.`;

    const interaction = await ai.interactions.create({
      model: process.env.GEMINI_MODEL,
      input: contextPrompt,
      system_instruction: sysInstruction,
      generation_config: { thinking_level: 'low' },
      store: false,
    });

    const answer = interaction.output_text?.trim();
    if (!answer) {
      res.status(502).json({ error: 'Coach returned an empty reply. Please try again.' });
      return;
    }

    res.json({ answer, coachId: safeCoachId });
  } catch (error: unknown) {
    console.error('POST /api/ai/coach error:', error);
    res.status(500).json({ error: 'Unable to reach AI Coach right now. Please try again shortly.' });
  }
});

// Server-Side Gemini Multimodal Snap Meal Photo Analyser (Protected to authorised household members)
app.post('/api/ai/analyze-meal', requireAuth, aiRateLimiter, async (req: AuthRequest, res) => {
  try {
    if (!ai || !process.env.GEMINI_MODEL) {
      res.status(503).json({ error: 'Gemini AI key is not configured in Settings > Secrets.' });
      return;
    }

    const { imageBase64, mimeType = 'image/jpeg', note = '' } = req.body ?? {};
    if (!imageBase64 || typeof imageBase64 !== 'string') {
      res.status(400).json({ error: 'Please upload or capture a meal photo first.' });
      return;
    }
    const safeMime = ALLOWED_IMAGE_MIMES.has(String(mimeType)) ? String(mimeType) : 'image/jpeg';
    const cleanBase64 = imageBase64.includes(',') ? imageBase64.split(',')[1] : imageBase64;
    if (!cleanBase64 || cleanBase64.length > 5_000_000) {
      res.status(400).json({ error: 'Meal photo is too large or invalid. Please choose a smaller image.' });
      return;
    }
    const cleanNote = String(note || '').trim().slice(0, 200);

    const interaction = await ai.interactions.create({
      model: process.env.GEMINI_MODEL,
      input: [
        {
          type: 'image',
          mime_type: safeMime,
          data: cleanBase64,
        },
        {
          type: 'text',
          text: `Estimate the meal name and realistic South African portion macronutrients from this photo. ${cleanNote ? `Additional user note: ${cleanNote}` : ''}`,
        },
      ],
      system_instruction:
        'You are Dr. Ndlovu, an evidence-based sports nutritionist. Return accurate realistic macro estimates as strict JSON. Never reference blood type.',
      generation_config: { thinking_level: 'low' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            name: { type: 'string', description: 'Short descriptive meal name.' },
            calories: { type: 'integer', description: 'Estimated total kcal.' },
            protein: { type: 'integer', description: 'Estimated protein in grams.' },
            carbs: { type: 'integer', description: 'Estimated carbohydrates in grams.' },
            fats: { type: 'integer', description: 'Estimated fats in grams.' },
            coachingNote: { type: 'string', description: 'One short evidence-based UK/SA English nutrition tip.' },
          },
          required: ['name', 'calories', 'protein', 'carbs', 'fats', 'coachingNote'],
        },
      },
      store: false,
    });

    const parsed = JSON.parse(interaction.output_text?.trim() || '{}');
    res.json(parsed);
  } catch (error: unknown) {
    console.error('POST /api/ai/analyze-meal error:', error);
    res.status(500).json({ error: 'Unable to analyse meal photo right now. You can log from the Counter instead.' });
  }
});

// Server-Side Weekly AI Coach Journal Article Refresh (Protected to authorised household members)
app.post('/api/ai/refresh-journal', requireAuth, aiRateLimiter, async (req: AuthRequest, res) => {
  try {
    if (!ai || !process.env.GEMINI_MODEL) {
      res.status(503).json({ error: 'Gemini AI key is not configured in Settings > Secrets.' });
      return;
    }

    const rawCategory = String(req.body?.category ?? 'smoothies');
    const category = ALLOWED_JOURNAL_CATEGORIES.has(rawCategory) ? rawCategory : 'smoothies';
    const topicPrompt =
      category === 'blood_types'
        ? 'evidence-based sports nutrition, protein targets (1.6–2.2 g/kg), digestion comfort, and why food preference beats blood-type diets'
        : category;

    const interaction = await ai.interactions.create({
      model: process.env.GEMINI_MODEL,
      input: `Write a fresh, Johannesburg-localised weekly fitness coaching journal article for topic "${topicPrompt}" tailored for a South African couple using metric units (kg, km, ml). Mention real local context (Woolworths, Checkers, Virgin Active, Klipriviersberg, Emmarentia, Kauai, rooibos, lean biltong where relevant). Never prescribe diets or training by blood type.`,
      system_instruction: 'Write concise, evidence-based editorial sports coaching in South African / UK English. Return strict JSON.',
      generation_config: { thinking_level: 'low' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            summary: { type: 'string' },
            readTime: { type: 'string' },
            highlights: { type: 'array', items: { type: 'string' } },
            body: { type: 'array', items: { type: 'string' } },
          },
          required: ['title', 'summary', 'readTime', 'highlights', 'body'],
        },
      },
      store: false,
    });

    const parsed = JSON.parse(interaction.output_text?.trim() || '{}');
    res.json({
      id: `ai-${category}-${Date.now()}`,
      category,
      weekLabel: 'AI Fresh Edition',
      ...parsed,
    });
  } catch (error: unknown) {
    console.error('POST /api/ai/refresh-journal error:', error);
    res.status(500).json({ error: 'Unable to refresh journal article right now.' });
  }
});

async function startServer() {
  const httpServer = http.createServer(app);
  const distPath = path.resolve(__dirname, 'dist');
  app.use(express.static(distPath, {dotfiles: 'deny'}));
  app.get('/api/*', (_req, res) => res.status(404).json({error:'Unknown endpoint.'}));

  const port = Number(process.env.PORT || 3000);
  httpServer.listen(port, process.env.BIND_ADDRESS || '127.0.0.1', () => {
    console.log(`Gymie server listening on port ${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Gymie server:', err);
  process.exit(1);
});
