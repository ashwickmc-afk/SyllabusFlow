import { DEFAULT_REVISION_INTERVALS } from '../types/constants';
import type { IsoTimestamp } from '../types/models';
import type { ReviewRating } from '../types/constants';
import { addDaysToIsoTimestamp, isValidIsoTimestamp } from './dates';

/**
 * Spaced-revision scheduler.
 *
 * Stage model:
 * - `stage` counts reviews taken so far (starts at 0).
 * - The base interval for a review is `intervals[stage]`, clamped to the last
 *   interval once the stage exceeds the configured ladder.
 * - Rating changes both the next stage and the next interval:
 *   - difficult: stay at the same stage, interval = round(base * 0.6), min 1 day
 *   - okay: advance one stage, interval = base
 *   - easy: advance two stages, interval = round(base * 1.5), min 1 day
 * - When the configured ladder changes, existing stages keep their meaning;
 *   the new interval list is used for subsequent reviews.
 *
 * Example with the default 1/3/7/14 ladder:
 *   new item (stage 0) reviewed "okay" -> stage 1, next review in 1 day
 *   then reviewed "easy" (stage 1) -> stage 3, next review in round(3*1.5)=5 days
 *   then reviewed "difficult" (stage 3) -> stage 3, next review in round(14*0.6)=8 days
 */
export interface RevisionPlan {
  nextStage: number;
  intervalDays: number;
  baseIntervalDays: number;
  nextReviewAt: IsoTimestamp;
}

export interface PlanNextReviewInput {
  currentStage: number;
  rating: ReviewRating;
  reviewedAt: IsoTimestamp;
  intervalsDays?: readonly number[];
}

const RATING_FACTORS: Record<ReviewRating, number> = {
  difficult: 0.6,
  okay: 1,
  easy: 1.5
};

const MAX_STAGE = 10_000;

export function normalizeRevisionIntervals(intervals: readonly number[] | undefined): number[] {
  if (!intervals || intervals.length === 0) return [...DEFAULT_REVISION_INTERVALS];
  const valid = intervals.every(
    (value) => Number.isInteger(value) && value >= 1 && value <= 365
  );
  if (!valid) return [...DEFAULT_REVISION_INTERVALS];
  return [...intervals];
}

function baseIntervalForStage(stage: number, intervals: readonly number[]): number {
  const index = Math.min(stage, intervals.length - 1);
  const interval = intervals[index];
  return interval ?? DEFAULT_REVISION_INTERVALS[DEFAULT_REVISION_INTERVALS.length - 1] ?? 14;
}

export function planNextReview(input: PlanNextReviewInput): RevisionPlan {
  const { currentStage, rating, reviewedAt } = input;

  if (!Number.isInteger(currentStage) || currentStage < 0 || currentStage > MAX_STAGE) {
    throw new RangeError('currentStage must be a non-negative integer');
  }
  if (!isValidIsoTimestamp(reviewedAt)) {
    throw new RangeError('reviewedAt must be a valid UTC ISO timestamp');
  }

  const intervals = normalizeRevisionIntervals(input.intervalsDays);
  const baseIntervalDays = baseIntervalForStage(currentStage, intervals);
  const factor = RATING_FACTORS[rating];

  let nextStage = currentStage;
  if (rating === 'okay') nextStage = currentStage + 1;
  if (rating === 'easy') nextStage = currentStage + 2;
  nextStage = Math.min(nextStage, MAX_STAGE);

  const intervalDays = Math.max(1, Math.round(baseIntervalDays * factor));

  return {
    nextStage,
    intervalDays,
    baseIntervalDays,
    nextReviewAt: addDaysToIsoTimestamp(reviewedAt, intervalDays)
  };
}
