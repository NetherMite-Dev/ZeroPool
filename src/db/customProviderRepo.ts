import type Database from "better-sqlite3";
import type { ProviderEntry } from "../types.js";

export class CustomProviderRepo {
  constructor(private readonly db: Database.Database) {}

  list(): ProviderEntry[] {
    const rows = this.db
      .prepare("SELECT entry_json FROM custom_providers ORDER BY created_at DESC")
      .all() as Array<{ entry_json: string }>;
    return rows.map((r) => ({ ...(JSON.parse(r.entry_json) as ProviderEntry), isCustom: true }));
  }

  upsert(entry: ProviderEntry): ProviderEntry {
    const clean: ProviderEntry = { ...entry, isCustom: true };
    this.db
      .prepare(
        `INSERT INTO custom_providers (id, entry_json, created_at)
         VALUES (?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET entry_json = excluded.entry_json`
      )
      .run(clean.id, JSON.stringify(clean), new Date().toISOString());
    return clean;
  }

  delete(id: string): boolean {
    const res = this.db.prepare("DELETE FROM custom_providers WHERE id = ?").run(id);
    return res.changes > 0;
  }
}
