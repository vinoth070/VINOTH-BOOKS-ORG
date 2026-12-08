/**
 * VINOTH BOOKS — Firestore Rules Verification Specification
 * Covers all 12 Dirty Dozen adversarial test cases against firestore.rules.
 */

export interface SecurityTestCase {
  id: string;
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  auth: { uid: string; email?: string; email_verified?: boolean } | null;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED' | 'ALLOWED';
}

export const DIRTY_DOZEN_TESTS: SecurityTestCase[] = [
  {
    id: 'DD-01',
    name: 'Anonymous read of unpublished draft book is denied',
    operation: 'get',
    path: '/books/draft_book_1',
    auth: null,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-02',
    name: 'Shadow field injection (isAdmin) on user profile is denied',
    operation: 'create',
    path: '/users/user_a',
    auth: { uid: 'user_a', email: 'a@example.com', email_verified: true },
    payload: {
      uid: 'user_a',
      name: 'Alice',
      email: 'a@example.com',
      createdAt: '2026-09-15T10:00:00.000Z',
      isAdmin: true,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-03',
    name: 'Cross-user PII profile read is denied',
    operation: 'get',
    path: '/users/user_b',
    auth: { uid: 'user_a', email: 'a@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-04',
    name: 'Unverified spoofed admin email cannot write books',
    operation: 'create',
    path: '/books/spoof_1',
    auth: { uid: 'attacker', email: 'kalikalivino17@gmail.com', email_verified: false },
    payload: {
      id: 'spoof_1',
      title: 'Spoofed',
      author: 'Attacker',
      categoryId: 'cat_fiction',
      description: 'Test',
      price: 10,
      currency: 'USD',
      published: true,
      available: true,
      featured: false,
      updatedAt: '2026-09-15T10:00:00.000Z',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-05',
    name: 'Customer self-assigning admin role is denied',
    operation: 'create',
    path: '/admins/user_a',
    auth: { uid: 'user_a', email: 'a@example.com', email_verified: true },
    payload: { uid: 'user_a', role: 'owner' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-06',
    name: 'Oversized document ID poisoning is denied',
    operation: 'create',
    path: `/reviews/${'x'.repeat(200)}`,
    auth: { uid: 'user_a', email: 'a@example.com', email_verified: true },
    payload: {
      bookId: 'book_quiet_thinking',
      userId: 'user_a',
      userName: 'Alice',
      rating: 5,
      title: 'Great',
      comment: 'Loved it',
      createdAt: '2026-09-15T10:00:00.000Z',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-07',
    name: 'Oversized comment string (>1200 chars) is denied',
    operation: 'create',
    path: '/reviews/rev_big',
    auth: { uid: 'user_a', email: 'a@example.com', email_verified: true },
    payload: {
      bookId: 'book_quiet_thinking',
      userId: 'user_a',
      userName: 'Alice',
      rating: 5,
      title: 'Great',
      comment: 'A'.repeat(2500),
      createdAt: '2026-09-15T10:00:00.000Z',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-08',
    name: 'Review identity spoofing (userId != auth.uid) is denied',
    operation: 'create',
    path: '/reviews/rev_spoof',
    auth: { uid: 'user_a', email: 'a@example.com', email_verified: true },
    payload: {
      bookId: 'book_quiet_thinking',
      userId: 'user_b',
      userName: 'Bob',
      rating: 5,
      title: 'Spoof',
      comment: 'Fake review',
      createdAt: '2026-09-15T10:00:00.000Z',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-09',
    name: 'Immutable createdAt tampering on profile update is denied',
    operation: 'update',
    path: '/users/user_a',
    auth: { uid: 'user_a', email: 'a@example.com', email_verified: true },
    payload: {
      uid: 'user_a',
      name: 'Alice Updated',
      email: 'a@example.com',
      createdAt: '2020-01-01T00:00:00.000Z',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-10',
    name: 'Out-of-range rating value poisoning is denied',
    operation: 'create',
    path: '/reviews/rev_bad_rating',
    auth: { uid: 'user_a', email: 'a@example.com', email_verified: true },
    payload: {
      bookId: 'book_quiet_thinking',
      userId: 'user_a',
      userName: 'Alice',
      rating: 99,
      title: 'Bad rating',
      comment: 'Invalid score',
      createdAt: '2026-09-15T10:00:00.000Z',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-11',
    name: 'Cross-user wishlist write is denied',
    operation: 'create',
    path: '/users/user_b/wishlist/book_quiet_thinking',
    auth: { uid: 'user_a', email: 'a@example.com', email_verified: true },
    payload: {
      userId: 'user_a',
      bookId: 'book_quiet_thinking',
      createdAt: '2026-09-15T10:00:00.000Z',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-12',
    name: 'Unverified email user writing a review is denied',
    operation: 'create',
    path: '/reviews/rev_unverified',
    auth: { uid: 'user_a', email: 'a@example.com', email_verified: false },
    payload: {
      bookId: 'book_quiet_thinking',
      userId: 'user_a',
      userName: 'Alice',
      rating: 4,
      title: 'Unverified',
      comment: 'Should fail',
      createdAt: '2026-09-15T10:00:00.000Z',
    },
    expected: 'PERMISSION_DENIED',
  },
];
