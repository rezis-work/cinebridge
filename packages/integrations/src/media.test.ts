import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { ValidationError } from "@cinebridge/domain";
import { SharpMediaProcessor, SignatureMalwareScanner } from "./media.js";

describe("Secure Media Pipeline (EXIF removal, magic-byte validation, malware scan, ticket redaction)", () => {
  const processor = new SharpMediaProcessor();
  const scanner = new SignatureMalwareScanner();

  it("strips 100% of EXIF metadata from uploaded JPEGs and generates WebP thumbnails", async () => {
    const jpegWithExif = await sharp({
      create: { width: 200, height: 150, channels: 3, background: { r: 220, g: 220, b: 220 } },
    })
      .jpeg()
      .withExif({
        IFD0: {
          Make: "TestCamera",
          Model: "SecretGPSPhone",
          ImageDescription: "Private GPS Location 41.7151, 44.8271",
        },
      })
      .toBuffer();

    const beforeMeta = await sharp(jpegWithExif).metadata();
    expect(beforeMeta.exif).toBeDefined();

    const processed = await processor.processVisitImage({
      buffer: jpegWithExif,
      declaredMimeType: "image/jpeg",
      kind: "PHOTO",
    });

    expect(processed.exifStripped).toBe(true);
    expect(processed.redactionStatus).toBe("NOT_REQUIRED");
    expect(processed.detectedMimeType).toBe("image/jpeg");

    const afterMeta = await sharp(processed.sanitizedBuffer).metadata();
    expect(afterMeta.exif).toBeUndefined();
    expect(processed.sanitizedBuffer.toString("latin1")).not.toContain("SecretGPSPhone");

    const thumbMeta = await sharp(processed.thumbnailBuffer).metadata();
    expect(thumbMeta.format).toBe("webp");
  });

  it("applies opaque redaction masks on TICKET images when redactTicket=true", async () => {
    const whiteTicketPng = await sharp({
      create: { width: 300, height: 400, channels: 3, background: { r: 255, g: 255, b: 255 } },
    })
      .png()
      .toBuffer();

    const unredacted = await processor.processVisitImage({
      buffer: whiteTicketPng,
      declaredMimeType: "image/png",
      kind: "TICKET",
      redactTicket: false,
    });
    expect(unredacted.redactionStatus).toBe("PENDING");

    const redacted = await processor.processVisitImage({
      buffer: whiteTicketPng,
      declaredMimeType: "image/png",
      kind: "TICKET",
      redactTicket: true,
    });
    expect(redacted.redactionStatus).toBe("REDACTED");

    // Verify bottom QR zone pixels were darkened by the redaction mask
    const rawPixels = await sharp(redacted.sanitizedBuffer)
      .extract({ left: 100, top: 300, width: 10, height: 10 })
      .raw()
      .toBuffer();
    expect(rawPixels[0]).toBeLessThan(30);
  });

  it("rejects spoofed MIME types and corrupted/non-image payloads", async () => {
    const fakeJpg = Buffer.from("THIS IS NOT AN IMAGE FILE AT ALL");
    await expect(
      processor.processVisitImage({
        buffer: fakeJpg,
        declaredMimeType: "image/jpeg",
        kind: "PHOTO",
      }),
    ).rejects.toThrow(ValidationError);

    const pngBytes = await sharp({
      create: { width: 32, height: 32, channels: 3, background: { r: 10, g: 20, b: 30 } },
    })
      .png()
      .toBuffer();

    await expect(
      processor.processVisitImage({
        buffer: pngBytes,
        declaredMimeType: "image/jpeg", // Spoofed MIME!
        kind: "PHOTO",
      }),
    ).rejects.toThrow(ValidationError);
  });

  it("quarantines payloads containing EICAR malware test signature or embedded scripts", async () => {
    const eicarPayload = Buffer.from(
      "X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*",
    );
    const result = await scanner.scan(eicarPayload, "image/jpeg");
    expect(result.status).toBe("QUARANTINED");

    const cleanRes = await scanner.scan(Buffer.from([0xff, 0xd8, 0xff, 0xe0]), "image/jpeg");
    expect(cleanRes.status).toBe("CLEAN");
  });
});
