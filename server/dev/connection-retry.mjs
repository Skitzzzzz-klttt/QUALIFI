import { setTimeout as delay } from 'node:timers/promises';

// Retry only safe startup operations, never an applicant's write.
export async function retryConnection(action, report = console.log, pause = delay, attempts = 3) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await action();
    } catch (error) {
      const transient = ['MongoNetworkError','MongoNetworkTimeoutError','MongoServerSelectionError',
        'MongooseServerSelectionError','MongoPoolClearedError'].includes(error.name)
        || ['ECONNRESET','ETIMEOUT','ETIMEDOUT','EAI_AGAIN'].includes(error.code);
      if (!transient || attempt >= attempts) throw error;
      report('Atlas connection interrupted. Retrying startup (' + (attempt + 1) + '/' + attempts + ').');
      await pause(Math.min(attempt * 600, 2500));
    }
  }
}
