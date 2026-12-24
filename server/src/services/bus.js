import { randomUUID } from 'node:crypto';
import { createClient } from 'redis';
import { env } from '../config/env.js';

// Optional Redis pub/sub so two or more servers share one live stream.
// Without REDIS_URL everything stays in this process.
const CHANNEL = 'krikbuzz:broadcast';
const LEADER_KEY = 'krikbuzz:sim-leader';
const instanceId = randomUUID();
let publisher = null;
let subscriber = null;

export const isBusEnabled = () => publisher !== null;

export async function connectBus(onMessage) {
  if (!env.redisUrl) return false;
  const client = createClient({ url: env.redisUrl });
  client.on('error', (err) => console.error('Redis error:', err.message));
  subscriber = client.duplicate();
  subscriber.on('error', (err) => console.error('Redis error:', err.message));
  await Promise.all([client.connect(), subscriber.connect()]);
  await subscriber.subscribe(CHANNEL, (raw) => onMessage(JSON.parse(raw)));
  publisher = client;
  return true;
}

export function publish(message) {
  return publisher.publish(CHANNEL, JSON.stringify(message));
}

/** Only one server runs the auto simulator. Another takes over if it stops. */
export async function isSimulatorLeader() {
  if (!publisher) return true;
  if (await publisher.set(LEADER_KEY, instanceId, { NX: true, PX: 10_000 })) return true;
  if ((await publisher.get(LEADER_KEY)) !== instanceId) return false;
  await publisher.pExpire(LEADER_KEY, 10_000);
  return true;
}

/** The same 5-per-10-seconds chat limit, counted across all servers. */
export async function checkSharedRate(userId, max = 5, windowMs = 10_000) {
  const key = `krikbuzz:rate:${userId}`;
  const now = Date.now();
  const member = `${now}:${randomUUID()}`;
  const [, , count] = await publisher.multi()
    .zRemRangeByScore(key, 0, now - windowMs)
    .zAdd(key, { score: now, value: member })
    .zCard(key)
    .pExpire(key, windowMs)
    .exec();
  if (count <= max) return { allowed: true, retryAfterMs: 0 };
  await publisher.zRem(key, member);
  const [oldest] = await publisher.zRangeWithScores(key, 0, 0);
  return { allowed: false, retryAfterMs: Math.max(0, (oldest?.score ?? now) + windowMs - now) };
}

export async function closeBus() {
  await Promise.allSettled([publisher?.quit(), subscriber?.quit()]);
  publisher = null;
  subscriber = null;
}