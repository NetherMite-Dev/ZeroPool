import { readFileSync } from "node:fs";
import type { Modality, ProviderEntry, RegistryDocument } from "../types.js";
import type { ProviderStateRepo } from "../db/providerStateRepo.js";
import type { CustomProviderRepo } from "../db/customProviderRepo.js";

export class RegistryManager {
  private doc: RegistryDocument;
  private lastSyncedAt: number = Date.now();
  private lastSyncSource: string = "local";
  private lastSyncError: string | null = null;
  private lastEtag: string | null = null;

  constructor(
    private readonly localPath: string,
    private readonly remoteUrl: string,
    private readonly allowLocalProviders: boolean,
    private readonly stateRepo: ProviderStateRepo,
    private readonly customRepo?: CustomProviderRepo
  ) {
    this.doc = this.loadLocal();
    this.bootstrapStates();
  }

  private loadLocal(): RegistryDocument {
    const raw = readFileSync(this.localPath, "utf8");
    const parsed = JSON.parse(raw) as RegistryDocument;
    if (!Array.isArray(parsed.providers) || !parsed.aliases) {
      throw new Error("Invalid local registry/providers.json structure.");
    }
    return parsed;
  }

  private bootstrapStates(): void {
    for (const p of this.getAllProviders()) {
      const defaultEnabled =
        p.status !== "disabled" && (p.authType !== "local-no-key" || this.allowLocalProviders);
      this.stateRepo.ensure(p.id, defaultEnabled);
    }
  }

  getAllProviders(): ProviderEntry[] {
    const custom = this.customRepo ? this.customRepo.list() : [];
    const customIds = new Set(custom.map((c) => c.id));
    return [...custom, ...this.doc.providers.filter((p) => !customIds.has(p.id))];
  }

  getDocument(): RegistryDocument {
    return {
      ...this.doc,
      providers: this.getAllProviders(),
    };
  }

  getProvider(id: string): ProviderEntry | undefined {
    return this.getAllProviders().find((p) => p.id === id);
  }

  getProvidersByModality(modality: Modality): ProviderEntry[] {
    return this.getAllProviders().filter((p) => p.modalities.includes(modality));
  }

  addCustomProvider(entry: ProviderEntry): ProviderEntry {
    if (!this.customRepo) throw new Error("Custom provider repository not configured.");
    const saved = this.customRepo.upsert(entry);
    this.stateRepo.ensure(saved.id, true);
    return saved;
  }

  removeCustomProvider(id: string): boolean {
    if (!this.customRepo) return false;
    return this.customRepo.delete(id);
  }

  getSyncStatus(): {
    version: string;
    updatedAt: string;
    providerCount: number;
    keylessCount: number;
    localCount: number;
    byokCount: number;
    customCount: number;
    lastSyncedAt: string;
    lastSyncSource: string;
    lastSyncError: string | null;
  } {
    const all = this.getAllProviders();
    return {
      version: this.doc.version,
      updatedAt: this.doc.updatedAt,
      providerCount: all.length,
      keylessCount: all.filter((p) => p.authType === "keyless").length,
      localCount: all.filter((p) => p.authType === "local-no-key").length,
      byokCount: all.filter((p) => p.authType === "byok-optional").length,
      customCount: all.filter((p) => p.isCustom).length,
      lastSyncedAt: new Date(this.lastSyncedAt).toISOString(),
      lastSyncSource: this.lastSyncSource,
      lastSyncError: this.lastSyncError,
    };
  }

  async syncFromRemote(): Promise<{ updated: boolean; version: string; error?: string }> {
    if (!this.remoteUrl) {
      return { updated: false, version: this.doc.version };
    }
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 10_000);
      const headers: Record<string, string> = {
        "User-Agent": "ZeroPool-Gateway/1.0",
      };
      if (this.lastEtag) headers["If-None-Match"] = this.lastEtag;

      const res = await fetch(this.remoteUrl, { headers, signal: ctrl.signal });
      clearTimeout(timer);

      if (res.status === 304) {
        this.lastSyncedAt = Date.now();
        this.lastSyncError = null;
        return { updated: false, version: this.doc.version };
      }

      if (!res.ok) {
        throw new Error(`Remote registry returned HTTP ${res.status}`);
      }

      const incoming = (await res.json()) as RegistryDocument;
      if (!incoming.version || !Array.isArray(incoming.providers) || incoming.providers.length === 0) {
        throw new Error("Remote registry failed sanity validation.");
      }

      this.doc = incoming;
      this.bootstrapStates();
      this.lastEtag = res.headers.get("etag");
      this.lastSyncedAt = Date.now();
      this.lastSyncSource = "remote";
      this.lastSyncError = null;
      return { updated: true, version: this.doc.version };
    } catch (err) {
      const msg = String((err as Error)?.message ?? err);
      this.lastSyncError = msg;
      return { updated: false, version: this.doc.version, error: msg };
    }
  }
}
