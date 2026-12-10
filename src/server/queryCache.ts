interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

/**
 * Write-invalidated, school-scoped in-memory cache for expensive SQLite
 * dashboard/analytics snapshots and gemini-embedding-2 vectors.
 */
class SchoolQueryCache {
  private entries = new Map<string, CacheEntry<unknown>>();
  private embeddings = new Map<string, number[]>();

  get<T>(schoolId: number, key: string): T | undefined {
    const fullKey = `${schoolId}:${key}`;
    const hit = this.entries.get(fullKey);
    if (!hit) return undefined;
    if (Date.now() > hit.expiresAt) {
      this.entries.delete(fullKey);
      return undefined;
    }
    return hit.value as T;
  }

  set<T>(schoolId: number, key: string, value: T, ttlMs = 15000): void {
    const fullKey = `${schoolId}:${key}`;
    if (this.entries.size > 2000) {
      this.entries.clear();
    }
    this.entries.set(fullKey, {
      value,
      expiresAt: Date.now() + Math.max(1000, ttlMs),
    });
  }

  invalidateSchool(schoolId: number): void {
    const prefix = `${schoolId}:`;
    for (const key of this.entries.keys()) {
      if (key.startsWith(prefix)) {
        this.entries.delete(key);
      }
    }
  }

  invalidateEmbeddingsForSchool(schoolId: number): void {
    const prefix = `${schoolId}:`;
    for (const key of this.embeddings.keys()) {
      if (key.startsWith(prefix)) {
        this.embeddings.delete(key);
      }
    }
  }

  getEmbedding(schoolId: number, entityKey: string): number[] | undefined {
    return this.embeddings.get(`${schoolId}:${entityKey}`);
  }

  setEmbedding(schoolId: number, entityKey: string, vector: number[]): void {
    if (this.embeddings.size > 6000) {
      this.embeddings.clear();
    }
    this.embeddings.set(`${schoolId}:${entityKey}`, vector);
  }
}

export const queryCache = new SchoolQueryCache();
