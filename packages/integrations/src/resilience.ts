import type { CircuitState } from "@cinebridge/application";

export class ProviderHttpError extends Error {
  constructor(
    public readonly providerId: string,
    public readonly statusCode: number,
    message: string,
  ) {
    super(message);
    this.name = "ProviderHttpError";
  }

  get isRetryable(): boolean {
    return this.statusCode === 429 || this.statusCode >= 500;
  }
}

export class ProviderCircuitOpenError extends Error {
  constructor(public readonly providerId: string) {
    super(`Provider '${providerId}' circuit breaker is OPEN`);
    this.name = "ProviderCircuitOpenError";
  }
}

export interface ResilienceOptions {
  providerId: string;
  timeoutMs?: number;
  maxRetries?: number;
  baseDelayMs?: number;
  failureThreshold?: number;
  resetTimeoutMs?: number;
  maxConcurrent?: number;
  dailyQuotaLimit?: number;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
}

/**
 * Per-provider reliability wrapper implementing:
 * - Timeout
 * - Bounded retry with exponential backoff + jitter
 * - Circuit breaker (CLOSED -> OPEN -> HALF_OPEN)
 * - Concurrency semaphore
 * - Daily request quota tracking
 */
export class ResilientProviderExecutor {
  public readonly providerId: string;
  public readonly dailyQuotaLimit: number;

  private readonly timeoutMs: number;
  private readonly maxRetries: number;
  private readonly baseDelayMs: number;
  private readonly failureThreshold: number;
  private readonly resetTimeoutMs: number;
  private readonly maxConcurrent: number;
  private readonly now: () => number;
  private readonly sleep: (ms: number) => Promise<void>;

  private state: CircuitState = "CLOSED";
  private consecutiveFailures = 0;
  private openedAtMs: number | null = null;
  private lastError: string | null = null;
  private lastFailureAt: string | null = null;
  private inFlight = 0;
  private waitQueue: Array<() => void> = [];
  private dailyRequests = 0;
  private quotaDayKey: string;

  constructor(options: ResilienceOptions) {
    this.providerId = options.providerId;
    this.timeoutMs = options.timeoutMs ?? 5000;
    this.maxRetries = options.maxRetries ?? 2;
    this.baseDelayMs = options.baseDelayMs ?? 150;
    this.failureThreshold = options.failureThreshold ?? 3;
    this.resetTimeoutMs = options.resetTimeoutMs ?? 30_000;
    this.maxConcurrent = options.maxConcurrent ?? 4;
    this.dailyQuotaLimit = options.dailyQuotaLimit ?? 10_000;
    this.now = options.now ?? (() => Date.now());
    this.sleep =
      options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
    this.quotaDayKey = this.currentDayKey();
  }

  private currentDayKey(): string {
    return new Date(this.now()).toISOString().slice(0, 10);
  }

  private refreshDailyCounter(): void {
    const dayKey = this.currentDayKey();
    if (dayKey !== this.quotaDayKey) {
      this.quotaDayKey = dayKey;
      this.dailyRequests = 0;
    }
  }

  private checkCircuit(): void {
    if (this.state === "OPEN" && this.openedAtMs !== null) {
      if (this.now() - this.openedAtMs >= this.resetTimeoutMs) {
        this.state = "HALF_OPEN";
      } else {
        throw new ProviderCircuitOpenError(this.providerId);
      }
    }
  }

  private async acquireSlot(): Promise<void> {
    if (this.inFlight < this.maxConcurrent) {
      this.inFlight += 1;
      return;
    }
    await new Promise<void>((resolve) => {
      this.waitQueue.push(resolve);
    });
    this.inFlight += 1;
  }

  private releaseSlot(): void {
    this.inFlight = Math.max(0, this.inFlight - 1);
    const next = this.waitQueue.shift();
    if (next) next();
  }

  private recordSuccess(): void {
    this.state = "CLOSED";
    this.consecutiveFailures = 0;
    this.openedAtMs = null;
  }

  private recordFailure(err: unknown): void {
    this.consecutiveFailures += 1;
    this.lastError = err instanceof Error ? err.message : String(err);
    this.lastFailureAt = new Date(this.now()).toISOString();
    if (this.consecutiveFailures >= this.failureThreshold) {
      this.state = "OPEN";
      this.openedAtMs = this.now();
    }
  }

  private isRetryable(err: unknown): boolean {
    if (err instanceof ProviderHttpError) return err.isRetryable;
    if (err instanceof ProviderCircuitOpenError) return false;
    return true;
  }

  async execute<T>(operation: (signal: AbortSignal) => Promise<T>): Promise<T> {
    this.refreshDailyCounter();
    this.checkCircuit();

    await this.acquireSlot();
    try {
      let attempt = 0;
      let lastErr: unknown;

      while (attempt <= this.maxRetries) {
        this.dailyRequests += 1;
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(new Error("Provider timeout")), this.timeoutMs);

        try {
          const result = await operation(controller.signal);
          clearTimeout(timer);
          this.recordSuccess();
          return result;
        } catch (err) {
          clearTimeout(timer);
          lastErr = err;
          if (!this.isRetryable(err) || attempt === this.maxRetries) {
            this.recordFailure(err);
            throw err;
          }
          const backoff = this.baseDelayMs * Math.pow(2, attempt);
          const jitter = Math.floor(Math.random() * Math.max(1, Math.floor(backoff * 0.25)));
          await this.sleep(backoff + jitter);
          attempt += 1;
        }
      }

      this.recordFailure(lastErr);
      throw lastErr;
    } finally {
      this.releaseSlot();
    }
  }

  getTelemetry() {
    this.refreshDailyCounter();
    if (this.state === "OPEN" && this.openedAtMs !== null && this.now() - this.openedAtMs >= this.resetTimeoutMs) {
      this.state = "HALF_OPEN";
    }
    return {
      circuitState: this.state,
      consecutiveFailures: this.consecutiveFailures,
      lastError: this.lastError,
      lastFailureAt: this.lastFailureAt,
      dailyRequests: this.dailyRequests,
      dailyQuotaLimit: this.dailyQuotaLimit,
    };
  }
}
