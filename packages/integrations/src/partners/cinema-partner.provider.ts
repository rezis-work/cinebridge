import { createHmac, timingSafeEqual } from "node:crypto";
import type { CinemaProvider } from "@cinebridge/application";
import type { PartnerShowtime } from "@cinebridge/domain";

export function signPartnerWebhookPayload(
  rawBody: string,
  webhookSecret: string,
  timestampSeconds: number,
): string {
  const sig = createHmac("sha256", webhookSecret)
    .update(`${timestampSeconds}.${rawBody}`)
    .digest("hex");
  return `t=${timestampSeconds},v1=${sig}`;
}

export interface CinemaPartnerProviderOptions {
  providerId?: string;
  displayName?: string;
  partnerBaseUrl?: string;
  webhookSecret: string;
  toleranceSeconds?: number;
}

/**
 * Authorized Cinema Partner Pilot adapter (Spec Page 11).
 * Provides authorized showtime schedules, tracked referral URLs, and HMAC-SHA256
 * verification for partner booking confirmation callbacks.
 */
export class AuthorizedCinemaPartnerProvider implements CinemaProvider {
  public readonly providerId: string;
  public readonly displayName: string;
  private readonly partnerBaseUrl: string;
  private readonly webhookSecret: string;
  private readonly toleranceSeconds: number;

  constructor(options: CinemaPartnerProviderOptions) {
    this.providerId = options.providerId ?? "cinebridge-partner-pilot";
    this.displayName = options.displayName ?? "Authorized Cinema Partner Pilot";
    this.partnerBaseUrl = (options.partnerBaseUrl ?? "https://tickets.partner.cinebridge.example").replace(
      /\/$/,
      "",
    );
    this.webhookSecret = options.webhookSecret;
    this.toleranceSeconds = options.toleranceSeconds ?? 300;
  }

  async getAuthorizedShowtimes(params: {
    cinemaId: string;
    cinemaName: string;
    city: string;
    countryCode: string;
    dateIso: string;
    sampleTitles: Array<{ id: string; canonicalTitle: string }>;
  }): Promise<PartnerShowtime[]> {
    const currencyCode = params.countryCode.toUpperCase() === "GE" ? "GEL" : "USD";
    const basePriceMinor = currencyCode === "GEL" ? 2400 : 1650;
    const slots = ["17:30:00Z", "20:15:00Z"];
    const titles =
      params.sampleTitles.length > 0
        ? params.sampleTitles.slice(0, 2)
        : [{ id: "", canonicalTitle: "Evening Feature" }];

    const out: PartnerShowtime[] = [];
    for (let i = 0; i < titles.length; i += 1) {
      const t = titles[i]!;
      const slot = slots[i % slots.length]!;
      const showtimeId = `${this.providerId}_${params.cinemaId.slice(0, 8)}_${params.dateIso}_${i + 1}`;
      out.push({
        showtimeId,
        partnerProvider: this.providerId,
        cinemaId: params.cinemaId,
        titleId: t.id || null,
        titleName: t.canonicalTitle,
        startsAt: `${params.dateIso}T${slot}`,
        format: i === 0 ? "IMAX" : "DOLBY",
        auditorium: `Hall ${i + 1}`,
        priceMinor: basePriceMinor + i * 400,
        currencyCode,
        referralUrl: `${this.partnerBaseUrl}/checkout?cinema=${encodeURIComponent(params.cinemaId)}&showtime=${encodeURIComponent(showtimeId)}&ref=cinebridge`,
        seatsAvailable: 42 - i * 8,
      });
    }
    return out;
  }

  buildReferralUrl(params: {
    cinemaId: string;
    partnerShowtimeId: string;
    bookingId: string;
  }): string {
    return `${this.partnerBaseUrl}/checkout?cinema=${encodeURIComponent(params.cinemaId)}&showtime=${encodeURIComponent(params.partnerShowtimeId)}&cb_booking=${encodeURIComponent(params.bookingId)}`;
  }

  verifyWebhookSignature(params: {
    rawBody: string;
    signatureHeader: string | undefined;
    now: Date;
  }): boolean {
    if (!params.signatureHeader) return false;
    const parts = Object.fromEntries(
      params.signatureHeader.split(",").map((part) => {
        const idx = part.indexOf("=");
        return idx > 0 ? [part.slice(0, idx).trim(), part.slice(idx + 1).trim()] : ["", ""];
      }),
    );

    const ts = Number.parseInt(parts.t ?? "", 10);
    const providedSig = parts.v1;
    if (!Number.isFinite(ts) || !providedSig) return false;

    const nowSec = Math.floor(params.now.getTime() / 1000);
    if (Math.abs(nowSec - ts) > this.toleranceSeconds) return false;

    const expectedHex = createHmac("sha256", this.webhookSecret)
      .update(`${ts}.${params.rawBody}`)
      .digest("hex");

    const providedBuf = Buffer.from(providedSig, "hex");
    const expectedBuf = Buffer.from(expectedHex, "hex");
    if (providedBuf.length !== expectedBuf.length) return false;
    return timingSafeEqual(providedBuf, expectedBuf);
  }
}
