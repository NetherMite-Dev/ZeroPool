import { readFileSync } from "node:fs";
import type { Modality, ProviderEntry, RegistryDocument } from "../types.js";
import type { ProviderStateRepo } from "../db/providerStateRepo.js";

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
    private readonly stateRepo: ProviderStateRepo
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
    for (const p of this.doc.providers) {
      const defaultEnabled =
        p.status !== "disabled" && (p.authType !== "local-no-key" || this.allowLocalProviders);
      this.stateRepo.ensure(p.id, defaultEnabled);
    }
  }

  getDocument(): RegistryDocument {
    return this.doc;
  }

  getProvider(id: string): ProviderEntry | undefined {
    return this.doc.providers.find((p) => p.id === id);
  }

  getProvidersByModality(modality: Modality): ProviderEntry[] {
    return this.doc.providers.filter((p) => p.modalities.includes(modality));
  }

  getSyncStatus(): {
    version: string;
    updatedAt: string;
    providerCount: number;
    keylessCount: number;
    lastSyncedAt: string;
    lastSyncSource: string;
    lastSyncError: string | null;
  } {
    const keylessCount = this.doc.providers.filter((p) => p.authType === "keyless").length;
    return {
      version: this.doc.version,
      updatedAt: this.doc.updatedAt,
      providerCount: this.doc.providers.length,
      keylessCount,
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
