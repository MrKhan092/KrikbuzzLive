import { simulateNextBall } from './matchService.js';
import { isSimulatorLeader } from './bus.js';

export function startAutoSimulator({ matchId = 'demo', intervalMs = 2800 } = {}) {
  let timer = null;
  let stopped = false;

  async function tick() {
    const startedAt = Date.now();
    try {
      if (await isSimulatorLeader()) await simulateNextBall(matchId);
    } catch (err) {
      console.error('Auto simulator error:', err.message);
    }
    if (!stopped) {
      timer = setTimeout(tick, Math.max(0, intervalMs - (Date.now() - startedAt)));
    }
  }

  timer = setTimeout(tick, intervalMs);

  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}