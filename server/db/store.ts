import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AccountDeletionRequest,
  AnalyticsOverview,
  Announcement,
  AuditLogEntry,
  AuthorProfile,
  Book,
  Category,
  Coupon,
  HomepageContent,
  LibraryEntry,
  MediaAsset,
  MembershipEvent,
  MembershipRequest,
  Order,
  PaymentRecord,
  PaymentWebhookEvent,
  PublicUser,
  RazorpayConfigStatus,
  ReadingProgressRecord,
  Review,
  SiteSettings,
  StorageUsageReport,
  SupportConversation,
  UserRole,
  IntroSettings,
} from '../../src/types/index.js';
import {
  DEFAULT_INTRO_SETTINGS,
  sanitizeIntroSettings,
} from '../../src/utils/introSettings.js';
import {
  SEED_ANNOUNCEMENTS,
  SEED_AUTHORS,
  SEED_BOOKS,
  SEED_CATEGORIES,
  SEED_COUPONS,
  SEED_HOMEPAGE,
  SEED_SETTINGS,
} from '../data/seedCatalog.js';
import { generateId, maskRazorpayKeyId, setFallbackSessionSecret } from '../utils/crypto.js';
import {
  detectConfiguredRemoteBackend,
  readRemoteSnapshot,
  RemotePersistenceError,
  writeRemoteSnapshot,
  type PersistenceStatus,
} from './remotePersistence.js';

export class PersistenceError extends Error {
  statusCode: number;
  transient: boolean;

  constructor(message: string, options?: { statusCode?: number; transient?: boolean }) {
    super(message);
    this.name = 'PersistenceError';
    this.statusCode = options?.statusCode ?? 503;
    this.transient = options?.transient ?? true;
  }
}

export interface StoredUser extends PublicUser {
  passwordHash?: string;
  emailVerificationCode?: string;
  resetCode?: string;
  resetCodeExpiresAt?: string;
  inviteTokenHash?: string;
  inviteExpiresAt?: string;
}

export interface WishlistRecord {
  userId: string;
  bookId: string;
  createdAt: string;
}

export interface RazorpayMetaState {
  enabled: boolean;
  mode: 'test' | 'live';
  testVerified: boolean;
  lastTestedAt?: string;
  lastTestMessage?: string;
}

export interface UploadFailureRecord {
  id: string;
  fileName: string;
  reason: string;
  createdAt: string;
}

export interface StoreSchema {
  users: StoredUser[];
  membershipRequests: MembershipRequest[];
  membershipEvents: MembershipEvent[];
  books: Book[];
  categories: Category[];
  authors: AuthorProfile[];
  orders: Order[];
  payments: PaymentRecord[];
  webhookEvents: PaymentWebhookEvent[];
  library: LibraryEntry[];
  wishlists: WishlistRecord[];
  favorites: WishlistRecord[];
  readingProgress: ReadingProgressRecord[];
  reviews: Review[];
  coupons: Coupon[];
  homepage: HomepageContent;
  homepageDraft?: HomepageContent;
  homepageHistory: HomepageContent[];
  announcements: Announcement[];
  media: MediaAsset[];
  uploadFailures: UploadFailureRecord[];
  auditLogs: AuditLogEntry[];
  supportConversations: SupportConversation[];
  accountDeletionRequests?: AccountDeletionRequest[];
  settings: SiteSettings;
  introSettingsDraft?: IntroSettings;
  razorpayMeta: RazorpayMetaState;
  ownerClaimed: boolean;
  ownerEmail: string;
  sessionSecret?: string;
}

const CUSTOM_DATA_DIR = process.env.DATA_DIR?.trim() || '';
const DATA_DIR = CUSTOM_DATA_DIR ? path.resolve(CUSTOM_DATA_DIR) : path.resolve(process.cwd(), 'data');
const DB_PATH = path.join(DATA_DIR, 'vinoth-books-db.json');

const CUSTOM_UPLOADS_DIR = process.env.UPLOADS_DIR?.trim() || (CUSTOM_DATA_DIR ? path.join(DATA_DIR, 'uploads') : '');
const UPLOADS_ROOT = CUSTOM_UPLOADS_DIR ? path.resolve(CUSTOM_UPLOADS_DIR) : path.resolve(process.cwd(), 'uploads');
export const UPLOADS_PUBLIC_DIR = path.join(UPLOADS_ROOT, 'public');
export const UPLOADS_PROTECTED_DIR = path.join(UPLOADS_ROOT, 'protected');

export const PUBLIC_SUBDIRS = [
  'book-covers',
  'book-spines',
  'book-previews',
  'sample-files',
  'user-avatars',
  'banners',
] as const;

export const PROTECTED_EBOOKS_DIR = path.join(UPLOADS_PROTECTED_DIR, 'ebooks');

// Default 500 MB soft storage quota for monitoring & quota warnings
export const STORAGE_QUOTA_BYTES = 500 * 1024 * 1024;

function ensureDirs(): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(UPLOADS_PUBLIC_DIR, { recursive: true });
  for (const sub of PUBLIC_SUBDIRS) {
    fs.mkdirSync(path.join(UPLOADS_PUBLIC_DIR, sub), { recursive: true });
  }
  fs.mkdirSync(PROTECTED_EBOOKS_DIR, { recursive: true });
}

function createInitialState(): StoreSchema {
  const ownerEmail = (process.env.OWNER_EMAIL || 'kalikalivino17@gmail.com').trim().toLowerCase();
  const hasRazorpayKeys = Boolean(process.env.RAZORPAY_KEY_ID?.trim() && process.env.RAZORPAY_KEY_SECRET?.trim());
  return {
    users: [],
    membershipRequests: [],
    membershipEvents: [],
    books: SEED_BOOKS.map((b) => ({ ...b })),
    categories: SEED_CATEGORIES.map((c) => ({ ...c })),
    authors: SEED_AUTHORS.map((a) => ({ ...a })),
    orders: [],
    payments: [],
    webhookEvents: [],
    library: [],
    wishlists: [],
    favorites: [],
    readingProgress: [],
    reviews: [],
    coupons: SEED_COUPONS.map((c) => ({ ...c })),
    homepage: { ...SEED_HOMEPAGE },
    homepageDraft: undefined,
    homepageHistory: [],
    announcements: SEED_ANNOUNCEMENTS.map((a) => ({ ...a })),
    media: [],
    uploadFailures: [],
    auditLogs: [],
    supportConversations: [],
    settings: {
      ...SEED_SETTINGS,
      introSettings: { ...DEFAULT_INTRO_SETTINGS },
      razorpayConfigured: hasRazorpayKeys,
    },
    introSettingsDraft: undefined,
    razorpayMeta: {
      enabled: true,
      mode: 'test',
      testVerified: false,
    },
    ownerClaimed: false,
    ownerEmail,
    sessionSecret: crypto.randomBytes(32).toString('hex'),
  };
}

function hydrateParsedState(parsed: Partial<StoreSchema>): StoreSchema {
  const base = createInitialState();
  const hasRazorpayKeys = Boolean(process.env.RAZORPAY_KEY_ID?.trim() && process.env.RAZORPAY_KEY_SECRET?.trim());

  const migratedBooks = (parsed.books || base.books).map((b) => {
    if ((b.currency as string) !== 'INR') {
      const seedMatch = SEED_BOOKS.find((s) => s.id === b.id);
      return {
        ...b,
        currency: 'INR' as const,
        price: seedMatch ? seedMatch.price : Math.max(99, Math.round(b.price * 20)),
        discountPrice: seedMatch?.discountPrice,
      };
    }
    return { ...b, currency: 'INR' as const };
  });

  const migratedUsers = (parsed.users || []).map((u) => {
    const isStaff =
      u.role === 'owner' || u.role === 'admin' || u.role === 'editor' || u.role === 'support';
    return {
      ...u,
      membershipStatus:
        u.membershipStatus ||
        (isStaff ? 'approved' : u.status === 'suspended' ? 'suspended' : 'approved'),
      creatorMembershipStatus:
        u.creatorMembershipStatus || (isStaff ? 'approved' : 'none'),
    };
  });

  const hydrated: StoreSchema = {
    ...base,
    ...parsed,
    books: migratedBooks,
    users: migratedUsers,
    homepage: {
      ...base.homepage,
      ...(parsed.homepage || {}),
    },
    homepageHistory: parsed.homepageHistory || [],
    favorites: parsed.favorites || [],
    readingProgress: parsed.readingProgress || [],
    membershipRequests: parsed.membershipRequests || [],
    membershipEvents: parsed.membershipEvents || [],
    webhookEvents: parsed.webhookEvents || [],
    uploadFailures: parsed.uploadFailures || [],
    supportConversations: parsed.supportConversations || [],
    accountDeletionRequests: parsed.accountDeletionRequests || [],
    razorpayMeta: {
      ...base.razorpayMeta,
      ...(parsed.razorpayMeta || {}),
    },
    settings: {
      ...base.settings,
      ...(parsed.settings || {}),
      defaultCurrency: 'INR',
      razorpayConfigured: hasRazorpayKeys,
      membership: {
        ...base.settings.membership,
        ...(parsed.settings?.membership || {}),
      },
      introSettings: parsed.settings?.introSettings
        ? sanitizeIntroSettings(parsed.settings.introSettings, DEFAULT_INTRO_SETTINGS, undefined, {
            preserveUpdatedAt: true,
          })
        : { ...DEFAULT_INTRO_SETTINGS },
    },
    introSettingsDraft: parsed.introSettingsDraft
      ? sanitizeIntroSettings(parsed.introSettingsDraft, DEFAULT_INTRO_SETTINGS, undefined, {
          preserveUpdatedAt: true,
        })
      : undefined,
    sessionSecret: parsed.sessionSecret || base.sessionSecret,
  };

  if (hydrated.sessionSecret) {
    setFallbackSessionSecret(hydrated.sessionSecret);
  }
  return hydrated;
}

let cachedState: StoreSchema | null = null;
let remoteHydrated = false;
let remoteWriteDisabled = false;
let startupHydrationFailed = false;
let lastRemoteSyncAt: string | undefined;
let lastRemoteError: string | undefined;
let remoteWriteQueue: Promise<void> = Promise.resolve();
let lastEnqueuedWrite: Promise<void> = Promise.resolve();
let pendingRemoteWrites = 0;
let isShuttingDown = false;
let recoveryTimer: ReturnType<typeof setInterval> | null = null;
let recoveryInProgress = false;

function writeLocalDiskSnapshot(state: StoreSchema): void {
  ensureDirs();
  const serialized = JSON.stringify(state, null, 2);
  const tmpPath = `${DB_PATH}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, serialized, 'utf8');
  fs.renameSync(tmpPath, DB_PATH);
}

function loadLocalOrInitialStateWithoutSaving(): StoreSchema {
  ensureDirs();
  if (fs.existsSync(DB_PATH)) {
    try {
      const raw = fs.readFileSync(DB_PATH, 'utf8');
      const parsed = JSON.parse(raw) as Partial<StoreSchema>;
      return hydrateParsedState(parsed);
    } catch (err) {
      console.error('[VINOTH BOOKS] Failed reading local DB file during initial load, preserving backup:', err);
      try {
        fs.copyFileSync(DB_PATH, `${DB_PATH}.corrupt.${Date.now()}.bak`);
      } catch {
        // Ignore backup error
      }
    }
  }
  const initial = createInitialState();
  if (initial.sessionSecret) {
    setFallbackSessionSecret(initial.sessionSecret);
  }
  return initial;
}

function stopRecoveryTimer(): void {
  if (recoveryTimer) {
    clearInterval(recoveryTimer);
    recoveryTimer = null;
  }
}

function scheduleStartupRecovery(): void {
  if (recoveryTimer || isShuttingDown) return;
  recoveryTimer = setInterval(() => {
    if (isShuttingDown || !startupHydrationFailed || recoveryInProgress) return;
    recoveryInProgress = true;
    void initStorePersistence({ isBackgroundRetry: true }).finally(() => {
      recoveryInProgress = false;
    });
  }, 30_000);
  if (typeof recoveryTimer.unref === 'function') {
    recoveryTimer.unref();
  }
}

function enqueueRemoteSync(serialized: string): Promise<void> {
  const remoteBackend = detectConfiguredRemoteBackend();
  if (!remoteBackend) {
    return Promise.resolve();
  }
  if (remoteWriteDisabled || startupHydrationFailed) {
    return Promise.reject(
      new PersistenceError(
        lastRemoteError || `Remote ${remoteBackend} persistence is unavailable.`,
        { statusCode: 503, transient: true }
      )
    );
  }

  pendingRemoteWrites += 1;
  const writePromise = remoteWriteQueue.then(async () => {
    try {
      await writeRemoteSnapshot(serialized, { maxAttempts: 3, baseDelayMs: 300 });
      lastRemoteSyncAt = new Date().toISOString();
      lastRemoteError = undefined;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      lastRemoteError = message;
      console.error(`[VINOTH BOOKS] Remote ${remoteBackend} persistence error:`, message);
      throw new PersistenceError(`Remote ${remoteBackend} save failed: ${message}`, {
        statusCode: 503,
        transient: err instanceof RemotePersistenceError ? err.transient : true,
      });
    } finally {
      pendingRemoteWrites = Math.max(0, pendingRemoteWrites - 1);
    }
  });

  // Detach rejection on the shared queue chain so subsequent writes still execute cleanly
  remoteWriteQueue = writePromise.catch(() => undefined);
  lastEnqueuedWrite = writePromise;
  return writePromise;
}

export async function initStorePersistence(options?: {
  isBackgroundRetry?: boolean;
}): Promise<{ ready: boolean; error?: string }> {
  ensureDirs();
  const remoteBackend = detectConfiguredRemoteBackend();

  if (remoteBackend) {
    try {
      const snap = await readRemoteSnapshot({
        maxAttempts: options?.isBackgroundRetry ? 2 : 4,
        baseDelayMs: 500,
      });
      if (snap.found && snap.json) {
        const parsed = JSON.parse(snap.json) as Partial<StoreSchema>;
        cachedState = hydrateParsedState(parsed);
        remoteHydrated = true;
        remoteWriteDisabled = false;
        startupHydrationFailed = false;
        lastRemoteSyncAt = new Date().toISOString();
        lastRemoteError = undefined;
        stopRecoveryTimer();
        writeLocalDiskSnapshot(cachedState);
        console.log(`[VINOTH BOOKS] Loaded persisted store from ${remoteBackend}.`);
        return { ready: true };
      }

      // Remote store is confirmed empty (HTTP 200, 0 rows): initialize once safely
      const initial = loadLocalOrInitialStateWithoutSaving();
      const serialized = JSON.stringify(initial);
      await writeRemoteSnapshot(serialized, { maxAttempts: 3, baseDelayMs: 400 });
      cachedState = initial;
      remoteHydrated = true;
      remoteWriteDisabled = false;
      startupHydrationFailed = false;
      lastRemoteSyncAt = new Date().toISOString();
      lastRemoteError = undefined;
      stopRecoveryTimer();
      writeLocalDiskSnapshot(cachedState);
      console.log(`[VINOTH BOOKS] Initialized ${remoteBackend} store snapshot.`);
      return { ready: true };
    } catch (err) {
      lastRemoteError = err instanceof Error ? err.message : String(err);
      // CRITICAL: Never overwrite potentially existing remote data or serve fake seed defaults
      remoteWriteDisabled = true;
      startupHydrationFailed = true;
      remoteHydrated = false;
      cachedState = null;
      console.error(
        `[VINOTH BOOKS] Failed to hydrate ${remoteBackend} on startup. Service paused (HTTP 503) to protect persisted data:`,
        lastRemoteError
      );
      scheduleStartupRecovery();
      return { ready: false, error: lastRemoteError };
    }
  }

  getStore();

  if (process.env.RENDER === 'true' && !CUSTOM_DATA_DIR && !remoteBackend) {
    console.warn(
      '[VINOTH BOOKS] Running on Render without DATA_DIR persistent disk or remote database (FIREBASE_SERVICE_ACCOUNT_JSON / SUPABASE_SERVICE_ROLE_KEY). Container restarts will reset local JSON storage.'
    );
  }
  return { ready: true };
}

export function isStoreReady(): boolean {
  const remoteBackend = detectConfiguredRemoteBackend();
  if (remoteBackend) {
    return remoteHydrated && !remoteWriteDisabled && !startupHydrationFailed && cachedState !== null;
  }
  return true;
}

export function getPersistenceUnavailableReason(): string {
  return (
    lastRemoteError ||
    'Persistent remote database could not be hydrated on startup. Requests are paused to prevent data loss.'
  );
}

export function getPersistenceStatus(): PersistenceStatus {
  const remoteBackend = detectConfiguredRemoteBackend();
  const renderDetected = process.env.RENDER === 'true';
  if (remoteBackend) {
    return {
      backend: remoteBackend,
      durable: !remoteWriteDisabled && !startupHydrationFailed && remoteHydrated,
      dataDir: DATA_DIR,
      renderDetected,
      hydratedFromRemote: remoteHydrated,
      startupFailed: startupHydrationFailed,
      pendingWrites: pendingRemoteWrites,
      lastSyncedAt: lastRemoteSyncAt,
      lastError: lastRemoteError,
    };
  }
  if (CUSTOM_DATA_DIR) {
    return {
      backend: 'persistent-disk',
      durable: true,
      dataDir: DATA_DIR,
      renderDetected,
      hydratedFromRemote: false,
      startupFailed: false,
      pendingWrites: 0,
      lastSyncedAt: lastRemoteSyncAt,
      lastError: lastRemoteError,
    };
  }
  return {
    backend: 'local-file',
    durable: !renderDetected,
    dataDir: DATA_DIR,
    renderDetected,
    hydratedFromRemote: false,
    startupFailed: false,
    pendingWrites: 0,
    lastSyncedAt: lastRemoteSyncAt,
    lastError: lastRemoteError,
  };
}

export function getStore(): StoreSchema {
  if (startupHydrationFailed || (detectConfiguredRemoteBackend() && !remoteHydrated)) {
    throw new PersistenceError(getPersistenceUnavailableReason(), { statusCode: 503 });
  }
  if (cachedState) return cachedState;
  ensureDirs();
  if (fs.existsSync(DB_PATH)) {
    try {
      const raw = fs.readFileSync(DB_PATH, 'utf8');
      const parsed = JSON.parse(raw) as Partial<StoreSchema>;
      cachedState = hydrateParsedState(parsed);
      return cachedState;
    } catch (err) {
      console.error('[VINOTH BOOKS] Failed reading local DB file, preserving backup:', err);
      try {
        fs.copyFileSync(DB_PATH, `${DB_PATH}.corrupt.${Date.now()}.bak`);
      } catch {
        // Ignore backup error
      }
      cachedState = createInitialState();
      if (cachedState.sessionSecret) {
        setFallbackSessionSecret(cachedState.sessionSecret);
      }
      writeLocalDiskSnapshot(cachedState);
      return cachedState;
    }
  }
  cachedState = createInitialState();
  if (cachedState.sessionSecret) {
    setFallbackSessionSecret(cachedState.sessionSecret);
  }
  writeLocalDiskSnapshot(cachedState);
  return cachedState;
}

export async function persistStore(): Promise<void> {
  const remoteBackend = detectConfiguredRemoteBackend();
  if (startupHydrationFailed || (remoteBackend && (remoteWriteDisabled || !remoteHydrated))) {
    throw new PersistenceError(getPersistenceUnavailableReason(), { statusCode: 503 });
  }
  if (!cachedState) {
    throw new PersistenceError('Store is not initialized.', { statusCode: 503 });
  }

  const serialized = JSON.stringify(cachedState);
  if (remoteBackend) {
    await enqueueRemoteSync(serialized);
  }
  writeLocalDiskSnapshot(cachedState);
}

export function saveStore(): void {
  if (!cachedState) return;
  const remoteBackend = detectConfiguredRemoteBackend();
  if (remoteBackend && (remoteWriteDisabled || startupHydrationFailed)) {
    return;
  }
  writeLocalDiskSnapshot(cachedState);
  if (remoteBackend) {
    void enqueueRemoteSync(JSON.stringify(cachedState)).catch(() => undefined);
  }
}

export async function flushStore(): Promise<void> {
  await lastEnqueuedWrite;
}

export async function shutdownStore(timeoutMs = 10_000): Promise<void> {
  isShuttingDown = true;
  stopRecoveryTimer();
  if (pendingRemoteWrites === 0) return;

  console.log(
    `[VINOTH BOOKS] Draining ${pendingRemoteWrites} pending remote persistence write(s) before shutdown...`
  );
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      remoteWriteQueue,
      new Promise<void>((resolve) => {
        timer = setTimeout(() => {
          console.error(
            `[VINOTH BOOKS] Timed out after ${timeoutMs}ms waiting for pending remote writes (${pendingRemoteWrites} remaining).`
          );
          resolve();
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function toPublicUser(user: StoredUser, includeInternalNotes = false): PublicUser {
  const isStaff =
    user.role === 'owner' || user.role === 'admin' || user.role === 'editor' || user.role === 'support';
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone,
    role: user.role,
    membershipStatus: user.membershipStatus,
    creatorMembershipStatus: user.creatorMembershipStatus || (isStaff ? 'approved' : 'none'),
    creatorPenName: user.creatorPenName,
    creatorApplicationNote: user.creatorApplicationNote,
    creatorRequestedAt: user.creatorRequestedAt,
    creatorApprovedAt: user.creatorApprovedAt,
    membershipTier: user.membershipTier,
    emailVerified: user.emailVerified,
    authProvider: user.authProvider,
    status: user.status,
    avatarUrl: user.avatarUrl,
    supportNotes: includeInternalNotes ? user.supportNotes : undefined,
    invitedBy: user.invitedBy,
    passwordSetupPending: user.passwordSetupPending,
    approvedAt: user.approvedAt,
    createdAt: user.createdAt,
    lastActiveAt: user.lastActiveAt,
  };
}

export function appendAuditLog(
  entry: {
    actorId: string;
    actorEmail: string;
    actorRole: UserRole;
    action: string;
    targetType: string;
    targetId: string;
    summary: string;
    metadata?: Record<string, string | number | boolean | null>;
  },
  options?: { skipSave?: boolean }
): AuditLogEntry {
  const store = getStore();
  const record: AuditLogEntry = {
    id: generateId('log'),
    ...entry,
    createdAt: new Date().toISOString(),
  };
  store.auditLogs.unshift(record);
  if (store.auditLogs.length > 2000) {
    store.auditLogs = store.auditLogs.slice(0, 2000);
  }
  if (!options?.skipSave) {
    saveStore();
  }
  return record;
}

export function enrichBook(book: Book, categories: Category[]): Book {
  const cat = categories.find((c) => c.id === book.categoryId);
  return {
    ...book,
    currency: 'INR',
    categoryName: cat ? cat.name : 'General',
  };
}

export function getRazorpayConfigStatus(): RazorpayConfigStatus {
  const store = getStore();
  const keyId = process.env.RAZORPAY_KEY_ID?.trim() || '';
  const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim() || '';
  const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET?.trim() || '';

  const keyIdConfigured = keyId.length >= 10;
  const keySecretConfigured = keySecret.length >= 10;
  const webhookSecretConfigured = webhookSecret.length >= 8;
  const isLiveKeyPair = keyId.startsWith('rzp_live_') && keySecretConfigured;

  // Enforce: Live mode cannot remain active unless valid live credentials + webhook exist
  const effectiveMode: 'test' | 'live' =
    store.razorpayMeta.mode === 'live' && isLiveKeyPair && webhookSecretConfigured
      ? 'live'
      : 'test';

  return {
    enabled: store.razorpayMeta.enabled,
    mode: effectiveMode,
    currency: 'INR',
    keyIdConfigured,
    keyIdMasked: maskRazorpayKeyId(keyId),
    keySecretConfigured,
    webhookSecretConfigured,
    isLiveKeyPair,
    testVerified: store.razorpayMeta.testVerified,
    lastTestedAt: store.razorpayMeta.lastTestedAt,
    lastTestMessage: store.razorpayMeta.lastTestMessage,
    webhookEndpointPath: '/api/webhooks/razorpay',
    checklist: [
      {
        id: 'key_id',
        label: 'Key ID configured',
        completed: keyIdConfigured,
        detail: keyIdConfigured ? maskRazorpayKeyId(keyId) : 'Add RAZORPAY_KEY_ID in server environment',
      },
      {
        id: 'key_secret',
        label: 'Key Secret configured securely',
        completed: keySecretConfigured,
        detail: keySecretConfigured ? '•••••••••••• (Server-only env)' : 'Add RAZORPAY_KEY_SECRET in server environment',
      },
      {
        id: 'webhook_secret',
        label: 'Webhook Secret configured',
        completed: webhookSecretConfigured,
        detail: webhookSecretConfigured ? 'Configured (HMAC-SHA256 verified)' : 'Add RAZORPAY_WEBHOOK_SECRET in server environment',
      },
      {
        id: 'test_verified',
        label: 'Test mode verified',
        completed: store.razorpayMeta.testVerified,
        detail: store.razorpayMeta.lastTestMessage || 'Run "Test Configuration" to validate backend connectivity',
      },
      {
        id: 'webhook_endpoint',
        label: 'Webhook endpoint ready',
        completed: true,
        detail: 'POST /api/webhooks/razorpay active with idempotency & raw-body signature verification',
      },
      {
        id: 'live_mode',
        label: 'Live mode enabled',
        completed: effectiveMode === 'live',
        detail:
          effectiveMode === 'live'
            ? 'Live INR transactions enabled'
            : 'Locked in Test Mode until live credentials + webhook are verified and explicitly enabled',
      },
    ],
  };
}

export function computeStorageUsage(): StorageUsageReport {
  const store = getStore();
  const counts = { ebooks: 0, covers: 0, spines: 0, samples: 0, previews: 0, other: 0 };
  const breakdownBytes = { ebooks: 0, covers: 0, spines: 0, samples: 0, previews: 0, other: 0 };
  let totalBytes = 0;

  for (const asset of store.media) {
    const sz = Number(asset.sizeBytes) || 0;
    totalBytes += sz;
    if (asset.category === 'ebook') {
      counts.ebooks += 1;
      breakdownBytes.ebooks += sz;
    } else if (asset.category === 'cover') {
      counts.covers += 1;
      breakdownBytes.covers += sz;
    } else if (asset.category === 'spine') {
      counts.spines += 1;
      breakdownBytes.spines += sz;
    } else if (asset.category === 'sample') {
      counts.samples += 1;
      breakdownBytes.samples += sz;
    } else if (asset.category === 'preview') {
      counts.previews += 1;
      breakdownBytes.previews += sz;
    } else {
      counts.other += 1;
      breakdownBytes.other += sz;
    }
  }

  const usagePercent = Number(((totalBytes / STORAGE_QUOTA_BYTES) * 100).toFixed(2));
  const warningThresholdReached = usagePercent >= 80;

  return {
    totalBytes,
    quotaBytes: STORAGE_QUOTA_BYTES,
    usagePercent,
    warningThresholdReached,
    providerStatus: warningThresholdReached ? 'warning' : 'healthy',
    counts,
    breakdownBytes,
    recentFailures: store.uploadFailures.slice(0, 20),
    assets: store.media.slice(0, 100),
  };
}

export function computeAnalytics(range: 'weekly' | 'monthly' | 'yearly'): AnalyticsOverview {
  const store = getStore();
  const paidOrders = store.orders.filter(
    (o) => o.paymentStatus === 'paid' || o.paymentStatus === 'captured'
  );
  const pendingOrders = store.orders.filter(
    (o) => o.paymentStatus === 'pending' || o.paymentStatus === 'created' || o.paymentStatus === 'authorized'
  );
  const failedPayments = store.payments.filter((p) => p.status === 'failed');
  const refundedPayments = store.payments.filter(
    (p) => p.status === 'refunded' || p.status === 'partially_refunded'
  );
  const capturedPayments = store.payments.filter((p) => p.status === 'captured');

  const totalRevenue = Number(paidOrders.reduce((sum, o) => sum + o.totalAmount, 0).toFixed(2));
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const todaySales = Number(
    paidOrders
      .filter((o) => new Date(o.verifiedAt || o.createdAt).getTime() >= todayStart.getTime())
      .reduce((sum, o) => sum + o.totalAmount, 0)
      .toFixed(2)
  );
  const pendingPaymentsAmount = Number(
    pendingOrders.reduce((sum, o) => sum + o.totalAmount, 0).toFixed(2)
  );
  const refundedAmount = Number(
    refundedPayments.reduce((sum, p) => sum + (p.refundAmount ?? p.amount), 0).toFixed(2)
  );

  const memberUsers = store.users.filter((u) => u.role === 'customer');
  const pendingMemberships = store.membershipRequests.filter(
    (r) => r.status === 'pending' && r.requestType === 'creator_membership'
  ).length;
  const approvedMemberships = memberUsers.filter((u) => u.membershipStatus === 'approved').length;
  const suspendedMemberships = memberUsers.filter(
    (u) => u.membershipStatus === 'suspended' || u.status === 'suspended'
  ).length;
  const rejectedMemberships = memberUsers.filter((u) => u.membershipStatus === 'rejected').length;

  const publishedBooks = store.books.filter((b) => b.published && !b.archived);
  const draftBooks = store.books.filter((b) => !b.published && !b.archived);
  const totalDownloads = store.library.reduce((sum, l) => sum + (l.downloadCount || 0), 0);

  const uniqueBuyers = new Set(paidOrders.map((o) => o.userId)).size;
  const conversionRate =
    approvedMemberships > 0 ? Number(((uniqueBuyers / approvedMemberships) * 100).toFixed(1)) : 0;

  const now = new Date();
  const bucketDefs: Array<{ key: string; label: string; start: number; end: number }> = [];

  if (range === 'weekly') {
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now);
      d.setHours(0, 0, 0, 0);
      d.setDate(d.getDate() - i);
      const next = new Date(d);
      next.setDate(next.getDate() + 1);
      bucketDefs.push({
        key: d.toISOString().slice(0, 10),
        label: d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' }),
        start: d.getTime(),
        end: next.getTime(),
      });
    }
  } else if (range === 'monthly') {
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const next = new Date(now.getFullYear(), now.getMonth() - i + 1, 1);
      bucketDefs.push({
        key: `${d.getFullYear()}-${d.getMonth()}`,
        label: d.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' }),
        start: d.getTime(),
        end: next.getTime(),
      });
    }
  } else {
    for (let i = 11; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const next = new Date(now.getFullYear(), now.getMonth() - i + 1, 1);
      bucketDefs.push({
        key: `${d.getFullYear()}-${d.getMonth()}`,
        label: d.toLocaleDateString('en-IN', { month: 'short' }),
        start: d.getTime(),
        end: next.getTime(),
      });
    }
  }

  const revenueSeries = bucketDefs.map((b) => {
    const matching = paidOrders.filter((o) => {
      const t = new Date(o.verifiedAt || o.createdAt).getTime();
      return t >= b.start && t < b.end;
    });
    return {
      label: b.label,
      revenue: Number(matching.reduce((s, o) => s + o.totalAmount, 0).toFixed(2)),
      orders: matching.length,
    };
  });

  const customerGrowth = bucketDefs.map((b) => {
    const customers = memberUsers.filter((u) => new Date(u.createdAt).getTime() < b.end).length;
    const approved = memberUsers.filter(
      (u) => u.membershipStatus === 'approved' && new Date(u.approvedAt || u.createdAt).getTime() < b.end
    ).length;
    return { label: b.label, customers, approved };
  });

  const statusMap: Record<string, { count: number; amount: number }> = {
    captured: { count: 0, amount: 0 },
    pending: { count: 0, amount: 0 },
    failed: { count: 0, amount: 0 },
    refunded: { count: 0, amount: 0 },
  };
  for (const p of store.payments) {
    const bucket =
      p.status === 'created' || p.status === 'authorized'
        ? 'pending'
        : p.status === 'partially_refunded'
          ? 'refunded'
          : p.status;
    if (!statusMap[bucket]) statusMap[bucket] = { count: 0, amount: 0 };
    statusMap[bucket].count += 1;
    statusMap[bucket].amount = Number((statusMap[bucket].amount + p.amount).toFixed(2));
  }
  const paymentStatusDistribution = Object.entries(statusMap).map(([status, v]) => ({
    status,
    count: v.count,
    amount: v.amount,
  }));

  const membershipDistribution = [
    { status: 'Approved', count: approvedMemberships },
    { status: 'Pending', count: pendingMemberships },
    { status: 'Rejected', count: rejectedMemberships },
    { status: 'Suspended', count: suspendedMemberships },
  ];

  const bookRevenueMap = new Map<string, { sales: number; revenue: number }>();
  for (const o of paidOrders) {
    for (const item of o.items) {
      const prev = bookRevenueMap.get(item.bookId) || { sales: 0, revenue: 0 };
      prev.sales += 1;
      prev.revenue = Number((prev.revenue + item.finalPrice).toFixed(2));
      bookRevenueMap.set(item.bookId, prev);
    }
  }

  const topBooks = store.books
    .filter((b) => !b.archived)
    .map((b) => {
      const stats = bookRevenueMap.get(b.id) || { sales: 0, revenue: 0 };
      return {
        bookId: b.id,
        title: b.title,
        author: b.author,
        sales: stats.sales,
        revenue: stats.revenue,
      };
    })
    .sort((a, b) => b.revenue - a.revenue || b.sales - a.sales)
    .slice(0, 6);

  const categoryPerformance = store.categories.map((cat) => {
    const catBooks = store.books.filter((b) => b.categoryId === cat.id && !b.archived);
    let sales = 0;
    let revenue = 0;
    for (const b of catBooks) {
      const stats = bookRevenueMap.get(b.id);
      if (stats) {
        sales += stats.sales;
        revenue = Number((revenue + stats.revenue).toFixed(2));
      }
    }
    return {
      category: cat.name,
      books: catBooks.length,
      sales,
      revenue,
    };
  });

  return {
    range,
    kpis: {
      totalRevenue,
      todaySales,
      totalOrders: store.orders.length,
      successfulPayments: capturedPayments.length,
      pendingPayments: pendingOrders.length,
      pendingPaymentsAmount,
      failedPayments: failedPayments.length,
      totalCustomers: memberUsers.length,
      pendingMemberships,
      approvedMemberships,
      suspendedMemberships,
      totalBooks: store.books.filter((b) => !b.archived).length,
      publishedBooks: publishedBooks.length,
      draftBooks: draftBooks.length,
      refundsCount: refundedPayments.length,
      refundedAmount,
      totalDownloads,
      conversionRate,
    },
    revenueSeries,
    paymentStatusDistribution,
    membershipDistribution,
    topBooks,
    categoryPerformance,
    customerGrowth,
  };
}
