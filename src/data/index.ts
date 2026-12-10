import { createRepositories, type Repositories } from './repositories';
import { Storage } from './storage';

let storagePromise: Promise<Storage> | null = null;
let repositories: Repositories | null = null;

/**
 * Lazily opens the singleton app database. UI screens use repositories; only
 * Settings calls Storage directly for whole-database backup / erase.
 */
export function getStorage(): Promise<Storage> {
  if (!storagePromise) {
    storagePromise = Storage.open().catch((error: unknown) => {
      storagePromise = null;
      throw error;
    });
  }
  return storagePromise;
}

export async function getRepositories(): Promise<Repositories> {
  if (!repositories) {
    const storage = await getStorage();
    repositories = createRepositories(storage);
  }
  return repositories;
}
