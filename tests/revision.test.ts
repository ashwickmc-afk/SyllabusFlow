import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeRevisionIntervals,
  planNextReview
} from '../src/domain/revision';
import { DEFAULT_REVISION_INTERVALS } from '../src/types/constants';

const REVIEWED_AT = '2026-01-01T09:00:00.000Z';

test('okay advances one stage and uses the current interval', () => {
  const plan = planNextReview({
    currentStage: 0,
    rating: 'okay',
    reviewedAt: REVIEWED_AT
  });
  assert.equal(plan.baseIntervalDays, 1);
  assert.equal(plan.nextStage, 1);
  assert.equal(plan.intervalDays, 1);
  assert.equal(plan.nextReviewAt, '2026-01-02T09:00:00.000Z');
});

test('easy advances two stages and applies the 1.5 multiplier', () => {
  const plan = planNextReview({
    currentStage: 1,
    rating: 'easy',
    reviewedAt: REVIEWED_AT
  });
  assert.equal(plan.baseIntervalDays, 3);
  assert.equal(plan.nextStage, 3);
  assert.equal(plan.intervalDays, 5);
  assert.equal(plan.nextReviewAt, '2026-01-06T09:00:00.000Z');
});

test('difficult keeps the stage and applies the 0.6 multiplier with a one-day floor', () => {
  const plan = planNextReview({
    currentStage: 3,
    rating: 'difficult',
    reviewedAt: REVIEWED_AT
  });
  assert.equal(plan.baseIntervalDays, 14);
  assert.equal(plan.nextStage, 3);
  assert.equal(plan.intervalDays, 8);
  assert.equal(plan.nextReviewAt, '2026-01-09T09:00:00.000Z');

  const firstReview = planNextReview({
    currentStage: 0,
    rating: 'difficult',
    reviewedAt: REVIEWED_AT
  });
  assert.equal(firstReview.intervalDays, 1);
});

test('stages beyond the ladder clamp to the final configured interval', () => {
  const plan = planNextReview({
    currentStage: 40,
    rating: 'okay',
    reviewedAt: REVIEWED_AT
  });
  assert.equal(plan.baseIntervalDays, 14);
  assert.equal(plan.intervalDays, 14);
});

test('custom intervals are used and invalid ladders fall back to defaults', () => {
  const custom = planNextReview({
    currentStage: 0,
    rating: 'okay',
    reviewedAt: REVIEWED_AT,
    intervalsDays: [2, 5, 9]
  });
  assert.equal(custom.baseIntervalDays, 2);
  assert.equal(custom.intervalDays, 2);

  assert.deepEqual(normalizeRevisionIntervals(undefined), [...DEFAULT_REVISION_INTERVALS]);
  assert.deepEqual(normalizeRevisionIntervals([]), [...DEFAULT_REVISION_INTERVALS]);
  assert.deepEqual(normalizeRevisionIntervals([0, 3]), [...DEFAULT_REVISION_INTERVALS]);
  assert.deepEqual(normalizeRevisionIntervals([1.5, 3]), [...DEFAULT_REVISION_INTERVALS]);
  assert.deepEqual(normalizeRevisionIntervals([999]), [...DEFAULT_REVISION_INTERVALS]);
  assert.deepEqual(normalizeRevisionIntervals([2, 5]), [2, 5]);
});

test('rejects invalid stages and timestamps', () => {
  assert.throws(
    () => planNextReview({ currentStage: -1, rating: 'okay', reviewedAt: REVIEWED_AT }),
    RangeError
  );
  assert.throws(
    () => planNextReview({ currentStage: 1.5, rating: 'okay', reviewedAt: REVIEWED_AT }),
    RangeError
  );
  assert.throws(
    () => planNextReview({ currentStage: 0, rating: 'okay', reviewedAt: '2026-01-01' }),
    RangeError
  );
});
