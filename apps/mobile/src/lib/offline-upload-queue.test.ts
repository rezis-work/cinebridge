import { describe, expect, it } from "vitest";
import type {
  CreateCinemaVisitRequest,
  UploadVisitMediaRequest,
} from "@cinebridge/contracts";
import {
  InMemoryKeyValueStorage,
  OfflineVisitUploadQueue,
  type VisitUploadTransport,
} from "./offline-upload-queue";

const SAMPLE_VISIT: CreateCinemaVisitRequest = {
  titleId: "11111111-1111-4111-8111-111111111111",
  visitedAt: "2026-11-25T19:00:00.000Z",
  format: "IMAX",
  seat: "H14",
  visibility: "PRIVATE",
};

const TICKET_MEDIA: UploadVisitMediaRequest = {
  kind: "TICKET",
  mimeType: "image/jpeg",
  dataBase64: "dGlja2V0LWJ5dGVzLXNhbXBsZQ==",
  redactTicket: true,
  approvedForPublicCover: false,
};

const PHOTO_MEDIA: UploadVisitMediaRequest = {
  kind: "PHOTO",
  mimeType: "image/jpeg",
  dataBase64: "bG9iYnktcGhvdG8tc2FtcGxl",
  redactTicket: false,
  approvedForPublicCover: true,
};

describe("Mobile OfflineVisitUploadQueue", () => {
  it("persists drafts while offline and syncs cleanly once back online", async () => {
    const storage = new InMemoryKeyValueStorage();
    let online = false;
    let nowMs = 1_000_000;
    const createdVisits: CreateCinemaVisitRequest[] = [];
    const uploadedMedia: Array<{ visitId: string; kind: string }> = [];

    const transport: VisitUploadTransport = {
      createCinemaVisit: async (payload) => {
        createdVisits.push(payload);
        return { id: "remote-visit-1" };
      },
      uploadVisitMedia: async (visitId, payload) => {
        uploadedMedia.push({ visitId, kind: payload.kind });
        return { id: `media-${uploadedMedia.length}` };
      },
    };

    const queue = new OfflineVisitUploadQueue(storage, transport, {
      now: () => nowMs,
      isOnline: () => online,
    });

    await queue.enqueueVisitDraft({
      clientDraftId: "draft-1",
      visitPayload: SAMPLE_VISIT,
      attachments: [
        { localId: "att-ticket", payload: TICKET_MEDIA },
        { localId: "att-photo", payload: PHOTO_MEDIA },
      ],
    });

    // Idempotent duplicate enqueue should not create a second draft
    await queue.enqueueVisitDraft({
      clientDraftId: "draft-1",
      visitPayload: SAMPLE_VISIT,
    });

    const offlineFlush = await queue.flush();
    expect(offlineFlush.syncedIds).toEqual([]);
    expect(offlineFlush.deferredIds).toEqual(["draft-1"]);
    expect(createdVisits).toHaveLength(0);

    // Simulate app restart with same persistent storage and network restored
    online = true;
    nowMs += 5_000;
    const restartedQueue = new OfflineVisitUploadQueue(storage, transport, {
      now: () => nowMs,
      isOnline: () => online,
    });

    const onlineFlush = await restartedQueue.flush();
    expect(onlineFlush.syncedIds).toEqual(["draft-1"]);
    expect(createdVisits).toHaveLength(1);
    expect(uploadedMedia).toEqual([
      { visitId: "remote-visit-1", kind: "TICKET" },
      { visitId: "remote-visit-1", kind: "PHOTO" },
    ]);

    const drafts = await restartedQueue.listDrafts();
    expect(drafts).toHaveLength(1);
    expect(drafts[0]?.status).toBe("SYNCED");
    expect(drafts[0]?.remoteVisitId).toBe("remote-visit-1");
  });

  it("checkpoints partial progress and retries with exponential backoff without duplicating visits or media", async () => {
    const storage = new InMemoryKeyValueStorage();
    let nowMs = 10_000;
    let createCalls = 0;
    let mediaCalls = 0;
    let failSecondMedia = true;

    const transport: VisitUploadTransport = {
      createCinemaVisit: async () => {
        createCalls += 1;
        return { id: "visit-checkpoint-1" };
      },
      uploadVisitMedia: async (_visitId, payload) => {
        mediaCalls += 1;
        if (payload.kind === "PHOTO" && failSecondMedia) {
          failSecondMedia = false;
          throw new Error("Simulated cellular drop in cinema lobby");
        }
        return { id: `uploaded-${payload.kind}` };
      },
    };

    const queue = new OfflineVisitUploadQueue(storage, transport, {
      now: () => nowMs,
      baseBackoffMs: 2_000,
    });

    await queue.enqueueVisitDraft({
      clientDraftId: "draft-partial",
      visitPayload: SAMPLE_VISIT,
      attachments: [
        { localId: "att-1", payload: TICKET_MEDIA },
        { localId: "att-2", payload: PHOTO_MEDIA },
      ],
    });

    // Attempt 1: Visit created, TICKET uploaded, PHOTO fails transiently
    const first = await queue.flush();
    expect(first.deferredIds).toEqual(["draft-partial"]);
    expect(createCalls).toBe(1);
    expect(mediaCalls).toBe(2);

    // Immediate flush before backoff expires is skipped
    const tooEarly = await queue.flush();
    expect(tooEarly.deferredIds).toEqual(["draft-partial"]);
    expect(createCalls).toBe(1);
    expect(mediaCalls).toBe(2);

    // Advance past 2_000ms backoff -> resumes ONLY from PHOTO (zero duplicate visit/ticket!)
    nowMs += 2_500;
    const second = await queue.flush();
    expect(second.syncedIds).toEqual(["draft-partial"]);
    expect(createCalls).toBe(1);
    expect(mediaCalls).toBe(3);
  });

  it("marks draft as FAILED after maxAttempts and supports manual retryDraft()", async () => {
    const storage = new InMemoryKeyValueStorage();
    let nowMs = 50_000;
    let shouldFail = true;

    const transport: VisitUploadTransport = {
      createCinemaVisit: async () => {
        if (shouldFail) throw new Error("503 Service Unavailable");
        return { id: "visit-recovered" };
      },
      uploadVisitMedia: async () => ({ id: "media-ok" }),
    };

    const queue = new OfflineVisitUploadQueue(storage, transport, {
      now: () => nowMs,
      maxAttempts: 2,
      baseBackoffMs: 1_000,
    });

    await queue.enqueueVisitDraft({
      clientDraftId: "draft-flaky",
      visitPayload: SAMPLE_VISIT,
    });

    await queue.flush(); // attempt 1 -> PENDING (backoff 1000ms)
    nowMs += 1_500;
    const exhausted = await queue.flush(); // attempt 2 -> FAILED
    expect(exhausted.failedIds).toEqual(["draft-flaky"]);

    const failedDraft = (await queue.listDrafts())[0];
    expect(failedDraft?.status).toBe("FAILED");
    expect(failedDraft?.lastError).toContain("503");

    // Manual retry after outage resolves
    shouldFail = false;
    await queue.retryDraft("draft-flaky");
    const recovered = await queue.flush();
    expect(recovered.syncedIds).toEqual(["draft-flaky"]);
  });
});
