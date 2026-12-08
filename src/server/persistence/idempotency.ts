import { isFirestoreAvailable, getDb, memoryStore } from './db';

export function isValidIdempotencyKey(key: unknown): key is string {
  if (typeof key !== 'string') return false;
  return /^[a-zA-Z0-9_\-:]{8,128}$/.test(key);
}

const MAX_PROCESSED_ACTIONS = 5000;
const ACTION_TTL_MS = 24 * 60 * 60 * 1000;

function pruneMemoryProcessedActions(now: number): void {
  for (const [k, entry] of memoryStore.processedActions.entries()) {
    if (now - entry.timestamp > ACTION_TTL_MS) {
      memoryStore.processedActions.delete(k);
    }
  }
  if (memoryStore.processedActions.size >= MAX_PROCESSED_ACTIONS) {
    const excess = memoryStore.processedActions.size - MAX_PROCESSED_ACTIONS + 1;
    let removed = 0;
    for (const k of memoryStore.processedActions.keys()) {
      memoryStore.processedActions.delete(k);
      removed++;
      if (removed >= excess) break;
    }
  }
}

export async function getProcessedAction(key: string): Promise<any | null> {
  if (isFirestoreAvailable()) {
    const db = getDb();
    const doc = await db.collection('processedActions').doc(key).get();
    return doc.exists ? doc.data()?.result : null;
  } else {
    const item = memoryStore.processedActions.get(key);
    if (!item) return null;
    if (Date.now() - item.timestamp > ACTION_TTL_MS) {
      memoryStore.processedActions.delete(key);
      return null;
    }
    return item.result;
  }
}

export async function setProcessedAction(key: string, result: any): Promise<void> {
  if (isFirestoreAvailable()) {
    const db = getDb();
    await db.collection('processedActions').doc(key).set({
      result,
      timestamp: Date.now()
    });
  } else {
    const now = Date.now();
    if (memoryStore.processedActions.size >= MAX_PROCESSED_ACTIONS) {
      pruneMemoryProcessedActions(now);
    }
    memoryStore.processedActions.set(key, { result, timestamp: now });
  }
}
