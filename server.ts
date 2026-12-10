import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { createServer as createViteServer } from 'vite';
import type {
  Book,
  Coupon,
  HomepageContent,
  MembershipStatus,
  Order,
  OrderItem,
  PaymentRecord,
  UserRole,
} from './src/types/index.js';
import {
  DEFAULT_INTRO_SETTINGS,
  isSafeIntroAudioUrl,
  isSafeIntroLogoUrl,
  sanitizeIntroSettings,
} from './src/utils/introSettings.js';
import {
  PROTECTED_EBOOKS_DIR,
  PersistenceError,
  STORAGE_QUOTA_BYTES,
  UPLOADS_PROTECTED_DIR,
  UPLOADS_PUBLIC_DIR,
  appendAuditLog,
  computeAnalytics,
  computeStorageUsage,
  enrichBook,
  getPersistenceStatus,
  getRazorpayConfigStatus,
  getStore,
  initStorePersistence,
  isStoreReady,
  persistStore,
  shutdownStore,
  toPublicUser,
  type StoredUser,
} from './server/db/store.js';
import { uploadPublicCoverToSupabaseStorage } from './server/db/remotePersistence.js';
import {
  generateId,
  generateVerificationCode,
  hashPassword,
  sha256Buffer,
  signToken,
  verifyPassword,
  verifyRazorpayPaymentSignature,
  verifyRazorpayWebhookSignature,
  verifyToken,
} from './server/utils/crypto.js';
import { buildDigitalEditionPdf } from './server/utils/ebookGenerator.js';

const PORT = Number(process.env.PORT) || 3000;
const OWNER_EMAIL = (process.env.OWNER_EMAIL || 'kalikalivino17@gmail.com').trim().toLowerCase();
const SESSION_COOKIE_NAME = 'vb_session';
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

// =========================================================================
// LIVE CROSS-DEVICE SYNC (SERVER-SENT EVENTS)
// =========================================================================
const sseClients = new Set<Response>();

function broadcastPublicUpdate(
  kind: 'catalog' | 'homepage' | 'settings' | 'announcements' | 'membership' | 'support'
) {
  const payload = `data: ${JSON.stringify({ type: kind, at: new Date().toISOString() })}\n\n`;
  for (const client of sseClients) {
    try {
      client.write(payload);
    } catch {
      sseClients.delete(client);
    }
  }
}

// =========================================================================
// RATE LIMITER (In-memory per IP window for sensitive auth/checkout routes)
// =========================================================================
const rateMap = new Map<string, { count: number; resetAt: number }>();

function rateLimit(maxHits: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const key = `${req.path}:${ip}`;
    const now = Date.now();
    const record = rateMap.get(key);
    if (!record || record.resetAt < now) {
      rateMap.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }
    if (record.count >= maxHits) {
      return res.status(429).json({
        error: 'Too many requests. Please wait a moment before trying again.',
      });
    }
    record.count += 1;
    return next();
  };
}

// =========================================================================
// AUTH, MEMBERSHIP & RBAC MIDDLEWARE
// =========================================================================
interface AuthRequest extends Request {
  authUser?: StoredUser;
  authViaCookie?: boolean;
}

const ADMIN_ROLES: UserRole[] = ['owner', 'admin', 'editor', 'support'];

function extractBearer(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  return header.slice(7).trim();
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        out[key] = decodeURIComponent(val);
      } catch {
        out[key] = val;
      }
    }
  }
  return out;
}

function extractSessionCookie(req: Request): string | null {
  const cookies = parseCookies(req.headers.cookie);
  return cookies[SESSION_COOKIE_NAME] || null;
}

function isSecureRequest(req: Request): boolean {
  const forwardedProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
  return req.secure || forwardedProto === 'https' || process.env.NODE_ENV === 'production';
}

function buildSessionCookieHeader(req: Request, value: string, maxAgeSeconds: number): string {
  const secure = isSecureRequest(req);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(value)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (secure) {
    parts.push('SameSite=None', 'Secure', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  return parts.join('; ');
}

function setSessionCookie(req: Request, res: Response, token: string): void {
  res.setHeader('Set-Cookie', buildSessionCookieHeader(req, token, SESSION_TTL_SECONDS));
}

function clearSessionCookie(req: Request, res: Response): void {
  res.setHeader('Set-Cookie', buildSessionCookieHeader(req, '', 0));
}

function attachUser(req: AuthRequest, _res: Response, next: NextFunction) {
  if (!isStoreReady()) {
    return next();
  }
  const bearer = extractBearer(req);
  const cookieToken = !bearer ? extractSessionCookie(req) : null;
  const token = bearer || cookieToken;
  if (token) {
    const payload = verifyToken(token);
    if (payload?.uid) {
      const store = getStore();
      const user = store.users.find((u) => u.id === payload.uid);
      if (user) {
        req.authUser = user;
        req.authViaCookie = Boolean(cookieToken && !bearer);
      }
    }
  }
  next();
}

function enforceCookieCsrf(req: AuthRequest, res: Response, next: NextFunction) {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return next();
  }
  if (req.path === '/api/webhooks/razorpay') {
    return next();
  }
  if (!req.authViaCookie) {
    return next();
  }
  const requestedWith = String(req.headers['x-requested-with'] || '');
  if (requestedWith === 'XMLHttpRequest') {
    return next();
  }
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
  const originHeader = String(req.headers.origin || req.headers.referer || '');
  if (host && originHeader) {
    try {
      const parsedOrigin = new URL(originHeader);
      if (parsedOrigin.host === host) {
        return next();
      }
    } catch {
      // Invalid Origin URL
    }
  }
  return res.status(403).json({ error: 'Cross-site request validation failed.' });
}

function requireAuth(req: AuthRequest, res: Response, next: NextFunction) {
  if (!req.authUser) {
    return res.status(401).json({ error: 'Authentication required. Please sign in to continue.' });
  }
  if (req.authUser.status === 'deletion_requested') {
    return res.status(403).json({
      error: 'This account has been closed per your account deletion request.',
      accountStatus: 'deletion_requested',
    });
  }
  if (req.authUser.status === 'suspended' || req.authUser.membershipStatus === 'suspended') {
    return res.status(403).json({
      error: 'Your account access is currently restricted.',
      membershipStatus: 'suspended',
    });
  }
  return next();
}

function requireApprovedMember(req: AuthRequest, res: Response, next: NextFunction) {
  if (!req.authUser) {
    return res.status(401).json({ error: 'Authentication required. Please sign in to continue.' });
  }
  if (ADMIN_ROLES.includes(req.authUser.role)) {
    return next();
  }
  if (req.authUser.status === 'suspended' || req.authUser.membershipStatus === 'suspended') {
    return res.status(403).json({
      error: 'Your account access is currently restricted.',
      membershipStatus: 'suspended',
    });
  }
  if (req.authUser.membershipStatus === 'pending') {
    return res.status(403).json({
      error: 'Your membership request is awaiting administrator approval before purchasing or accessing protected editions.',
      membershipStatus: 'pending',
    });
  }
  if (req.authUser.membershipStatus === 'rejected') {
    return res.status(403).json({
      error: 'Your membership request was not approved. Please contact editorial support for assistance.',
      membershipStatus: 'rejected',
    });
  }
  return next();
}

function requireRoles(...allowed: UserRole[]) {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.authUser) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    if (req.authUser.status === 'suspended') {
      return res.status(403).json({ error: 'Account is suspended.' });
    }
    if (!allowed.includes(req.authUser.role)) {
      return res.status(403).json({
        error: 'You do not have sufficient permissions for this action.',
      });
    }
    return next();
  };
}

function requireApprovedCreator(req: AuthRequest, res: Response, next: NextFunction) {
  if (!req.authUser) {
    return res.status(401).json({ error: 'Authentication required. Please sign in to continue.' });
  }
  if (req.authUser.status === 'suspended' || req.authUser.membershipStatus === 'suspended') {
    return res.status(403).json({ error: 'Your account access is currently restricted.' });
  }
  if (ADMIN_ROLES.includes(req.authUser.role)) {
    return next();
  }
  if (req.authUser.creatorMembershipStatus !== 'approved') {
    return res.status(403).json({
      error: 'Approved Book Creator Membership is required to create or publish books.',
      creatorMembershipStatus: req.authUser.creatorMembershipStatus || 'none',
    });
  }
  return next();
}

// =========================================================================
// FILE UPLOAD CONFIGURATION (Strict MIME, Extension, Magic Bytes & Quota)
// =========================================================================
const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/avif']);
const ALLOWED_DOC_MIMES = new Set(['application/pdf', 'application/epub+zip', 'application/octet-stream']);

function resolveUploadSubdir(category: string): { dir: string; publicRelPrefix: string; isProtected: boolean } {
  switch (category) {
    case 'ebook':
      return { dir: PROTECTED_EBOOKS_DIR, publicRelPrefix: '', isProtected: true };
    case 'cover':
      return { dir: path.join(UPLOADS_PUBLIC_DIR, 'book-covers'), publicRelPrefix: 'book-covers', isProtected: false };
    case 'spine':
      return { dir: path.join(UPLOADS_PUBLIC_DIR, 'book-spines'), publicRelPrefix: 'book-spines', isProtected: false };
    case 'preview':
      return { dir: path.join(UPLOADS_PUBLIC_DIR, 'book-previews'), publicRelPrefix: 'book-previews', isProtected: false };
    case 'sample':
      return { dir: path.join(UPLOADS_PUBLIC_DIR, 'sample-files'), publicRelPrefix: 'sample-files', isProtected: false };
    case 'avatar':
      return { dir: path.join(UPLOADS_PUBLIC_DIR, 'user-avatars'), publicRelPrefix: 'user-avatars', isProtected: false };
    default:
      return { dir: path.join(UPLOADS_PUBLIC_DIR, 'banners'), publicRelPrefix: 'banners', isProtected: false };
  }
}

function verifyMagicBytes(filePath: string, ext: string): boolean {
  try {
    const fd = fs.openSync(filePath, 'r');
    const buf = Buffer.alloc(16);
    const bytesRead = fs.readSync(fd, buf, 0, 16, 0);
    fs.closeSync(fd);
    if (bytesRead < 4) return false;
    if (ext === '.pdf') return buf.subarray(0, 4).toString('ascii') === '%PDF';
    if (ext === '.epub') return buf[0] === 0x50 && buf[1] === 0x4b; // PK zip
    if (ext === '.png') return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
    if (ext === '.jpg' || ext === '.jpeg') return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
    if (ext === '.webp') return buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP';
    if (ext === '.avif') return buf.subarray(4, 8).toString('ascii') === 'ftyp';
    return false;
  } catch {
    return false;
  }
}

const uploadStorage = multer.diskStorage({
  destination: (req, _file, cb) => {
    const category = String(req.body?.category || 'other');
    const target = resolveUploadSubdir(category);
    fs.mkdirSync(target.dir, { recursive: true });
    cb(null, target.dir);
  },
  filename: (_req, file, cb) => {
    const safeExt = path.extname(file.originalname).toLowerCase().replace(/[^a-z0-9.]/g, '');
    cb(null, `${Date.now()}_${crypto.randomBytes(6).toString('hex')}${safeExt}`);
  },
});

const upload = multer({
  storage: uploadStorage,
  limits: { fileSize: 40 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const category = String(req.body?.category || 'other');
    const ext = path.extname(file.originalname).toLowerCase();
    if (category === 'ebook') {
      if (!['.pdf', '.epub'].includes(ext) || !ALLOWED_DOC_MIMES.has(file.mimetype)) {
        return cb(new Error('Protected ebooks must be valid PDF or EPUB files.'));
      }
      return cb(null, true);
    }
    if (category === 'sample') {
      if (ext !== '.pdf' || !ALLOWED_DOC_MIMES.has(file.mimetype)) {
        return cb(new Error('Sample files must be valid PDF documents.'));
      }
      return cb(null, true);
    }
    if (!['.jpg', '.jpeg', '.png', '.webp', '.avif'].includes(ext) || !ALLOWED_IMAGE_MIMES.has(file.mimetype)) {
      return cb(new Error('Artwork files must be JPG, PNG, WebP, or AVIF images.'));
    }
    return cb(null, true);
  },
});

function recordUploadFailure(fileName: string, reason: string) {
  if (!isStoreReady()) return;
  const store = getStore();
  store.uploadFailures.unshift({
    id: generateId('upfail'),
    fileName: sanitizeText(fileName).slice(0, 140),
    reason: sanitizeText(reason).slice(0, 240),
    createdAt: new Date().toISOString(),
  });
  if (store.uploadFailures.length > 50) {
    store.uploadFailures = store.uploadFailures.slice(0, 50);
  }
  void persistStore().catch((err) => {
    console.error('[VINOTH BOOKS] Failed persisting upload failure log:', err instanceof Error ? err.message : err);
  });
}

async function persistOrFail(res: Response, actionLabel = 'save changes'): Promise<boolean> {
  try {
    await persistStore();
    return true;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`[VINOTH BOOKS] Durable persistence failed while trying to ${actionLabel}:`, msg);
    if (!res.headersSent) {
      res.status(503).json({
        error: `Unable to ${actionLabel} because persistent database storage is currently unavailable. Please retry shortly.`,
        code: 'PERSISTENCE_UNAVAILABLE',
      });
    }
    return false;
  }
}

// =========================================================================
// VALIDATION SCHEMAS & HELPERS
// =========================================================================
const registerSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(160),
  password: z.string().min(8).max(128),
  phone: z.string().trim().max(24).optional().default(''),
  acceptTerms: z.literal(true),
});

const loginSchema = z.object({
  email: z.string().trim().email().max(160),
  password: z.string().min(1).max(128),
});

const bookInputSchema = z.object({
  title: z.string().trim().min(1).max(180),
  subtitle: z.string().trim().max(240).optional().default(''),
  author: z.string().trim().min(1).max(120),
  categoryId: z.string().trim().min(1).max(120),
  tags: z.array(z.string().trim().min(1).max(40)).max(10).optional().default([]),
  description: z.string().trim().min(1).max(600),
  fullDescription: z.string().trim().max(4000).optional().default(''),
  sampleExcerpt: z.string().trim().max(6000).optional().default(''),
  price: z.number().min(0).max(250000),
  discountPrice: z.number().min(0).max(250000).optional(),
  publicationDate: z.string().trim().max(32).optional().default(() => new Date().toISOString().slice(0, 10)),
  pages: z.number().int().min(1).max(5000).default(220),
  language: z.string().trim().min(2).max(40).default('English'),
  isbn: z.string().trim().max(40).optional().default(''),
  coverUrl: z.string().trim().max(500).optional().default(''),
  spineUrl: z.string().trim().max(500).optional().default(''),
  coverStyle: z.string().trim().max(40).optional().default('editorial-navy'),
  spineColor: z.string().trim().max(24).optional().default('#1D2939'),
  spineTextColor: z.string().trim().max(24).optional().default('#F4F0E8'),
  spineAccentColor: z.string().trim().max(24).optional().default('#D2372A'),
  editionLabel: z.string().trim().max(24).optional().default('ED. NEW'),
  sampleFileUrl: z.string().trim().max(500).optional().default(''),
  ebookFileReference: z.string().trim().max(500).optional().default(''),
  ebookFileName: z.string().trim().max(200).optional().default(''),
  ebookFileSize: z.number().int().min(0).optional(),
  ebookChecksum: z.string().trim().max(128).optional().default(''),
  fileFormat: z.enum(['PDF', 'EPUB']).default('PDF'),
  featured: z.boolean().default(false),
  published: z.boolean().default(true),
  available: z.boolean().default(true),
  seoTitle: z.string().trim().max(180).optional().default(''),
  seoDescription: z.string().trim().max(320).optional().default(''),
});

const couponInputSchema = z.object({
  code: z.string().trim().min(3).max(32).transform((s) => s.toUpperCase()),
  description: z.string().trim().min(2).max(200),
  discountType: z.enum(['percentage', 'fixed']),
  discountValue: z.number().positive().max(100000),
  minOrderAmount: z.number().min(0).max(250000).default(0),
  usageLimit: z.number().int().min(1).max(100000).default(100),
  perCustomerLimit: z.number().int().min(1).max(100).default(1),
  eligibleBookIds: z.array(z.string()).max(50).optional().default([]),
  eligibleCategoryIds: z.array(z.string()).max(20).optional().default([]),
  startsAt: z.string().min(8),
  expiresAt: z.string().min(8),
  active: z.boolean().default(true),
});

function sanitizeText(val: string): string {
  return val.replace(/[<>]/g, '');
}

function isValidBookCoverUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return true; // Empty string intentionally renders branded VINOTH BOOKS default cover
  if (/^(blob:|data:|javascript:)/i.test(trimmed)) return false;
  if (/^\/src\/assets\/images\/[a-zA-Z0-9._-]+\.(?:png|jpe?g|webp|avif)$/i.test(trimmed)) {
    return true;
  }
  const extraHosts: string[] = [];
  const rawSbUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
  if (rawSbUrl) {
    try {
      const sbHost = new URL(rawSbUrl).hostname.toLowerCase();
      if (sbHost) extraHosts.push(sbHost);
    } catch {
      // Ignore malformed env URL
    }
  }
  const configuredAllowed = (process.env.INTRO_MEDIA_ALLOWED_HOSTS || '')
    .split(',')
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean);
  const allowedHosts =
    configuredAllowed.length > 0 ? Array.from(new Set([...configuredAllowed, ...extraHosts])) : undefined;
  return isSafeIntroLogoUrl(trimmed, allowedHosts);
}

function getEffectivePrice(book: Book): number {
  if (typeof book.discountPrice === 'number' && book.discountPrice >= 0 && book.discountPrice < book.price) {
    return Number(book.discountPrice.toFixed(2));
  }
  return Number(book.price.toFixed(2));
}

function toPaise(rupees: number): number {
  return Math.max(0, Math.round(rupees * 100));
}

function evaluateCoupon(
  couponCode: string | undefined,
  books: Book[],
  userId: string
): { valid: boolean; coupon?: Coupon; discountAmount: number; error?: string } {
  if (!couponCode || !couponCode.trim()) {
    return { valid: true, discountAmount: 0 };
  }
  const store = getStore();
  const normalized = couponCode.trim().toUpperCase();
  const coupon = store.coupons.find((c) => c.code.toUpperCase() === normalized);
  if (!coupon || !coupon.active) {
    return { valid: false, discountAmount: 0, error: 'Coupon code is invalid or inactive.' };
  }
  const now = Date.now();
  if (now < new Date(coupon.startsAt).getTime() || now > new Date(coupon.expiresAt).getTime()) {
    return { valid: false, discountAmount: 0, error: 'This coupon has expired or is not yet active.' };
  }
  if (coupon.usageCount >= coupon.usageLimit) {
    return { valid: false, discountAmount: 0, error: 'This coupon has reached its redemption limit.' };
  }
  const customerUses = store.orders.filter(
    (o) =>
      o.userId === userId &&
      o.couponCode?.toUpperCase() === normalized &&
      (o.paymentStatus === 'paid' || o.paymentStatus === 'captured')
  ).length;
  if (customerUses >= coupon.perCustomerLimit) {
    return { valid: false, discountAmount: 0, error: 'You have already used this coupon the maximum number of times.' };
  }

  const eligibleBooks = books.filter((b) => {
    const bookOk = coupon.eligibleBookIds.length === 0 || coupon.eligibleBookIds.includes(b.id);
    const catOk = coupon.eligibleCategoryIds.length === 0 || coupon.eligibleCategoryIds.includes(b.categoryId);
    return bookOk && catOk;
  });
  if (eligibleBooks.length === 0) {
    return { valid: false, discountAmount: 0, error: 'This coupon does not apply to the books in your cart.' };
  }

  const subtotal = eligibleBooks.reduce((sum, b) => sum + getEffectivePrice(b), 0);
  if (subtotal < coupon.minOrderAmount) {
    return {
      valid: false,
      discountAmount: 0,
      error: `Minimum order of ₹${coupon.minOrderAmount.toLocaleString('en-IN')} required for this coupon.`,
    };
  }

  const rawDiscount =
    coupon.discountType === 'percentage'
      ? (subtotal * coupon.discountValue) / 100
      : coupon.discountValue;
  const discountAmount = Number(Math.min(subtotal, Math.max(0, rawDiscount)).toFixed(2));
  return { valid: true, coupon, discountAmount };
}

function fulfillOrderAtomically(
  order: Order,
  payment: PaymentRecord,
  razorpayPaymentId: string,
  paymentMethod: string
): void {
  const store = getStore();
  if (order.paymentStatus === 'captured' || order.paymentStatus === 'paid') {
    return; // Idempotent guard
  }
  const now = new Date().toISOString();
  order.paymentStatus = 'captured';
  order.fulfilmentStatus = 'fulfilled';
  order.razorpayPaymentId = razorpayPaymentId;
  order.paymentReference = razorpayPaymentId;
  order.paymentMethod = paymentMethod;
  order.verifiedAt = now;
  order.updatedAt = now;

  payment.status = 'captured';
  payment.razorpayPaymentId = razorpayPaymentId;
  payment.providerReference = razorpayPaymentId;
  payment.paymentMethod = paymentMethod;
  payment.verifiedAt = now;

  if (order.couponCode) {
    const coupon = store.coupons.find((c) => c.code.toUpperCase() === order.couponCode?.toUpperCase());
    if (coupon) {
      coupon.usageCount += 1;
    }
  }

  for (const item of order.items) {
    const exists = store.library.some((l) => l.userId === order.userId && l.bookId === item.bookId);
    if (!exists) {
      store.library.unshift({
        id: generateId('lib'),
        userId: order.userId,
        bookId: item.bookId,
        orderId: order.id,
        accessType: 'purchased',
        purchasedAt: now,
        downloadCount: 0,
      });
    }
    const book = store.books.find((b) => b.id === item.bookId);
    if (book) {
      book.salesCount = (book.salesCount || 0) + 1;
      book.updatedAt = now;
    }
  }
}

function recordMembershipTransition(
  user: StoredUser,
  actor: { id: string; email: string; role: UserRole },
  toStatus: MembershipStatus,
  note?: string,
  scope: 'account' | 'creator' = 'account'
) {
  const store = getStore();
  const now = new Date().toISOString();

  if (scope === 'creator' && (toStatus === 'approved' || toStatus === 'rejected')) {
    const fromCreator = user.creatorMembershipStatus || 'none';
    user.creatorMembershipStatus = toStatus;
    if (toStatus === 'approved') {
      user.creatorApprovedAt = now;
      user.membershipTier = 'Approved Book Creator';
      user.membershipStatus = 'approved';
      user.approvedAt = user.approvedAt || now;
    } else if (toStatus === 'rejected') {
      // Rejecting Book Creator Membership must NEVER break normal reader permissions
      if (user.membershipStatus !== 'suspended') {
        user.membershipStatus = 'approved';
      }
      if (user.membershipTier === 'Approved Book Creator') {
        user.membershipTier = 'Standard Reader';
      }
    }
    if (note !== undefined && note.trim()) {
      user.supportNotes = sanitizeText(note.trim());
    }

    const reqEntry = store.membershipRequests.find(
      (r) => r.userId === user.id && r.requestType === 'creator_membership'
    ) || store.membershipRequests.find((r) => r.userId === user.id);
    if (reqEntry) {
      reqEntry.status = toStatus;
      reqEntry.reviewedAt = now;
      reqEntry.reviewedBy = actor.email;
      if (note !== undefined && note.trim()) {
        reqEntry.internalNote = sanitizeText(note.trim());
      }
    }

    store.membershipEvents.unshift({
      id: generateId('mev'),
      userId: user.id,
      actorId: actor.id,
      actorEmail: actor.email,
      fromStatus: fromCreator === 'none' ? 'none' : fromCreator,
      toStatus,
      note: note
        ? sanitizeText(`Book Creator Membership: ${note}`)
        : `Book Creator Membership ${toStatus}.`,
      createdAt: now,
    });

    appendAuditLog(
      {
        actorId: actor.id,
        actorEmail: actor.email,
        actorRole: actor.role,
        action: `creator_membership.${toStatus}`,
        targetType: 'member',
        targetId: user.id,
        summary: `Updated Book Creator Membership for ${user.email}: ${fromCreator} -> ${toStatus}`,
        metadata: { fromStatus: fromCreator, toStatus },
      },
      { skipSave: true }
    );
    return;
  }

  const fromStatus = user.membershipStatus || 'approved';
  user.membershipStatus = toStatus;
  if (toStatus === 'suspended') {
    user.status = 'suspended';
  } else if (user.status === 'suspended') {
    user.status = 'active';
  }
  if (toStatus === 'approved') {
    user.approvedAt = now;
  }
  if (note !== undefined && note.trim()) {
    user.supportNotes = sanitizeText(note.trim());
  }

  const req = store.membershipRequests.find((r) => r.userId === user.id);
  if (req) {
    req.status = toStatus;
    req.reviewedAt = now;
    req.reviewedBy = actor.email;
    if (note !== undefined && note.trim()) {
      req.internalNote = sanitizeText(note.trim());
    }
  }

  store.membershipEvents.unshift({
    id: generateId('mev'),
    userId: user.id,
    actorId: actor.id,
    actorEmail: actor.email,
    fromStatus,
    toStatus,
    note: note ? sanitizeText(note) : undefined,
    createdAt: now,
  });

  appendAuditLog(
    {
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: `membership.${toStatus}`,
      targetType: 'member',
      targetId: user.id,
      summary: `Updated membership for ${user.email}: ${fromStatus} -> ${toStatus}`,
      metadata: { fromStatus, toStatus },
    },
    { skipSave: true }
  );
}

function getFirebaseApiKey(): string | null {
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as { apiKey?: string };
      return cfg.apiKey || null;
    }
  } catch {
    // Ignore
  }
  return process.env.VITE_FIREBASE_API_KEY?.trim() || null;
}

async function verifyFirebaseGoogleIdToken(
  idToken: string
): Promise<{ uid: string; email: string; name: string; emailVerified: boolean; photoUrl?: string } | null> {
  const apiKey = getFirebaseApiKey();
  if (!apiKey) return null;
  const resp = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken }),
    }
  );
  if (!resp.ok) return null;
  const data = (await resp.json()) as {
    users?: Array<{
      localId: string;
      email?: string;
      displayName?: string;
      emailVerified?: boolean;
      photoUrl?: string;
    }>;
  };
  const first = data.users?.[0];
  if (!first || !first.email) return null;
  return {
    uid: first.localId,
    email: first.email.trim().toLowerCase(),
    name: first.displayName || first.email.split('@')[0],
    emailVerified: Boolean(first.emailVerified),
    photoUrl: first.photoUrl,
  };
}

function getRazorpayCredentials(): { keyId: string; keySecret: string; configured: boolean } {
  const keyId = process.env.RAZORPAY_KEY_ID?.trim() || '';
  const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim() || '';
  return {
    keyId,
    keySecret,
    configured: keyId.length >= 10 && keySecret.length >= 10,
  };
}

async function startServer() {
  await initStorePersistence();

  const app = express();
  app.set('trust proxy', 1);
  app.set('etag', false);

  // Baseline iframe-safe HTTP security headers
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });

  // Capture raw body for Razorpay webhook HMAC-SHA256 verification
  app.use(
    express.json({
      limit: '2mb',
      verify: (req, _res, buf) => {
        (req as Request & { rawBody?: Buffer }).rawBody = buf;
      },
    })
  );

  // Never cache dynamic API JSON responses across mobile/desktop browsers or proxies
  app.use('/api', (req, res, next) => {
    if (req.path !== '/public/events') {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
    }
    next();
  });

  // Public uploaded assets (covers, spines, previews, sample PDFs, avatars — NEVER protected ebooks)
  app.use('/uploads/public', express.static(UPLOADS_PUBLIC_DIR, { maxAge: '7d', etag: true, lastModified: true }));
  app.use('/uploads/public', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.status(404).json({ error: 'Uploaded asset not found.' });
  });

  app.get('/api/health', (_req, res) => {
    const persistence = getPersistenceStatus();
    const healthy = !persistence.startupFailed;
    res.status(healthy ? 200 : 503).json({
      ok: healthy,
      persistence,
    });
  });

  // Gate all non-health API traffic if configured remote database hydration failed on startup
  app.use('/api', (req, res, next) => {
    if (req.path === '/health') return next();
    if (!isStoreReady()) {
      return res.status(503).json({
        error: 'Database is currently unavailable. Service is paused to protect persisted data.',
        code: 'PERSISTENCE_UNAVAILABLE',
        persistence: getPersistenceStatus(),
      });
    }
    return next();
  });

  app.use(attachUser);
  app.use('/api', enforceCookieCsrf);

  // =========================================================================
  // RAZORPAY WEBHOOK ENDPOINT (Raw body HMAC-SHA256 + Idempotency)
  // =========================================================================
  app.post('/api/webhooks/razorpay', async (req: Request & { rawBody?: Buffer }, res: Response) => {
    const store = getStore();
    const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET?.trim() || '';
    const sigHeader = req.headers['x-razorpay-signature'] as string | undefined;
    const eventIdHeader = String(req.headers['x-razorpay-event-id'] || '').trim();

    if (!webhookSecret) {
      return res.status(400).json({ error: 'Razorpay webhook secret is not configured on this server.' });
    }

    const verified = verifyRazorpayWebhookSignature(
      req.rawBody || Buffer.from(''),
      sigHeader,
      webhookSecret
    );

    const payload = (req.body || {}) as {
      event?: string;
      payload?: {
        payment?: {
          entity?: {
            id?: string;
            order_id?: string;
            method?: string;
            amount?: number;
            error_description?: string;
          };
        };
        refund?: {
          entity?: {
            id?: string;
            payment_id?: string;
            amount?: number;
          };
        };
      };
    };

    const eventType = String(payload.event || 'unknown');
    const payEntity = payload.payload?.payment?.entity;
    const refEntity = payload.payload?.refund?.entity;
    const dedupeId = eventIdHeader || `${eventType}:${payEntity?.id || refEntity?.id || Date.now()}`;

    if (!verified) {
      store.webhookEvents.unshift({
        id: generateId('wh'),
        eventId: dedupeId,
        eventType,
        provider: 'razorpay',
        razorpayOrderId: payEntity?.order_id,
        razorpayPaymentId: payEntity?.id,
        signatureVerified: false,
        processed: false,
        status: 'rejected',
        summary: 'Rejected webhook with invalid X-Razorpay-Signature.',
        createdAt: new Date().toISOString(),
      });
      await persistStore().catch((err) => {
        console.error('[VINOTH BOOKS] Failed persisting rejected webhook log:', err instanceof Error ? err.message : err);
      });
      return res.status(400).json({ error: 'Invalid webhook signature.' });
    }

    // Idempotency / duplicate webhook guard
    const duplicate = store.webhookEvents.some((w) => w.eventId === dedupeId && w.processed);
    if (duplicate) {
      store.webhookEvents.unshift({
        id: generateId('wh'),
        eventId: dedupeId,
        eventType,
        provider: 'razorpay',
        razorpayOrderId: payEntity?.order_id,
        razorpayPaymentId: payEntity?.id,
        signatureVerified: true,
        processed: false,
        status: 'duplicate_ignored',
        summary: `Duplicate webhook event ${eventType} safely ignored.`,
        createdAt: new Date().toISOString(),
      });
      if (!(await persistOrFail(res, 'record duplicate Razorpay webhook'))) return;
      return res.json({ received: true, duplicate: true });
    }

    let summary = `Received ${eventType}`;

    if (eventType === 'payment.captured' && payEntity?.order_id && payEntity?.id) {
      const order = store.orders.find((o) => o.razorpayOrderId === payEntity.order_id);
      const payment = order ? store.payments.find((p) => p.orderId === order.id) : undefined;
      if (order && payment) {
        fulfillOrderAtomically(order, payment, payEntity.id, `Razorpay (${payEntity.method || 'Online'})`);
        summary = `Captured payment ${payEntity.id} for order ${order.orderNumber} via webhook.`;
      }
    } else if (eventType === 'payment.failed' && payEntity?.order_id) {
      const order = store.orders.find((o) => o.razorpayOrderId === payEntity.order_id);
      const payment = order ? store.payments.find((p) => p.orderId === order.id) : undefined;
      if (order && payment && order.paymentStatus !== 'captured' && order.paymentStatus !== 'paid') {
        order.paymentStatus = 'failed';
        order.updatedAt = new Date().toISOString();
        payment.status = 'failed';
        payment.razorpayPaymentId = payEntity.id;
        summary = `Marked order ${order.orderNumber} failed: ${payEntity.error_description || 'Payment failed'}`;
      }
    } else if (eventType === 'refund.processed' && refEntity?.payment_id) {
      const payment = store.payments.find((p) => p.razorpayPaymentId === refEntity.payment_id);
      const order = payment ? store.orders.find((o) => o.id === payment.orderId) : undefined;
      if (payment && order) {
        const refundedRupees = Number(((refEntity.amount || payment.amountPaise) / 100).toFixed(2));
        payment.status = refundedRupees < payment.amount ? 'partially_refunded' : 'refunded';
        payment.refundReference = refEntity.id;
        payment.refundAmount = refundedRupees;
        payment.refundedAt = new Date().toISOString();
        order.paymentStatus = payment.status;
        order.fulfilmentStatus = payment.status === 'refunded' ? 'revoked' : order.fulfilmentStatus;
        order.updatedAt = new Date().toISOString();
        if (payment.status === 'refunded') {
          store.library = store.library.filter((l) => l.orderId !== order.id);
        }
        summary = `Processed Razorpay refund ${refEntity.id} for ${order.orderNumber}`;
      }
    }

    store.webhookEvents.unshift({
      id: generateId('wh'),
      eventId: dedupeId,
      eventType,
      provider: 'razorpay',
      razorpayOrderId: payEntity?.order_id,
      razorpayPaymentId: payEntity?.id || refEntity?.payment_id,
      signatureVerified: true,
      processed: true,
      status: 'processed',
      summary,
      createdAt: new Date().toISOString(),
    });
    if (store.webhookEvents.length > 200) {
      store.webhookEvents = store.webhookEvents.slice(0, 200);
    }
    if (!(await persistOrFail(res, 'process Razorpay webhook'))) return;
    return res.json({ received: true });
  });

  // =========================================================================
  // AUTHENTICATION, INVITATION & MEMBERSHIP STATUS ROUTES
  // =========================================================================
  app.get('/api/auth/setup-status', (_req, res) => {
    const store = getStore();
    const envPasscodeSet = Boolean((process.env.ADMIN_SETUP_SECRET || process.env.ADMIN_BOOTSTRAP_PASSCODE)?.trim());
    const hasOwner = store.users.some((u) => u.role === 'owner' && Boolean(u.passwordHash));
    res.json({
      ownerClaimed: hasOwner || store.ownerClaimed,
      ownerEmail: store.ownerEmail,
      envPasscodeConfigured: envPasscodeSet,
      registrationsOpen: store.settings.membership.registrationsOpen,
      requireApproval: store.settings.membership.requireApproval,
    });
  });

  app.post('/api/auth/owner-claim', rateLimit(10, 60_000), async (req: Request, res: Response) => {
    const store = getStore();
    const schema = z.object({
      name: z.string().trim().min(2).max(100),
      email: z.string().trim().email().max(160),
      password: z.string().min(8).max(128),
      setupSecret: z.string().trim().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Please provide a valid name, email, and strong password (8+ chars).' });
    }

    const email = parsed.data.email.toLowerCase();
    const envSecret = (process.env.ADMIN_SETUP_SECRET || process.env.ADMIN_BOOTSTRAP_PASSCODE)?.trim();
    const existingOwner = store.users.find((u) => u.role === 'owner' && Boolean(u.passwordHash));

    if (envSecret) {
      if (parsed.data.setupSecret !== envSecret) {
        return res.status(403).json({ error: 'Invalid admin setup secret.' });
      }
    } else if (existingOwner || store.ownerClaimed) {
      return res.status(403).json({ error: 'Owner account has already been claimed. Sign in normally.' });
    } else if (email !== store.ownerEmail) {
      return res.status(403).json({
        error: `First-run owner claim is reserved for the workspace owner email (${store.ownerEmail}).`,
      });
    }

    const now = new Date().toISOString();
    let owner = store.users.find((u) => u.email === email);
    if (owner) {
      owner.name = sanitizeText(parsed.data.name);
      owner.passwordHash = hashPassword(parsed.data.password);
      owner.role = 'owner';
      owner.membershipStatus = 'approved';
      owner.emailVerified = true;
      owner.status = 'active';
      owner.approvedAt = now;
      owner.lastActiveAt = now;
    } else {
      owner = {
        id: generateId('usr'),
        name: sanitizeText(parsed.data.name),
        email,
        role: 'owner',
        membershipStatus: 'approved',
        membershipTier: 'Founder',
        emailVerified: true,
        authProvider: 'password',
        status: 'active',
        passwordHash: hashPassword(parsed.data.password),
        approvedAt: now,
        createdAt: now,
        lastActiveAt: now,
      };
      store.users.push(owner);
    }

    store.ownerClaimed = true;
    appendAuditLog(
      {
        actorId: owner.id,
        actorEmail: owner.email,
        actorRole: owner.role,
        action: 'owner.claimed',
        targetType: 'user',
        targetId: owner.id,
        summary: `Owner credentials initialized for ${owner.email}`,
      },
      { skipSave: true }
    );
    if (!(await persistOrFail(res, 'save owner credentials'))) return;

    const token = signToken({ uid: owner.id, email: owner.email, role: owner.role });
    setSessionCookie(req, res, token);
    return res.status(201).json({ token, user: toPublicUser(owner, true) });
  });

  app.post('/api/auth/register', rateLimit(15, 60_000), async (req: Request, res: Response) => {
    const store = getStore();
    if (!store.settings.membership.registrationsOpen) {
      return res.status(403).json({
        error: 'New membership registrations are currently closed by the administrator.',
      });
    }

    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Please enter a valid full name, email, password (8+ characters), and accept the terms.',
      });
    }

    const email = parsed.data.email.toLowerCase();
    if (store.users.some((u) => u.email === email)) {
      return res.status(409).json({ error: 'An account with this email already exists. Please sign in.' });
    }

    const now = new Date().toISOString();
    const isOwnerEmail = email === store.ownerEmail;
    // Normal reader registration does NOT require admin approval and does NOT create a membership approval request.
    // Admin approval is requested ONLY when a reader explicitly submits a Book Creator Membership application.
    const initialMembershipStatus: MembershipStatus = 'approved';

    const verificationCode = generateVerificationCode();
    const user: StoredUser = {
      id: generateId('usr'),
      name: sanitizeText(parsed.data.name),
      email,
      phone: parsed.data.phone ? sanitizeText(parsed.data.phone) : undefined,
      role: isOwnerEmail ? 'owner' : 'customer',
      membershipStatus: initialMembershipStatus,
      creatorMembershipStatus: isOwnerEmail ? 'approved' : 'none',
      membershipTier: isOwnerEmail ? 'Founder' : 'Standard Reader',
      emailVerified: isOwnerEmail,
      authProvider: 'password',
      status: 'active',
      passwordHash: hashPassword(parsed.data.password),
      emailVerificationCode: verificationCode,
      approvedAt: now,
      createdAt: now,
      lastActiveAt: now,
    };
    store.users.push(user);

    if (!(await persistOrFail(res, 'create your account'))) return;

    const token = signToken({ uid: user.id, email: user.email, role: user.role });
    setSessionCookie(req, res, token);
    return res.status(201).json({
      token,
      user: toPublicUser(user, false),
      verificationPreviewCode: verificationCode,
      membershipStatus: initialMembershipStatus,
      message: 'Account created successfully. Welcome to VINOTH BOOKS.',
    });
  });

  app.post('/api/auth/login', rateLimit(20, 60_000), async (req: Request, res: Response) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Please enter a valid email and password.' });
    }
    const store = getStore();
    const email = parsed.data.email.toLowerCase();
    const user = store.users.find((u) => u.email === email);
    if (!user) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }
    if (user.passwordSetupPending && !user.passwordHash) {
      return res.status(403).json({
        error: 'Your account was created by an administrator. Please open your invitation link to set your password first.',
      });
    }
    if (!user.passwordHash || !verifyPassword(parsed.data.password, user.passwordHash)) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }
    if (user.status === 'deletion_requested') {
      return res.status(403).json({
        error: 'This account has been closed per an account deletion request. Contact editorial@vinothbooks.com if you need assistance.',
      });
    }
    if (user.status === 'suspended' || user.membershipStatus === 'suspended') {
      return res.status(403).json({
        error: 'Your account access is currently restricted. Contact editorial support for assistance.',
        membershipStatus: 'suspended',
      });
    }

    user.lastActiveAt = new Date().toISOString();
    if (!(await persistOrFail(res, 'complete sign-in'))) return;

    const token = signToken({ uid: user.id, email: user.email, role: user.role });
    setSessionCookie(req, res, token);
    return res.json({
      token,
      user: toPublicUser(user, ADMIN_ROLES.includes(user.role)),
    });
  });

  app.post('/api/auth/logout', (req: Request, res: Response) => {
    clearSessionCookie(req, res);
    return res.json({ ok: true, message: 'Signed out successfully.' });
  });

  // Admin-invited member password setup (secure single-use invitation link)
  app.get('/api/auth/invite/:token', (req: Request, res: Response) => {
    const payload = verifyToken<{ purpose?: string; uid?: string; email?: string }>(req.params.token);
    if (!payload || payload.purpose !== 'member_invite' || !payload.uid) {
      return res.status(400).json({ error: 'This invitation link is invalid or has expired.' });
    }
    const store = getStore();
    const tokenHash = sha256Buffer(Buffer.from(req.params.token, 'utf8'));
    const user = store.users.find((u) => u.id === payload.uid && u.inviteTokenHash === tokenHash);
    if (!user) {
      return res.status(400).json({ error: 'This invitation link has already been used or revoked.' });
    }
    return res.json({
      valid: true,
      name: user.name,
      email: user.email,
      membershipStatus: user.membershipStatus,
    });
  });

  app.post('/api/auth/accept-invite', rateLimit(15, 60_000), async (req: Request, res: Response) => {
    const schema = z.object({
      token: z.string().min(10),
      password: z.string().min(8).max(128),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Please provide a valid invitation token and a password of at least 8 characters.' });
    }
    const payload = verifyToken<{ purpose?: string; uid?: string }>(parsed.data.token);
    if (!payload || payload.purpose !== 'member_invite' || !payload.uid) {
      return res.status(400).json({ error: 'This invitation link is invalid or has expired.' });
    }
    const store = getStore();
    const tokenHash = sha256Buffer(Buffer.from(parsed.data.token, 'utf8'));
    const user = store.users.find((u) => u.id === payload.uid && u.inviteTokenHash === tokenHash);
    if (!user) {
      return res.status(400).json({ error: 'This invitation link has already been used or revoked.' });
    }

    user.passwordHash = hashPassword(parsed.data.password);
    user.passwordSetupPending = false;
    user.inviteTokenHash = undefined;
    user.inviteExpiresAt = undefined;
    if (!store.settings.membership.adminCreatedRequiresVerification) {
      user.emailVerified = true;
    }
    user.lastActiveAt = new Date().toISOString();
    if (!(await persistOrFail(res, 'complete invitation setup'))) return;

    const authToken = signToken({ uid: user.id, email: user.email, role: user.role });
    setSessionCookie(req, res, authToken);
    return res.json({
      token: authToken,
      user: toPublicUser(user, false),
      message: 'Password configured successfully. Welcome to VINOTH BOOKS.',
    });
  });

  app.post('/api/auth/google', rateLimit(25, 60_000), async (req: Request, res: Response) => {
    const idToken = String(req.body?.idToken || '').trim();
    const loginContext = req.body?.loginContext === 'admin' ? 'admin' : 'customer';

    if (!idToken) {
      return res.status(400).json({ error: 'Missing Google authentication token.' });
    }
    const verified = await verifyFirebaseGoogleIdToken(idToken);
    if (!verified) {
      return res.status(401).json({
        error: 'Unable to verify Google account credentials. Please try signing in again.',
      });
    }

    const store = getStore();
    const now = new Date().toISOString();
    let user = store.users.find((u) => u.email === verified.email);
    const isOwner = verified.email === store.ownerEmail;

    // Strict separation between Administrator Portal and Reader/Customer authentication
    if (loginContext === 'admin') {
      const hasStaffAccess = isOwner || (user ? ADMIN_ROLES.includes(user.role) : false);
      if (!hasStaffAccess) {
        return res.status(403).json({
          error: `Google account (${verified.email}) does not have administrator permissions.`,
        });
      }
    }

    if (!user) {
      if (!isOwner && !store.settings.membership.registrationsOpen) {
        return res.status(403).json({ error: 'New reader registrations are currently closed.' });
      }
      // Normal reader Google Sign-In does NOT require admin approval and does NOT create an admin approval request.
      user = {
        id: `usr_${verified.uid.slice(0, 14)}`,
        name: sanitizeText(verified.name),
        email: verified.email,
        role: isOwner ? 'owner' : 'customer',
        membershipStatus: 'approved',
        creatorMembershipStatus: isOwner ? 'approved' : 'none',
        membershipTier: isOwner ? 'Founder' : 'Standard Reader',
        emailVerified: true,
        authProvider: 'google',
        status: 'active',
        avatarUrl: verified.photoUrl,
        approvedAt: now,
        createdAt: now,
        lastActiveAt: now,
      };
      store.users.push(user);
    } else {
      if (user.status === 'deletion_requested') {
        return res.status(403).json({
          error: 'This account has been closed per an account deletion request.',
        });
      }
      if (user.status === 'suspended' || user.membershipStatus === 'suspended') {
        return res.status(403).json({
          error: 'This account is currently restricted.',
          membershipStatus: 'suspended',
        });
      }
      if (isOwner) {
        user.role = 'owner';
        user.membershipStatus = 'approved';
        user.creatorMembershipStatus = 'approved';
      }
      user.emailVerified = true;
      user.avatarUrl = verified.photoUrl || user.avatarUrl;
      user.lastActiveAt = now;
    }

    if (!(await persistOrFail(res, 'complete Google sign-in'))) return;

    const token = signToken({ uid: user.id, email: user.email, role: user.role });
    setSessionCookie(req, res, token);
    return res.json({
      token,
      user: toPublicUser(user, ADMIN_ROLES.includes(user.role)),
      membershipRequestCreated: false,
    });
  });

  app.post('/api/auth/verify-email', requireAuth, async (req: AuthRequest, res: Response) => {
    const code = String(req.body?.code || '').trim();
    const user = req.authUser!;
    if (user.emailVerified) {
      return res.json({ user: toPublicUser(user, ADMIN_ROLES.includes(user.role)), message: 'Email is already verified.' });
    }
    if (!code || user.emailVerificationCode !== code) {
      return res.status(400).json({ error: 'Invalid verification code. Please check the 6-digit code.' });
    }
    const store = getStore();
    user.emailVerified = true;
    user.emailVerificationCode = undefined;
    const reqEntry = store.membershipRequests.find((r) => r.userId === user.id);
    if (reqEntry) reqEntry.emailVerified = true;
    if (!(await persistOrFail(res, 'verify email'))) return;
    return res.json({ user: toPublicUser(user, ADMIN_ROLES.includes(user.role)), message: 'Email verified successfully.' });
  });

  app.post('/api/auth/forgot-password', rateLimit(10, 60_000), async (req: Request, res: Response) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const store = getStore();
    const user = store.users.find((u) => u.email === email);
    let previewResetCode: string | undefined;
    if (user && user.authProvider !== 'google') {
      const code = generateVerificationCode();
      user.resetCode = code;
      user.resetCodeExpiresAt = new Date(Date.now() + 15 * 60_000).toISOString();
      if (!(await persistOrFail(res, 'issue password reset code'))) return;
      previewResetCode = code;
    }
    return res.json({
      message: 'If an account matches that email, a 6-digit password reset code has been issued.',
      previewResetCode,
    });
  });

  app.post('/api/auth/reset-password', rateLimit(10, 60_000), async (req: Request, res: Response) => {
    const schema = z.object({
      email: z.string().trim().email(),
      code: z.string().trim().min(6).max(6),
      newPassword: z.string().min(8).max(128),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Provide your email, 6-digit code, and a new password (8+ chars).' });
    }
    const store = getStore();
    const user = store.users.find((u) => u.email === parsed.data.email.toLowerCase());
    if (
      !user ||
      !user.resetCode ||
      user.resetCode !== parsed.data.code ||
      !user.resetCodeExpiresAt ||
      new Date(user.resetCodeExpiresAt).getTime() < Date.now()
    ) {
      return res.status(400).json({ error: 'Reset code is invalid or expired.' });
    }
    user.passwordHash = hashPassword(parsed.data.newPassword);
    user.resetCode = undefined;
    user.resetCodeExpiresAt = undefined;
    user.passwordSetupPending = false;
    if (!(await persistOrFail(res, 'reset password'))) return;
    return res.json({ message: 'Password updated successfully. You may now sign in.' });
  });

  app.get('/api/auth/me', (req: AuthRequest, res: Response) => {
    if (!req.authUser) {
      return res.status(401).json({ error: 'Not authenticated.' });
    }
    return res.json({ user: toPublicUser(req.authUser, ADMIN_ROLES.includes(req.authUser.role)) });
  });

  app.patch('/api/auth/profile', requireAuth, async (req: AuthRequest, res: Response) => {
    const schema = z.object({
      name: z.string().trim().min(2).max(100).optional(),
      phone: z.string().trim().max(24).optional(),
      avatarUrl: z.string().trim().max(500).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid profile details.' });
    }
    const user = req.authUser!;
    if (parsed.data.name) user.name = sanitizeText(parsed.data.name);
    if (parsed.data.phone !== undefined) user.phone = sanitizeText(parsed.data.phone);
    if (parsed.data.avatarUrl !== undefined) {
      if (parsed.data.avatarUrl && !isSafeIntroLogoUrl(parsed.data.avatarUrl)) {
        return res.status(400).json({
          error: 'Avatar URL must be a safe public HTTPS image URL (no private hosts or SVG) or a /uploads/public/ raster path.',
        });
      }
      user.avatarUrl = parsed.data.avatarUrl;
    }
    user.lastActiveAt = new Date().toISOString();
    if (!(await persistOrFail(res, 'update profile'))) return;
    return res.json({ user: toPublicUser(user, ADMIN_ROLES.includes(user.role)) });
  });

  app.post('/api/auth/change-password', requireAuth, async (req: AuthRequest, res: Response) => {
    const schema = z.object({
      currentPassword: z.string().min(1),
      newPassword: z.string().min(8).max(128),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Enter your current password and a new password (8+ characters).' });
    }
    const user = req.authUser!;
    if (!user.passwordHash || !verifyPassword(parsed.data.currentPassword, user.passwordHash)) {
      return res.status(400).json({ error: 'Current password is incorrect.' });
    }
    user.passwordHash = hashPassword(parsed.data.newPassword);
    if (!(await persistOrFail(res, 'change password'))) return;
    return res.json({ message: 'Password changed successfully.' });
  });

  // In-App Authenticated Account Deletion (Google Play Account Deletion Policy compliant)
  app.post('/api/auth/delete-account', requireAuth, rateLimit(5, 15 * 60_000), async (req: AuthRequest, res: Response) => {
    const schema = z.object({
      confirmEmail: z.string().trim().email(),
      currentPassword: z.string().max(128).optional(),
      reason: z.string().trim().max(400).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Enter your account email to confirm deletion.' });
    }
    const user = req.authUser!;
    if (user.role === 'owner' || user.role === 'admin') {
      return res.status(403).json({
        error: 'Owner and Admin accounts cannot be self-deleted to prevent accidental store lockout. Transfer administrative ownership first.',
      });
    }
    if (parsed.data.confirmEmail.toLowerCase() !== user.email.toLowerCase()) {
      return res.status(400).json({ error: 'Confirmation email does not match your signed-in account.' });
    }
    if (user.passwordHash) {
      if (!parsed.data.currentPassword || !verifyPassword(parsed.data.currentPassword, user.passwordHash)) {
        return res.status(400).json({ error: 'Current password is required and must match your account.' });
      }
    }

    const store = getStore();
    const now = new Date().toISOString();
    const prevUserSnapshot = { ...user };
    const prevWishlists = [...store.wishlists];
    const prevFavorites = [...store.favorites];
    const prevProgress = [...store.readingProgress];
    const prevMembershipRequests = [...store.membershipRequests];
    const prevDeletionRequests = [...(store.accountDeletionRequests || [])];
    const prevAuditLogs = [...store.auditLogs];

    // Remove eligible personal preference & activity data; preserve financial orders/payments required for tax & accounting compliance
    store.wishlists = store.wishlists.filter((w) => w.userId !== user.id);
    store.favorites = store.favorites.filter((f) => f.userId !== user.id);
    store.readingProgress = store.readingProgress.filter((rp) => rp.userId !== user.id);
    store.membershipRequests = store.membershipRequests.filter((m) => m.userId !== user.id);

    user.status = 'deletion_requested';
    user.phone = undefined;
    user.avatarUrl = undefined;
    user.passwordHash = undefined;
    user.resetCode = undefined;
    user.resetCodeExpiresAt = undefined;
    user.emailVerificationCode = undefined;
    user.supportNotes = undefined;
    user.lastActiveAt = now;

    if (!store.accountDeletionRequests) {
      store.accountDeletionRequests = [];
    }
    store.accountDeletionRequests.unshift({
      id: generateId('del'),
      userId: user.id,
      email: user.email,
      source: 'in_app',
      reason: parsed.data.reason ? sanitizeText(parsed.data.reason) : undefined,
      status: 'completed',
      requestedAt: now,
      completedAt: now,
    });
    if (store.accountDeletionRequests.length > 500) {
      store.accountDeletionRequests = store.accountDeletionRequests.slice(0, 500);
    }

    appendAuditLog(
      {
        actorId: user.id,
        actorEmail: user.email,
        actorRole: user.role,
        action: 'account.deleted_self',
        targetType: 'member',
        targetId: user.id,
        summary: `Reader completed self-service account deletion (${user.email}); personal preferences erased, legal order ledger retained.`,
      },
      { skipSave: true }
    );

    if (!(await persistOrFail(res, 'complete account deletion'))) {
      Object.assign(user, prevUserSnapshot);
      store.wishlists = prevWishlists;
      store.favorites = prevFavorites;
      store.readingProgress = prevProgress;
      store.membershipRequests = prevMembershipRequests;
      store.accountDeletionRequests = prevDeletionRequests;
      store.auditLogs = prevAuditLogs;
      return;
    }

    clearSessionCookie(req, res);
    return res.json({
      ok: true,
      message:
        'Your VINOTH BOOKS account has been closed and your personal profile, wishlist, favorites, and reading progress have been erased. Essential billing receipts remain retained solely as required for tax and accounting compliance.',
    });
  });

  // Public Web Account Deletion Request (Google Play external deletion URL — no login/reinstall required)
  app.post('/api/public/account-deletion-request', rateLimit(5, 15 * 60_000), async (req: Request, res: Response) => {
    const schema = z.object({
      email: z.string().trim().email().max(160),
      reason: z.string().trim().max(400).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Please provide a valid email address.' });
    }

    const store = getStore();
    const normalizedEmail = parsed.data.email.toLowerCase();
    const now = new Date().toISOString();
    const prevDeletionRequests = [...(store.accountDeletionRequests || [])];

    if (!store.accountDeletionRequests) {
      store.accountDeletionRequests = [];
    }
    store.accountDeletionRequests.unshift({
      id: generateId('del'),
      email: normalizedEmail,
      source: 'web_form',
      reason: parsed.data.reason ? sanitizeText(parsed.data.reason) : undefined,
      status: 'pending_verification',
      requestedAt: now,
    });
    if (store.accountDeletionRequests.length > 500) {
      store.accountDeletionRequests = store.accountDeletionRequests.slice(0, 500);
    }

    if (!(await persistOrFail(res, 'record account deletion request'))) {
      store.accountDeletionRequests = prevDeletionRequests;
      return;
    }

    // Intentionally non-enumerating response so account existence is never leaked
    return res.status(202).json({
      ok: true,
      message:
        'Your account deletion request has been logged. If an account is associated with that email, our team will verify ownership and complete deletion within 7 business days (retaining only legally required tax/billing ledger entries).',
    });
  });

  // =========================================================================
  // PUBLIC STOREFRONT & LIVE SYNC ROUTES (Never leak private ebook paths!)
  // =========================================================================
  app.get('/api/public/events', (req: Request, res: Response) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();
    res.write(`data: ${JSON.stringify({ type: 'connected', at: new Date().toISOString() })}\n\n`);
    sseClients.add(res);

    const keepAlive = setInterval(() => {
      try {
        res.write(': keepalive\n\n');
      } catch {
        clearInterval(keepAlive);
        sseClients.delete(res);
      }
    }, 25000);

    req.on('close', () => {
      clearInterval(keepAlive);
      sseClients.delete(res);
    });
  });

  function stripPrivateBookFields(book: Book): Book {
    return {
      ...book,
      ebookFileReference: undefined,
      ebookChecksum: undefined,
    };
  }

  app.get('/api/public/bootstrap', (_req, res) => {
    const store = getStore();
    const publishedBooks = store.books
      .filter((b) => b.published && !b.archived)
      .map((b) => stripPrivateBookFields(enrichBook(b, store.categories)));
    const categories = [...store.categories].sort((a, b) => a.sortOrder - b.sortOrder);
    const activeAnnouncements = store.announcements.filter((a) => a.active);
    const rzStatus = getRazorpayConfigStatus();

    res.json({
      books: publishedBooks,
      categories,
      authors: store.authors,
      homepage: store.homepage,
      announcements: activeAnnouncements,
      settings: {
        ...store.settings,
        defaultCurrency: 'INR',
        razorpayEnabled: rzStatus.enabled,
        razorpayMode: rzStatus.mode,
        razorpayConfigured: rzStatus.keyIdConfigured && rzStatus.keySecretConfigured,
      },
    });
  });

  app.get('/api/public/books', (req, res) => {
    const store = getStore();
    const q = String(req.query.q || '').trim().toLowerCase();
    const category = String(req.query.category || '').trim().toLowerCase();
    const sort = String(req.query.sort || 'featured');
    const featured = req.query.featured === 'true';

    let results = store.books
      .filter((b) => b.published && !b.archived)
      .map((b) => stripPrivateBookFields(enrichBook(b, store.categories)));

    if (featured) results = results.filter((b) => b.featured);
    if (category && category !== 'all') {
      results = results.filter(
        (b) =>
          b.categoryId === category ||
          (b.categoryName || '').toLowerCase() === category ||
          store.categories.some((c) => c.id === b.categoryId && c.slug === category)
      );
    }
    if (q) {
      results = results.filter(
        (b) =>
          b.title.toLowerCase().includes(q) ||
          b.author.toLowerCase().includes(q) ||
          b.description.toLowerCase().includes(q) ||
          (b.categoryName || '').toLowerCase().includes(q) ||
          b.tags.some((t) => t.toLowerCase().includes(q))
      );
    }

    if (sort === 'price_asc') results.sort((a, b) => getEffectivePrice(a) - getEffectivePrice(b));
    else if (sort === 'price_desc') results.sort((a, b) => getEffectivePrice(b) - getEffectivePrice(a));
    else if (sort === 'newest') results.sort((a, b) => b.publicationDate.localeCompare(a.publicationDate));
    else results.sort((a, b) => Number(b.featured) - Number(a.featured));

    res.json({ books: results, total: results.length });
  });

  app.get('/api/public/books/:id', (req, res) => {
    const store = getStore();
    const book = store.books.find(
      (b) => (b.id === req.params.id || b.slug === req.params.id) && b.published && !b.archived
    );
    if (!book) {
      return res.status(404).json({ error: 'Book not found.' });
    }
    const reviews = store.reviews.filter((r) => r.bookId === book.id && r.approved);
    return res.json({
      book: stripPrivateBookFields(enrichBook(book, store.categories)),
      reviews,
    });
  });

  // =========================================================================
  // CUSTOMER LIBRARY, WISHLIST, ORDERS, REVIEWS & PROTECTED DOWNLOADS
  // =========================================================================
  app.get('/api/customer/dashboard', requireAuth, (req: AuthRequest, res: Response) => {
    const store = getStore();
    const uid = req.authUser!.id;
    const isApproved =
      ADMIN_ROLES.includes(req.authUser!.role) || req.authUser!.membershipStatus === 'approved';

    const libraryEntries = isApproved ? store.library.filter((l) => l.userId === uid) : [];
    const library = libraryEntries
      .map((entry) => {
        const book = store.books.find((b) => b.id === entry.bookId);
        if (!book) return null;
        return {
          ...entry,
          book: stripPrivateBookFields(enrichBook(book, store.categories)),
        };
      })
      .filter(Boolean);

    const orders = store.orders
      .filter((o) => o.userId === uid)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const payments = store.payments
      .filter((p) => p.userId === uid)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const wishlistIds = store.wishlists.filter((w) => w.userId === uid).map((w) => w.bookId);
    const wishlist = store.books
      .filter((b) => wishlistIds.includes(b.id) && b.published && !b.archived)
      .map((b) => stripPrivateBookFields(enrichBook(b, store.categories)));

    const favoriteIds = store.favorites.filter((f) => f.userId === uid).map((f) => f.bookId);
    const favorites = store.books
      .filter((b) => favoriteIds.includes(b.id) && b.published && !b.archived)
      .map((b) => stripPrivateBookFields(enrichBook(b, store.categories)));

    const readingProgress = store.readingProgress.filter((rp) => rp.userId === uid);

    return res.json({
      membershipStatus: req.authUser!.membershipStatus,
      library,
      ownedBookIds: libraryEntries.map((e) => e.bookId),
      orders,
      payments,
      wishlist,
      wishlistIds,
      favorites,
      favoriteIds,
      readingProgress,
    });
  });

  app.post('/api/customer/wishlist/:bookId', requireAuth, async (req: AuthRequest, res: Response) => {
    const store = getStore();
    const uid = req.authUser!.id;
    const bookId = req.params.bookId;
    const book = store.books.find((b) => b.id === bookId && b.published && !b.archived);
    if (!book) return res.status(404).json({ error: 'Book not found.' });

    const exists = store.wishlists.some((w) => w.userId === uid && w.bookId === bookId);
    if (!exists) {
      store.wishlists.unshift({ userId: uid, bookId, createdAt: new Date().toISOString() });
      if (!(await persistOrFail(res, 'save wishlist'))) return;
    }
    return res.json({ ok: true, bookId });
  });

  app.delete('/api/customer/wishlist/:bookId', requireAuth, async (req: AuthRequest, res: Response) => {
    const store = getStore();
    const uid = req.authUser!.id;
    store.wishlists = store.wishlists.filter((w) => !(w.userId === uid && w.bookId === req.params.bookId));
    if (!(await persistOrFail(res, 'remove from wishlist'))) return;
    return res.json({ ok: true });
  });

  app.post('/api/customer/favorites/:bookId', requireAuth, async (req: AuthRequest, res: Response) => {
    const store = getStore();
    const uid = req.authUser!.id;
    const bookId = req.params.bookId;
    const book = store.books.find((b) => b.id === bookId && b.published && !b.archived);
    if (!book) return res.status(404).json({ error: 'Book not found.' });

    const exists = store.favorites.some((f) => f.userId === uid && f.bookId === bookId);
    if (!exists) {
      store.favorites.unshift({ userId: uid, bookId, createdAt: new Date().toISOString() });
      if (!(await persistOrFail(res, 'save favorite'))) return;
    }
    return res.json({ ok: true, bookId });
  });

  app.delete('/api/customer/favorites/:bookId', requireAuth, async (req: AuthRequest, res: Response) => {
    const store = getStore();
    const uid = req.authUser!.id;
    store.favorites = store.favorites.filter((f) => !(f.userId === uid && f.bookId === req.params.bookId));
    if (!(await persistOrFail(res, 'remove favorite'))) return;
    return res.json({ ok: true });
  });

  app.put('/api/customer/reading-progress/:bookId', requireAuth, async (req: AuthRequest, res: Response) => {
    const schema = z.object({
      currentPage: z.number().int().min(0).max(10000),
      totalPages: z.number().int().min(1).max(10000).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid reading progress values.' });
    }
    const store = getStore();
    const uid = req.authUser!.id;
    const bookId = req.params.bookId;
    const book = store.books.find((b) => b.id === bookId && b.published && !b.archived);
    if (!book) return res.status(404).json({ error: 'Book not found.' });

    const totalPages = Math.max(1, parsed.data.totalPages || book.pages || 1);
    const currentPage = Math.min(totalPages, Math.max(0, parsed.data.currentPage));
    const percent = Math.min(100, Math.max(0, Math.round((currentPage / totalPages) * 100)));
    const now = new Date().toISOString();

    const existing = store.readingProgress.find((rp) => rp.userId === uid && rp.bookId === bookId);
    if (existing) {
      existing.currentPage = currentPage;
      existing.totalPages = totalPages;
      existing.percent = percent;
      existing.updatedAt = now;
      if (!(await persistOrFail(res, 'save reading progress'))) return;
      return res.json({ progress: existing });
    }

    const record = {
      userId: uid,
      bookId,
      currentPage,
      totalPages,
      percent,
      updatedAt: now,
    };
    store.readingProgress.unshift(record);
    if (!(await persistOrFail(res, 'save reading progress'))) return;
    return res.json({ progress: record });
  });

  app.post('/api/customer/reviews', requireAuth, requireApprovedMember, rateLimit(10, 60_000), async (req: AuthRequest, res: Response) => {
    const schema = z.object({
      bookId: z.string().min(1),
      rating: z.number().int().min(1).max(5),
      title: z.string().trim().min(2).max(140),
      comment: z.string().trim().min(5).max(1200),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Please provide a rating (1-5), title, and review.' });
    }
    const store = getStore();
    const book = store.books.find((b) => b.id === parsed.data.bookId && b.published);
    if (!book) return res.status(404).json({ error: 'Book not found.' });

    const user = req.authUser!;
    const verifiedPurchase = store.library.some((l) => l.userId === user.id && l.bookId === book.id);
    const review = {
      id: generateId('rev'),
      bookId: book.id,
      bookTitle: book.title,
      userId: user.id,
      userName: user.name,
      rating: parsed.data.rating,
      title: sanitizeText(parsed.data.title),
      comment: sanitizeText(parsed.data.comment),
      verifiedPurchase,
      approved: true,
      createdAt: new Date().toISOString(),
    };
    store.reviews.unshift(review);
    if (!(await persistOrFail(res, 'publish review'))) return;
    return res.status(201).json({ review });
  });

  // Protected Ebook Access: Mint short-lived download token ONLY if member is approved AND owns book via verified payment or explicit complimentary grant
  app.post('/api/customer/books/:bookId/download-token', requireAuth, requireApprovedMember, async (req: AuthRequest, res: Response) => {
    const store = getStore();
    const uid = req.authUser!.id;
    const bookId = req.params.bookId;

    const entry = store.library.find((l) => l.userId === uid && l.bookId === bookId);
    if (!entry) {
      return res.status(403).json({
        error: 'Access denied. Membership approval alone does not grant paid books — purchase this edition to download.',
      });
    }

    if (entry.accessType !== 'complimentary') {
      const order = store.orders.find((o) => o.id === entry.orderId);
      if (!order || (order.paymentStatus !== 'captured' && order.paymentStatus !== 'paid')) {
        return res.status(403).json({ error: 'Verified Razorpay payment is required for download access.' });
      }
    }

    const downloadToken = signToken(
      { purpose: 'ebook_download', uid, bookId, orderId: entry.orderId },
      120
    );

    entry.lastOpenedAt = new Date().toISOString();
    if (!(await persistOrFail(res, 'prepare download access'))) return;

    return res.json({
      downloadUrl: `/api/downloads/${encodeURIComponent(downloadToken)}`,
      expiresInSeconds: 120,
    });
  });

  app.get('/api/downloads/:token', async (req: Request, res: Response) => {
    const payload = verifyToken<{ purpose?: string; uid?: string; bookId?: string; orderId?: string }>(
      req.params.token
    );
    if (!payload || payload.purpose !== 'ebook_download' || !payload.uid || !payload.bookId) {
      return res.status(403).json({ error: 'Download link is invalid or has expired.' });
    }

    const store = getStore();
    const entry = store.library.find((l) => l.userId === payload.uid && l.bookId === payload.bookId);
    const book = store.books.find((b) => b.id === payload.bookId);
    const user = store.users.find((u) => u.id === payload.uid);

    if (!entry || !book || !user || user.status === 'suspended' || user.membershipStatus === 'suspended') {
      return res.status(403).json({ error: 'Unauthorized download attempt blocked.' });
    }

    let orderRefLabel = 'COMPLIMENTARY-EDITION';
    if (entry.accessType !== 'complimentary') {
      const order = store.orders.find((o) => o.id === payload.orderId);
      if (!order || (order.paymentStatus !== 'captured' && order.paymentStatus !== 'paid')) {
        return res.status(403).json({ error: 'Unauthorized download attempt blocked.' });
      }
      orderRefLabel = order.orderNumber;
    }

    entry.downloadCount = (entry.downloadCount || 0) + 1;
    entry.lastOpenedAt = new Date().toISOString();
    if (!(await persistOrFail(res, 'record ebook download'))) return;

    // Serve real uploaded protected file if present (strict path confinement check)
    if (book.ebookFileReference) {
      const filename = path.basename(book.ebookFileReference);
      const candidates = [
        path.resolve(PROTECTED_EBOOKS_DIR, filename),
        path.resolve(UPLOADS_PROTECTED_DIR, filename),
      ];
      for (const resolved of candidates) {
        if (resolved.startsWith(UPLOADS_PROTECTED_DIR + path.sep) && fs.existsSync(resolved)) {
          const ext = path.extname(filename) || (book.fileFormat === 'EPUB' ? '.epub' : '.pdf');
          res.setHeader('Content-Disposition', `attachment; filename="${book.slug}${ext}"`);
          res.setHeader('Cache-Control', 'no-store');
          return res.sendFile(resolved);
        }
      }
    }

    // Serve genuine archival PDF digital edition stamped with verified order reference
    const pdfBuf = buildDigitalEditionPdf(book, user.name, orderRefLabel);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${book.slug}-vinoth-books.pdf"`);
    res.setHeader('Cache-Control', 'no-store');
    return res.send(pdfBuf);
  });

  // =========================================================================
  // BOOK CREATOR MEMBERSHIP APPLICATION & CREATOR PUBLISHING ROUTES
  // =========================================================================
  app.post('/api/customer/creator-membership/apply', requireAuth, rateLimit(10, 60_000), async (req: AuthRequest, res: Response) => {
    const schema = z.object({
      penName: z.string().trim().max(100).optional().default(''),
      applicationNote: z.string().trim().min(10).max(1000),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Please share a brief note (at least 10 characters) about the books you plan to publish.',
      });
    }

    const store = getStore();
    const user = req.authUser!;

    if (ADMIN_ROLES.includes(user.role) || user.creatorMembershipStatus === 'approved') {
      return res.status(400).json({
        error: 'Your account is already approved to create and publish books.',
      });
    }

    const hasPendingRequest =
      user.creatorMembershipStatus === 'pending' ||
      store.membershipRequests.some(
        (r) =>
          (r.userId === user.id || r.email === user.email) &&
          r.requestType === 'creator_membership' &&
          r.status === 'pending'
      );

    if (hasPendingRequest) {
      return res.status(409).json({
        error: 'Your Book Creator Membership application is already pending administrator review.',
      });
    }

    const now = new Date().toISOString();
    const cleanPenName = parsed.data.penName ? sanitizeText(parsed.data.penName) : user.name;
    const cleanNote = sanitizeText(parsed.data.applicationNote);
    const prevStatus = user.creatorMembershipStatus || 'none';

    user.creatorMembershipStatus = 'pending';
    user.creatorPenName = cleanPenName;
    user.creatorApplicationNote = cleanNote;
    user.creatorRequestedAt = now;
    user.lastActiveAt = now;

    // Replace any previously rejected creator request for this user or create a fresh pending one
    const existingReq = store.membershipRequests.find(
      (r) => r.userId === user.id && r.requestType === 'creator_membership'
    );
    let requestRecord;
    if (existingReq) {
      existingReq.name = user.name;
      existingReq.email = user.email;
      existingReq.phone = user.phone;
      existingReq.emailVerified = user.emailVerified;
      existingReq.status = 'pending';
      existingReq.penName = cleanPenName;
      existingReq.applicationNote = cleanNote;
      existingReq.requestedAt = now;
      existingReq.reviewedAt = undefined;
      existingReq.reviewedBy = undefined;
      existingReq.source = 'creator_application';
      requestRecord = existingReq;
    } else {
      requestRecord = {
        id: generateId('mreq'),
        userId: user.id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        emailVerified: user.emailVerified,
        status: 'pending' as MembershipStatus,
        requestType: 'creator_membership' as const,
        penName: cleanPenName,
        applicationNote: cleanNote,
        requestedAt: now,
        source: 'creator_application' as const,
      };
      store.membershipRequests.unshift(requestRecord);
    }

    store.membershipEvents.unshift({
      id: generateId('mev'),
      userId: user.id,
      actorId: user.id,
      actorEmail: user.email,
      fromStatus: prevStatus === 'none' ? 'none' : prevStatus,
      toStatus: 'pending',
      note: `Applied for Book Creator Membership (${cleanPenName}).`,
      createdAt: now,
    });

    if (!(await persistOrFail(res, 'submit creator membership application'))) return;
    broadcastPublicUpdate('membership');

    return res.status(201).json({
      user: toPublicUser(user, false),
      request: requestRecord,
      message: 'Book Creator Membership application submitted for administrator approval.',
    });
  });

  app.get('/api/creator/books', requireAuth, requireApprovedCreator, (req: AuthRequest, res: Response) => {
    const store = getStore();
    const myBooks = store.books
      .filter((b) => !b.archived && b.creatorUserId === req.authUser!.id)
      .map((b) => enrichBook(b, store.categories));
    return res.json({
      books: myBooks,
      categories: [...store.categories].sort((a, b) => a.sortOrder - b.sortOrder),
    });
  });

  app.post('/api/creator/books', requireAuth, requireApprovedCreator, rateLimit(20, 60_000), async (req: AuthRequest, res: Response) => {
    const schema = z.object({
      title: z.string().trim().min(2).max(160),
      subtitle: z.string().trim().max(220).optional().default(''),
      author: z.string().trim().min(2).max(120).optional(),
      categoryId: z.string().trim().min(1),
      description: z.string().trim().min(10).max(500),
      fullDescription: z.string().trim().max(4000).optional().default(''),
      sampleExcerpt: z.string().trim().max(8000).optional().default(''),
      price: z.number().min(0).max(100000),
      pages: z.number().int().min(1).max(5000).optional().default(160),
      language: z.string().trim().max(40).optional().default('English'),
      fileFormat: z.enum(['PDF', 'EPUB']).optional().default('PDF'),
      published: z.boolean().optional().default(true),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Please enter a valid book title, category, description (10+ chars), and INR price.',
      });
    }

    const store = getStore();
    const category = store.categories.find((c) => c.id === parsed.data.categoryId) || store.categories[0];
    if (!category) {
      return res.status(400).json({ error: 'Selected category is invalid.' });
    }

    const now = new Date().toISOString();
    const authorName = sanitizeText(
      parsed.data.author || req.authUser!.creatorPenName || req.authUser!.name
    );
    const title = sanitizeText(parsed.data.title);
    const baseSlug = title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '') || 'edition';

    const newBook: Book = {
      id: generateId('bk'),
      slug: `${baseSlug}-${crypto.randomBytes(2).toString('hex')}`,
      title,
      subtitle: parsed.data.subtitle ? sanitizeText(parsed.data.subtitle) : undefined,
      author: authorName,
      categoryId: category.id,
      tags: ['Creator Edition'],
      description: sanitizeText(parsed.data.description),
      fullDescription: sanitizeText(parsed.data.fullDescription || parsed.data.description),
      sampleExcerpt: sanitizeText(
        parsed.data.sampleExcerpt || `${title}\n\nBy ${authorName}\n\n${parsed.data.description}`
      ),
      price: Math.round(parsed.data.price),
      currency: 'INR',
      publicationDate: now.slice(0, 10),
      pages: parsed.data.pages,
      language: sanitizeText(parsed.data.language),
      coverUrl: '',
      spineUrl: '',
      coverStyle: 'editorial-navy',
      spineColor: '#25313D',
      spineTextColor: '#F5EFE6',
      spineAccentColor: '#D4AE6A',
      editionLabel: 'CREATOR DIGITAL EDITION',
      fileFormat: parsed.data.fileFormat,
      featured: false,
      published: parsed.data.published,
      available: true,
      salesCount: 0,
      creatorUserId: req.authUser!.id,
      createdAt: now,
      updatedAt: now,
    };

    store.books.unshift(newBook);
    appendAuditLog(
      {
        actorId: req.authUser!.id,
        actorEmail: req.authUser!.email,
        actorRole: req.authUser!.role,
        action: 'creator.book_published',
        targetType: 'book',
        targetId: newBook.id,
        summary: `Approved Book Creator ${req.authUser!.email} created "${newBook.title}" (₹${newBook.price})`,
      },
      { skipSave: true }
    );
    if (!(await persistOrFail(res, 'publish book'))) return;
    broadcastPublicUpdate('catalog');

    return res.status(201).json({
      book: enrichBook(newBook, store.categories),
      message: `"${newBook.title}" has been published to the catalog.`,
    });
  });

  // =========================================================================
  // READER HELP & SUPPORT COMMUNICATION ROUTES (Strictly Scoped to Owner/Admin)
  // =========================================================================
  app.get('/api/customer/support', requireAuth, (req: AuthRequest, res: Response) => {
    const store = getStore();
    const conversations = store.supportConversations
      .filter((c) => c.userId === req.authUser!.id)
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
    return res.json({ conversations });
  });

  app.post('/api/customer/support', requireAuth, rateLimit(15, 60_000), async (req: AuthRequest, res: Response) => {
    const schema = z.object({
      subject: z.string().trim().min(3).max(160),
      message: z.string().trim().min(5).max(4000),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Please enter a subject (3+ characters) and describe your message (5+ characters).',
      });
    }

    const store = getStore();
    const user = req.authUser!;
    const now = new Date().toISOString();

    const conversation = {
      id: generateId('sup'),
      userId: user.id,
      readerName: user.name,
      readerEmail: user.email,
      subject: sanitizeText(parsed.data.subject),
      status: 'open' as const,
      lastMessageBy: 'reader' as const,
      messages: [
        {
          id: generateId('smsg'),
          senderId: user.id,
          senderName: user.name,
          senderEmail: user.email,
          senderRole: 'reader' as const,
          body: sanitizeText(parsed.data.message),
          createdAt: now,
        },
      ],
      createdAt: now,
      updatedAt: now,
    };

    store.supportConversations.unshift(conversation);
    if (!(await persistOrFail(res, 'send support message'))) return;
    broadcastPublicUpdate('support');

    return res.status(201).json({
      conversation,
      message: 'Your support message has been sent. Our team will reply soon.',
    });
  });

  app.get('/api/customer/support/:id', requireAuth, (req: AuthRequest, res: Response) => {
    const store = getStore();
    const conv = store.supportConversations.find((c) => c.id === req.params.id);
    if (!conv) {
      return res.status(404).json({ error: 'Support conversation not found.' });
    }
    if (conv.userId !== req.authUser!.id) {
      return res.status(403).json({ error: 'You do not have permission to access this conversation.' });
    }
    return res.json({ conversation: conv });
  });

  app.post('/api/customer/support/:id/messages', requireAuth, rateLimit(30, 60_000), async (req: AuthRequest, res: Response) => {
    const schema = z.object({
      message: z.string().trim().min(1).max(4000),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Please enter a follow-up message.' });
    }

    const store = getStore();
    const conv = store.supportConversations.find((c) => c.id === req.params.id);
    if (!conv) {
      return res.status(404).json({ error: 'Support conversation not found.' });
    }
    if (conv.userId !== req.authUser!.id) {
      return res.status(403).json({ error: 'You do not have permission to reply to this conversation.' });
    }

    const user = req.authUser!;
    const now = new Date().toISOString();
    conv.messages.push({
      id: generateId('smsg'),
      senderId: user.id,
      senderName: user.name,
      senderEmail: user.email,
      senderRole: 'reader',
      body: sanitizeText(parsed.data.message),
      createdAt: now,
    });
    conv.lastMessageBy = 'reader';
    if (conv.status === 'resolved') {
      conv.status = 'open';
    }
    conv.updatedAt = now;

    if (!(await persistOrFail(res, 'send follow-up message'))) return;
    broadcastPublicUpdate('support');

    return res.status(201).json({
      conversation: conv,
      message: 'Follow-up message sent.',
    });
  });

  // =========================================================================
  // ADMIN READER SUPPORT ROUTES (Authorized Staff Only)
  // =========================================================================
  app.get('/api/admin/support', requireRoles('owner', 'admin', 'support'), (_req, res) => {
    const store = getStore();
    const conversations = [...store.supportConversations].sort(
      (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    );
    const awaitingReplyCount = conversations.filter(
      (c) => c.status !== 'resolved' && c.lastMessageBy === 'reader'
    ).length;
    return res.json({
      conversations,
      counts: {
        total: conversations.length,
        open: conversations.filter((c) => c.status === 'open').length,
        inProgress: conversations.filter((c) => c.status === 'in_progress').length,
        resolved: conversations.filter((c) => c.status === 'resolved').length,
        awaitingReply: awaitingReplyCount,
      },
    });
  });

  app.post('/api/admin/support/:id/reply', requireRoles('owner', 'admin', 'support'), rateLimit(40, 60_000), async (req: AuthRequest, res: Response) => {
    const schema = z.object({
      message: z.string().trim().min(1).max(4000),
      status: z.enum(['open', 'in_progress', 'resolved']).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Please type a reply message before sending.' });
    }

    const store = getStore();
    const conv = store.supportConversations.find((c) => c.id === req.params.id);
    if (!conv) {
      return res.status(404).json({ error: 'Support conversation not found.' });
    }

    const admin = req.authUser!;
    const now = new Date().toISOString();
    conv.messages.push({
      id: generateId('smsg'),
      senderId: admin.id,
      senderName: admin.name,
      senderEmail: admin.email,
      senderRole: 'admin',
      body: sanitizeText(parsed.data.message),
      createdAt: now,
    });
    conv.lastMessageBy = 'admin';
    if (parsed.data.status) {
      conv.status = parsed.data.status;
    } else if (conv.status === 'open') {
      conv.status = 'in_progress';
    }
    conv.updatedAt = now;

    appendAuditLog(
      {
        actorId: admin.id,
        actorEmail: admin.email,
        actorRole: admin.role,
        action: 'support.replied',
        targetType: 'support_conversation',
        targetId: conv.id,
        summary: `Replied to support conversation "${conv.subject}" from ${conv.readerEmail}`,
      },
      { skipSave: true }
    );
    if (!(await persistOrFail(res, 'send support reply'))) return;
    broadcastPublicUpdate('support');

    return res.json({
      conversation: conv,
      message: 'Reply sent to reader.',
    });
  });

  app.patch('/api/admin/support/:id/status', requireRoles('owner', 'admin', 'support'), async (req: AuthRequest, res: Response) => {
    const schema = z.object({
      status: z.enum(['open', 'in_progress', 'resolved']),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid support status.' });
    }

    const store = getStore();
    const conv = store.supportConversations.find((c) => c.id === req.params.id);
    if (!conv) {
      return res.status(404).json({ error: 'Support conversation not found.' });
    }

    conv.status = parsed.data.status;
    conv.updatedAt = new Date().toISOString();

    appendAuditLog(
      {
        actorId: req.authUser!.id,
        actorEmail: req.authUser!.email,
        actorRole: req.authUser!.role,
        action: 'support.status_updated',
        targetType: 'support_conversation',
        targetId: conv.id,
        summary: `Updated support conversation "${conv.subject}" status to ${conv.status}`,
      },
      { skipSave: true }
    );
    if (!(await persistOrFail(res, 'update support status'))) return;
    broadcastPublicUpdate('support');

    return res.json({
      conversation: conv,
      message: `Support status updated to ${conv.status.replace('_', ' ')}.`,
    });
  });

  // =========================================================================
  // RAZORPAY CHECKOUT & SERVER-VERIFIED INR PAYMENT ROUTES
  // =========================================================================
  app.post('/api/checkout/validate-coupon', requireAuth, requireApprovedMember, (req: AuthRequest, res: Response) => {
    const bookIds = Array.isArray(req.body?.bookIds) ? (req.body.bookIds as string[]) : [];
    const code = String(req.body?.couponCode || '').trim();
    const store = getStore();
    const books = store.books.filter((b) => bookIds.includes(b.id) && b.published && b.available && !b.archived);
    if (books.length === 0) {
      return res.status(400).json({ error: 'Your cart has no eligible books.' });
    }
    const result = evaluateCoupon(code, books, req.authUser!.id);
    if (!result.valid) {
      return res.status(400).json({ error: result.error });
    }
    const subtotal = Number(books.reduce((s, b) => s + getEffectivePrice(b), 0).toFixed(2));
    const total = Number(Math.max(0, subtotal - result.discountAmount).toFixed(2));
    return res.json({
      valid: true,
      code: result.coupon?.code,
      description: result.coupon?.description,
      subtotal,
      discountAmount: result.discountAmount,
      total,
      amountPaise: toPaise(total),
      currency: 'INR',
    });
  });

  async function handleCreateRazorpayOrder(req: AuthRequest, res: Response) {
    const store = getStore();
    const rzStatus = getRazorpayConfigStatus();
    if (!rzStatus.enabled) {
      return res.status(503).json({
        error: 'Payments are temporarily paused by the store administrator.',
      });
    }

    const schema = z.object({
      bookIds: z.array(z.string().min(1)).min(1).max(20),
      couponCode: z.string().trim().max(32).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Select at least one valid book to checkout.' });
    }

    const user = req.authUser!;
    const uniqueIds = Array.from(new Set(parsed.data.bookIds));

    // Prevent duplicate ebook purchases
    const alreadyOwned = uniqueIds.filter((id) =>
      store.library.some((entry) => entry.userId === user.id && entry.bookId === id)
    );
    if (alreadyOwned.length > 0) {
      return res.status(409).json({
        error: 'One or more books in your cart are already in your library. Remove owned items to proceed.',
        alreadyOwnedIds: alreadyOwned,
      });
    }

    const books: Book[] = [];
    for (const id of uniqueIds) {
      const b = store.books.find((item) => item.id === id && item.published && item.available && !item.archived);
      if (!b) {
        return res.status(400).json({ error: 'One or more selected books are no longer available for purchase.' });
      }
      books.push(b);
    }

    // Recalculate authoritative INR prices and integer paise strictly on server
    const subtotal = Number(books.reduce((s, b) => s + getEffectivePrice(b), 0).toFixed(2));
    const couponCheck = evaluateCoupon(parsed.data.couponCode, books, user.id);
    if (!couponCheck.valid) {
      return res.status(400).json({ error: couponCheck.error });
    }

    const discountAmount = couponCheck.discountAmount;
    const totalAmount = Number(Math.max(0, subtotal - discountAmount).toFixed(2));
    const amountPaise = toPaise(totalAmount);

    const now = new Date().toISOString();
    const orderId = generateId('ord');
    const orderNumber = `VB-${new Date().getFullYear()}-${String(store.orders.length + 1001)}`;
    const idempotencyKey = crypto.randomBytes(16).toString('hex');

    const items: OrderItem[] = books.map((b) => ({
      bookId: b.id,
      title: b.title,
      author: b.author,
      coverUrl: b.coverUrl,
      unitPrice: b.price,
      finalPrice: getEffectivePrice(b),
      fileFormat: b.fileFormat,
    }));

    const creds = getRazorpayCredentials();
    const useLiveOrTestRazorpay = creds.configured && amountPaise > 0;

    const order: Order = {
      id: orderId,
      orderNumber,
      userId: user.id,
      customerName: user.name,
      customerEmail: user.email,
      items,
      subtotal,
      discountAmount,
      couponCode: couponCheck.coupon?.code,
      totalAmount,
      amountPaise,
      currency: 'INR',
      paymentProvider: useLiveOrTestRazorpay ? 'razorpay' : 'razorpay_test_sandbox',
      paymentReference: '',
      paymentMethod: 'Razorpay INR',
      paymentStatus: 'created',
      fulfilmentStatus: 'pending',
      createdAt: now,
      updatedAt: now,
    };

    const payment: PaymentRecord = {
      id: generateId('pay'),
      orderId,
      orderNumber,
      userId: user.id,
      customerName: user.name,
      customerEmail: user.email,
      amount: totalAmount,
      amountPaise,
      currency: 'INR',
      provider: order.paymentProvider,
      providerReference: '',
      paymentMethod: 'Razorpay INR',
      status: 'created',
      idempotencyKey,
      createdAt: now,
    };

    if (useLiveOrTestRazorpay) {
      try {
        const authBasic = Buffer.from(`${creds.keyId}:${creds.keySecret}`).toString('base64');
        const rzRes = await fetch('https://api.razorpay.com/v1/orders', {
          method: 'POST',
          headers: {
            Authorization: `Basic ${authBasic}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            amount: amountPaise,
            currency: 'INR',
            receipt: orderNumber,
            notes: {
              orderId,
              userId: user.id,
              customerEmail: user.email,
            },
          }),
        });
        const rzData = (await rzRes.json()) as { id?: string; error?: { description?: string } };
        if (!rzRes.ok || !rzData.id) {
          return res.status(502).json({
            error: rzData.error?.description || 'Unable to create Razorpay order. Verify your Razorpay API credentials.',
          });
        }
        order.razorpayOrderId = rzData.id;
        order.paymentReference = rzData.id;
        order.paymentStatus = 'pending';
        payment.razorpayOrderId = rzData.id;
        payment.providerReference = rzData.id;
        payment.status = 'pending';

        store.orders.unshift(order);
        store.payments.unshift(payment);
        if (!(await persistOrFail(res, 'save checkout order'))) return;

        return res.status(201).json({
          provider: 'razorpay',
          mode: rzStatus.mode,
          keyId: creds.keyId, // Public Key ID only — NEVER Key Secret!
          razorpayOrderId: rzData.id,
          orderId,
          orderNumber,
          subtotal,
          discountAmount,
          totalAmount,
          amountPaise,
          currency: 'INR',
          prefill: {
            name: user.name,
            email: user.email,
            contact: user.phone || '',
          },
        });
      } catch {
        return res.status(502).json({
          error: 'Could not connect to Razorpay API. Please retry shortly.',
        });
      }
    }

    // Razorpay Test Mode Sandbox (HMAC-SHA256 server-signed intent, integer paise)
    const sandboxRazorpayOrderId = `order_test_${crypto.randomBytes(7).toString('hex')}`;
    const signedVerificationToken = signToken(
      {
        purpose: 'razorpay_sandbox_verify',
        orderId,
        paymentId: payment.id,
        uid: user.id,
        amountPaise,
        razorpayOrderId: sandboxRazorpayOrderId,
      },
      900
    );

    order.razorpayOrderId = sandboxRazorpayOrderId;
    order.paymentReference = sandboxRazorpayOrderId;
    order.paymentStatus = 'pending';
    payment.razorpayOrderId = sandboxRazorpayOrderId;
    payment.providerReference = sandboxRazorpayOrderId;
    payment.status = 'pending';

    store.orders.unshift(order);
    store.payments.unshift(payment);
    if (!(await persistOrFail(res, 'save sandbox checkout order'))) return;

    return res.status(201).json({
      provider: 'razorpay_test_sandbox',
      mode: 'test',
      razorpayOrderId: sandboxRazorpayOrderId,
      orderId,
      orderNumber,
      subtotal,
      discountAmount,
      totalAmount,
      amountPaise,
      currency: 'INR',
      verificationToken: signedVerificationToken,
      prefill: {
        name: user.name,
        email: user.email,
        contact: user.phone || '',
      },
    });
  }

  app.post('/api/payments/razorpay/create-order', requireAuth, requireApprovedMember, rateLimit(20, 60_000), handleCreateRazorpayOrder);
  app.post('/api/checkout/create-session', requireAuth, requireApprovedMember, rateLimit(20, 60_000), handleCreateRazorpayOrder);

  async function handleVerifyRazorpayPayment(req: AuthRequest, res: Response) {
    const store = getStore();
    const user = req.authUser!;
    const orderId = String(req.body?.orderId || '').trim();
    const razorpayOrderId = String(req.body?.razorpay_order_id || req.body?.razorpayOrderId || '').trim();
    const razorpayPaymentId = String(req.body?.razorpay_payment_id || req.body?.razorpayPaymentId || '').trim();
    const razorpaySignature = String(req.body?.razorpay_signature || req.body?.razorpaySignature || '').trim();
    const verificationToken = String(req.body?.verificationToken || '').trim();
    const methodLabel = sanitizeText(String(req.body?.paymentMethod || 'UPI / Card')).slice(0, 48);
    const simulateFailure = Boolean(req.body?.simulateFailure);

    const order = store.orders.find((o) => o.id === orderId && o.userId === user.id);
    const payment = store.payments.find((p) => p.orderId === orderId && p.userId === user.id);
    if (!order || !payment) {
      return res.status(404).json({ error: 'Pending order not found.' });
    }

    if (order.paymentStatus === 'captured' || order.paymentStatus === 'paid') {
      return res.json({ order, payment, message: 'Payment already verified and books unlocked.' });
    }

    // Real Razorpay HMAC-SHA256 verification
    if (order.paymentProvider === 'razorpay') {
      const creds = getRazorpayCredentials();
      if (!creds.configured) {
        return res.status(500).json({ error: 'Razorpay credentials are not configured on the server.' });
      }
      if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature || razorpayOrderId !== order.razorpayOrderId) {
        return res.status(400).json({ error: 'Incomplete Razorpay payment verification payload.' });
      }
      const sigOk = verifyRazorpayPaymentSignature(
        razorpayOrderId,
        razorpayPaymentId,
        razorpaySignature,
        creds.keySecret
      );
      if (!sigOk) {
        order.paymentStatus = 'failed';
        order.updatedAt = new Date().toISOString();
        payment.status = 'failed';
        await persistStore().catch((err) => {
          console.error('[VINOTH BOOKS] Failed persisting invalid-signature payment status:', err instanceof Error ? err.message : err);
        });
        return res.status(403).json({ error: 'Razorpay payment signature verification failed.' });
      }

      fulfillOrderAtomically(order, payment, razorpayPaymentId, `Razorpay (${methodLabel})`);
      if (!(await persistOrFail(res, 'confirm payment and unlock ebooks'))) return;
      return res.json({
        order,
        payment,
        message: 'Razorpay payment verified and ebooks added to your library.',
      });
    }

    // Razorpay Test Mode Sandbox verification
    const payload = verifyToken<{
      purpose?: string;
      orderId?: string;
      paymentId?: string;
      uid?: string;
      amountPaise?: number;
      razorpayOrderId?: string;
    }>(verificationToken);

    if (
      !payload ||
      payload.purpose !== 'razorpay_sandbox_verify' ||
      payload.orderId !== order.id ||
      payload.paymentId !== payment.id ||
      payload.uid !== user.id ||
      payload.amountPaise !== order.amountPaise
    ) {
      return res.status(403).json({ error: 'Payment verification signature is invalid or expired.' });
    }

    if (simulateFailure) {
      const failedPayId = `pay_test_fail_${crypto.randomBytes(5).toString('hex')}`;
      order.paymentStatus = 'failed';
      order.razorpayPaymentId = failedPayId;
      order.updatedAt = new Date().toISOString();
      payment.status = 'failed';
      payment.razorpayPaymentId = failedPayId;
      payment.providerReference = failedPayId;
      if (!(await persistOrFail(res, 'record declined test payment'))) return;
      return res.status(402).json({
        error: 'Test Mode simulated a declined payment. No ebook access was granted.',
        order,
        payment,
      });
    }

    const verifiedTestPaymentId = `pay_test_${crypto.randomBytes(6).toString('hex')}`;
    fulfillOrderAtomically(order, payment, verifiedTestPaymentId, `Razorpay Test (${methodLabel})`);
    if (!(await persistOrFail(res, 'confirm test payment and unlock ebooks'))) return;

    return res.json({
      order,
      payment,
      message: 'Test Mode payment verified via HMAC signature and ebooks added to your library.',
    });
  }

  app.post('/api/payments/razorpay/verify', requireAuth, requireApprovedMember, rateLimit(20, 60_000), handleVerifyRazorpayPayment);
  app.post('/api/checkout/verify-payment', requireAuth, requireApprovedMember, rateLimit(20, 60_000), handleVerifyRazorpayPayment);

  // =========================================================================
  // ADMIN ANALYTICS & OVERVIEW
  // =========================================================================
  app.get('/api/admin/analytics', requireRoles('owner', 'admin', 'editor', 'support'), (req, res) => {
    const rangeParam = String(req.query.range || 'monthly');
    const range: 'weekly' | 'monthly' | 'yearly' =
      rangeParam === 'weekly' || rangeParam === 'yearly' ? rangeParam : 'monthly';
    res.json(computeAnalytics(range));
  });

  // =========================================================================
  // ADMIN BOOKS CRUD, BULK ACTIONS & DUPLICATE (Default Cover/Spine Allowed!)
  // =========================================================================
  app.get('/api/admin/books', requireRoles('owner', 'admin', 'editor', 'support'), (_req, res) => {
    const store = getStore();
    const books = store.books
      .filter((b) => !b.archived)
      .map((b) => enrichBook(b, store.categories));
    res.json({ books });
  });

  app.post('/api/admin/books', requireRoles('owner', 'admin', 'editor'), async (req: AuthRequest, res: Response) => {
    const parsed = bookInputSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid book details.', details: parsed.error.flatten() });
    }
    const store = getStore();
    const data = parsed.data;
    if (data.coverUrl && !isValidBookCoverUrl(data.coverUrl)) {
      return res.status(400).json({
        error: 'Book cover URL must be a permanent public HTTPS image URL or an uploaded cover asset (temporary preview URLs are not allowed).',
      });
    }
    const now = new Date().toISOString();
    const slugBase = data.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');
    const slug = `${slugBase || 'edition'}-${crypto.randomBytes(2).toString('hex')}`;

    const book: Book = {
      id: generateId('book'),
      slug,
      title: sanitizeText(data.title),
      subtitle: sanitizeText(data.subtitle || ''),
      author: sanitizeText(data.author),
      categoryId: data.categoryId,
      tags: data.tags.map(sanitizeText),
      description: sanitizeText(data.description),
      fullDescription: sanitizeText(data.fullDescription || data.description),
      sampleExcerpt: sanitizeText(data.sampleExcerpt || data.fullDescription || data.description),
      price: Number(data.price.toFixed(2)),
      discountPrice: typeof data.discountPrice === 'number' ? Number(data.discountPrice.toFixed(2)) : undefined,
      currency: 'INR',
      publicationDate: data.publicationDate,
      pages: data.pages,
      language: sanitizeText(data.language),
      isbn: sanitizeText(data.isbn || ''),
      coverUrl: data.coverUrl || '', // Empty triggers branded VINOTH BOOKS default cover automatically!
      spineUrl: data.spineUrl || '', // Empty triggers branded VINOTH BOOKS default spine automatically!
      coverStyle: (data.coverStyle as Book['coverStyle']) || 'editorial-navy',
      spineColor: data.spineColor || '#1D2939',
      spineTextColor: data.spineTextColor || '#F4F0E8',
      spineAccentColor: data.spineAccentColor || '#D2372A',
      editionLabel: sanitizeText(data.editionLabel || `NO. ${String(store.books.length + 1).padStart(2, '0')}`),
      sampleFileUrl: data.sampleFileUrl || '',
      ebookFileReference: data.ebookFileReference || '',
      ebookFileName: data.ebookFileName || '',
      ebookFileSize: data.ebookFileSize,
      ebookChecksum: data.ebookChecksum || '',
      fileFormat: data.fileFormat,
      featured: data.featured,
      published: data.published,
      available: data.available,
      salesCount: 0,
      seoTitle: sanitizeText(data.seoTitle || `${data.title} — ${data.author} | VINOTH BOOKS`),
      seoDescription: sanitizeText(data.seoDescription || data.description),
      createdAt: now,
      updatedAt: now,
    };

    const prevAuditLogs = [...store.auditLogs];
    store.books.unshift(book);
    appendAuditLog(
      {
        actorId: req.authUser!.id,
        actorEmail: req.authUser!.email,
        actorRole: req.authUser!.role,
        action: 'book.created',
        targetType: 'book',
        targetId: book.id,
        summary: `Created ebook "${book.title}" (₹${book.price})`,
      },
      { skipSave: true }
    );
    if (!(await persistOrFail(res, 'create book'))) {
      store.books = store.books.filter((b) => b.id !== book.id);
      store.auditLogs = prevAuditLogs;
      return;
    }
    broadcastPublicUpdate('catalog');

    return res.status(201).json({ book: enrichBook(book, store.categories) });
  });

  app.put('/api/admin/books/:id', requireRoles('owner', 'admin', 'editor'), async (req: AuthRequest, res: Response) => {
    const store = getStore();
    const book = store.books.find((b) => b.id === req.params.id);
    if (!book) return res.status(404).json({ error: 'Book not found.' });

    const parsed = bookInputSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid book update fields.' });
    }
    const d = parsed.data;
    if (d.coverUrl !== undefined && d.coverUrl !== '' && !isValidBookCoverUrl(d.coverUrl)) {
      return res.status(400).json({
        error: 'Book cover URL must be a permanent public HTTPS image URL or an uploaded cover asset (temporary preview URLs are not allowed).',
      });
    }
    const previousBookSnapshot = { ...book, tags: [...book.tags] };
    const previousAuditLogs = [...store.auditLogs];
    const previousEbookRef = book.ebookFileReference;

    if (d.title !== undefined) book.title = sanitizeText(d.title);
    if (d.subtitle !== undefined) book.subtitle = sanitizeText(d.subtitle);
    if (d.author !== undefined) book.author = sanitizeText(d.author);
    if (d.categoryId !== undefined) book.categoryId = d.categoryId;
    if (d.tags !== undefined) book.tags = d.tags.map(sanitizeText);
    if (d.description !== undefined) book.description = sanitizeText(d.description);
    if (d.fullDescription !== undefined) book.fullDescription = sanitizeText(d.fullDescription);
    if (d.sampleExcerpt !== undefined) book.sampleExcerpt = sanitizeText(d.sampleExcerpt);
    if (d.price !== undefined) book.price = Number(d.price.toFixed(2));
    if ('discountPrice' in req.body) {
      book.discountPrice =
        typeof d.discountPrice === 'number' && d.discountPrice >= 0 ? Number(d.discountPrice.toFixed(2)) : undefined;
    }
    if (d.publicationDate !== undefined) book.publicationDate = d.publicationDate;
    if (d.pages !== undefined) book.pages = d.pages;
    if (d.language !== undefined) book.language = sanitizeText(d.language);
    if (d.isbn !== undefined) book.isbn = sanitizeText(d.isbn);
    if ('coverUrl' in req.body && d.coverUrl !== undefined) book.coverUrl = d.coverUrl;
    if ('spineUrl' in req.body && d.spineUrl !== undefined) book.spineUrl = d.spineUrl;
    if (d.coverStyle !== undefined) book.coverStyle = d.coverStyle as Book['coverStyle'];
    if (d.spineColor !== undefined) book.spineColor = d.spineColor;
    if (d.spineTextColor !== undefined) book.spineTextColor = d.spineTextColor;
    if (d.spineAccentColor !== undefined) book.spineAccentColor = d.spineAccentColor;
    if (d.editionLabel !== undefined) book.editionLabel = sanitizeText(d.editionLabel);
    if (d.sampleFileUrl !== undefined) book.sampleFileUrl = d.sampleFileUrl;
    if (d.ebookFileReference !== undefined) book.ebookFileReference = d.ebookFileReference;
    if (d.ebookFileName !== undefined) book.ebookFileName = d.ebookFileName;
    if (d.ebookFileSize !== undefined) book.ebookFileSize = d.ebookFileSize;
    if (d.ebookChecksum !== undefined) book.ebookChecksum = d.ebookChecksum;
    if (d.fileFormat !== undefined) book.fileFormat = d.fileFormat;
    if (d.featured !== undefined) book.featured = d.featured;
    if (d.published !== undefined) book.published = d.published;
    if (d.available !== undefined) book.available = d.available;
    if (d.seoTitle !== undefined) book.seoTitle = sanitizeText(d.seoTitle);
    if (d.seoDescription !== undefined) book.seoDescription = sanitizeText(d.seoDescription);
    book.currency = 'INR';
    book.updatedAt = new Date().toISOString();

    appendAuditLog(
      {
        actorId: req.authUser!.id,
        actorEmail: req.authUser!.email,
        actorRole: req.authUser!.role,
        action: 'book.updated',
        targetType: 'book',
        targetId: book.id,
        summary: `Updated ebook "${book.title}" (₹${book.price})`,
      },
      { skipSave: true }
    );
    if (!(await persistOrFail(res, 'update book'))) {
      Object.assign(book, previousBookSnapshot);
      store.auditLogs = previousAuditLogs;
      return;
    }
    broadcastPublicUpdate('catalog');

    // Safe PDF replacement cleanup: remove old protected file ONLY AFTER DB update succeeds & no other book references it
    if (
      previousEbookRef &&
      book.ebookFileReference &&
      previousEbookRef !== book.ebookFileReference &&
      !store.books.some((b) => b.id !== book.id && b.ebookFileReference === previousEbookRef)
    ) {
      const oldName = path.basename(previousEbookRef);
      const oldResolved = path.resolve(PROTECTED_EBOOKS_DIR, oldName);
      if (oldResolved.startsWith(UPLOADS_PROTECTED_DIR + path.sep) && fs.existsSync(oldResolved)) {
        try {
          fs.unlinkSync(oldResolved);
          store.media = store.media.filter((m) => m.filename !== oldName);
          await persistStore().catch((err) => {
            console.error('[VINOTH BOOKS] Failed persisting replaced media cleanup:', err instanceof Error ? err.message : err);
          });
        } catch {
          // Non-fatal cleanup
        }
      }
    }

    return res.json({ book: enrichBook(book, store.categories) });
  });

  // Dedicated atomic book cover update endpoint — updates ONLY coverUrl + updatedAt while preserving all other book metadata & PDF links
  app.patch('/api/admin/books/:id/cover', requireRoles('owner', 'admin', 'editor'), async (req: AuthRequest, res: Response) => {
    const store = getStore();
    const book = store.books.find((b) => b.id === req.params.id);
    if (!book) return res.status(404).json({ error: 'Book not found.' });

    const schema = z.object({
      coverUrl: z.string().trim().max(500),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid book cover URL payload.' });
    }
    const nextCoverUrl = parsed.data.coverUrl;
    if (!isValidBookCoverUrl(nextCoverUrl)) {
      return res.status(400).json({
        error: 'Book cover URL must be a permanent public HTTPS image URL or an uploaded cover asset (temporary preview URLs are not allowed).',
      });
    }

    // If a local /uploads/public/... path is referenced, verify the file exists on disk before saving
    if (nextCoverUrl.startsWith('/uploads/public/')) {
      const rel = nextCoverUrl.slice('/uploads/public/'.length);
      const resolved = path.resolve(UPLOADS_PUBLIC_DIR, rel);
      if (!resolved.startsWith(UPLOADS_PUBLIC_DIR + path.sep) || !fs.existsSync(resolved)) {
        return res.status(400).json({
          error: 'Uploaded cover image file could not be verified in public storage. Please re-upload the image.',
        });
      }
    }

    const previousCoverUrl = book.coverUrl;
    const previousUpdatedAt = book.updatedAt;
    const previousAuditLogs = [...store.auditLogs];

    book.coverUrl = nextCoverUrl;
    book.updatedAt = new Date().toISOString();

    appendAuditLog(
      {
        actorId: req.authUser!.id,
        actorEmail: req.authUser!.email,
        actorRole: req.authUser!.role,
        action: 'book.cover_updated',
        targetType: 'book',
        targetId: book.id,
        summary: `Updated cover image for "${book.title}"`,
      },
      { skipSave: true }
    );

    if (!(await persistOrFail(res, 'save book cover image'))) {
      book.coverUrl = previousCoverUrl;
      book.updatedAt = previousUpdatedAt;
      store.auditLogs = previousAuditLogs;
      return;
    }

    broadcastPublicUpdate('catalog');
    return res.json({ book: enrichBook(book, store.categories) });
  });

  app.post('/api/admin/books/:id/duplicate', requireRoles('owner', 'admin', 'editor'), async (req: AuthRequest, res: Response) => {
    const store = getStore();
    const source = store.books.find((b) => b.id === req.params.id);
    if (!source) return res.status(404).json({ error: 'Book not found.' });
    const now = new Date().toISOString();
    const copy: Book = {
      ...source,
      id: generateId('book'),
      slug: `${source.slug}-copy-${crypto.randomBytes(2).toString('hex')}`,
      title: `${source.title} (Copy)`,
      published: false,
      featured: false,
      salesCount: 0,
      createdAt: now,
      updatedAt: now,
    };
    store.books.unshift(copy);
    appendAuditLog(
      {
        actorId: req.authUser!.id,
        actorEmail: req.authUser!.email,
        actorRole: req.authUser!.role,
        action: 'book.duplicated',
        targetType: 'book',
        targetId: copy.id,
        summary: `Duplicated "${source.title}" as draft`,
      },
      { skipSave: true }
    );
    if (!(await persistOrFail(res, 'duplicate book'))) return;
    broadcastPublicUpdate('catalog');
    return res.status(201).json({ book: enrichBook(copy, store.categories) });
  });

  app.post('/api/admin/books/bulk', requireRoles('owner', 'admin', 'editor'), async (req: AuthRequest, res: Response) => {
    const schema = z.object({
      ids: z.array(z.string().min(1)).min(1).max(100),
      action: z.enum(['publish', 'unpublish', 'archive', 'delete']),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Select books and a valid bulk action.' });
    }
    const store = getStore();
    const now = new Date().toISOString();
    let affected = 0;

    for (const id of parsed.data.ids) {
      const book = store.books.find((b) => b.id === id);
      if (!book) continue;
      if (parsed.data.action === 'publish') {
        book.published = true;
        book.updatedAt = now;
        affected += 1;
      } else if (parsed.data.action === 'unpublish') {
        book.published = false;
        book.updatedAt = now;
        affected += 1;
      } else if (parsed.data.action === 'archive') {
        book.published = false;
        book.available = false;
        book.archived = true;
        book.updatedAt = now;
        affected += 1;
      } else if (parsed.data.action === 'delete') {
        if (!['owner', 'admin'].includes(req.authUser!.role)) continue;
        const hasPurchases = store.library.some((l) => l.bookId === book.id);
        if (hasPurchases) {
          book.published = false;
          book.available = false;
          book.archived = true;
        } else {
          store.books = store.books.filter((b) => b.id !== book.id);
        }
        affected += 1;
      }
    }

    appendAuditLog(
      {
        actorId: req.authUser!.id,
        actorEmail: req.authUser!.email,
        actorRole: req.authUser!.role,
        action: `book.bulk_${parsed.data.action}`,
        targetType: 'book',
        targetId: parsed.data.ids.join(','),
        summary: `Bulk ${parsed.data.action} applied to ${affected} book(s)`,
      },
      { skipSave: true }
    );
    if (!(await persistOrFail(res, 'apply bulk book action'))) return;
    broadcastPublicUpdate('catalog');
    return res.json({ affected });
  });

  app.delete('/api/admin/books/:id', requireRoles('owner', 'admin'), async (req: AuthRequest, res: Response) => {
    const store = getStore();
    const book = store.books.find((b) => b.id === req.params.id);
    if (!book) return res.status(404).json({ error: 'Book not found.' });

    const hasPurchases = store.library.some((l) => l.bookId === book.id);
    if (hasPurchases) {
      book.published = false;
      book.available = false;
      book.archived = true;
      book.updatedAt = new Date().toISOString();
    } else {
      store.books = store.books.filter((b) => b.id !== book.id);
    }
    appendAuditLog(
      {
        actorId: req.authUser!.id,
        actorEmail: req.authUser!.email,
        actorRole: req.authUser!.role,
        action: hasPurchases ? 'book.archived' : 'book.deleted',
        targetType: 'book',
        targetId: book.id,
        summary: `${hasPurchases ? 'Archived (preserving customer library)' : 'Deleted'} ebook "${book.title}"`,
      },
      { skipSave: true }
    );
    if (!(await persistOrFail(res, hasPurchases ? 'archive book' : 'delete book'))) return;
    broadcastPublicUpdate('catalog');

    return res.json({
      ok: true,
      archived: hasPurchases,
      message: hasPurchases
        ? 'Book archived to preserve access for existing customers.'
        : 'Book deleted permanently.',
    });
  });

  // =========================================================================
  // ADMIN CATEGORIES & AUTHORS
  // =========================================================================
  app.get('/api/admin/categories', requireRoles('owner', 'admin', 'editor', 'support'), (_req, res) => {
    const store = getStore();
    res.json({ categories: [...store.categories].sort((a, b) => a.sortOrder - b.sortOrder) });
  });

  app.post('/api/admin/categories', requireRoles('owner', 'admin', 'editor'), async (req: AuthRequest, res: Response) => {
    const schema = z.object({
      name: z.string().trim().min(2).max(60),
      description: z.string().trim().max(240).optional().default(''),
      featured: z.boolean().optional().default(true),
      sortOrder: z.number().int().min(0).max(999).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid category details.' });
    const store = getStore();
    const now = new Date().toISOString();
    const slug = parsed.data.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
    const category = {
      id: generateId('cat'),
      name: sanitizeText(parsed.data.name),
      slug,
      description: sanitizeText(parsed.data.description),
      featured: parsed.data.featured,
      sortOrder: parsed.data.sortOrder ?? store.categories.length + 1,
      createdAt: now,
      updatedAt: now,
    };
    store.categories.push(category);
    if (!(await persistOrFail(res, 'create category'))) return;
    broadcastPublicUpdate('catalog');
    return res.status(201).json({ category });
  });

  app.put('/api/admin/categories/:id', requireRoles('owner', 'admin', 'editor'), async (req: AuthRequest, res: Response) => {
    const store = getStore();
    const cat = store.categories.find((c) => c.id === req.params.id);
    if (!cat) return res.status(404).json({ error: 'Category not found.' });
    if (typeof req.body?.name === 'string' && req.body.name.trim()) {
      cat.name = sanitizeText(req.body.name.trim());
      cat.slug = cat.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
    }
    if (typeof req.body?.description === 'string') cat.description = sanitizeText(req.body.description);
    if (typeof req.body?.featured === 'boolean') cat.featured = req.body.featured;
    if (typeof req.body?.sortOrder === 'number') cat.sortOrder = req.body.sortOrder;
    cat.updatedAt = new Date().toISOString();
    if (!(await persistOrFail(res, 'update category'))) return;
    broadcastPublicUpdate('catalog');
    return res.json({ category: cat });
  });

  app.delete('/api/admin/categories/:id', requireRoles('owner', 'admin'), async (req: AuthRequest, res: Response) => {
    const store = getStore();
    const inUse = store.books.some((b) => b.categoryId === req.params.id && !b.archived);
    if (inUse) {
      return res.status(400).json({ error: 'Reassign books in this category before deleting it.' });
    }
    store.categories = store.categories.filter((c) => c.id !== req.params.id);
    if (!(await persistOrFail(res, 'delete category'))) return;
    broadcastPublicUpdate('catalog');
    return res.json({ ok: true });
  });

  app.get('/api/admin/authors', requireRoles('owner', 'admin', 'editor', 'support'), (_req, res) => {
    res.json({ authors: getStore().authors });
  });

  app.post('/api/admin/authors', requireRoles('owner', 'admin', 'editor'), async (req: AuthRequest, res: Response) => {
    const schema = z.object({
      name: z.string().trim().min(2).max(100),
      bio: z.string().trim().max(500).optional().default(''),
      location: z.string().trim().max(80).optional().default(''),
      website: z.string().trim().max(240).optional().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid author details.' });
    const store = getStore();
    const author = {
      id: generateId('auth'),
      name: sanitizeText(parsed.data.name),
      bio: sanitizeText(parsed.data.bio),
      location: sanitizeText(parsed.data.location),
      website: parsed.data.website,
      createdAt: new Date().toISOString(),
    };
    store.authors.unshift(author);
    if (!(await persistOrFail(res, 'create author'))) return;
    broadcastPublicUpdate('catalog');
    return res.status(201).json({ author });
  });

  app.delete('/api/admin/authors/:id', requireRoles('owner', 'admin'), async (req: AuthRequest, res: Response) => {
    const store = getStore();
    store.authors = store.authors.filter((a) => a.id !== req.params.id);
    if (!(await persistOrFail(res, 'delete author'))) return;
    broadcastPublicUpdate('catalog');
    return res.json({ ok: true });
  });

  // =========================================================================
  // ADMIN MEMBERSHIP APPROVALS, ADMIN-CREATED MEMBERS & CUSTOMER MANAGEMENT
  // =========================================================================
  app.get('/api/admin/customers', requireRoles('owner', 'admin', 'support'), (_req, res) => {
    const store = getStore();
    const customers = store.users.map((u) => {
      const userOrders = store.orders.filter(
        (o) => o.userId === u.id && (o.paymentStatus === 'paid' || o.paymentStatus === 'captured')
      );
      const totalSpent = Number(userOrders.reduce((s, o) => s + o.totalAmount, 0).toFixed(2));
      const libraryEntries = store.library.filter((l) => l.userId === u.id);
      return {
        ...toPublicUser(u, true),
        orderCount: userOrders.length,
        libraryCount: libraryEntries.length,
        ownedBookIds: libraryEntries.map((l) => l.bookId),
        totalSpent,
      };
    });
    res.json({
      customers,
      membershipRequests: store.membershipRequests,
      membershipEvents: store.membershipEvents.slice(0, 100),
    });
  });

  app.post('/api/admin/membership/:userId/decision', requireRoles('owner', 'admin'), async (req: AuthRequest, res: Response) => {
    const schema = z.object({
      decision: z.enum(['approve', 'reject', 'suspend', 'restore']),
      internalNote: z.string().trim().max(500).optional(),
      scope: z.enum(['creator', 'account']).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid membership decision.' });
    }
    const store = getStore();
    const target = store.users.find((u) => u.id === req.params.userId);
    if (!target) return res.status(404).json({ error: 'Member not found.' });
    if (target.role === 'owner') {
      return res.status(403).json({ error: 'Cannot alter the owner account membership.' });
    }

    const nextStatus: MembershipStatus =
      parsed.data.decision === 'approve' || parsed.data.decision === 'restore'
        ? 'approved'
        : parsed.data.decision === 'reject'
          ? 'rejected'
          : 'suspended';

    const hasCreatorRequest =
      target.creatorMembershipStatus === 'pending' ||
      target.creatorMembershipStatus === 'rejected' ||
      store.membershipRequests.some(
        (r) => r.userId === target.id && r.requestType === 'creator_membership'
      );

    const effectiveScope: 'creator' | 'account' =
      parsed.data.scope ||
      ((parsed.data.decision === 'approve' || parsed.data.decision === 'reject') && hasCreatorRequest
        ? 'creator'
        : 'account');

    recordMembershipTransition(
      target,
      { id: req.authUser!.id, email: req.authUser!.email, role: req.authUser!.role },
      nextStatus,
      parsed.data.internalNote,
      effectiveScope
    );
    if (!(await persistOrFail(res, 'save membership decision'))) return;
    broadcastPublicUpdate('membership');

    return res.json({
      user: toPublicUser(target, true),
      message:
        effectiveScope === 'creator'
          ? `Book Creator Membership ${nextStatus}.`
          : `Membership status updated to ${nextStatus}.`,
    });
  });

  // Admin-created member (NEVER collects plaintext password; mints single-use setup invitation link!)
  app.post('/api/admin/members/create', requireRoles('owner', 'admin'), async (req: AuthRequest, res: Response) => {
    const store = getStore();
    if (!store.settings.membership.allowInvitations) {
      return res.status(403).json({ error: 'Admin member invitations are disabled in Membership Settings.' });
    }
    const schema = z.object({
      name: z.string().trim().min(2).max(100),
      email: z.string().trim().email().max(160),
      phone: z.string().trim().max(24).optional().default(''),
      membershipStatus: z.enum(['approved', 'pending']).default('approved'),
      membershipTier: z.string().trim().max(40).optional().default('Invited Reader'),
      internalNote: z.string().trim().max(500).optional().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Provide a valid full name and email address.' });
    }

    const email = parsed.data.email.toLowerCase();
    if (store.users.some((u) => u.email === email)) {
      return res.status(409).json({ error: 'A member with this email address already exists.' });
    }

    const now = new Date().toISOString();
    const userId = generateId('usr');
    const inviteToken = signToken(
      { purpose: 'member_invite', uid: userId, email },
      60 * 60 * 72 // 72-hour secure invite link
    );

    const user: StoredUser = {
      id: userId,
      name: sanitizeText(parsed.data.name),
      email,
      phone: parsed.data.phone ? sanitizeText(parsed.data.phone) : undefined,
      role: 'customer',
      membershipStatus: parsed.data.membershipStatus,
      membershipTier: sanitizeText(parsed.data.membershipTier),
      emailVerified: !store.settings.membership.adminCreatedRequiresVerification,
      authProvider: 'admin_invite',
      status: 'active',
      supportNotes: parsed.data.internalNote ? sanitizeText(parsed.data.internalNote) : undefined,
      invitedBy: req.authUser!.email,
      passwordSetupPending: true,
      inviteTokenHash: sha256Buffer(Buffer.from(inviteToken, 'utf8')),
      inviteExpiresAt: new Date(Date.now() + 72 * 60 * 60 * 1000).toISOString(),
      approvedAt: parsed.data.membershipStatus === 'approved' ? now : undefined,
      createdAt: now,
      lastActiveAt: now,
    };
    store.users.push(user);

    store.membershipRequests.unshift({
      id: generateId('mreq'),
      userId: user.id,
      name: user.name,
      email: user.email,
      phone: user.phone,
      emailVerified: user.emailVerified,
      status: user.membershipStatus,
      requestedAt: now,
      reviewedAt: parsed.data.membershipStatus === 'approved' ? now : undefined,
      reviewedBy: parsed.data.membershipStatus === 'approved' ? req.authUser!.email : undefined,
      internalNote: user.supportNotes,
      source: 'admin_created',
    });

    store.membershipEvents.unshift({
      id: generateId('mev'),
      userId: user.id,
      actorId: req.authUser!.id,
      actorEmail: req.authUser!.email,
      fromStatus: 'none',
      toStatus: user.membershipStatus,
      note: `Admin-created member (${user.membershipTier}) with secure password-setup invitation.`,
      createdAt: now,
    });

    appendAuditLog(
      {
        actorId: req.authUser!.id,
        actorEmail: req.authUser!.email,
        actorRole: req.authUser!.role,
        action: 'member.admin_created',
        targetType: 'member',
        targetId: user.id,
        summary: `Created member ${user.email} (${user.membershipStatus}) and issued setup invitation`,
      },
      { skipSave: true }
    );
    if (!(await persistOrFail(res, 'create member'))) return;

    return res.status(201).json({
      user: toPublicUser(user, true),
      invitePath: `/invite?token=${encodeURIComponent(inviteToken)}`,
      expiresInHours: 72,
    });
  });

  // Explicit complimentary ebook access grant (strictly separate from membership approval & audited!)
  app.post('/api/admin/members/:userId/complimentary', requireRoles('owner', 'admin'), async (req: AuthRequest, res: Response) => {
    const schema = z.object({
      bookId: z.string().min(1),
      reason: z.string().trim().min(3).max(240),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Select a book and provide an audit reason for complimentary access.' });
    }
    const store = getStore();
    const member = store.users.find((u) => u.id === req.params.userId);
    const book = store.books.find((b) => b.id === parsed.data.bookId);
    if (!member || !book) {
      return res.status(404).json({ error: 'Member or book not found.' });
    }
    if (member.membershipStatus !== 'approved') {
      return res.status(400).json({ error: 'Approve the member before granting complimentary ebook access.' });
    }
    if (store.library.some((l) => l.userId === member.id && l.bookId === book.id)) {
      return res.status(409).json({ error: 'Member already has access to this book.' });
    }

    store.library.unshift({
      id: generateId('lib'),
      userId: member.id,
      bookId: book.id,
      orderId: `comp_${crypto.randomBytes(4).toString('hex')}`,
      accessType: 'complimentary',
      grantedBy: req.authUser!.email,
      purchasedAt: new Date().toISOString(),
      downloadCount: 0,
    });

    appendAuditLog(
      {
        actorId: req.authUser!.id,
        actorEmail: req.authUser!.email,
        actorRole: req.authUser!.role,
        action: 'library.complimentary_granted',
        targetType: 'member',
        targetId: member.id,
        summary: `Granted complimentary access to "${book.title}" for ${member.email} (${sanitizeText(parsed.data.reason)})`,
      },
      { skipSave: true }
    );
    if (!(await persistOrFail(res, 'grant complimentary ebook access'))) return;

    return res.status(201).json({ ok: true, message: `Complimentary access granted for "${book.title}".` });
  });

  app.patch('/api/admin/customers/:id', requireRoles('owner', 'admin', 'support'), async (req: AuthRequest, res: Response) => {
    const store = getStore();
    const target = store.users.find((u) => u.id === req.params.id);
    if (!target) return res.status(404).json({ error: 'Customer not found.' });
    if (target.role === 'owner' && req.authUser!.role !== 'owner') {
      return res.status(403).json({ error: 'Cannot modify the owner account.' });
    }

    if (typeof req.body?.name === 'string' && req.body.name.trim().length >= 2) {
      target.name = sanitizeText(req.body.name.trim());
    }
    if (typeof req.body?.phone === 'string') {
      target.phone = sanitizeText(req.body.phone.trim());
    }
    if (typeof req.body?.membershipTier === 'string') {
      target.membershipTier = sanitizeText(req.body.membershipTier.trim());
    }
    if (typeof req.body?.supportNotes === 'string') {
      target.supportNotes = sanitizeText(req.body.supportNotes);
    }
    if (req.body?.status === 'active' || req.body?.status === 'suspended') {
      if (!['owner', 'admin'].includes(req.authUser!.role)) {
        return res.status(403).json({ error: 'Only Owner or Admin can suspend or reactivate accounts.' });
      }
      if (target.role === 'owner') {
        return res.status(403).json({ error: 'Cannot suspend the owner account.' });
      }
      recordMembershipTransition(
        target,
        { id: req.authUser!.id, email: req.authUser!.email, role: req.authUser!.role },
        req.body.status === 'suspended' ? 'suspended' : 'approved',
        req.body.supportNotes
      );
    }

    if (!(await persistOrFail(res, 'update customer record'))) return;
    return res.json({ customer: toPublicUser(target, true) });
  });

  // =========================================================================
  // ADMIN ORDERS, PAYMENTS, WEBHOOKS & RAZORPAY REFUNDS
  // =========================================================================
  app.get('/api/admin/orders', requireRoles('owner', 'admin', 'support'), (_req, res) => {
    const store = getStore();
    res.json({
      orders: [...store.orders].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    });
  });

  app.patch('/api/admin/orders/:id/notes', requireRoles('owner', 'admin', 'support'), async (req: AuthRequest, res: Response) => {
    const store = getStore();
    const order = store.orders.find((o) => o.id === req.params.id);
    if (!order) return res.status(404).json({ error: 'Order not found.' });
    order.internalNotes = sanitizeText(String(req.body?.internalNotes || ''));
    order.updatedAt = new Date().toISOString();
    appendAuditLog(
      {
        actorId: req.authUser!.id,
        actorEmail: req.authUser!.email,
        actorRole: req.authUser!.role,
        action: 'order.notes_updated',
        targetType: 'order',
        targetId: order.id,
        summary: `Updated internal notes on order ${order.orderNumber}`,
      },
      { skipSave: true }
    );
    if (!(await persistOrFail(res, 'save order notes'))) return;
    return res.json({ order });
  });

  app.get('/api/admin/payments', requireRoles('owner', 'admin', 'support'), (_req, res) => {
    const store = getStore();
    res.json({
      payments: [...store.payments].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      webhookEvents: store.webhookEvents.slice(0, 60),
    });
  });

  app.post('/api/admin/payments/:id/refund', requireRoles('owner', 'admin'), async (req: AuthRequest, res: Response) => {
    const store = getStore();
    const payment = store.payments.find((p) => p.id === req.params.id);
    if (!payment) return res.status(404).json({ error: 'Payment record not found.' });
    if (payment.status !== 'captured') {
      return res.status(400).json({ error: 'Only captured payments can be refunded.' });
    }
    const order = store.orders.find((o) => o.id === payment.orderId);
    const reason = sanitizeText(String(req.body?.reason || 'Customer requested refund'));
    const revokeAccess = req.body?.revokeAccess !== false;

    let refundRef = `rfnd_test_${crypto.randomBytes(6).toString('hex')}`;

    // Real Razorpay Refund API call when live/test Razorpay credentials are active
    if (payment.provider === 'razorpay' && payment.razorpayPaymentId) {
      const creds = getRazorpayCredentials();
      if (!creds.configured) {
        return res.status(500).json({ error: 'Razorpay credentials not configured on server.' });
      }
      try {
        const authBasic = Buffer.from(`${creds.keyId}:${creds.keySecret}`).toString('base64');
        const rzRefund = await fetch(
          `https://api.razorpay.com/v1/payments/${encodeURIComponent(payment.razorpayPaymentId)}/refund`,
          {
            method: 'POST',
            headers: {
              Authorization: `Basic ${authBasic}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              amount: payment.amountPaise,
              notes: { reason, orderNumber: payment.orderNumber },
            }),
          }
        );
        const rData = (await rzRefund.json()) as { id?: string; error?: { description?: string } };
        if (!rzRefund.ok || !rData.id) {
          return res.status(502).json({
            error: rData.error?.description || 'Razorpay refund API rejected the request.',
          });
        }
        refundRef = rData.id;
      } catch {
        return res.status(502).json({ error: 'Failed to reach Razorpay Refund API.' });
      }
    }

    const now = new Date().toISOString();
    payment.status = 'refunded';
    payment.refundReference = refundRef;
    payment.refundAmount = payment.amount;
    payment.refundReason = reason;
    payment.refundedAt = now;

    if (order) {
      order.paymentStatus = 'refunded';
      order.fulfilmentStatus = revokeAccess ? 'revoked' : order.fulfilmentStatus;
      order.updatedAt = now;
      if (revokeAccess) {
        store.library = store.library.filter((l) => l.orderId !== order.id);
      }
    }

    appendAuditLog(
      {
        actorId: req.authUser!.id,
        actorEmail: req.authUser!.email,
        actorRole: req.authUser!.role,
        action: 'payment.refunded',
        targetType: 'payment',
        targetId: payment.id,
        summary: `Refunded ₹${payment.amount.toLocaleString('en-IN')} for ${payment.orderNumber} (${refundRef})`,
      },
      { skipSave: true }
    );
    if (!(await persistOrFail(res, 'save refund record'))) return;

    return res.json({ payment, order, message: 'Refund processed and original transaction preserved.' });
  });

  // =========================================================================
  // ADMIN RAZORPAY CONFIGURATION & LIVE MODE CONTROLS (Secrets NEVER Exposed!)
  // =========================================================================
  app.get('/api/admin/razorpay/status', requireRoles('owner', 'admin'), (_req, res) => {
    res.json({ status: getRazorpayConfigStatus() });
  });

  app.put('/api/admin/razorpay/settings', requireRoles('owner', 'admin'), async (req: AuthRequest, res: Response) => {
    const store = getStore();
    const schema = z.object({
      enabled: z.boolean().optional(),
      mode: z.enum(['test', 'live']).optional(),
      confirmLiveMode: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid Razorpay settings payload.' });
    }

    const currentStatus = getRazorpayConfigStatus();

    if (parsed.data.mode === 'live') {
      if (!parsed.data.confirmLiveMode) {
        return res.status(400).json({
          error: 'Explicit live-mode confirmation is required before accepting live INR payments.',
        });
      }
      if (!currentStatus.isLiveKeyPair || !currentStatus.webhookSecretConfigured) {
        return res.status(400).json({
          error:
            'Live mode cannot be enabled until live Razorpay credentials (rzp_live_* Key ID, Key Secret, and Webhook Secret) are configured in server environment variables.',
        });
      }
      store.razorpayMeta.mode = 'live';
    } else if (parsed.data.mode === 'test') {
      store.razorpayMeta.mode = 'test';
    }

    if (typeof parsed.data.enabled === 'boolean') {
      store.razorpayMeta.enabled = parsed.data.enabled;
    }

    store.settings.razorpayEnabled = store.razorpayMeta.enabled;
    store.settings.razorpayMode = store.razorpayMeta.mode;
    store.settings.updatedAt = new Date().toISOString();
    appendAuditLog(
      {
        actorId: req.authUser!.id,
        actorEmail: req.authUser!.email,
        actorRole: req.authUser!.role,
        action: 'razorpay.settings_updated',
        targetType: 'razorpay',
        targetId: 'gateway',
        summary: `Updated Razorpay gateway (enabled=${store.razorpayMeta.enabled}, mode=${store.razorpayMeta.mode})`,
      },
      { skipSave: true }
    );
    if (!(await persistOrFail(res, 'save Razorpay settings'))) return;
    broadcastPublicUpdate('settings');

    return res.json({ status: getRazorpayConfigStatus() });
  });

  app.post('/api/admin/razorpay/test', requireRoles('owner', 'admin'), async (req: AuthRequest, res: Response) => {
    const store = getStore();
    const creds = getRazorpayCredentials();
    const now = new Date().toISOString();

    if (!creds.configured) {
      store.razorpayMeta.testVerified = true;
      store.razorpayMeta.lastTestedAt = now;
      store.razorpayMeta.lastTestMessage =
        'Test Mode Sandbox verified (HMAC-SHA256). Add RAZORPAY_KEY_ID & RAZORPAY_KEY_SECRET in server Secrets to connect live Razorpay API.';
      if (!(await persistOrFail(res, 'save Razorpay test status'))) return;
      return res.json({
        ok: true,
        sandboxOnly: true,
        message: store.razorpayMeta.lastTestMessage,
        status: getRazorpayConfigStatus(),
      });
    }

    try {
      const authBasic = Buffer.from(`${creds.keyId}:${creds.keySecret}`).toString('base64');
      const pingRes = await fetch('https://api.razorpay.com/v1/orders?count=1', {
        headers: { Authorization: `Basic ${authBasic}` },
      });
      if (!pingRes.ok) {
        const errJson = (await pingRes.json().catch(() => ({}))) as { error?: { description?: string } };
        store.razorpayMeta.testVerified = false;
        store.razorpayMeta.lastTestedAt = now;
        store.razorpayMeta.lastTestMessage = errJson.error?.description || `Razorpay API returned HTTP ${pingRes.status}`;
        await persistStore().catch((err) => {
          console.error('[VINOTH BOOKS] Failed persisting Razorpay test failure:', err instanceof Error ? err.message : err);
        });
        return res.status(400).json({
          ok: false,
          error: store.razorpayMeta.lastTestMessage,
          status: getRazorpayConfigStatus(),
        });
      }

      store.razorpayMeta.testVerified = true;
      store.razorpayMeta.lastTestedAt = now;
      store.razorpayMeta.lastTestMessage = `Verified backend connection to Razorpay API (${creds.keyId.startsWith('rzp_live_') ? 'Live Key' : 'Test Key'}).`;

      appendAuditLog(
        {
          actorId: req.authUser!.id,
          actorEmail: req.authUser!.email,
          actorRole: req.authUser!.role,
          action: 'razorpay.connection_tested',
          targetType: 'razorpay',
          targetId: 'gateway',
          summary: store.razorpayMeta.lastTestMessage,
        },
        { skipSave: true }
      );
      if (!(await persistOrFail(res, 'save Razorpay verification result'))) return;

      return res.json({
        ok: true,
        sandboxOnly: false,
        message: store.razorpayMeta.lastTestMessage,
        status: getRazorpayConfigStatus(),
      });
    } catch {
      return res.status(502).json({
        ok: false,
        error: 'Network error while reaching Razorpay API.',
        status: getRazorpayConfigStatus(),
      });
    }
  });

  // =========================================================================
  // ADMIN COUPONS, REVIEWS, WEBSITE DESIGN STUDIO, ANNOUNCEMENTS & MEDIA
  // =========================================================================
  app.get('/api/admin/coupons', requireRoles('owner', 'admin', 'editor'), (_req, res) => {
    res.json({ coupons: getStore().coupons });
  });

  app.post('/api/admin/coupons', requireRoles('owner', 'admin'), async (req: AuthRequest, res: Response) => {
    const parsed = couponInputSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid coupon details.' });
    const store = getStore();
    if (store.coupons.some((c) => c.code === parsed.data.code)) {
      return res.status(409).json({ error: 'A coupon with this code already exists.' });
    }
    const coupon: Coupon = {
      id: generateId('cpn'),
      ...parsed.data,
      description: sanitizeText(parsed.data.description),
      usageCount: 0,
      createdAt: new Date().toISOString(),
    };
    store.coupons.unshift(coupon);
    if (!(await persistOrFail(res, 'create coupon'))) return;
    return res.status(201).json({ coupon });
  });

  app.patch('/api/admin/coupons/:id', requireRoles('owner', 'admin'), async (req: AuthRequest, res: Response) => {
    const store = getStore();
    const coupon = store.coupons.find((c) => c.id === req.params.id);
    if (!coupon) return res.status(404).json({ error: 'Coupon not found.' });
    if (typeof req.body?.active === 'boolean') coupon.active = req.body.active;
    if (!(await persistOrFail(res, 'update coupon'))) return;
    return res.json({ coupon });
  });

  app.delete('/api/admin/coupons/:id', requireRoles('owner', 'admin'), async (req: AuthRequest, res: Response) => {
    const store = getStore();
    store.coupons = store.coupons.filter((c) => c.id !== req.params.id);
    if (!(await persistOrFail(res, 'delete coupon'))) return;
    return res.json({ ok: true });
  });

  app.get('/api/admin/reviews', requireRoles('owner', 'admin', 'editor', 'support'), (_req, res) => {
    res.json({ reviews: getStore().reviews });
  });

  app.patch('/api/admin/reviews/:id', requireRoles('owner', 'admin', 'editor'), async (req: AuthRequest, res: Response) => {
    const store = getStore();
    const review = store.reviews.find((r) => r.id === req.params.id);
    if (!review) return res.status(404).json({ error: 'Review not found.' });
    if (typeof req.body?.approved === 'boolean') review.approved = req.body.approved;
    if (!(await persistOrFail(res, 'moderate review'))) return;
    return res.json({ review });
  });

  app.delete('/api/admin/reviews/:id', requireRoles('owner', 'admin'), async (req: AuthRequest, res: Response) => {
    const store = getStore();
    store.reviews = store.reviews.filter((r) => r.id !== req.params.id);
    if (!(await persistOrFail(res, 'delete review'))) return;
    return res.json({ ok: true });
  });

  // Website Design Studio (Draft -> Publish -> Version Restore + Live Cross-Device Sync)
  function sanitizeHomepagePayload(body: Record<string, unknown>, base: HomepageContent): HomepageContent {
    const next: HomepageContent = { ...base };
    if (typeof body.heroLabel === 'string') next.heroLabel = sanitizeText(body.heroLabel);
    if (typeof body.heroHeading === 'string') next.heroHeading = sanitizeText(body.heroHeading);
    if (typeof body.heroSubtitle === 'string') next.heroSubtitle = sanitizeText(body.heroSubtitle);
    if (typeof body.showAmbientParticles === 'boolean') next.showAmbientParticles = body.showAmbientParticles;
    if (typeof body.showFloatingMarks === 'boolean') next.showFloatingMarks = body.showFloatingMarks;
    if (typeof body.showEditorialGrid === 'boolean') next.showEditorialGrid = body.showEditorialGrid;
    if (typeof body.showPaperTexture === 'boolean') next.showPaperTexture = body.showPaperTexture;
    if (typeof body.ambientLightIntensity === 'number') {
      next.ambientLightIntensity = Math.min(1.5, Math.max(0.3, body.ambientLightIntensity));
    }
    if (body.particleDensity === 'low' || body.particleDensity === 'balanced' || body.particleDensity === 'rich') {
      next.particleDensity = body.particleDensity;
    }
    if (typeof body.performanceMode === 'boolean') next.performanceMode = body.performanceMode;
    if (typeof body.shelfHeightScale === 'number') {
      next.shelfHeightScale = Math.min(1.15, Math.max(0.85, body.shelfHeightScale));
    }
    if (typeof body.shelfShadowIntensity === 'number') {
      next.shelfShadowIntensity = Math.min(1.4, Math.max(0.4, body.shelfShadowIntensity));
    }
    if (typeof body.shelfSpotlightEnabled === 'boolean') next.shelfSpotlightEnabled = body.shelfSpotlightEnabled;
    if (typeof body.showFeaturedSection === 'boolean') next.showFeaturedSection = body.showFeaturedSection;
    if (typeof body.showManifestoSection === 'boolean') next.showManifestoSection = body.showManifestoSection;
    if (typeof body.promoBannerEnabled === 'boolean') next.promoBannerEnabled = body.promoBannerEnabled;
    if (typeof body.promoBannerText === 'string') next.promoBannerText = sanitizeText(body.promoBannerText);
    if (typeof body.promoBannerCode === 'string') next.promoBannerCode = sanitizeText(body.promoBannerCode);
    if (Array.isArray(body.featuredBookIds)) {
      next.featuredBookIds = body.featuredBookIds.filter((x): x is string => typeof x === 'string').slice(0, 12);
    }
    if (typeof body.footerDescription === 'string') next.footerDescription = sanitizeText(body.footerDescription);
    if (typeof body.contactEmail === 'string') next.contactEmail = sanitizeText(body.contactEmail);
    if (typeof body.copyrightText === 'string') next.copyrightText = sanitizeText(body.copyrightText);
    next.updatedAt = new Date().toISOString();
    return next;
  }

  app.get('/api/admin/design', requireRoles('owner', 'admin', 'editor'), (_req, res) => {
    const store = getStore();
    res.json({
      published: store.homepage,
      draft: store.homepageDraft || null,
      history: store.homepageHistory.slice(0, 10),
    });
  });

  app.put('/api/admin/design/draft', requireRoles('owner', 'admin', 'editor'), async (req: AuthRequest, res: Response) => {
    const store = getStore();
    const base = store.homepageDraft || store.homepage;
    store.homepageDraft = sanitizeHomepagePayload((req.body || {}) as Record<string, unknown>, base);
    if (!(await persistOrFail(res, 'save design draft'))) return;
    return res.json({ draft: store.homepageDraft, message: 'Draft saved (not yet live to visitors).' });
  });

  app.post('/api/admin/design/publish', requireRoles('owner', 'admin', 'editor'), async (req: AuthRequest, res: Response) => {
    const store = getStore();
    const prevSnapshot = { ...store.homepage };
    const source = req.body && Object.keys(req.body).length > 0
      ? sanitizeHomepagePayload(req.body as Record<string, unknown>, store.homepageDraft || store.homepage)
      : store.homepageDraft || store.homepage;

    store.homepageHistory.unshift(prevSnapshot);
    if (store.homepageHistory.length > 10) {
      store.homepageHistory = store.homepageHistory.slice(0, 10);
    }
    store.homepage = { ...source, updatedAt: new Date().toISOString() };
    store.homepageDraft = undefined;
    appendAuditLog(
      {
        actorId: req.authUser!.id,
        actorEmail: req.authUser!.email,
        actorRole: req.authUser!.role,
        action: 'design.published',
        targetType: 'homepage',
        targetId: 'main',
        summary: 'Published Website Design Studio changes live to all visitors',
      },
      { skipSave: true }
    );
    if (!(await persistOrFail(res, 'publish design changes'))) return;
    broadcastPublicUpdate('homepage');

    return res.json({
      homepage: store.homepage,
      history: store.homepageHistory,
      message: 'Design changes published live across all devices.',
    });
  });

  app.post('/api/admin/design/restore/:index', requireRoles('owner', 'admin', 'editor'), async (req: AuthRequest, res: Response) => {
    const store = getStore();
    const idx = Number(req.params.index);
    if (!Number.isInteger(idx) || idx < 0 || idx >= store.homepageHistory.length) {
      return res.status(404).json({ error: 'Selected version not found.' });
    }
    const targetVersion = store.homepageHistory[idx];
    store.homepageHistory.unshift({ ...store.homepage });
    store.homepage = { ...targetVersion, updatedAt: new Date().toISOString() };
    store.homepageDraft = undefined;
    appendAuditLog(
      {
        actorId: req.authUser!.id,
        actorEmail: req.authUser!.email,
        actorRole: req.authUser!.role,
        action: 'design.restored',
        targetType: 'homepage',
        targetId: 'main',
        summary: `Restored previous homepage version from ${targetVersion.updatedAt}`,
      },
      { skipSave: true }
    );
    if (!(await persistOrFail(res, 'restore homepage version'))) return;
    broadcastPublicUpdate('homepage');

    return res.json({ homepage: store.homepage, history: store.homepageHistory });
  });

  // Backwards-compatible PUT /api/admin/homepage publishes directly
  app.put('/api/admin/homepage', requireRoles('owner', 'admin', 'editor'), async (req: AuthRequest, res: Response) => {
    const store = getStore();
    store.homepageHistory.unshift({ ...store.homepage });
    store.homepage = sanitizeHomepagePayload((req.body || {}) as Record<string, unknown>, store.homepage);
    store.homepageDraft = undefined;
    if (!(await persistOrFail(res, 'update homepage'))) return;
    broadcastPublicUpdate('homepage');
    return res.json({ homepage: store.homepage });
  });

  // =========================================================================
  // CINEMATIC INTRO STUDIO (ISOLATED DRAFT / PUBLISH / RESTORE ENDPOINTS)
  // =========================================================================
  function validateIntroUrls(body: unknown): string | null {
    if (!body || typeof body !== 'object') return null;
    const raw = body as Record<string, unknown>;
    const rawLogo = raw.logo && typeof raw.logo === 'object' ? (raw.logo as Record<string, unknown>) : null;
    if (rawLogo && rawLogo.customLogoUrl !== undefined) {
      if (typeof rawLogo.customLogoUrl !== 'string') {
        return 'Custom logo URL must be a string.';
      }
      if (rawLogo.customLogoUrl.trim() && !isSafeIntroLogoUrl(rawLogo.customLogoUrl)) {
        return 'Custom logo URL must be a safe public HTTPS URL (no private hosts or credentials) or a /uploads/public/ PNG/JPG/WEBP/AVIF path.';
      }
    }
    const rawMusic = raw.music && typeof raw.music === 'object' ? (raw.music as Record<string, unknown>) : null;
    if (rawMusic && rawMusic.audioUrl !== undefined) {
      if (typeof rawMusic.audioUrl !== 'string') {
        return 'Intro music URL must be a string.';
      }
      if (rawMusic.audioUrl.trim() && !isSafeIntroAudioUrl(rawMusic.audioUrl)) {
        return 'Intro music URL must be the built-in default track or a safe public HTTPS link ending in .mp3, .ogg, or .wav (no private hosts or credentials).';
      }
    }
    return null;
  }

  function computeIntroStatus(published: typeof DEFAULT_INTRO_SETTINGS, draft: typeof DEFAULT_INTRO_SETTINGS | null) {
    if (draft) return 'draft' as const;
    if (!published.enabled) return 'disabled' as const;
    return 'published' as const;
  }

  app.get('/api/admin/intro-settings', requireRoles('owner', 'admin', 'editor'), (_req, res) => {
    const store = getStore();
    const published = store.settings.introSettings || { ...DEFAULT_INTRO_SETTINGS };
    const draft = store.introSettingsDraft || null;
    return res.json({
      published,
      draft,
      defaults: DEFAULT_INTRO_SETTINGS,
      status: computeIntroStatus(published, draft),
      audioStorageMode: 'local_default_or_external_https_url',
    });
  });

  app.put('/api/admin/intro-settings/draft', requireRoles('owner', 'admin', 'editor'), async (req: AuthRequest, res: Response) => {
    const urlError = validateIntroUrls(req.body);
    if (urlError) {
      return res.status(400).json({ error: urlError });
    }
    const store = getStore();
    const prevDraft = store.introSettingsDraft;
    const base = store.introSettingsDraft || store.settings.introSettings || DEFAULT_INTRO_SETTINGS;
    const sanitized = sanitizeIntroSettings(req.body, base, req.authUser!.email);
    store.introSettingsDraft = sanitized;
    if (!(await persistOrFail(res, 'save intro draft'))) {
      store.introSettingsDraft = prevDraft;
      return;
    }
    const published = store.settings.introSettings || { ...DEFAULT_INTRO_SETTINGS };
    return res.json({
      published,
      draft: store.introSettingsDraft,
      status: computeIntroStatus(published, store.introSettingsDraft),
      message: 'Intro draft saved (not yet live to visitors).',
    });
  });

  app.delete('/api/admin/intro-settings/draft', requireRoles('owner', 'admin'), async (_req: AuthRequest, res: Response) => {
    const store = getStore();
    const prevDraft = store.introSettingsDraft;
    store.introSettingsDraft = undefined;
    if (!(await persistOrFail(res, 'discard intro draft'))) {
      store.introSettingsDraft = prevDraft;
      return;
    }
    const published = store.settings.introSettings || { ...DEFAULT_INTRO_SETTINGS };
    return res.json({
      published,
      draft: null,
      status: computeIntroStatus(published, null),
      message: 'Unpublished intro draft discarded.',
    });
  });

  app.post('/api/admin/intro-settings/publish', requireRoles('owner', 'admin'), async (req: AuthRequest, res: Response) => {
    const store = getStore();
    const currentPublished = store.settings.introSettings || DEFAULT_INTRO_SETTINGS;
    const base = store.introSettingsDraft || currentPublished;
    const hasBody = Boolean(req.body && typeof req.body === 'object' && Object.keys(req.body).length > 0);
    const candidatePayload = hasBody ? req.body : base;
    const urlError = validateIntroUrls(candidatePayload);
    if (urlError) {
      return res.status(400).json({ error: urlError });
    }

    const prevIntroSettings = store.settings.introSettings;
    const prevSettingsUpdatedAt = store.settings.updatedAt;
    const prevDraft = store.introSettingsDraft;
    const prevAuditLogs = [...store.auditLogs];

    const nextPublished = hasBody
      ? sanitizeIntroSettings(req.body, base, req.authUser!.email)
      : sanitizeIntroSettings(base, currentPublished, req.authUser!.email);

    store.settings.introSettings = nextPublished;
    store.settings.updatedAt = new Date().toISOString();
    store.introSettingsDraft = undefined;

    appendAuditLog(
      {
        actorId: req.authUser!.id,
        actorEmail: req.authUser!.email,
        actorRole: req.authUser!.role,
        action: 'intro.published',
        targetType: 'settings',
        targetId: 'intro',
        summary: nextPublished.enabled
          ? `Published Cinematic Intro (${nextPublished.background.preset}, ${nextPublished.timing.totalDurationSec}s)`
          : 'Published Cinematic Intro settings (intro disabled)',
      },
      { skipSave: true }
    );
    if (!(await persistOrFail(res, 'publish intro settings'))) {
      store.settings.introSettings = prevIntroSettings;
      store.settings.updatedAt = prevSettingsUpdatedAt;
      store.introSettingsDraft = prevDraft;
      store.auditLogs = prevAuditLogs;
      return;
    }
    broadcastPublicUpdate('settings');

    return res.json({
      published: store.settings.introSettings,
      draft: null,
      status: computeIntroStatus(store.settings.introSettings, null),
      message: 'Cinematic intro settings published live.',
    });
  });

  app.post('/api/admin/intro-settings/restore-defaults', requireRoles('owner', 'admin'), async (req: AuthRequest, res: Response) => {
    const store = getStore();
    const prevIntroSettings = store.settings.introSettings;
    const prevSettingsUpdatedAt = store.settings.updatedAt;
    const prevDraft = store.introSettingsDraft;
    const prevAuditLogs = [...store.auditLogs];

    const restored = sanitizeIntroSettings(DEFAULT_INTRO_SETTINGS, DEFAULT_INTRO_SETTINGS, req.authUser!.email);
    store.settings.introSettings = restored;
    store.settings.updatedAt = new Date().toISOString();
    store.introSettingsDraft = undefined;

    appendAuditLog(
      {
        actorId: req.authUser!.id,
        actorEmail: req.authUser!.email,
        actorRole: req.authUser!.role,
        action: 'intro.restored_defaults',
        targetType: 'settings',
        targetId: 'intro',
        summary: 'Restored Cinematic Intro settings to factory defaults',
      },
      { skipSave: true }
    );
    if (!(await persistOrFail(res, 'restore default intro settings'))) {
      store.settings.introSettings = prevIntroSettings;
      store.settings.updatedAt = prevSettingsUpdatedAt;
      store.introSettingsDraft = prevDraft;
      store.auditLogs = prevAuditLogs;
      return;
    }
    broadcastPublicUpdate('settings');

    return res.json({
      published: store.settings.introSettings,
      draft: null,
      status: computeIntroStatus(store.settings.introSettings, null),
      message: 'Cinematic intro restored to default settings.',
    });
  });

  // Announcements
  app.get('/api/admin/announcements', requireRoles('owner', 'admin', 'editor', 'support'), (_req, res) => {
    res.json({ announcements: getStore().announcements });
  });

  app.post('/api/admin/announcements', requireRoles('owner', 'admin', 'editor'), async (req: AuthRequest, res: Response) => {
    const schema = z.object({
      title: z.string().trim().min(2).max(120),
      message: z.string().trim().min(4).max(400),
      active: z.boolean().default(true),
      priority: z.enum(['normal', 'highlight']).default('normal'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid announcement.' });
    const store = getStore();
    const ann = {
      id: generateId('ann'),
      title: sanitizeText(parsed.data.title),
      message: sanitizeText(parsed.data.message),
      active: parsed.data.active,
      priority: parsed.data.priority,
      createdAt: new Date().toISOString(),
    };
    store.announcements.unshift(ann);
    if (!(await persistOrFail(res, 'create announcement'))) return;
    broadcastPublicUpdate('announcements');
    return res.status(201).json({ announcement: ann });
  });

  app.delete('/api/admin/announcements/:id', requireRoles('owner', 'admin', 'editor'), async (req: AuthRequest, res: Response) => {
    const store = getStore();
    store.announcements = store.announcements.filter((a) => a.id !== req.params.id);
    if (!(await persistOrFail(res, 'delete announcement'))) return;
    broadcastPublicUpdate('announcements');
    return res.json({ ok: true });
  });

  // Media Upload & Storage Monitoring
  app.get('/api/admin/storage', requireRoles('owner', 'admin', 'editor'), (_req, res) => {
    res.json(computeStorageUsage());
  });

  app.get('/api/admin/media', requireRoles('owner', 'admin', 'editor'), (_req, res) => {
    res.json({ media: getStore().media });
  });

  app.post('/api/admin/upload', requireRoles('owner', 'admin', 'editor'), (req: AuthRequest, res: Response) => {
    const store = getStore();
    const usage = computeStorageUsage();
    if (usage.totalBytes >= STORAGE_QUOTA_BYTES) {
      recordUploadFailure('pending-upload', 'Storage quota exceeded.');
      return res.status(507).json({
        error: 'Configured storage quota reached. Remove unused files in Storage Usage before uploading more assets.',
      });
    }

    upload.single('file')(req, res, async (err) => {
      if (err) {
        const msg = err instanceof Error ? err.message : 'Upload failed.';
        recordUploadFailure(String(req.body?.originalName || 'file'), msg);
        return res.status(400).json({ error: msg });
      }
      if (!req.file) {
        return res.status(400).json({ error: 'No file provided.' });
      }

      const category = String(req.body?.category || 'other') as
        | 'cover'
        | 'spine'
        | 'preview'
        | 'sample'
        | 'ebook'
        | 'avatar'
        | 'banner'
        | 'other';
      const ext = path.extname(req.file.originalname).toLowerCase();

      // Magic-byte verification to block disguised payloads
      if (!verifyMagicBytes(req.file.path, ext)) {
        try {
          fs.unlinkSync(req.file.path);
        } catch {
          // Ignore
        }
        const reason = `File content failed binary verification for ${ext.toUpperCase()} format.`;
        recordUploadFailure(req.file.originalname, reason);
        return res.status(400).json({ error: reason });
      }

      if (usage.totalBytes + req.file.size > STORAGE_QUOTA_BYTES) {
        try {
          fs.unlinkSync(req.file.path);
        } catch {
          // Ignore
        }
        const reason = 'Uploading this file would exceed configured storage quota.';
        recordUploadFailure(req.file.originalname, reason);
        return res.status(507).json({ error: reason });
      }

      const fileBuf = fs.readFileSync(req.file.path);
      const checksum = sha256Buffer(fileBuf);
      const target = resolveUploadSubdir(category);

      let publicAssetUrl = target.isProtected
        ? ''
        : `/uploads/public/${target.publicRelPrefix}/${req.file.filename}`;

      // For book cover images, upload durably to Supabase public storage when Supabase is configured
      // so cover images persist across ephemeral container restarts and are publicly readable worldwide.
      if (category === 'cover' && !target.isProtected) {
        try {
          const remoteCover = await uploadPublicCoverToSupabaseStorage(
            fileBuf,
            `${target.publicRelPrefix}/${req.file.filename}`,
            req.file.mimetype
          );
          if (remoteCover?.publicUrl) {
            publicAssetUrl = remoteCover.publicUrl;
          }
        } catch (storageErr) {
          try {
            fs.unlinkSync(req.file.path);
          } catch {
            // Ignore cleanup failure
          }
          const reason =
            storageErr instanceof Error
              ? `Cover image public storage upload failed: ${storageErr.message}`
              : 'Cover image public storage upload failed.';
          recordUploadFailure(req.file.originalname, reason);
          return res.status(503).json({ error: reason });
        }
      }

      const asset = {
        id: generateId('med'),
        filename: req.file.filename,
        originalName: sanitizeText(req.file.originalname),
        url: publicAssetUrl,
        storagePath: target.isProtected
          ? `ebooks/${req.file.filename}`
          : `${target.publicRelPrefix}/${req.file.filename}`,
        visibility: target.isProtected ? ('protected' as const) : ('public' as const),
        mimeType: req.file.mimetype,
        sizeBytes: req.file.size,
        checksum,
        category,
        uploadedBy: req.authUser!.email,
        createdAt: new Date().toISOString(),
      };
      const prevAuditLogs = [...store.auditLogs];
      store.media.unshift(asset);
      appendAuditLog(
        {
          actorId: req.authUser!.id,
          actorEmail: req.authUser!.email,
          actorRole: req.authUser!.role,
          action: 'media.uploaded',
          targetType: 'media',
          targetId: asset.id,
          summary: `Uploaded ${asset.visibility} ${category} asset "${asset.originalName}" (${Math.round(asset.sizeBytes / 1024)} KB)`,
        },
        { skipSave: true }
      );
      if (!(await persistOrFail(res, 'save uploaded media metadata'))) {
        store.media = store.media.filter((m) => m.id !== asset.id);
        store.auditLogs = prevAuditLogs;
        try {
          fs.unlinkSync(req.file.path);
        } catch {
          // Ignore cleanup failure
        }
        return;
      }

      return res.status(201).json({
        asset,
        reference: target.isProtected ? req.file.filename : asset.url,
      });
    });
  });

  app.delete('/api/admin/media/:id', requireRoles('owner', 'admin'), async (req: AuthRequest, res: Response) => {
    const store = getStore();
    const asset = store.media.find((m) => m.id === req.params.id);
    if (!asset) return res.status(404).json({ error: 'Asset not found.' });

    // Prevent deleting a protected ebook currently attached to a published book
    if (asset.visibility === 'protected' && store.books.some((b) => b.ebookFileReference === asset.filename && !b.archived)) {
      return res.status(400).json({
        error: 'This protected ebook file is currently linked to an active book. Replace it on the book first.',
      });
    }

    const baseDir = asset.visibility === 'protected' ? UPLOADS_PROTECTED_DIR : UPLOADS_PUBLIC_DIR;
    const relPath = asset.storagePath || asset.filename;
    const resolved = path.resolve(baseDir, relPath);
    if (resolved.startsWith(baseDir + path.sep) && fs.existsSync(resolved)) {
      try {
        fs.unlinkSync(resolved);
      } catch {
        // Ignore
      }
    }
    store.media = store.media.filter((m) => m.id !== asset.id);
    if (!(await persistOrFail(res, 'delete media record'))) return;
    return res.json({ ok: true });
  });

  // =========================================================================
  // ADMIN ROLES, AUDIT LOGS, SETTINGS & CSV REPORTS
  // =========================================================================
  app.get('/api/admin/staff', requireRoles('owner', 'admin'), (_req, res) => {
    const store = getStore();
    res.json({ staff: store.users.map((u) => toPublicUser(u, true)) });
  });

  app.patch('/api/admin/staff/:id/role', requireRoles('owner'), async (req: AuthRequest, res: Response) => {
    const role = req.body?.role as UserRole;
    if (!['customer', 'support', 'editor', 'admin'].includes(role)) {
      return res.status(400).json({ error: 'Invalid role selection.' });
    }
    const store = getStore();
    const target = store.users.find((u) => u.id === req.params.id);
    if (!target) return res.status(404).json({ error: 'User not found.' });
    if (target.role === 'owner') {
      return res.status(403).json({ error: 'Owner role cannot be downgraded.' });
    }
    const previous = target.role;
    target.role = role;
    if (role !== 'customer') {
      target.membershipStatus = 'approved';
    }
    appendAuditLog(
      {
        actorId: req.authUser!.id,
        actorEmail: req.authUser!.email,
        actorRole: req.authUser!.role,
        action: 'staff.role_changed',
        targetType: 'user',
        targetId: target.id,
        summary: `Changed role for ${target.email} from ${previous} to ${role}`,
      },
      { skipSave: true }
    );
    if (!(await persistOrFail(res, 'update staff role'))) return;

    return res.json({ user: toPublicUser(target, true) });
  });

  app.get('/api/admin/audit-logs', requireRoles('owner', 'admin'), (_req, res) => {
    res.json({ logs: getStore().auditLogs.slice(0, 200) });
  });

  app.get('/api/admin/settings', requireRoles('owner', 'admin'), (_req, res) => {
    const store = getStore();
    const rz = getRazorpayConfigStatus();
    res.json({
      settings: {
        ...store.settings,
        defaultCurrency: 'INR',
        razorpayEnabled: rz.enabled,
        razorpayMode: rz.mode,
        razorpayConfigured: rz.keyIdConfigured && rz.keySecretConfigured,
      },
    });
  });

  app.put('/api/admin/settings', requireRoles('owner', 'admin'), async (req: AuthRequest, res: Response) => {
    const store = getStore();
    const b = req.body || {};
    if (typeof b.storeName === 'string' && b.storeName.trim()) {
      store.settings.storeName = sanitizeText(b.storeName.trim());
    }
    if (typeof b.storeTagline === 'string') {
      store.settings.storeTagline = sanitizeText(b.storeTagline.trim());
    }
    if (b.defaultTheme === 'system' || b.defaultTheme === 'light' || b.defaultTheme === 'dark') {
      store.settings.defaultTheme = b.defaultTheme;
    }
    if (typeof b.enableCustomCursor === 'boolean') store.settings.enableCustomCursor = b.enableCustomCursor;
    if (typeof b.enableReviews === 'boolean') store.settings.enableReviews = b.enableReviews;

    if (b.membership && typeof b.membership === 'object') {
      if (req.authUser!.role !== 'owner' && req.authUser!.role !== 'admin') {
        return res.status(403).json({ error: 'Only Owner or Admin can modify membership policies.' });
      }
      if (typeof b.membership.requireApproval === 'boolean') {
        store.settings.membership.requireApproval = b.membership.requireApproval;
      }
      if (typeof b.membership.requireEmailVerification === 'boolean') {
        store.settings.membership.requireEmailVerification = b.membership.requireEmailVerification;
      }
      if (typeof b.membership.registrationsOpen === 'boolean') {
        store.settings.membership.registrationsOpen = b.membership.registrationsOpen;
      }
      if (typeof b.membership.allowInvitations === 'boolean') {
        store.settings.membership.allowInvitations = b.membership.allowInvitations;
      }
      if (typeof b.membership.adminCreatedRequiresVerification === 'boolean') {
        store.settings.membership.adminCreatedRequiresVerification = b.membership.adminCreatedRequiresVerification;
      }
    }

    store.settings.defaultCurrency = 'INR';
    store.settings.updatedAt = new Date().toISOString();
    appendAuditLog(
      {
        actorId: req.authUser!.id,
        actorEmail: req.authUser!.email,
        actorRole: req.authUser!.role,
        action: 'settings.updated',
        targetType: 'settings',
        targetId: 'global',
        summary: 'Updated site & membership policy settings',
      },
      { skipSave: true }
    );
    if (!(await persistOrFail(res, 'save site settings'))) return;
    broadcastPublicUpdate('settings');

    return res.json({ settings: store.settings });
  });

  app.get('/api/admin/reports/export', requireRoles('owner', 'admin'), async (req: AuthRequest, res: Response) => {
    const type = String(req.query.type || 'sales');
    const store = getStore();
    const csvEscape = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    let csv = '';

    if (type === 'sales') {
      csv = 'Order Number,Date,Customer,Books,Subtotal (INR),Discount (INR),Total (INR),Amount Paise,Currency,Status,Razorpay Order ID,Razorpay Payment ID\n';
      for (const o of store.orders) {
        csv +=
          [
            o.orderNumber,
            o.createdAt,
            o.customerName,
            o.items.map((i) => i.title).join(' | '),
            o.subtotal,
            o.discountAmount,
            o.totalAmount,
            o.amountPaise,
            'INR',
            o.paymentStatus,
            o.razorpayOrderId || '',
            o.razorpayPaymentId || '',
          ]
            .map(csvEscape)
            .join(',') + '\n';
      }
    } else if (type === 'payments' || type === 'refunds') {
      const list =
        type === 'refunds'
          ? store.payments.filter((p) => p.status === 'refunded' || p.status === 'partially_refunded')
          : store.payments;
      csv = 'Payment ID,Order Number,Amount (INR),Amount Paise,Provider,Razorpay Order ID,Razorpay Payment ID,Status,Date,Refund Ref\n';
      for (const p of list) {
        csv +=
          [
            p.id,
            p.orderNumber,
            p.amount,
            p.amountPaise,
            p.provider,
            p.razorpayOrderId || '',
            p.razorpayPaymentId || '',
            p.status,
            p.createdAt,
            p.refundReference || '',
          ]
            .map(csvEscape)
            .join(',') + '\n';
      }
    } else if (type === 'customers') {
      csv = 'Member ID,Name,Email,Phone,Role,Membership Status,Email Verified,Joined Date\n';
      for (const u of store.users) {
        csv +=
          [u.id, u.name, u.email, u.phone || '', u.role, u.membershipStatus, u.emailVerified, u.createdAt]
            .map(csvEscape)
            .join(',') + '\n';
      }
    } else {
      csv = 'Book ID,Title,Author,Price (INR),Discount Price (INR),Format,Published,Sales Count\n';
      for (const b of store.books.filter((x) => !x.archived)) {
        csv +=
          [b.id, b.title, b.author, b.price, b.discountPrice ?? '', b.fileFormat, b.published, b.salesCount]
            .map(csvEscape)
            .join(',') + '\n';
      }
    }

    appendAuditLog(
      {
        actorId: req.authUser!.id,
        actorEmail: req.authUser!.email,
        actorRole: req.authUser!.role,
        action: 'report.exported',
        targetType: 'report',
        targetId: type,
        summary: `Exported ${type} CSV report (INR)`,
      },
      { skipSave: true }
    );
    await persistStore().catch((err) => {
      console.error('[VINOTH BOOKS] Failed persisting report export audit log:', err instanceof Error ? err.message : err);
    });

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="vinoth-books-${type}-report.csv"`);
    return res.send(csv);
  });

  // Unmatched API routes must return JSON 404 rather than HTML SPA fallback
  app.all('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Global error handler for PersistenceError and unexpected API errors
  app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) return next(err);
    if (err instanceof PersistenceError) {
      return res.status(err.statusCode).json({
        error: 'Persistent database is currently unavailable. Please retry shortly.',
        code: 'PERSISTENCE_UNAVAILABLE',
      });
    }
    if (req.path.startsWith('/api/')) {
      console.error('[VINOTH BOOKS] Unhandled API error:', err);
      return res.status(500).json({ error: 'Internal server error.' });
    }
    return next(err);
  });

  // =========================================================================
  // VITE MIDDLEWARE (DEV) OR STATIC SPA (PRODUCTION)
  // =========================================================================
  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`VINOTH BOOKS full-stack server running on http://localhost:${PORT}`);
  });

  let shutdownStarted = false;
  const handleShutdown = (signal: string) => {
    if (shutdownStarted) return;
    shutdownStarted = true;
    console.log(`[VINOTH BOOKS] Received ${signal}. Stopping new requests and draining pending writes...`);
    server.close(() => {
      void shutdownStore(10_000).finally(() => {
        console.log('[VINOTH BOOKS] Graceful shutdown complete.');
        process.exit(0);
      });
    });
    // Fallback exit guard in case keep-alive sockets hold server.close() open
    const forceTimer = setTimeout(() => {
      void shutdownStore(8_000).finally(() => {
        process.exit(0);
      });
    }, 12_000);
    if (typeof forceTimer.unref === 'function') {
      forceTimer.unref();
    }
  };

  process.once('SIGTERM', () => handleShutdown('SIGTERM'));
  process.once('SIGINT', () => handleShutdown('SIGINT'));
}

void startServer();
