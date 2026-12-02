import crypto from 'crypto';
import fs from 'fs';
import sharp from 'sharp';

export interface ValidatedFileInfo {
  mime: string;
  sha256: string;
  size: number;
  width?: number;
  height?: number;
}

const MAX_SIZES: Record<string, number> = {
  banner: 15 * 1024 * 1024, // 15 MB
  video: 50 * 1024 * 1024, // 50 MB
  audio: 20 * 1024 * 1024, // 20 MB
  social: 50 * 1024 * 1024, // 50 MB
  certificate: 15 * 1024 * 1024, // 15 MB
};

/**
 * Inspect magic bytes to validate actual file content MIME type.
 */
export function detectMimeByMagicBytes(buffer: Buffer): string | null {
  if (buffer.length < 12) return null;

  // PDF: %PDF
  if (buffer.subarray(0, 4).toString('ascii') === '%PDF') {
    return 'application/pdf';
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    return 'image/png';
  }
  // WEBP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  // WAV: RIFF....WAVE
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WAVE'
  ) {
    return 'audio/wav';
  }
  // MP4: ....ftyp
  if (buffer.subarray(4, 8).toString('ascii') === 'ftyp') {
    return 'video/mp4';
  }
  // MP3: ID3 or MPEG sync frame (FF FB / FF F3 / FF F2 / FF FA)
  if (
    buffer.subarray(0, 3).toString('ascii') === 'ID3' ||
    (buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0)
  ) {
    return 'audio/mpeg';
  }

  return null;
}

export function isMimeAllowedForType(adType: string, mime: string): boolean {
  const imageMimes = ['image/jpeg', 'image/png', 'image/webp'];
  const videoMimes = ['video/mp4'];
  const audioMimes = ['audio/mpeg', 'audio/wav'];

  if (adType === 'banner') return imageMimes.includes(mime);
  if (adType === 'video') return videoMimes.includes(mime);
  if (adType === 'audio') return audioMimes.includes(mime);
  if (adType === 'social') return [...imageMimes, ...videoMimes].includes(mime);
  if (adType === 'certificate') return [...imageMimes, 'application/pdf'].includes(mime);
  return false;
}

export function computeSha256Buffer(buffer: Buffer): string {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

export function computeSha256File(filePath: string): string {
  const buf = fs.readFileSync(filePath);
  return computeSha256Buffer(buf);
}

export async function validateUploadedFile(
  filePath: string,
  adType: string
): Promise<ValidatedFileInfo> {
  const stat = fs.statSync(filePath);
  const maxSize = MAX_SIZES[adType] ?? 15 * 1024 * 1024;
  if (stat.size === 0) {
    throw new Error('Fayl bo‘sh');
  }
  if (stat.size > maxSize) {
    throw new Error(`Fayl hajmi ${Math.round(maxSize / (1024 * 1024))} MB dan oshmasligi kerak`);
  }

  const fullBuffer = fs.readFileSync(filePath);
  const detectedMime = detectMimeByMagicBytes(fullBuffer);
  if (!detectedMime) {
    throw new Error('Fayl formati qo‘llab-quvvatlanmaydi');
  }
  if (!isMimeAllowedForType(adType, detectedMime)) {
    throw new Error(`Bu turdagi fayl (${detectedMime}) tanlangan reklama turiga mos emas`);
  }

  const sha256 = computeSha256Buffer(fullBuffer);
  let width: number | undefined;
  let height: number | undefined;

  if (detectedMime.startsWith('image/')) {
    try {
      const meta = await sharp(fullBuffer).metadata();
      width = meta.width;
      height = meta.height;
    } catch {
      // Non-fatal if sharp cannot read metadata
    }
  }

  return {
    mime: detectedMime,
    sha256,
    size: stat.size,
    width,
    height,
  };
}
