import type { OpenDatabaseOptions } from './db';
import { openSyllabusDatabase } from './db';
import {
  ENTITY_STORES,
  STORE_NAMES,
  type EntityStoreName,
  type StoreName,
  type StoreRecordMap
} from './schema';

export interface StoreHandle<S extends StoreName> {
  get(key: IDBValidKey): Promise<StoreRecordMap[S] | undefined>;
  getAll(): Promise<StoreRecordMap[S][]>;
  getAllKeys(): Promise<IDBValidKey[]>;
  getAllByIndex(index: string, query: IDBValidKey | IDBKeyRange): Promise<StoreRecordMap[S][]>;
  getKeysByIndex(index: string, query: IDBValidKey | IDBKeyRange): Promise<IDBValidKey[]>;
  count(): Promise<number>;
  put(value: StoreRecordMap[S]): Promise<IDBValidKey>;
  add(value: StoreRecordMap[S]): Promise<IDBValidKey>;
  delete(key: IDBValidKey): Promise<void>;
  clear(): Promise<void>;
}

function requestPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed.'));
  });
}

function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () =>
      reject(transaction.error ?? new Error('IndexedDB transaction failed.'));
    transaction.onabort = () =>
      reject(transaction.error ?? new Error('IndexedDB transaction was aborted.'));
  });
}

/** Thin typed facade over a single IDB transaction. Not exported to the UI. */
export class TransactionContext {
  private readonly transaction: IDBTransaction;

  constructor(transaction: IDBTransaction) {
    this.transaction = transaction;
  }

  store<S extends StoreName>(name: S): StoreHandle<S> {
    const objectStore = this.transaction.objectStore(name);
    return {
      get: (key) =>
        requestPromise<StoreRecordMap[S] | undefined>(objectStore.get(key) as IDBRequest),
      getAll: () => requestPromise<StoreRecordMap[S][]>(objectStore.getAll() as IDBRequest),
      getAllKeys: () => requestPromise<IDBValidKey[]>(objectStore.getAllKeys() as IDBRequest),
      getAllByIndex: (index, query) =>
        requestPromise<StoreRecordMap[S][]>(
          objectStore.index(index).getAll(query) as IDBRequest
        ),
      getKeysByIndex: (index, query) =>
        requestPromise<IDBValidKey[]>(objectStore.index(index).getAllKeys(query) as IDBRequest),
      count: () => requestPromise<number>(objectStore.count() as IDBRequest<number>),
      put: (value) => requestPromise<IDBValidKey>(objectStore.put(value)),
      add: (value) => requestPromise<IDBValidKey>(objectStore.add(value)),
      delete: (key) => requestPromise<undefined>(objectStore.delete(key) as IDBRequest<undefined>),
      clear: () => requestPromise<undefined>(objectStore.clear() as IDBRequest<undefined>)
    };
  }
}

/**
 * All application persistence goes through this class. UI imports the
 * repositories from `src/data`, never `indexedDB` directly.
 */
export class Storage {
  private readonly db: IDBDatabase;

  private constructor(db: IDBDatabase) {
    this.db = db;
  }

  static async open(options: OpenDatabaseOptions = {}): Promise<Storage> {
    const db = await openSyllabusDatabase(options);
    return new Storage(db);
  }

  get name(): string {
    return this.db.name;
  }

  get version(): number {
    return this.db.version;
  }

  get rawDatabaseForTests(): IDBDatabase {
    return this.db;
  }

  close(): void {
    this.db.close();
  }

  /**
   * Runs work in one transaction and only resolves after `complete`.
   * Any thrown error aborts the transaction, so callers never get a
   * partially-applied multi-store operation.
   */
  async transaction<T>(
    storeNames: readonly StoreName[],
    mode: IDBTransactionMode,
    work: (tx: TransactionContext) => Promise<T>
  ): Promise<T> {
    const transaction = this.db.transaction([...storeNames], mode);
    const done = transactionDone(transaction);
    const context = new TransactionContext(transaction);

    let result: T;
    try {
      result = await work(context);
    } catch (error) {
      try {
        transaction.abort();
      } catch {
        // The transaction may already be finished; nothing to roll back.
      }
      await done.catch(() => undefined);
      throw error;
    }

    await done;
    return result;
  }

  async getCounts(): Promise<Record<EntityStoreName, number>> {
    return this.transaction(ENTITY_STORES, 'readonly', async (tx) => {
      const counts = {} as Record<EntityStoreName, number>;
      for (const storeName of ENTITY_STORES) {
        counts[storeName] = await tx.store(storeName).count();
      }
      return counts;
    });
  }

  async totalRecordCount(): Promise<number> {
    const counts = await this.getCounts();
    return ENTITY_STORES.reduce((total, storeName) => total + counts[storeName], 0);
  }

  /** Erases every entity and internal record in a single transaction. */
  async eraseAllData(): Promise<void> {
    await this.transaction(STORE_NAMES, 'readwrite', async (tx) => {
      for (const storeName of STORE_NAMES) {
        await tx.store(storeName).clear();
      }
    });
  }
}
