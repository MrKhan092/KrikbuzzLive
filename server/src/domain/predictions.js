export const BUCKETS = ['0-5', '6-10', '11+'];

const BUCKET_INDEX = new Map(BUCKETS.map((b, i) => [b, i]));

export function isValidBucket(bucket) {
  return BUCKET_INDEX.has(bucket);
}

export function bucketForRuns(runs) {
  const value = Number(runs);
  if (value <= 5) return '0-5';
  if (value <= 10) return '6-10';
  return '11+';
}

/**
 * Exact bucket match = 10 pts, adjacent bucket (near miss) = 3 pts, else 0.
 */
export function scorePrediction(predictedBucket, actualRuns) {
  const actualBucket = bucketForRuns(actualRuns);
  const predictedIdx = BUCKET_INDEX.get(predictedBucket);
  const actualIdx = BUCKET_INDEX.get(actualBucket);

  if (predictedIdx === undefined) {
    throw new Error(`Invalid prediction bucket: ${predictedBucket}`);
  }

  const distance = Math.abs(predictedIdx - actualIdx);
  const points = distance === 0 ? 10 : distance === 1 ? 3 : 0;

  return { actualBucket, points };
}

/**
 * An over is locked as soon as its first delivery (including a wide or no-ball)
 * has been bowled in the same loop.
 */
export function isOverLocked(loopBalls = [], overNumber) {
  return loopBalls.some((ball) => {
    const ballOver = Number(ball.over_number ?? ball.overNumber);
    return ballOver >= overNumber;
  });
}

/**
 * The single over fans may predict: the one after the latest started over.
 * Once an innings is finished, that is over 1 of the next loop.
 */
export function nextPredictableOver({ loopNumber, highestStartedOver, inningsOver, totalOvers }) {
  if (inningsOver) return { loopNumber: loopNumber + 1, overNumber: 1 };
  const overNumber = highestStartedOver + 1;
  return { loopNumber, overNumber: overNumber <= totalOvers ? overNumber : null };
}