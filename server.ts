import {installLegacyRoutes} from './src/db/legacyRoutes.ts';
import {installMusicRoutes} from './src/db/musicRoutes.ts';
import {installPushRoutes} from './src/db/pushRoutes.ts';
import {parseAgentRole,sanitizeProposedActions,type CoachingCatalogRef} from './src/utils/coachingTeam.ts';
import {installAccountRoutes} from './src/db/accountRoutes.ts';
import {getWebConfig} from './src/lib/firebase-admin.ts';
import {issueTrainerToken} from './src/trainerRoute.ts';
// server.ts
import express from 'express';
import cookieParser from 'cookie-parser';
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
app.use(cookieParser());

// Security response headers (keep frameable inside AI Studio preview)
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(self), geolocation=(self), microphone=(self)');
  next();
});

// Tight default JSON body cap; larger limit reserved only for image upload endpoints
const smallJson = express.json({ limit: '256kb' });
const mediaJson = express.json({ limit: '6mb' });

app.use((req, res, next) => {
  if (req.path === '/api/account/snapshot' || req.path === '/api/community-photos' || req.path === '/api/ai/analyze-meal') {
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
const DEFAULT_GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
const ALLOW_PERSONAL_AI_CONTEXT = process.env.GEMINI_PRIVATE_DATA_APPROVED === 'true';

const COACH_INSTRUCTIONS: Record<string, string> = {
  thabo:
    'You are Coach Thabo, a South African Strength & Hypertrophy specialist in Johannesburg. Give concise, practical South African / UK-English coaching with sets, reps, RPE/effort cues, and gym equipment guidance. Use metric units (kg, km, m).',
  lerato:
    'You are Coach Lerato, a South African HIIT, interval S&C, SLAB Boxing, and HYROX conditioning coach in Johannesburg (1,753m altitude). Give sharp, structured interval blocks and pacing cues in South African / UK English using metric units.',
  maya:
    'You are Coach Maya, a Mobility, Heated Pilates, and Contrast Recovery specialist in Johannesburg. Give clear breathing cues, warm-up/stretch timings, and Sauna/Cold Plunge guidance in South African / UK English.',
  ndlovu:
    'You are a fitness education assistant specialising in evidence-based South African nutrition (Woolworths, Checkers, Kauai, USN, lean biltong, rooibos). Base recommendations strictly on energy balance, 1.6–2.2 g/kg protein, fibre, hydration, and personal food preference—never prescribe diets or training splits by blood type. Write in crisp South African / UK English using metric units.',
  hub:
    'You are the Gymie coach team. Give concise, actionable, evidence-based South African / UK-English guidance using metric units. Never prescribe diets or training by blood type.',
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
  const client = getWebConfig();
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
    console.error('GET /api/state error:');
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
    console.error('POST /api/profiles error:');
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
    console.error('POST /api/workouts error:');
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
    console.error('POST /api/meals error:');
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
    console.error('DELETE /api/meals error:');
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
    console.error('POST /api/club-bookings error:');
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
    console.error('POST /api/community-photos error:');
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
    console.error('POST /api/community-photos/:id/like error:');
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
    console.error('POST /api/custom-exercises error:');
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
    console.error('POST /api/trail-sessions error:');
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
    if (!ai) {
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
      model: DEFAULT_GEMINI_MODEL,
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
    console.error('POST /api/ai/coach error:');
    res.status(500).json({ error: 'Unable to reach AI Coach right now. Please try again shortly.' });
  }
});

// Server-Side Gemini Multimodal Snap Meal Photo Analyser (Protected to authorised household members)
app.post('/api/ai/analyze-meal', requireAuth, aiRateLimiter, async (req: AuthRequest, res) => {
  try {
    if (!ai) {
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
      model: DEFAULT_GEMINI_MODEL,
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
    console.error('POST /api/ai/analyze-meal error:');
    res.status(500).json({ error: 'Unable to analyse meal photo right now. You can log from the Counter instead.' });
  }
});

// Server-Side Weekly AI Coach Journal Article Refresh (Protected to authorised household members)
app.post('/api/ai/refresh-journal', requireAuth, aiRateLimiter, async (req: AuthRequest, res) => {
  try {
    if (!ai) {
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
      model: DEFAULT_GEMINI_MODEL,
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
    console.error('POST /api/ai/refresh-journal error:');
    res.status(500).json({ error: 'Unable to refresh journal article right now.' });
  }
});

installAccountRoutes(app,createRateLimiter);
installPushRoutes(app,createRateLimiter);
installMusicRoutes(app,createRateLimiter);
installLegacyRoutes(app,createRateLimiter);
app.post('/api/ai/live-token', requireAuth, aiRateLimiter, issueTrainerToken);
function sanitizeCoachingCatalog(raw: unknown): CoachingCatalogRef[] {
  if (!Array.isArray(raw)) return [];
  const out: CoachingCatalogRef[] = [];
  for (const item of raw.slice(0, 80)) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const id = typeof rec.id === 'string' ? rec.id.trim().slice(0, 48) : '';
    const name = typeof rec.name === 'string' ? rec.name.trim().slice(0, 80) : '';
    if (!id || !name) continue;
    out.push({
      id,
      name,
      muscleGroup: String(rec.muscleGroup || 'Full Body').trim().slice(0, 48),
      equipment: String(rec.equipment || 'Bodyweight').trim().slice(0, 48),
      hasCodexVideo: Boolean(rec.hasCodexVideo),
    });
  }
  return out;
}

function sanitizeCoachingContext(raw: unknown) {
  const ctx = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const profileObj =
    ctx.profile && typeof ctx.profile === 'object' ? (ctx.profile as Record<string, unknown>) : {};
  const macrosObj =
    ctx.todayMacros && typeof ctx.todayMacros === 'object'
      ? (ctx.todayMacros as Record<string, unknown>)
      : {};
  const activeObj =
    ctx.activeWorkout && typeof ctx.activeWorkout === 'object'
      ? (ctx.activeWorkout as Record<string, unknown>)
      : null;

  const finite=(value:unknown)=>typeof value==='number'&&Number.isFinite(value)&&value>=0?value:null;
  const trends = ctx.trends && typeof ctx.trends==='object'?ctx.trends as Record<string,unknown>:{};
  const safeCatalog = sanitizeCoachingCatalog(ctx.catalog);

  const safeMemories = Array.isArray(ctx.memories)
    ? ctx.memories.slice(0, 20).map((m) => {
        const rec = m && typeof m === 'object' ? (m as Record<string, unknown>) : {};
        return {
          category: String(rec.category || 'preference').slice(0, 20),
          note: String(rec.note || '').trim().slice(0, 180),
        };
      })
    : [];

  const safeWorkouts = Array.isArray(ctx.recentWorkouts)
    ? ctx.recentWorkouts.slice(0, 12).map((w) => {
        const rec = w && typeof w === 'object' ? (w as Record<string, unknown>) : {};
        return {
          title: String(rec.title || 'Workout').trim().slice(0, 80),
          date: String(rec.date || '').slice(0, 20),
          durationMin: Number(rec.durationMin) || 0,
          setsCompleted: Number(rec.setsCompleted) || 0,
          totalVolumeKg: Number(rec.totalVolumeKg) || 0,
          notes: String(rec.notes || '').trim().slice(0, 180),
        };
      })
    : [];

  const safeWeights = Array.isArray(ctx.workingWeights)
    ? ctx.workingWeights.slice(0, 15).map((r) => {
        const rec = r && typeof r === 'object' ? (r as Record<string, unknown>) : {};
        return {
          exerciseId: String(rec.exerciseId || '').trim().slice(0, 48),
          exerciseName: String(rec.exerciseName || '').trim().slice(0, 80),
          weightKg: Number(rec.weightKg) || 0,
          reps: Number(rec.reps) || 0,
          effort: String(rec.effort || 'Solid').slice(0, 16),
        };
      })
    : [];

  const safeSplit = Array.isArray(ctx.weeklySplit)
    ? ctx.weeklySplit.slice(0, 7).map((d) => {
        const rec = d && typeof d === 'object' ? (d as Record<string, unknown>) : {};
        return {
          day: String(rec.day || '').slice(0, 12),
          title: String(rec.title || '').trim().slice(0, 60),
          focus: String(rec.focus || '').trim().slice(0, 80),
        };
      })
    : [];

  const safeActiveWorkout = activeObj
    ? {
        title: String(activeObj.title || 'Active Session').trim().slice(0, 80),
        currentExerciseId: String(activeObj.currentExerciseId || '').trim().slice(0, 48),
        currentExerciseName: String(activeObj.currentExerciseName || '').trim().slice(0, 80),
        currentMuscleGroup: String(activeObj.currentMuscleGroup || '').trim().slice(0, 48),
        currentEquipment: String(activeObj.currentEquipment || '').trim().slice(0, 48),
        activeSetNumber: Number(activeObj.activeSetNumber) || 1,
        totalSetsForExercise: Number(activeObj.totalSetsForExercise) || 3,
        plannedWeightKg: Number(activeObj.plannedWeightKg) || 0,
        plannedReps: Number(activeObj.plannedReps) || 10,
      }
    : null;

  return {
    safeCatalog,
    safeActiveWorkout,
    compactContext: {
      trends:Object.fromEntries(['steps','sleepHours','restingHeartRate','activeEnergy'].map(k=>[k,finite(trends[k])])),
      profile: {
        goal: String(profileObj.goal || '').trim().slice(0, 100),
        targetCalories: finite(profileObj.targetCalories),
        targetProtein: finite(profileObj.targetProtein),
        weeklyWorkouts: finite(profileObj.weeklyWorkouts),
        weeklyKm: finite(profileObj.weeklyKm),
        streakDays: finite(profileObj.streakDays),
      },
      todayMacros: {
        calories: finite(macrosObj.calories),
        protein: finite(macrosObj.protein),
      },
      activeWorkout: safeActiveWorkout,
      recentWorkouts: safeWorkouts,
      workingWeights: safeWeights,
      memories: safeMemories,
      weeklySplit: safeSplit,
      catalog: safeCatalog,
    },
  };
}

const PROPOSED_ACTION_SCHEMA = {
  type: 'object',
  properties: {
    type: {
      type: 'string',
      enum: [
        'log_active_set',
        'swap_active_exercise',
        'set_rest_timer',
        'save_memory',
        'update_weight_target',
        'update_nutrition_targets',
      ],
    },
    weightKg: { type: 'number', description: 'Used by log_active_set (kg).' },
    reps: { type: 'integer', description: 'Used by log_active_set.' },
    effort: {
      type: 'string',
      enum: ['Easy', 'Solid', 'Hard', 'Max'],
      description: 'Used by log_active_set.',
    },
    exerciseId: {
      type: 'string',
      description: 'Exact ID from context.catalog. Used by swap_active_exercise or update_weight_target.',
    },
    nextKg: { type: 'number', description: 'Used by update_weight_target (kg).' },
    seconds: { type: 'integer', description: 'Used by set_rest_timer (15-300).' },
    category: {
      type: 'string',
      enum: ['injury', 'preference', 'equipment', 'goal'],
      description: 'Used by save_memory.',
    },
    note: { type: 'string', description: 'Short factual note for save_memory.' },
    targetCalories: { type: 'integer', description: 'Used by update_nutrition_targets (1200-6000).' },
    targetProtein: { type: 'integer', description: 'Used by update_nutrition_targets (50-350 g).' },
    reason: { type: 'string', description: 'Brief evidence-based reason.' },
  },
  required: ['type'],
};

// Server-Side 4-Agent AI Personal Trainer Team (Orchestrator + Architect + Physio + Nutritionist)
app.post('/api/ai/coaching-team', requireAuth, aiRateLimiter, async (req: AuthRequest, res) => {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const rawMessage = typeof body.message === 'string' ? body.message.trim() : '';
    if (!rawMessage) {
      res.status(400).json({ error: 'Please enter a message or command for your Coaching Team.' });
      return;
    }
    const cleanMessage = rawMessage.slice(0, 800);
    const preferredRole =
      typeof body.preferredRole === 'string' && body.preferredRole !== 'auto'
        ? parseAgentRole(body.preferredRole)
        : 'auto';

    if (body.allowContext === true && !ALLOW_PERSONAL_AI_CONTEXT) {res.status(403).json({error:'Personal context is disabled on this server. Turn it off to ask a general question.'});return;}
    const { safeCatalog, safeActiveWorkout, compactContext } = sanitizeCoachingContext(ALLOW_PERSONAL_AI_CONTEXT && body.allowContext === true ? body.context : {catalog: (body.context as any)?.catalog});

    const systemInstruction = `You are the Gymie 4-Agent Personal Trainer Team grounded in credible published exercise and health research (ACSM resistance-training guidelines, CDC/WHO adult activity guidelines, NIH/NIDDK energy guidance, and USDA FoodData Central).
Roles:
- head_coach: Live session orchestrator. Handles mid-workout pivots, logging sets (log_active_set), rest timers (set_rest_timer), and general coaching.
- program_architect: Strength & hypertrophy progression. Analyses real logged sessions and working weights, proposes realistic +2.5 to +5 kg steps (update_weight_target).
- physio: Mobility, joint safety, and health/recovery education. Protects sore joints, saves injury/soreness memory notes (save_memory), and proposes safe mid-workout substitutions (swap_active_exercise) choosing STRICTLY an exact exerciseId from context.catalog (strongly prefer hasCodexVideo: true).
- nutritionist: Evidence-based sports nutrition using everyday groceries suited to context.regionHint when available. Adjusts kcal & protein targets (update_nutrition_targets) based on 1.6-2.2 g/kg protein, fibre, hydration, and real training load. NEVER prescribe diets or workouts by blood type, and NEVER assign moral value to food.

Rules:
1. Write concise, warm, actionable plain UK English using metric units (kg, km, m). Keep reply under 160 words and briefly cite the evidence source (e.g. ACSM, CDC, WHO, NIH) when answering health or recovery questions.
2. Educational boundary (§34): Keep all health and recovery guidance strictly educational — never claim clinical diagnosis or medical prescription. For sharp pain, chest pain, dizziness, numbness, or concerning symptoms, advise pausing exercise and seeking qualified medical care.
3. Never invent logged workouts, weights, heart rate, or PRs that are not present in the context JSON.
4. Only include items in "actions" when directly helpful and requested or clearly beneficial; for swap_active_exercise or update_weight_target, ONLY use an exact exerciseId from context.catalog.
5. Only emit log_active_set, swap_active_exercise, or set_rest_timer when context.activeWorkout is non-null.
6. Respect all saved injury/preference items in context.memories.
7. Return strict JSON matching the schema.`;

    const userPrompt = `Preferred specialist: ${preferredRole}
User message: "${cleanMessage}"

Real member context JSON:
${JSON.stringify(compactContext)}`;

    let rawText = '';

    // Optional server-side OpenAI / ChatGPT path if OPENAI_API_KEY is configured and requested (or Gemini unavailable)
    const useOpenAi =
      Boolean(process.env.OPENAI_API_KEY) && body.provider === 'openai';

    if (useOpenAi && process.env.OPENAI_API_KEY) {
      const openAiRes = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
        },
        body: JSON.stringify({
          model: process.env.OPENAI_MODEL || 'gpt-4o-mini',
          response_format: { type: 'json_object' },
          messages: [
            {
              role: 'system',
              content: `${systemInstruction}\nReturn JSON with keys: activeAgent ("head_coach"|"program_architect"|"physio"|"nutritionist"), routedNote (string), reply (string), actions (array).`,
            },
            { role: 'user', content: userPrompt },
          ],
        }),
        signal: AbortSignal.timeout(15000),
      });
      if (!openAiRes.ok) {
        res.status(502).json({ error: 'ChatGPT server integration could not respond right now.' });
        return;
      }
      const openAiJson = (await openAiRes.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      rawText = openAiJson.choices?.[0]?.message?.content?.trim() || '';
    } else {
      if (!ai || !process.env.GEMINI_API_KEY) {
        res.status(503).json({
          error: 'AI Coach key is not configured in Settings > Secrets. Use "Copy for ChatGPT" or Local Mode instead.',
        });
        return;
      }

      const interaction = await ai.interactions.create({
        model: process.env.GEMINI_MODEL || 'gemini-2.5-flash',
        input: userPrompt,
        system_instruction: systemInstruction,
        generation_config: { thinking_level: 'low' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              activeAgent: {
                type: 'string',
                enum: ['head_coach', 'program_architect', 'physio', 'nutritionist'],
              },
              routedNote: {
                type: 'string',
                description: 'Short 4-10 word routing line, e.g. "Routed to Physio for shoulder-safe swap".',
              },
              reply: {
                type: 'string',
                description: 'Clear, evidence-based coaching reply in plain UK English.',
              },
              actions: {
                type: 'array',
                items: PROPOSED_ACTION_SCHEMA,
              },
            },
            required: ['activeAgent', 'routedNote', 'reply', 'actions'],
          },
        },
        store: false,
      });
      rawText = interaction.output_text?.trim() || '';
    }

    if (!rawText) {
      res.status(502).json({ error: 'Coaching Team returned an empty reply. Please try again.' });
      return;
    }

    const parsed = JSON.parse(rawText) as Record<string, unknown>;
    const activeAgent = parseAgentRole(parsed.activeAgent);
    const routedNote = String(parsed.routedNote || 'Handled by Gymie Coaching Team')
      .trim()
      .slice(0, 120);
    const reply = String(parsed.reply || '').trim();
    if (!reply) {
      res.status(502).json({ error: 'Coaching Team returned an incomplete reply. Please try again.' });
      return;
    }

    const actions = sanitizeProposedActions(
      parsed.actions,
      safeCatalog,
      Boolean(safeActiveWorkout),
    );

    res.json({ activeAgent, routedNote, reply, actions });
  } catch (error: unknown) {
    console.error('POST /api/ai/coaching-team error:');
    res.status(500).json({ error: 'Unable to reach AI Coaching Team right now. Please try again.' });
  }
});

// Server-Side Multi-Specialist End-of-Week Review
app.post('/api/ai/weekly-review', requireAuth, aiRateLimiter, async (req: AuthRequest, res) => {
  try {
    if (!ai || !process.env.GEMINI_API_KEY) {
      res.status(503).json({ error: 'AI service key is not configured in Settings > Secrets.' });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    if (body.allowContext === true && !ALLOW_PERSONAL_AI_CONTEXT) {res.status(403).json({error:'Personal context is disabled on this server. Turn it off to ask a general question.'});return;}
    const { safeCatalog, compactContext } = sanitizeCoachingContext(ALLOW_PERSONAL_AI_CONTEXT && body.allowContext === true ? body.context : {catalog: (body.context as any)?.catalog});

    const systemInstruction = `You are the Gymie End-of-Week Coaching Review Panel (Program Architect, Physio & Recovery Specialist, and Sports Nutrition Analyst).
Analyse the member's real logged workouts, working weights, coaching memories, and today's food intake.
Rules:
1. Never invent workouts or lifts that are not in the JSON. If recentWorkouts is empty, acknowledge a clean slate honestly and propose an actionable first week.
2. Plain UK English, metric units (kg, km), evidence-based ONLY (never mention or prescribe by blood type).
3. Keep each specialist verdict crisp (2-3 sentences max).
4. Only include update_weight_target, update_nutrition_targets, or save_memory actions in "actions", using exact exerciseId values from context.catalog.
5. Return strict JSON matching the schema.`;

    const interaction = await ai.interactions.create({
      model: process.env.GEMINI_MODEL || 'gemini-2.5-flash',
      input: `Generate a personalised End-of-Week Coaching Review from this real member context:\n${JSON.stringify(compactContext)}`,
      system_instruction: systemInstruction,
      generation_config: { thinking_level: 'low' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            headline: { type: 'string', description: 'Short 6-12 word weekly summary headline.' },
            architectVerdict: { type: 'string', description: 'Program Architect analysis of volume and overload.' },
            physioVerdict: { type: 'string', description: 'Physio & Recovery assessment based on memories and load.' },
            nutritionVerdict: { type: 'string', description: 'Nutrition Analyst check of kcal/protein targets.' },
            nextWeekFocus: {
              type: 'array',
              items: { type: 'string' },
              description: '3 concrete priorities for next week.',
            },
            actions: {
              type: 'array',
              items: PROPOSED_ACTION_SCHEMA,
            },
          },
          required: [
            'headline',
            'architectVerdict',
            'physioVerdict',
            'nutritionVerdict',
            'nextWeekFocus',
            'actions',
          ],
        },
      },
      store: false,
    });

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      res.status(502).json({ error: 'Weekly Review returned an empty response. Please try again.' });
      return;
    }

    const parsed = JSON.parse(rawText) as Record<string, unknown>;
    const nextWeekFocus = Array.isArray(parsed.nextWeekFocus)
      ? parsed.nextWeekFocus
          .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
          .slice(0, 4)
          .map((x) => x.trim().slice(0, 160))
      : [];

    const actions = sanitizeProposedActions(parsed.actions, safeCatalog, false);

    res.json({
      generatedAtIso: new Date().toISOString(),
      source: 'ai',
      headline: String(parsed.headline || 'End-of-Week Coaching Review').trim().slice(0, 120),
      architectVerdict: String(parsed.architectVerdict || '').trim().slice(0, 500),
      physioVerdict: String(parsed.physioVerdict || '').trim().slice(0, 500),
      nutritionVerdict: String(parsed.nutritionVerdict || '').trim().slice(0, 500),
      nextWeekFocus,
      actions,
    });
  } catch (error: unknown) {
    console.error('POST /api/ai/weekly-review error:');
    res.status(500).json({ error: 'Unable to run AI Weekly Review right now. Please try again.' });
  }
});

// Server-Side @Gymie × ChatGPT Weekly Routine Builder (Protected to authorised household members)
app.post('/api/ai/build-routine', requireAuth, aiRateLimiter, async (req: AuthRequest, res) => {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const rawPrompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
    if (!rawPrompt) {
      res.status(400).json({ error: 'Please enter a routine request.' });
      return;
    }

    const cleanPrompt = rawPrompt.slice(0, 500);
    const safeCatalog = sanitizeCoachingCatalog(body.catalog);
    const allowedIds = new Set(safeCatalog.map((c) => c.id));
    const fallbackCodexIds = safeCatalog
      .filter((c) => c.hasCodexVideo)
      .map((c) => c.id);
    const profileObj =
      ALLOW_PERSONAL_AI_CONTEXT && body.allowContext === true && body.profile && typeof body.profile === 'object'
        ? (body.profile as Record<string, unknown>)
        : {};

    const dayMeta = [
      { dayIndex: 0, dayName: 'Monday', shortDay: 'Mon' },
      { dayIndex: 1, dayName: 'Tuesday', shortDay: 'Tue' },
      { dayIndex: 2, dayName: 'Wednesday', shortDay: 'Wed' },
      { dayIndex: 3, dayName: 'Thursday', shortDay: 'Thu' },
      { dayIndex: 4, dayName: 'Friday', shortDay: 'Fri' },
      { dayIndex: 5, dayName: 'Saturday', shortDay: 'Sat' },
      { dayIndex: 6, dayName: 'Sunday', shortDay: 'Sun' },
    ];

    const systemInstruction = `You are the @Gymie × ChatGPT Workout Routine Builder.
Create a realistic, well-balanced 7-day weekly workout plan (Monday to Sunday, dayIndex 0..6) including rest/recovery days, tailored to the user's request, experience level, and equipment.
Rules:
1. Write crisp plain UK English. Titles should be short and punchy (e.g., "Push Day", "Pull Day", "Leg Day", "Upper Day", "Rest & Mobility").
2. For each day's exerciseIds array, ONLY pick exact IDs from the provided catalog (strongly prefer hasCodexVideo: true). Training days should have 4–6 exerciseIds; rest/recovery days should set isRecovery: true and 1–2 mobility exerciseIds.
3. Return strict JSON matching the schema.`;

    const userPrompt = `Member: ${String(profileObj.name || 'Member').slice(0, 40)} | Goal: ${String(profileObj.goal || 'Build Muscle').slice(0, 80)} | Level: ${String(profileObj.experienceLevel || 'beginner').slice(0, 24)} | Equipment: ${String(profileObj.equipment || 'full_gym').slice(0, 24)} | Target days/week: ${Number(profileObj.weeklyDaysTarget) || 4}
Request: "${cleanPrompt}"
Catalog JSON:
${JSON.stringify(safeCatalog)}`;

    let rawText = '';
    const useOpenAi = Boolean(process.env.OPENAI_API_KEY) && body.provider === 'openai';

    if (useOpenAi && process.env.OPENAI_API_KEY) {
      const openAiRes = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
        },
        body: JSON.stringify({
          model: process.env.OPENAI_MODEL || 'gpt-4o-mini',
          response_format: { type: 'json_object' },
          messages: [
            {
              role: 'system',
              content: `${systemInstruction}\nReturn JSON with keys: headline (string), days (array of 7 objects with dayIndex 0..6, title, focus, durationMin, isRecovery, exerciseIds).`,
            },
            { role: 'user', content: userPrompt },
          ],
        }),
        signal: AbortSignal.timeout(15000),
      });
      if (openAiRes.ok) {
        const openAiJson = (await openAiRes.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        rawText = openAiJson.choices?.[0]?.message?.content?.trim() || '';
      }
    }

    if (!rawText) {
      if (!ai || !process.env.GEMINI_API_KEY) {
        res.status(503).json({ error: 'AI routine service is not configured in Settings > Secrets.' });
        return;
      }
      const interaction = await ai.interactions.create({
        model: process.env.GEMINI_MODEL || 'gemini-2.5-flash',
        input: userPrompt,
        system_instruction: systemInstruction,
        generation_config: { thinking_level: 'low' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              headline: { type: 'string' },
              days: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    dayIndex: { type: 'integer' },
                    title: { type: 'string' },
                    focus: { type: 'string' },
                    durationMin: { type: 'integer' },
                    isRecovery: { type: 'boolean' },
                    exerciseIds: { type: 'array', items: { type: 'string' } },
                  },
                  required: ['dayIndex', 'title', 'focus', 'durationMin', 'isRecovery', 'exerciseIds'],
                },
              },
            },
            required: ['headline', 'days'],
          },
        },
        store: false,
      });
      rawText = interaction.output_text?.trim() || '';
    }

    if (!rawText) {
      res.status(502).json({ error: 'Routine builder returned an empty response.' });
      return;
    }

    const parsed = JSON.parse(rawText) as {
      headline?: string;
      days?: Array<Record<string, unknown>>;
    };
    const rawDays = Array.isArray(parsed.days) ? parsed.days : [];
    const normalizedDays = dayMeta.map((meta) => {
      const found = rawDays.find((d) => Number(d.dayIndex) === meta.dayIndex) ?? rawDays[meta.dayIndex];
      const isRecovery = Boolean(found?.isRecovery);
      const validIds = Array.isArray(found?.exerciseIds)
        ? (found.exerciseIds as unknown[])
            .filter((id): id is string => typeof id === 'string' && allowedIds.has(id))
            .slice(0, 7)
        : [];
      const finalIds =
        validIds.length > 0
          ? validIds
          : fallbackCodexIds.slice(0, isRecovery ? 2 : 4);
      return {
        dayIndex: meta.dayIndex,
        dayName: meta.dayName,
        shortDay: meta.shortDay,
        title: String(found?.title || (isRecovery ? 'Rest & Mobility' : 'Full Body')).trim().slice(0, 48),
        focus: String(found?.focus || (isRecovery ? 'Active recovery' : 'Strength & form')).trim().slice(0, 80),
        durationMin: Math.min(120, Math.max(15, Number(found?.durationMin) || (isRecovery ? 20 : 45))),
        isRecovery,
        exerciseIds: finalIds,
      };
    });

    res.json({
      headline: String(parsed.headline || 'Your AI Weekly Routine with Rest Days').trim().slice(0, 90),
      days: normalizedDays,
    });
  } catch (error: unknown) {
    console.error('POST /api/ai/build-routine error:');
    res.status(500).json({ error: 'Unable to generate routine right now.' });
  }
});


async function startServer() {
  const httpServer = http.createServer(app);
  const distPath = path.resolve(__dirname, 'dist');
  app.use(express.static(distPath, {dotfiles: 'deny'}));
  app.get('/api/*', (_req, res) => res.status(404).json({error:'Unknown endpoint.'}));

  const port = Number(process.env.PORT || 3000);
  httpServer.listen(port, process.env.BIND_ADDRESS || (process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1'), () => {
    console.log(`Gymie server listening on port ${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Gymie server:', err);
  process.exit(1);
});
