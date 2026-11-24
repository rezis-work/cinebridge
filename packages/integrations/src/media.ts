import { injectable } from "inversify";
import sharp from "sharp";
import type {
  MalwareScanner,
  MediaProcessor,
  ProcessedImageResult,
  RedactionBox,
} from "@cinebridge/application";
import { ValidationError, type RedactionStatus, type VisitMediaKind } from "@cinebridge/domain";

// Standard EICAR anti-malware test signature (non-malicious test string used to verify scanners)
const EICAR_SIGNATURE = "X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*";

export function detectImageMimeFromMagicBytes(
  buffer: Buffer,
): "image/jpeg" | "image/png" | "image/webp" | null {
  if (buffer.length < 12) return null;
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "image/jpeg";
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return "image/png";
  }
  // WebP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }
  return null;
}

@injectable()
export class SignatureMalwareScanner implements MalwareScanner {
  async scan(
    buffer: Buffer,
    _mimeType: string,
  ): Promise<{ status: "CLEAN" | "QUARANTINED"; reason?: string }> {
    const asLatin1 = buffer.toString("latin1");
    if (asLatin1.includes(EICAR_SIGNATURE)) {
      return { status: "QUARANTINED", reason: "EICAR_TEST_SIGNATURE_DETECTED" };
    }
    if (asLatin1.includes("<script") || asLatin1.includes("<?php")) {
      return { status: "QUARANTINED", reason: "SUSPICIOUS_EMBEDDED_SCRIPT" };
    }
    return { status: "CLEAN" };
  }
}

const DEFAULT_TICKET_REDACTION_BOXES: RedactionBox[] = [
  // Default bottom barcode/QR zone
  { xRatio: 0.08, yRatio: 0.65, widthRatio: 0.84, heightRatio: 0.28 },
  // Default top-right booking/payment reference zone
  { xRatio: 0.55, yRatio: 0.05, widthRatio: 0.4, heightRatio: 0.16 },
];

function buildRedactionOverlaySvg(
  width: number,
  height: number,
  boxes: RedactionBox[],
): Buffer {
  const rects = boxes
    .map((box) => {
      const x = Math.round(box.xRatio * width);
      const y = Math.round(box.yRatio * height);
      const w = Math.max(4, Math.round(box.widthRatio * width));
      const h = Math.max(4, Math.round(box.heightRatio * height));
      return `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#111111" rx="4" />`;
    })
    .join("");

  return Buffer.from(
    `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">${rects}</svg>`,
  );
}

@injectable()
export class SharpMediaProcessor implements MediaProcessor {
  async processVisitImage(params: {
    buffer: Buffer;
    declaredMimeType: string;
    kind: VisitMediaKind;
    redactTicket?: boolean;
    redactionBoxes?: RedactionBox[];
  }): Promise<ProcessedImageResult> {
    const detected = detectImageMimeFromMagicBytes(params.buffer);
    if (!detected) {
      throw new ValidationError(
        "Unsupported or corrupted image file. Only JPEG, PNG, and WebP images are permitted.",
        { field: "dataBase64" },
      );
    }

    if (detected !== params.declaredMimeType) {
      throw new ValidationError(
        `Declared MIME type (${params.declaredMimeType}) does not match actual image bytes (${detected})`,
        { field: "mimeType" },
      );
    }

    // Re-encode with sharp WITHOUT .withMetadata() -> strips 100% of EXIF, GPS, ICC camera serials
    let pipeline = sharp(params.buffer, { failOn: "error" })
      .rotate()
      .resize({ width: 1200, height: 1200, fit: "inside", withoutEnlargement: true });

    const preOutput = await pipeline.toBuffer({ resolveWithObject: true });
    const outWidth = preOutput.info.width;
    const outHeight = preOutput.info.height;

    let redactionStatus: RedactionStatus =
      params.kind === "TICKET" ? "PENDING" : "NOT_REQUIRED";

    pipeline = sharp(preOutput.data);

    if (
      params.kind === "TICKET" &&
      (params.redactTicket === true || (params.redactionBoxes && params.redactionBoxes.length > 0))
    ) {
      const boxes =
        params.redactionBoxes && params.redactionBoxes.length > 0
          ? params.redactionBoxes
          : DEFAULT_TICKET_REDACTION_BOXES;
      const overlay = buildRedactionOverlaySvg(outWidth, outHeight, boxes);
      pipeline = pipeline.composite([{ input: overlay, top: 0, left: 0 }]);
      redactionStatus = "REDACTED";
    }

    let sanitizedBuffer: Buffer;
    if (detected === "image/png") {
      sanitizedBuffer = await pipeline.png({ compressionLevel: 8 }).toBuffer();
    } else if (detected === "image/webp") {
      sanitizedBuffer = await pipeline.webp({ quality: 84 }).toBuffer();
    } else {
      sanitizedBuffer = await pipeline.jpeg({ quality: 85, mozjpeg: true }).toBuffer();
    }

    const thumbnailBuffer = await sharp(sanitizedBuffer)
      .resize({ width: 400, height: 400, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 78 })
      .toBuffer();

    return {
      sanitizedBuffer,
      thumbnailBuffer,
      detectedMimeType: detected,
      width: outWidth,
      height: outHeight,
      exifStripped: true,
      redactionStatus,
    };
  }
}
