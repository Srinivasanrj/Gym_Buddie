import { randomUUID } from 'expo-crypto';
import { openDatabaseAsync } from 'expo-sqlite';
import { openRepo, type Repo } from './repo';
import type { Db } from './types';

// After a browser reload, the old page can hold the file a moment longer. Waits for it, up to about 5 seconds.
async function openFile() {
  for (let tries = 0; ; tries++) {
    try { return await openDatabaseAsync('coachmate.db'); } catch (error) {
      if (tries === 20 || !/access handle/i.test(String(error))) throw error;
      await new Promise((r) => setTimeout(r, 250));
    }
  }
}

let repo: Promise<Repo> | null = null;

export function getRepo(): Promise<Repo> {
  repo ??= (async () => {
    const sqlite = await openFile();
    const db: Db = {
      exec: (sql) => sqlite.execAsync(sql),
      run: async (sql, params = []) => { await sqlite.runAsync(sql, params); },
      all: (sql, params = []) => sqlite.getAllAsync(sql, params),
      tx: async (work) => { let result!: Awaited<ReturnType<typeof work>>; await sqlite.withTransactionAsync(async () => { result = await work(); }); return result; },
    };
    await db.exec('PRAGMA foreign_keys = ON; PRAGMA secure_delete = ON;');
    return openRepo(db, randomUUID);
  })();
  repo.catch(() => { repo = null; });
  return repo;
}
