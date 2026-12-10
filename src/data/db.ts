import { DB_NAME, DB_VERSION } from '../types/constants';
import { runMigrations } from './schema';

export interface OpenDatabaseOptions {
  name?: string;
  factory?: IDBFactory;
}

/**
 * Opens (and upgrades) the SyllabusFlow database. The only place that calls
 * `indexedDB.open` — UI code must go through Storage/repositories.
 */
export function openSyllabusDatabase(options: OpenDatabaseOptions = {}): Promise<IDBDatabase> {
  const factory = options.factory ?? globalThis.indexedDB;
  const name = options.name ?? DB_NAME;

  if (!factory) {
    return Promise.reject(
      new Error('IndexedDB is not available in this browser. SyllabusFlow cannot store data.')
    );
  }

  return new Promise<IDBDatabase>((resolve, reject) => {
    let upgradeError: unknown = null;
    const request = factory.open(name, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const transaction = request.transaction;
      if (!transaction) {
        upgradeError = new Error('Database upgrade transaction is unavailable.');
        return;
      }
      try {
        runMigrations(request.result, transaction, event.oldVersion);
      } catch (error) {
        upgradeError = error;
        transaction.abort();
      }
    };

    request.onsuccess = () => {
      resolve(request.result);
    };

    request.onerror = () => {
      reject(
        upgradeError instanceof Error
          ? upgradeError
          : (request.error ?? new Error(`Could not open database "${name}".`))
      );
    };

    request.onblocked = () => {
      // Another tab holds an older connection. The open request stays pending
      // until that connection closes; no data is lost.
    };
  });
}

export function deleteSyllabusDatabase(
  name = DB_NAME,
  factory: IDBFactory = globalThis.indexedDB
): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const request = factory.deleteDatabase(name);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error ?? new Error('Could not delete database.'));
    request.onblocked = () =>
      reject(new Error('Database deletion is blocked by another open tab.'));
  });
}
