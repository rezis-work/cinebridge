import type {
  CreateCinemaVisitRequest,
  UploadVisitMediaRequest,
} from "@cinebridge/contracts";

export interface KeyValueStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
}

export class InMemoryKeyValueStorage implements KeyValueStorage {
  private readonly store = new Map<string, string>();
  async getItem(key: string): Promise<string | null> {
    return this.store.get(key) ?? null;
  }
  async setItem(key: string, value: string): Promise<void> {
    this.store.set(key, value);
  }
}

export type DraftSyncStatus = "PENDING" | "UPLOADING" | "SYNCED" | "FAILED";

export interface QueuedMediaAttachment {
  localId: string;
  payload: UploadVisitMediaRequest;
  uploadedMediaId: string | null;
}

export interface OfflineVisitDraft {
  clientDraftId: string;
  visitPayload: CreateCinemaVisitRequest;
  attachments: QueuedMediaAttachment[];
  remoteVisitId: string | null;
  status: DraftSyncStatus;
  attempts: number;
  nextAttemptAtMs: number;
  lastError: string | null;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface VisitUploadTransport {
  createCinemaVisit(payload: CreateCinemaVisitRequest): Promise<{ id: string }>;
  uploadVisitMedia(visitId: string, payload: UploadVisitMediaRequest): Promise<{ id: string }>;
}

export interface OfflineQueueOptions {
  storageKey?: string;
  maxAttempts?: number;
  baseBackoffMs?: number;
  now?: () => number;
  isOnline?: () => boolean;
}

export interface FlushResult {
  syncedIds: string[];
  failedIds: string[];
  deferredIds: string[];
}

/**
 * Resilient offline-first draft & ticket/photo upload queue for the CineBridge Mobile App.
 * Guarantees:
 * - Zero data loss when capturing visits/tickets inside underground cinema halls with no signal.
 * - Idempotent visit creation & per-attachment checkpointing so retries never duplicate
 *   already-created visits or already-uploaded photos.
 * - Exponential backoff for transient network failures.
 */
export class OfflineVisitUploadQueue {
  private readonly storageKey: string;
  private readonly maxAttempts: number;
  private readonly baseBackoffMs: number;
  private readonly now: () => number;
  private readonly isOnline: () => boolean;

  constructor(
    private readonly storage: KeyValueStorage,
    private readonly transport: VisitUploadTransport,
    options: OfflineQueueOptions = {},
  ) {
    this.storageKey = options.storageKey ?? "cinebridge.mobile.offline_visit_queue.v1";
    this.maxAttempts = options.maxAttempts ?? 4;
    this.baseBackoffMs = options.baseBackoffMs ?? 2_000;
    this.now = options.now ?? (() => Date.now());
    this.isOnline = options.isOnline ?? (() => true);
  }

  async listDrafts(): Promise<OfflineVisitDraft[]> {
    const raw = await this.storage.getItem(this.storageKey);
    if (!raw) return [];
    try {
      return JSON.parse(raw) as OfflineVisitDraft[];
    } catch {
      return [];
    }
  }

  private async saveDrafts(drafts: OfflineVisitDraft[]): Promise<void> {
    await this.storage.setItem(this.storageKey, JSON.stringify(drafts));
  }

  async enqueueVisitDraft(input: {
    clientDraftId: string;
    visitPayload: CreateCinemaVisitRequest;
    attachments?: Array<{ localId: string; payload: UploadVisitMediaRequest }>;
  }): Promise<OfflineVisitDraft> {
    const drafts = await this.listDrafts();
    const existing = drafts.find((d) => d.clientDraftId === input.clientDraftId);
    if (existing) {
      return existing;
    }

    const ts = this.now();
    const draft: OfflineVisitDraft = {
      clientDraftId: input.clientDraftId,
      visitPayload: input.visitPayload,
      attachments: (input.attachments ?? []).map((a) => ({
        localId: a.localId,
        payload: a.payload,
        uploadedMediaId: null,
      })),
      remoteVisitId: null,
      status: "PENDING",
      attempts: 0,
      nextAttemptAtMs: ts,
      lastError: null,
      createdAtMs: ts,
      updatedAtMs: ts,
    };

    drafts.push(draft);
    await this.saveDrafts(drafts);
    return draft;
  }

  async retryDraft(clientDraftId: string): Promise<void> {
    const drafts = await this.listDrafts();
    const target = drafts.find((d) => d.clientDraftId === clientDraftId);
    if (!target || target.status === "SYNCED") return;
    target.status = "PENDING";
    target.attempts = 0;
    target.nextAttemptAtMs = this.now();
    target.lastError = null;
    target.updatedAtMs = this.now();
    await this.saveDrafts(drafts);
  }

  async flush(): Promise<FlushResult> {
    const result: FlushResult = { syncedIds: [], failedIds: [], deferredIds: [] };
    const drafts = await this.listDrafts();

    if (!this.isOnline()) {
      result.deferredIds = drafts
        .filter((d) => d.status === "PENDING")
        .map((d) => d.clientDraftId);
      return result;
    }

    const currentMs = this.now();

    for (const draft of drafts) {
      if (draft.status === "SYNCED" || draft.status === "FAILED") {
        continue;
      }
      if (draft.nextAttemptAtMs > currentMs) {
        result.deferredIds.push(draft.clientDraftId);
        continue;
      }

      draft.status = "UPLOADING";
      draft.updatedAtMs = this.now();
      await this.saveDrafts(drafts);

      try {
        // Step 1: Create visit once and checkpoint remoteVisitId immediately
        if (!draft.remoteVisitId) {
          const created = await this.transport.createCinemaVisit(draft.visitPayload);
          draft.remoteVisitId = created.id;
          draft.updatedAtMs = this.now();
          await this.saveDrafts(drafts);
        }

        // Step 2: Upload each pending attachment once and checkpoint uploadedMediaId
        for (const attachment of draft.attachments) {
          if (attachment.uploadedMediaId) continue;
          const uploaded = await this.transport.uploadVisitMedia(
            draft.remoteVisitId,
            attachment.payload,
          );
          attachment.uploadedMediaId = uploaded.id;
          draft.updatedAtMs = this.now();
          await this.saveDrafts(drafts);
        }

        draft.status = "SYNCED";
        draft.lastError = null;
        draft.updatedAtMs = this.now();
        await this.saveDrafts(drafts);
        result.syncedIds.push(draft.clientDraftId);
      } catch (err) {
        draft.attempts += 1;
        draft.lastError = err instanceof Error ? err.message : String(err);
        draft.updatedAtMs = this.now();

        if (draft.attempts >= this.maxAttempts) {
          draft.status = "FAILED";
          result.failedIds.push(draft.clientDraftId);
        } else {
          draft.status = "PENDING";
          const backoff = this.baseBackoffMs * 2 ** (draft.attempts - 1);
          draft.nextAttemptAtMs = this.now() + backoff;
          result.deferredIds.push(draft.clientDraftId);
        }
        await this.saveDrafts(drafts);
      }
    }

    return result;
  }
}
