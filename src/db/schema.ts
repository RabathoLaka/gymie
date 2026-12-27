// src/db/schema.ts
import { relations, sql } from 'drizzle-orm';
import {
  check,
  date,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  real,
  serial,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name').notNull().default('Gymie Member'),
  createdAt: timestamp('created_at').defaultNow(),
});

export const householdProfiles = pgTable('household_profiles', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id)
    .notNull(),
  profileKey: text('profile_key').notNull(), // 'male' | 'female'
  name: text('name').notNull(),
  goal: text('goal').notNull(),
  bloodType: text('blood_type').notNull().default('O'),
  targetCalories: integer('target_calories').notNull().default(2200),
  targetProtein: integer('target_protein').notNull().default(150),
  targetCarbs: integer('target_carbs').notNull().default(220),
  targetFats: integer('target_fats').notNull().default(70),
  vitalityPoints: integer('vitality_points').notNull().default(0),
  vitalityGoal: integer('vitality_goal').notNull().default(900),
  weeklyWorkouts: integer('weekly_workouts').notNull().default(0),
  weeklyKm: real('weekly_km').notNull().default(0),
  streakDays: integer('streak_days').notNull().default(0),
  clubBranch: text('club_branch').notNull().default('Local Gym'),
  clubMemberId: text('club_member_id').notNull().default(''),
  updatedAt: timestamp('updated_at').defaultNow(),
  targetFibre: integer('target_fibre').notNull().default(30),
  ageYears: integer('age_years'),
  heightCm: integer('height_cm'),
  bodyWeightKg: real('body_weight_kg'),
  sexOption: text('sex_option').notNull().default('unspecified'),
  activityLevel: text('activity_level').notNull().default('moderate'),
  experienceLevel: text('experience_level').notNull().default('beginner'),
  equipment: text('equipment').notNull().default('full_gym'),
  weeklyDaysTarget: integer('weekly_days_target').notNull().default(4),
});

export const workoutLogs = pgTable('workout_logs', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id)
    .notNull(),
  profileKey: text('profile_key').notNull(),
  title: text('title').notNull(),
  category: text('category').notNull(),
  durationMin: integer('duration_min').notNull(),
  caloriesBurned: integer('calories_burned').notNull(),
  totalVolumeKg: integer('total_volume_kg').notNull().default(0),
  setsCompleted: integer('sets_completed').notNull().default(0),
  vitalityAwarded: integer('vitality_awarded').notNull().default(100),
  notes: text('notes').notNull().default(''),
  loggedDate: text('logged_date').notNull(),
  createdAt: timestamp('created_at').defaultNow(),
});

export const mealLogs = pgTable('meal_logs', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id)
    .notNull(),
  profileKey: text('profile_key').notNull(),
  name: text('name').notNull(),
  source: text('source').notNull().default('counter'),
  calories: integer('calories').notNull(),
  protein: integer('protein').notNull(),
  carbs: integer('carbs').notNull(),
  fats: integer('fats').notNull(),
  mealSlot: text('meal_slot').notNull().default('Meal'),
  loggedDate: text('logged_date').notNull(),
  createdAt: timestamp('created_at').defaultNow(),
  fibreG: integer('fibre_g').notNull().default(0),
});

export const clubBookings = pgTable('club_bookings', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id)
    .notNull(),
  profileKey: text('profile_key').notNull(),
  classId: text('class_id').notNull(),
  classTitle: text('class_title').notNull(),
  clubBrand: text('club_brand').notNull(),
  dayLabel: text('day_label').notNull(),
  timeLabel: text('time_label').notNull(),
  instructor: text('instructor').notNull(),
  status: text('status').notNull().default('booked'), // 'booked' | 'waitlist'
  createdAt: timestamp('created_at').defaultNow(),
});

export const communityPhotos = pgTable('community_photos', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id)
    .notNull(),
  profileKey: text('profile_key').notNull(),
  authorName: text('author_name').notNull(),
  caption: text('caption').notNull(),
  imageData: text('image_data').notNull(),
  tag: text('tag').notNull().default('Training'),
  likes: integer('likes').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow(),
});

export const customExercises = pgTable('custom_exercises', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id)
    .notNull(),
  name: text('name').notNull(),
  muscleGroup: text('muscle_group').notNull(),
  equipment: text('equipment').notNull(),
  category: text('category').notNull(),
  defaultSets: integer('default_sets').notNull().default(4),
  defaultReps: text('default_reps').notNull().default('10-12'),
  cue: text('cue').notNull().default('Controlled eccentric with strong brace.'),
  createdAt: timestamp('created_at').defaultNow(),
});

export const trailSessions = pgTable('trail_sessions', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id)
    .notNull(),
  profileKey: text('profile_key').notNull(),
  trailId: text('trail_id').notNull(),
  trailName: text('trail_name').notNull(),
  activityType: text('activity_type').notNull(),
  distanceKm: real('distance_km').notNull(),
  durationMin: integer('duration_min').notNull(),
  caloriesBurned: integer('calories_burned').notNull(),
  avgPace: text('avg_pace').notNull(),
  loggedDate: text('logged_date').notNull(),
  createdAt: timestamp('created_at').defaultNow(),
});

export const usersRelations = relations(users, ({ many }) => ({
  householdProfiles: many(householdProfiles),
  workoutLogs: many(workoutLogs),
  mealLogs: many(mealLogs),
  clubBookings: many(clubBookings),
  communityPhotos: many(communityPhotos),
  customExercises: many(customExercises),
  trailSessions: many(trailSessions),
}));

// Isolated user workspaces. Firebase identities only. Legacy account columns remain for data retention.
export const accounts = pgTable('gymie_accounts', {
  uid: text('uid').primaryKey(),
  username: text('username').unique(),
  email: text('email').unique(),
  passwordHash: text('password_hash'),
  displayName: text('display_name'),
  revision: integer('revision').notNull().default(0),
  snapshot: jsonb('snapshot'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const challengeGroups = pgTable(
  'gymie_groups',
  {
    id: uuid('id').primaryKey(),
    owner: text('owner')
      .notNull()
      .references(() => accounts.uid, { onDelete: 'cascade' }),
    invitation: uuid('invitation').unique(),
    title: text('title').notNull(),
    metric: text('metric').notNull(),
    target: integer('target').notNull(),
    starts: date('starts').notNull(),
    ends: date('ends').notNull(),
  },
  (t) => [
    check('gymie_groups_metric_check', sql`${t.metric} IN ('sessions','distance','recovery')`),
    check('gymie_groups_target_check', sql`${t.target} BETWEEN 1 AND 9999`),
    check('gymie_groups_ends_check', sql`${t.ends} >= ${t.starts}`),
  ],
);

export const challengeMembers = pgTable(
  'gymie_members',
  {
    groupId: uuid('group_id')
      .notNull()
      .references(() => challengeGroups.id, { onDelete: 'cascade' }),
    uid: text('uid')
      .notNull()
      .references(() => accounts.uid, { onDelete: 'cascade' }),
    alias: text('alias'),
    progress: real('progress'),
    milestone: text('milestone'),
  },
  (t) => [primaryKey({ columns: [t.groupId, t.uid] })],
);
