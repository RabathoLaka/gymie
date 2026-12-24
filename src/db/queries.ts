// src/db/queries.ts
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  clubBookings,
  communityPhotos,
  customExercises,
  householdProfiles,
  mealLogs,
  trailSessions,
  users,
  workoutLogs,
} from './schema.ts';

export async function getOrCreateUser(uid: string, email: string, displayName?: string) {
  try {
    const result = await db
      .insert(users)
      .values({ uid, email, displayName: displayName || 'Gymie Member' })
      .onConflictDoUpdate({
        target: users.uid,
        set: { email, displayName: displayName || 'Gymie Member' },
      })
      .returning();
    return result[0];
  } catch (error) {
    console.error('Database user upsert failed:', error);
    throw new Error('Unable to sync member account right now.', { cause: error });
  }
}

export async function loadHouseholdState(userId: number) {
  try {
    const [profiles, workouts, meals, bookings, photos, exercises, trails] = await Promise.all([
      db.select().from(householdProfiles).where(eq(householdProfiles.userId, userId)),
      db.select().from(workoutLogs).where(eq(workoutLogs.userId, userId)).orderBy(desc(workoutLogs.createdAt)).limit(50),
      db.select().from(mealLogs).where(eq(mealLogs.userId, userId)).orderBy(desc(mealLogs.createdAt)).limit(80),
      db.select().from(clubBookings).where(eq(clubBookings.userId, userId)).orderBy(desc(clubBookings.createdAt)).limit(40),
      db.select().from(communityPhotos).where(eq(communityPhotos.userId, userId)).orderBy(desc(communityPhotos.createdAt)).limit(40),
      db.select().from(customExercises).where(eq(customExercises.userId, userId)).orderBy(desc(customExercises.createdAt)).limit(50),
      db.select().from(trailSessions).where(eq(trailSessions.userId, userId)).orderBy(desc(trailSessions.createdAt)).limit(40),
    ]);

    return { profiles, workouts, meals, bookings, photos, exercises, trails };
  } catch (error) {
    console.error('Failed to load household state:', error);
    throw new Error('Unable to load synced household records.', { cause: error });
  }
}

export async function upsertHouseholdProfile(
  userId: number,
  profileKey: string,
  payload: {
    name: string;
    goal: string;
    bloodType: string;
    targetCalories: number;
    targetProtein: number;
    targetCarbs: number;
    targetFats: number;
    vitalityPoints: number;
    vitalityGoal: number;
    weeklyWorkouts: number;
    weeklyKm: number;
    streakDays: number;
    clubBranch: string;
    clubMemberId: string;
  },
) {
  try {
    const existing = await db
      .select()
      .from(householdProfiles)
      .where(and(eq(householdProfiles.userId, userId), eq(householdProfiles.profileKey, profileKey)))
      .limit(1);

    if (existing.length > 0) {
      const updated = await db
        .update(householdProfiles)
        .set({ ...payload, updatedAt: new Date() })
        .where(eq(householdProfiles.id, existing[0].id))
        .returning();
      return updated[0];
    }

    const inserted = await db
      .insert(householdProfiles)
      .values({ userId, profileKey, ...payload })
      .returning();
    return inserted[0];
  } catch (error) {
    console.error('Profile upsert failed:', error);
    throw new Error('Unable to save profile changes.', { cause: error });
  }
}

export async function insertWorkoutLog(
  userId: number,
  payload: {
    profileKey: string;
    title: string;
    category: string;
    durationMin: number;
    caloriesBurned: number;
    totalVolumeKg: number;
    setsCompleted: number;
    vitalityAwarded: number;
    notes: string;
    loggedDate: string;
  },
) {
  try {
    const rows = await db.insert(workoutLogs).values({ userId, ...payload }).returning();
    return rows[0];
  } catch (error) {
    console.error('Workout insert failed:', error);
    throw new Error('Unable to save workout log.', { cause: error });
  }
}

export async function insertMealLog(
  userId: number,
  payload: {
    profileKey: string;
    name: string;
    source: string;
    calories: number;
    protein: number;
    carbs: number;
    fats: number;
    mealSlot: string;
    loggedDate: string;
  },
) {
  try {
    const rows = await db.insert(mealLogs).values({ userId, ...payload }).returning();
    return rows[0];
  } catch (error) {
    console.error('Meal insert failed:', error);
    throw new Error('Unable to save meal entry.', { cause: error });
  }
}

export async function deleteMealLog(
  userId: number,
  mealId: number,
  allowedProfileKeys: string[],
) {
  try {
    const deleted = await db
      .delete(mealLogs)
      .where(
        and(
          eq(mealLogs.id, mealId),
          eq(mealLogs.userId, userId),
          inArray(mealLogs.profileKey, allowedProfileKeys),
        ),
      )
      .returning({ id: mealLogs.id });
    return deleted.length > 0;
  } catch (error) {
    console.error('Meal delete failed:', error);
    throw new Error('Unable to remove meal entry.', { cause: error });
  }
}

export async function toggleClubBookingRow(
  userId: number,
  payload: {
    profileKey: string;
    classId: string;
    classTitle: string;
    clubBrand: string;
    dayLabel: string;
    timeLabel: string;
    instructor: string;
    status: string;
  },
  removeRequested = false,
) {
  try {
    const existing = await db
      .select()
      .from(clubBookings)
      .where(
        and(
          eq(clubBookings.userId, userId),
          eq(clubBookings.profileKey, payload.profileKey),
          eq(clubBookings.classId, payload.classId),
        ),
      )
      .limit(1);

    if (existing.length > 0) {
      if (removeRequested || existing[0].status === payload.status) {
        await db.delete(clubBookings).where(eq(clubBookings.id, existing[0].id));
        return { removed: true, classId: payload.classId };
      }
      const updated = await db
        .update(clubBookings)
        .set({ status: payload.status })
        .where(eq(clubBookings.id, existing[0].id))
        .returning();
      return { removed: false, booking: updated[0] };
    }

    if (removeRequested) {
      return { removed: true, classId: payload.classId };
    }

    const inserted = await db.insert(clubBookings).values({ userId, ...payload }).returning();
    return { removed: false, booking: inserted[0] };
  } catch (error) {
    console.error('Club booking toggle failed:', error);
    throw new Error('Unable to update class plan.', { cause: error });
  }
}

export async function insertCommunityPhoto(
  userId: number,
  payload: {
    profileKey: string;
    authorName: string;
    caption: string;
    imageData: string;
    tag: string;
  },
) {
  try {
    const rows = await db.insert(communityPhotos).values({ userId, ...payload, likes: 1 }).returning();
    return rows[0];
  } catch (error) {
    console.error('Photo insert failed:', error);
    throw new Error('Unable to publish community photo.', { cause: error });
  }
}

export async function incrementPhotoLike(userId: number, photoId: number) {
  try {
    const rows = await db
      .update(communityPhotos)
      .set({ likes: sql`${communityPhotos.likes} + 1` })
      .where(and(eq(communityPhotos.id, photoId), eq(communityPhotos.userId, userId)))
      .returning();
    return rows[0];
  } catch (error) {
    console.error('Photo like increment failed:', error);
    throw new Error('Unable to update photo likes.', { cause: error });
  }
}

export async function insertCustomExercise(
  userId: number,
  payload: {
    name: string;
    muscleGroup: string;
    equipment: string;
    category: string;
    defaultSets: number;
    defaultReps: string;
    cue: string;
  },
) {
  try {
    const rows = await db.insert(customExercises).values({ userId, ...payload }).returning();
    return rows[0];
  } catch (error) {
    console.error('Custom exercise insert failed:', error);
    throw new Error('Unable to save custom exercise.', { cause: error });
  }
}

export async function insertTrailSession(
  userId: number,
  payload: {
    profileKey: string;
    trailId: string;
    trailName: string;
    activityType: string;
    distanceKm: number;
    durationMin: number;
    caloriesBurned: number;
    avgPace: string;
    loggedDate: string;
  },
) {
  try {
    const rows = await db.insert(trailSessions).values({ userId, ...payload }).returning();
    return rows[0];
  } catch (error) {
    console.error('Trail session insert failed:', error);
    throw new Error('Unable to save trail session.', { cause: error });
  }
}
