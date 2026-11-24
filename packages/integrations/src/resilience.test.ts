import { describe, expect, it } from "vitest";
import {
  ProviderCircuitOpenError,
  ProviderHttpError,
  ResilientProviderExecutor,
} from "./resilience.js";

describe("ResilientProviderExecutor", () => {
  it("retries transient 503 errors with backoff and succeeds when provider recovers", async () => {
    let attempts = 0;
    const executor = new ResilientProviderExecutor({
      providerId: "tmdb",
      maxRetries: 2,
      baseDelayMs: 1,
      sleep: async () => undefined,
    });

    const result = await executor.execute(async () => {
      attempts += 1;
      if (attempts < 3) {
        throw new ProviderHttpError("tmdb", 503, "Service unavailable");
      }
      return "ok";
    });

    expect(result).toBe("ok");
    expect(attempts).toBe(3);
    expect(executor.getTelemetry().circuitState).toBe("CLOSED");
  });

  it("does not retry non-retryable 404 errors and trips circuit breaker after threshold", async () => {
    let currentMs = 1_000_000;
    const executor = new ResilientProviderExecutor({
      providerId: "tmdb",
      maxRetries: 2,
      failureThreshold: 2,
      resetTimeoutMs: 10_000,
      now: () => currentMs,
      sleep: async () => undefined,
    });

    await expect(
      executor.execute(async () => {
        throw new ProviderHttpError("tmdb", 404, "Not found");
      }),
    ).rejects.toThrow(ProviderHttpError);

    await expect(
      executor.execute(async () => {
        throw new ProviderHttpError("tmdb", 500, "Server error");
      }),
    ).rejects.toThrow(ProviderHttpError);

    expect(executor.getTelemetry().circuitState).toBe("OPEN");

    // Next call fails fast while circuit is OPEN
    await expect(executor.execute(async () => "should-not-run")).rejects.toThrow(
      ProviderCircuitOpenError,
    );

    // After cooldown, circuit enters HALF_OPEN and closes on success
    currentMs += 11_000;
    const recovered = await executor.execute(async () => "recovered");
    expect(recovered).toBe("recovered");
    expect(executor.getTelemetry().circuitState).toBe("CLOSED");
  });

  it("enforces max concurrency limits", async () => {
    const executor = new ResilientProviderExecutor({
      providerId: "tvmaze",
      maxConcurrent: 2,
      maxRetries: 0,
    });

    let active = 0;
    let peak = 0;
    const task = () =>
      executor.execute(async () => {
        active += 1;
        peak = Math.max(peak, active);
        await new Promise((r) => setTimeout(r, 15));
        active -= 1;
        return true;
      });

    await Promise.all([task(), task(), task(), task(), task()]);
    expect(peak).toBeLessThanOrEqual(2);
  });
});
