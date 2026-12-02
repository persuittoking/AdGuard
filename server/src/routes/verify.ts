import { Router } from 'express';
import multer from 'multer';
import { prisma } from '../db/prisma';
import { computeSha256Buffer } from '../utils/fileValidation';
import { generateCertificateQrDataUrl, getAllowedTimeWindowsForCategory } from '../services/workflow';

export const verifyRouter = Router();

const memoryUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 55 * 1024 * 1024 },
});

async function formatCertificateResponse(cert: any) {
  const fileHashes: Array<{ filename: string; sha256: string; mime: string }> = JSON.parse(
    cert.fileHashesJson || '[]'
  );
  const channels: string[] = JSON.parse(cert.submission.channelsJson || '[]');
  const qrDataUrl = await generateCertificateQrDataUrl(cert.number);
  const expired = new Date(cert.validUntil) < new Date();
  const isValid = !cert.revoked && !expired && cert.submission.status === 'CLEARED';

  return {
    number: cert.number,
    isValid,
    revoked: cert.revoked,
    revokeReason: cert.revokeReason,
    expired,
    clearedAt: cert.clearedAt,
    validUntil: cert.validUntil,
    clearedBy: cert.clearedBy,
    delegatedFrom: cert.delegatedFrom,
    fileHashes,
    qrDataUrl,
    submission: {
      id: cert.submission.id,
      title: cert.submission.title,
      brand: cert.submission.brand,
      category: cert.submission.category,
      type: cert.submission.type,
      status: cert.submission.status,
      agencyName: cert.submission.agency.name,
      channels,
      thumbnailPath: cert.submission.mediaFiles[0]?.path ?? null,
      thumbnailMime: cert.submission.mediaFiles[0]?.mime ?? null,
      allowedTimeWindows: getAllowedTimeWindowsForCategory(cert.submission.category, channels),
    },
  };
}

// GET /api/verify?c=AG-UZ-2026-000001
verifyRouter.get('/', async (req, res, next) => {
  try {
    const certNo = String(req.query.c || '').trim().toUpperCase();
    if (!certNo) {
      return res.status(400).json({ error: 'Ruxsatnoma raqamini kiriting' });
    }

    const cert = await prisma.certificate.findUnique({
      where: { number: certNo },
      include: {
        clearedBy: { select: { name: true, role: true } },
        delegatedFrom: { select: { name: true, role: true } },
        submission: {
          include: {
            agency: { select: { name: true } },
            mediaFiles: { take: 1, select: { path: true, mime: true } },
          },
        },
      },
    });

    if (!cert) {
      return res.status(404).json({
        matched: false,
        message: 'Mos ruxsatnoma topilmadi.',
      });
    }

    const formatted = await formatCertificateResponse(cert);
    return res.json({
      matched: formatted.isValid,
      message: formatted.isValid
        ? 'Valid clearance certificate found.'
        : formatted.revoked
          ? `Certificate is VOID / revoked: ${formatted.revokeReason || 'file modified or revoked'}`
          : 'Certificate has expired.',
      certificate: formatted,
    });
  } catch (err) {
    return next(err);
  }
});

// POST /api/verify/file — Upload a file (with optional certificateNo) and compare SHA-256
verifyRouter.post('/file', memoryUpload.single('file'), async (req, res, next) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'Tekshirish uchun fayl yuklang' });
    }
    const sha256 = computeSha256Buffer(req.file.buffer);
    const certNo = typeof req.body.certificateNo === 'string' ? req.body.certificateNo.trim().toUpperCase() : '';

    if (certNo) {
      const cert = await prisma.certificate.findUnique({
        where: { number: certNo },
        include: {
          clearedBy: { select: { name: true, role: true } },
          delegatedFrom: { select: { name: true, role: true } },
          submission: {
            include: {
              agency: { select: { name: true } },
              mediaFiles: { take: 1, select: { path: true, mime: true } },
            },
          },
        },
      });
      if (!cert) {
        return res.json({
          matched: false,
          uploadedSha256: sha256,
          message: 'Bu raqam bo‘yicha ruxsatnoma topilmadi.',
        });
      }
      const hashes: Array<{ sha256: string }> = JSON.parse(cert.fileHashesJson || '[]');
      const fileMatches = hashes.some((h) => h.sha256 === sha256);
      const formatted = await formatCertificateResponse(cert);
      return res.json({
        matched: fileMatches && formatted.isValid,
        fileMatches,
        uploadedSha256: sha256,
        message: !fileMatches
          ? 'File hash DOES NOT MATCH the approved file on this certificate.'
          : !formatted.isValid
            ? `File hash matches, but certificate is ${formatted.revoked ? 'VOID / revoked' : 'expired'}.`
            : 'File matches the approved clearance certificate (SHA-256 verified).',
        certificate: formatted,
      });
    }

    // Search all certificates for matching file hash
    const certs = await prisma.certificate.findMany({
      where: { fileHashesJson: { contains: sha256 } },
      include: {
        clearedBy: { select: { name: true, role: true } },
        delegatedFrom: { select: { name: true, role: true } },
        submission: {
          include: {
            agency: { select: { name: true } },
            mediaFiles: { take: 1, select: { path: true, mime: true } },
          },
        },
      },
      orderBy: { clearedAt: 'desc' },
    });

    if (certs.length === 0) {
      return res.json({
        matched: false,
        fileMatches: false,
        uploadedSha256: sha256,
        message: 'Bu fayl uchun ruxsatnoma topilmadi.',
      });
    }

    const formatted = await formatCertificateResponse(certs[0]);
    return res.json({
      matched: formatted.isValid,
      fileMatches: true,
      uploadedSha256: sha256,
      message: formatted.isValid
        ? 'File matches an approved clearance certificate (SHA-256 verified).'
        : `File matches certificate ${formatted.number}, which is ${formatted.revoked ? 'VOID / revoked' : 'expired'}.`,
      certificate: formatted,
    });
  } catch (err) {
    return next(err);
  }
});
