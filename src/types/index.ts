export type UserRole = 'customer' | 'support' | 'editor' | 'admin' | 'owner';

export type MembershipStatus = 'pending' | 'approved' | 'rejected' | 'suspended';

export type CreatorMembershipStatus = 'none' | 'pending' | 'approved' | 'rejected';

export type SupportTicketStatus = 'open' | 'in_progress' | 'resolved';

export type BookFileFormat = 'PDF' | 'EPUB';

export type CoverStylePreset =
  | 'archway'
  | 'lighthouse'
  | 'algorithm'
  | 'library'
  | 'architecture'
  | 'notebook'
  | 'geometric-crimson'
  | 'botanical-slate'
  | 'editorial-navy'
  | 'minimal-ochre'
  | 'monolith-ink'
  | 'linen-sage';

export interface Book {
  id: string;
  slug: string;
  title: string;
  subtitle?: string;
  author: string;
  authorId?: string;
  categoryId: string;
  categoryName?: string;
  tags: string[];
  description: string;
  fullDescription: string;
  sampleExcerpt: string;
  price: number; // INR Rupees
  discountPrice?: number; // INR Rupees
  currency: 'INR';
  publicationDate: string;
  pages: number;
  language: string;
  isbn?: string;
  coverUrl: string;
  spineUrl: string;
  coverStyle: CoverStylePreset;
  spineColor: string;
  spineTextColor: string;
  spineAccentColor: string;
  editionLabel: string;
  sampleFileUrl?: string;
  ebookFileReference?: string;
  ebookFileName?: string;
  ebookFileSize?: number;
  ebookChecksum?: string;
  fileFormat: BookFileFormat;
  featured: boolean;
  published: boolean;
  available: boolean;
  archived?: boolean;
  salesCount: number;
  seoTitle?: string;
  seoDescription?: string;
  creatorUserId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  description: string;
  featured: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface AuthorProfile {
  id: string;
  name: string;
  bio: string;
  location: string;
  website?: string;
  createdAt: string;
}

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  phone?: string;
  role: UserRole;
  membershipStatus: MembershipStatus;
  creatorMembershipStatus?: CreatorMembershipStatus;
  creatorPenName?: string;
  creatorApplicationNote?: string;
  creatorRequestedAt?: string;
  creatorApprovedAt?: string;
  membershipTier?: string;
  emailVerified: boolean;
  authProvider: 'password' | 'google' | 'admin_invite';
  status: 'active' | 'suspended' | 'deletion_requested';
  avatarUrl?: string;
  supportNotes?: string;
  invitedBy?: string;
  passwordSetupPending?: boolean;
  approvedAt?: string;
  createdAt: string;
  lastActiveAt: string;
}

export interface MembershipRequest {
  id: string;
  userId: string;
  name: string;
  email: string;
  phone?: string;
  emailVerified: boolean;
  status: MembershipStatus;
  requestType?: 'creator_membership' | 'reader_membership';
  penName?: string;
  applicationNote?: string;
  requestedAt: string;
  reviewedAt?: string;
  reviewedBy?: string;
  internalNote?: string;
  source: 'self_registration' | 'admin_created' | 'google_signin' | 'creator_application';
}

export interface SupportMessage {
  id: string;
  senderId: string;
  senderName: string;
  senderEmail: string;
  senderRole: 'reader' | 'admin';
  body: string;
  createdAt: string;
}

export interface SupportConversation {
  id: string;
  userId: string;
  readerName: string;
  readerEmail: string;
  subject: string;
  status: SupportTicketStatus;
  lastMessageBy: 'reader' | 'admin';
  messages: SupportMessage[];
  createdAt: string;
  updatedAt: string;
}

export interface MembershipEvent {
  id: string;
  userId: string;
  actorId: string;
  actorEmail: string;
  fromStatus: MembershipStatus | 'none';
  toStatus: MembershipStatus;
  note?: string;
  createdAt: string;
}

export interface MembershipSettings {
  requireApproval: boolean;
  requireEmailVerification: boolean;
  registrationsOpen: boolean;
  allowInvitations: boolean;
  adminCreatedRequiresVerification: boolean;
}

export type OrderStatus =
  | 'created'
  | 'pending'
  | 'authorized'
  | 'captured'
  | 'paid'
  | 'failed'
  | 'cancelled'
  | 'refund_requested'
  | 'partially_refunded'
  | 'refunded';

export interface OrderItem {
  bookId: string;
  title: string;
  author: string;
  coverUrl: string;
  unitPrice: number; // INR
  finalPrice: number; // INR
  fileFormat: BookFileFormat;
}

export interface Order {
  id: string;
  orderNumber: string;
  userId: string;
  customerName: string;
  customerEmail: string;
  items: OrderItem[];
  subtotal: number;
  discountAmount: number;
  couponCode?: string;
  totalAmount: number; // INR
  amountPaise: number; // Integer paise
  currency: 'INR';
  paymentProvider: 'razorpay' | 'razorpay_test_sandbox';
  razorpayOrderId?: string;
  razorpayPaymentId?: string;
  paymentReference: string;
  paymentMethod: string;
  paymentStatus: OrderStatus;
  fulfilmentStatus: 'pending' | 'fulfilled' | 'revoked';
  internalNotes?: string;
  createdAt: string;
  verifiedAt?: string;
  updatedAt: string;
}

export interface PaymentRecord {
  id: string;
  orderId: string;
  orderNumber: string;
  userId: string;
  customerName: string;
  customerEmail: string;
  amount: number; // INR
  amountPaise: number; // Integer paise
  currency: 'INR';
  provider: 'razorpay' | 'razorpay_test_sandbox';
  razorpayOrderId?: string;
  razorpayPaymentId?: string;
  providerReference: string;
  paymentMethod: string;
  status: 'created' | 'pending' | 'authorized' | 'captured' | 'failed' | 'refunded' | 'partially_refunded';
  idempotencyKey: string;
  refundReference?: string;
  refundAmount?: number;
  refundReason?: string;
  refundedAt?: string;
  internalNotes?: string;
  createdAt: string;
  verifiedAt?: string;
}

export interface PaymentWebhookEvent {
  id: string;
  eventId: string;
  eventType: string;
  provider: 'razorpay' | 'razorpay_test_sandbox';
  razorpayOrderId?: string;
  razorpayPaymentId?: string;
  signatureVerified: boolean;
  processed: boolean;
  status: 'processed' | 'duplicate_ignored' | 'rejected';
  summary: string;
  createdAt: string;
}

export interface RazorpayConfigStatus {
  enabled: boolean;
  mode: 'test' | 'live';
  currency: 'INR';
  keyIdConfigured: boolean;
  keyIdMasked: string;
  keySecretConfigured: boolean;
  webhookSecretConfigured: boolean;
  isLiveKeyPair: boolean;
  testVerified: boolean;
  lastTestedAt?: string;
  lastTestMessage?: string;
  webhookEndpointPath: string;
  checklist: Array<{
    id: string;
    label: string;
    completed: boolean;
    detail: string;
  }>;
}

export interface LibraryEntry {
  id: string;
  userId: string;
  bookId: string;
  orderId: string;
  accessType: 'purchased' | 'complimentary';
  grantedBy?: string;
  purchasedAt: string;
  lastOpenedAt?: string;
  downloadCount: number;
}

export interface Coupon {
  id: string;
  code: string;
  description: string;
  discountType: 'percentage' | 'fixed';
  discountValue: number;
  minOrderAmount: number;
  usageLimit: number;
  usageCount: number;
  perCustomerLimit: number;
  eligibleBookIds: string[];
  eligibleCategoryIds: string[];
  startsAt: string;
  expiresAt: string;
  active: boolean;
  createdAt: string;
}

export interface Review {
  id: string;
  bookId: string;
  bookTitle?: string;
  userId: string;
  userName: string;
  rating: number;
  title: string;
  comment: string;
  verifiedPurchase: boolean;
  approved: boolean;
  createdAt: string;
}

export interface HomepageContent {
  heroLabel: string;
  heroHeading: string;
  heroSubtitle: string;
  showAmbientParticles: boolean;
  showFloatingMarks: boolean;
  showEditorialGrid: boolean;
  showPaperTexture: boolean;
  ambientLightIntensity: number; // 0.3 to 1.5
  particleDensity: 'low' | 'balanced' | 'rich';
  performanceMode: boolean;
  shelfHeightScale: number; // 0.85 to 1.15
  shelfShadowIntensity: number; // 0.4 to 1.4
  shelfSpotlightEnabled: boolean;
  showFeaturedSection: boolean;
  showManifestoSection: boolean;
  promoBannerEnabled: boolean;
  promoBannerText: string;
  promoBannerCode?: string;
  featuredBookIds: string[];
  footerDescription: string;
  contactEmail: string;
  copyrightText: string;
  socialLinks: {
    instagram?: string;
    twitter?: string;
    goodreads?: string;
  };
  updatedAt: string;
}

export interface Announcement {
  id: string;
  title: string;
  message: string;
  active: boolean;
  priority: 'normal' | 'highlight';
  createdAt: string;
}

export interface MediaAsset {
  id: string;
  filename: string;
  originalName: string;
  url: string;
  storagePath: string;
  visibility: 'public' | 'protected';
  mimeType: string;
  sizeBytes: number;
  checksum?: string;
  category: 'cover' | 'spine' | 'preview' | 'sample' | 'ebook' | 'avatar' | 'banner' | 'other';
  uploadedBy: string;
  createdAt: string;
}

export interface StorageUsageReport {
  totalBytes: number;
  quotaBytes: number;
  usagePercent: number;
  warningThresholdReached: boolean;
  providerStatus: 'healthy' | 'warning';
  counts: {
    ebooks: number;
    covers: number;
    spines: number;
    samples: number;
    previews: number;
    other: number;
  };
  breakdownBytes: {
    ebooks: number;
    covers: number;
    spines: number;
    samples: number;
    previews: number;
    other: number;
  };
  recentFailures: Array<{
    id: string;
    fileName: string;
    reason: string;
    createdAt: string;
  }>;
  assets: MediaAsset[];
}

export interface AuditLogEntry {
  id: string;
  actorId: string;
  actorEmail: string;
  actorRole: UserRole;
  action: string;
  targetType: string;
  targetId: string;
  summary: string;
  metadata?: Record<string, string | number | boolean | null>;
  createdAt: string;
}

export type {
  IntroBackgroundPreset,
  IntroBackgroundSettings,
  IntroComputedTimeline,
  IntroEffectsSettings,
  IntroFontPreset,
  IntroLogoEntrance,
  IntroLogoSettings,
  IntroMusicDurationBehavior,
  IntroMusicSettings,
  IntroParticleDensity,
  IntroParticleSpeed,
  IntroRepeatBehavior,
  IntroSettings,
  IntroTimingSettings,
  IntroTransitionEasing,
  IntroTransitionSettings,
  IntroTransitionStyle,
  IntroTypographySettings,
} from '../utils/introSettings';

import type { IntroSettings } from '../utils/introSettings';

export interface SiteSettings {
  storeName: string;
  storeTagline: string;
  defaultCurrency: 'INR';
  defaultTheme: 'system' | 'light' | 'dark';
  enableCustomCursor: boolean;
  enableReviews: boolean;
  razorpayEnabled: boolean;
  razorpayMode: 'test' | 'live';
  razorpayConfigured: boolean;
  membership: MembershipSettings;
  introSettings?: IntroSettings;
  updatedAt: string;
}

export interface AnalyticsOverview {
  range: 'weekly' | 'monthly' | 'yearly';
  kpis: {
    totalRevenue: number; // INR
    todaySales: number; // INR
    totalOrders: number;
    successfulPayments: number;
    pendingPayments: number;
    pendingPaymentsAmount: number;
    failedPayments: number;
    totalCustomers: number;
    pendingMemberships: number;
    approvedMemberships: number;
    suspendedMemberships: number;
    totalBooks: number;
    publishedBooks: number;
    draftBooks: number;
    refundsCount: number;
    refundedAmount: number;
    totalDownloads: number;
    conversionRate: number;
  };
  revenueSeries: Array<{ label: string; revenue: number; orders: number }>;
  paymentStatusDistribution: Array<{ status: string; count: number; amount: number }>;
  membershipDistribution: Array<{ status: string; count: number }>;
  topBooks: Array<{ bookId: string; title: string; author: string; sales: number; revenue: number }>;
  categoryPerformance: Array<{ category: string; books: number; sales: number; revenue: number }>;
  customerGrowth: Array<{ label: string; customers: number; approved: number }>;
}

export interface CartItem {
  book: Book;
  addedAt: string;
}

export interface ReadingProgressRecord {
  userId: string;
  bookId: string;
  currentPage: number;
  totalPages: number;
  percent: number;
  updatedAt: string;
}

export interface AccountDeletionRequest {
  id: string;
  userId?: string;
  email: string;
  source: 'in_app' | 'web_form';
  reason?: string;
  status: 'pending_verification' | 'completed';
  requestedAt: string;
  completedAt?: string;
}


