import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  Phone,
  Shield,
  Sparkles,
  User,
} from 'lucide-react';
import { useApp } from '../app/providers/AppProvider';
import { apiRequest } from '../services/api/client';
import {
  signInWithGoogleFirebase,
  getGoogleRedirectResult,
} from '../services/firebase/client';
import type { PublicUser } from '../types';
import { ThemeToggle } from '../components/ui/ThemeToggle';

type AuthMode = 'signin' | 'signup' | 'forgot-password' | 'admin-login' | 'invite';
const GOOGLE_REDIRECT_MODE_KEY = 'vinoth-books-google-redirect-mode';
function passwordStrength(pw: string): { score: number; label: string } {
  let score = 0;
  if (pw.length >= 8) score++;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score++;
  if (/\d/.test(pw)) score++;
  if (/[^A-Za-z0-9]/.test(pw)) score++;
  const labels = ['Too short', 'Fair', 'Good', 'Strong', 'Editorial-grade'];
  return { score, label: labels[score] || 'Fair' };
}

export function AuthPage({ mode }: { mode: AuthMode }) {
  const {
    navigate,
    setAuthenticatedSession,
    pendingCheckoutBook,
    setPendingCheckoutBook,
    authStatus,
    inviteToken,
    notify,
  } = useApp();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [setupSecret, setSetupSecret] = useState('');
  const [acceptTerms, setAcceptTerms] = useState(true);
  const [showPassword, setShowPassword] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  // Registration pending confirmation state
  const [pendingNotice, setPendingNotice] = useState<{
    name: string;
    email: string;
    verificationCode?: string;
    status: string;
  } | null>(null);
  const [verifyCodeInput, setVerifyCodeInput] = useState('');
  const [verifyingEmail, setVerifyingEmail] = useState(false);
  const [emailVerifiedDone, setEmailVerifiedDone] = useState(false);

  // Password reset state
  const [resetStep, setResetStep] = useState<'request' | 'confirm'>('request');
  const [resetToken, setResetToken] = useState('');

  // Admin first-run owner claim toggle
  const [claimMode, setClaimMode] = useState(false);

  // Invite token validation state
  const [inviteInfo, setInviteInfo] = useState<{
    name: string;
    email: string;
    membershipStatus: string;
  } | null>(null);
  const [inviteLoading, setInviteLoading] = useState(mode === 'invite');
  const [inviteError, setInviteError] = useState<string | null>(null);

  useEffect(() => {
    if (mode !== 'invite') return;
    if (!inviteToken) {
      setInviteLoading(false);
      setInviteError('No invitation token was provided in this link.');
      return;
    }
    let cancelled = false;
    setInviteLoading(true);
    setInviteError(null);
    apiRequest<{ valid: boolean; name: string; email: string; membershipStatus: string }>(
      `/api/auth/invite/${encodeURIComponent(inviteToken)}`
    )
      .then((res) => {
        if (!cancelled) {
          setInviteInfo({
            name: res.name,
            email: res.email,
            membershipStatus: res.membershipStatus,
          });
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setInviteError(err instanceof Error ? err.message : 'Invitation link is invalid or expired.');
        }
      })
      .finally(() => {
        if (!cancelled) setInviteLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [mode, inviteToken]);

  const isStaffUser = (u: PublicUser) => ['owner', 'admin', 'editor', 'support'].includes(u.role);

  const completeSignInRouting = (signedInUser: PublicUser) => {
    if (mode === 'admin-login') {
      if (isStaffUser(signedInUser)) {
        navigate('admin');
        return;
      }
      setError('This account does not have administrator privileges.');
      return;
    }

    if (!isStaffUser(signedInUser) && signedInUser.membershipStatus !== 'approved') {
      notify(
        signedInUser.membershipStatus === 'pending'
          ? 'Your membership request is still awaiting administrator approval.'
          : 'Please check your membership status in your account.',
        'info'
      );
      navigate('account', { accountTab: 'membership' });
      return;
    }

    if (pendingCheckoutBook) {
      setPendingCheckoutBook(null);
      navigate('checkout');
    } else if (isStaffUser(signedInUser)) {
      navigate('admin');
    } else {
      navigate('account', { accountTab: 'library' });
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMsg(null);
    setSubmitting(true);

    try {
      if (mode === 'invite') {
        if (!inviteToken) throw new Error('Missing invitation token.');
        if (password.length < 8) throw new Error('Choose a password of at least 8 characters.');
        if (password !== confirmPassword) throw new Error('Passwords do not match.');
        const res = await apiRequest<{ token: string; user: PublicUser; message: string }>(
          '/api/auth/accept-invite',
          {
            method: 'POST',
            body: JSON.stringify({ token: inviteToken, password }),
          }
        );
        setAuthenticatedSession(res.token, res.user);
        notify(res.message || 'Password set. Welcome to VINOTH BOOKS.', 'success');
        if (res.user.membershipStatus === 'approved') {
          navigate('account', { accountTab: 'library' });
        } else {
          navigate('account', { accountTab: 'membership' });
        }
        return;
      }

      if (mode === 'signin') {
        const res = await apiRequest<{ token: string; user: PublicUser }>('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        });
        setAuthenticatedSession(res.token, res.user);
        notify(`Welcome back, ${res.user.name}.`, 'success');
        completeSignInRouting(res.user);
      } else if (mode === 'signup') {
        if (password !== confirmPassword) {
          throw new Error('Passwords do not match.');
        }
        if (!acceptTerms) {
          throw new Error('Please accept the Terms & Privacy Policy to request membership.');
        }
        const res = await apiRequest<{
          token: string;
          user: PublicUser;
          verificationPreviewCode?: string;
          membershipStatus: string;
          message?: string;
        }>('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify({
            name,
            email,
            phone: phone.trim() || undefined,
            password,
            acceptTerms,
          }),
        });
        setAuthenticatedSession(res.token, res.user);

        if (res.membershipStatus === 'pending' && !isStaffUser(res.user)) {
          setPendingNotice({
            name: res.user.name,
            email: res.user.email,
            verificationCode: res.verificationPreviewCode,
            status: res.membershipStatus,
          });
          setVerifyCodeInput(res.verificationPreviewCode || '');
          notify('Membership request submitted for administrator review.', 'success');
        } else {
          notify(res.message || `Account created. Welcome, ${res.user.name}.`, 'success');
          completeSignInRouting(res.user);
        }
      } else if (mode === 'admin-login') {
        if (claimMode) {
          if (password !== confirmPassword) {
            throw new Error('Passwords do not match.');
          }
          const res = await apiRequest<{ token: string; user: PublicUser }>('/api/auth/owner-claim', {
            method: 'POST',
            body: JSON.stringify({
              name: name || 'Vinoth K',
              email,
              password,
              setupSecret: setupSecret.trim() || undefined,
            }),
          });
          setAuthenticatedSession(res.token, res.user);
          notify('Owner studio credentials initialized.', 'success');
          navigate('admin');
        } else {
          const res = await apiRequest<{ token: string; user: PublicUser }>('/api/auth/login', {
            method: 'POST',
            body: JSON.stringify({ email, password }),
          });
          if (!isStaffUser(res.user)) {
            throw new Error('This account does not have administrator access.');
          }
          setAuthenticatedSession(res.token, res.user);
          notify(`Signed in to Publishing Studio (${res.user.role}).`, 'success');
          navigate('admin');
        }
      } else if (mode === 'forgot-password') {
        if (resetStep === 'request') {
          const res = await apiRequest<{ message: string; resetTokenPreview?: string }>(
            '/api/auth/forgot-password',
            {
              method: 'POST',
              body: JSON.stringify({ email }),
            }
          );
          setInfoMsg(res.message);
          if (res.resetTokenPreview) {
            setResetToken(res.resetTokenPreview);
          }
          setResetStep('confirm');
        } else {
          if (password !== confirmPassword) {
            throw new Error('New passwords do not match.');
          }
          const res = await apiRequest<{ message: string }>('/api/auth/reset-password', {
            method: 'POST',
            body: JSON.stringify({ token: resetToken, newPassword: password }),
          });
          notify(res.message, 'success');
          navigate('signin');
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyEmail = async () => {
    if (!verifyCodeInput.trim()) return;
    setVerifyingEmail(true);
    setError(null);
    try {
      await apiRequest('/api/auth/verify-email', {
        method: 'POST',
        body: JSON.stringify({ code: verifyCodeInput.trim() }),
      });
      setEmailVerifiedDone(true);
      notify('Email verified. Your membership request remains queued for administrator approval.', 'success');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid verification code.');
    } finally {
      setVerifyingEmail(false);
    }
  };

  // Google Sign-In: supports both popup and mobile redirect flows.
 const handleGoogleSignIn = async () => {
  setError(null);
  setGoogleBusy(true);

  try {
    // Preserve the current login page before mobile redirect.
    try {
      sessionStorage.setItem(GOOGLE_REDIRECT_MODE_KEY, mode);
    } catch {
      // Continue sign-in even if session storage is unavailable.
    }

    const result = await signInWithGoogleFirebase();

    // Keep the saved mode when mobile redirect is in progress.
    if (result.redirecting) return;

    // Popup login: remove the saved mode.
    try {
      sessionStorage.removeItem(GOOGLE_REDIRECT_MODE_KEY);
    } catch {
      // Ignore storage errors.
    }

    const res = await apiRequest<{ token: string; user: PublicUser }>(
      '/api/auth/google',
      {
        method: 'POST',
        body: JSON.stringify({ idToken: result.idToken }),
      }
    );

    if (mode === 'admin-login' && !isStaffUser(res.user)) {
      throw new Error(
        `Google account (${res.user.email}) is not assigned an administrator role.`
      );
    }

    setAuthenticatedSession(res.token, res.user);
    notify(`Signed in with Google as ${res.user.name}.`, 'success');
    completeSignInRouting(res.user);
  } catch (err) {
    try {
      sessionStorage.removeItem(GOOGLE_REDIRECT_MODE_KEY);
    } catch {
      // Ignore storage errors.
    }

    setError(err instanceof Error ? err.message : 'Google sign-in failed.');
  } finally {
    setGoogleBusy(false);
  }
};

      if (mode === 'admin-login' && !isStaffUser(res.user)) {
        throw new Error(
          `Google account (${res.user.email}) is not assigned an administrator role.`
        );
      }

      setAuthenticatedSession(res.token, res.user);
      notify(`Signed in with Google as ${res.user.name}.`, 'success');
      completeSignInRouting(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setGoogleBusy(false);
    }
  };

  // Complete Google redirect sign-in after the browser returns to this page.
  useEffect(() => {
    let cancelled = false;

    const finishRedirectSignIn = async () => {
      try {
        const result = await getGoogleRedirectResult();

        if (cancelled || !result) return;

        setGoogleBusy(true);

        const res = await apiRequest<{ token: string; user: PublicUser }>(
          '/api/auth/google',
          {
            method: 'POST',
            body: JSON.stringify({ idToken: result.idToken }),
          }
        );

        if (cancelled) return;

        if (mode === 'admin-login' && !isStaffUser(res.user)) {
          throw new Error(
            `Google account (${res.user.email}) is not assigned an administrator role.`
          );
        }

        setAuthenticatedSession(res.token, res.user);
        notify(`Signed in with Google as ${res.user.name}.`, 'success');
        completeSignInRouting(res.user);
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : 'Google redirect sign-in failed.'
          );
        }
      } finally {
        if (!cancelled) setGoogleBusy(false);
      }
    };

    void finishRedirectSignIn();

    return () => {
      cancelled = true;
    };
  }, [mode]);

  const pwStrength = passwordStrength(password);

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)] lg:grid lg:grid-cols-12">
      {/* Left Editorial Atmospheric Panel */}
      <aside className="relative hidden flex-col justify-between overflow-hidden border-r border-[var(--border)] bg-[#14110F] p-12 text-[#EDE6DA] lg:col-span-5 lg:flex">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'radial-gradient(ellipse 80% 60% at 20% 20%, rgba(196,61,48,0.18), transparent 65%), radial-gradient(ellipse 70% 60% at 85% 85%, rgba(212,174,106,0.14), transparent 65%)',
          }}
        />
        <div className="relative z-10 flex items-center justify-between">
          <button
            type="button"
            onClick={() => navigate('home')}
            className="font-editorial text-xl font-bold tracking-[0.16em] text-[#F5EFE6] uppercase"
          >
            VINOTH BOOKS
          </button>
          <span className="font-mono-tabular text-[10px] tracking-[0.2em] text-[#A99E92] uppercase">
            {mode === 'admin-login' ? 'Studio Access' : 'Curated Membership'}
          </span>
        </div>

        <div className="relative z-10 my-auto max-w-md py-12">
          <span className="inline-flex items-center gap-2 text-[11px] font-semibold tracking-[0.2em] text-[#D8B98A] uppercase">
            <Sparkles size={13} />
            {mode === 'admin-login'
              ? 'Publishing Control Centre'
              : mode === 'invite'
                ? 'Personal Reader Invitation'
                : 'Independent Digital Press · INR'}
          </span>
          <h2 className="font-editorial mt-5 text-4xl leading-tight font-semibold text-[#FAF6EE]">
            {mode === 'admin-login'
              ? 'Curate the 3D shelf, approve members, and manage Razorpay orders.'
              : mode === 'invite'
                ? 'Set your private password to unlock your VINOTH BOOKS account.'
                : 'Every edition is typeset for permanent ownership in your private library.'}
          </h2>
          <p className="mt-5 text-sm leading-relaxed text-[#B6ACA0]">
            {mode === 'admin-login'
              ? 'Server-enforced role access, Razorpay INR verification, protected PDF storage, and live cross-device storefront updates.'
              : 'Membership requests are reviewed by our editorial desk to keep every reader account curated, secure, and DRM-free.'}
          </p>

          <div className="mt-10 grid grid-cols-3 gap-4 border-t border-white/10 pt-6">
            <div>
              <p className="font-mono-tabular text-lg font-semibold text-[#FAF6EE]">INR ₹</p>
              <p className="text-[11px] text-[#9E9388]">Razorpay Verified</p>
            </div>
            <div>
              <p className="font-mono-tabular text-lg font-semibold text-[#FAF6EE]">DRM-Free</p>
              <p className="text-[11px] text-[#9E9388]">Protected PDF &amp; EPUB</p>
            </div>
            <div>
              <p className="font-mono-tabular text-lg font-semibold text-[#FAF6EE]">Curated</p>
              <p className="text-[11px] text-[#9E9388]">Approved Membership</p>
            </div>
          </div>
        </div>

        <p className="relative z-10 text-xs text-[#8D8277]">
          © {new Date().getFullYear()} VINOTH BOOKS · Independent Digital Publishing House
        </p>
      </aside>

      {/* Right Interactive Form Column */}
      <main className="flex min-h-screen flex-col justify-between p-5 sm:p-10 lg:col-span-7">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => navigate('home')}
            className="inline-flex items-center gap-2 text-xs font-semibold tracking-wider text-[var(--muted)] uppercase transition-colors hover:text-[var(--text-strong)]"
          >
            <ArrowLeft size={14} />
            Back to Bookshelf
          </button>
          <ThemeToggle />
        </div>

        <div className="mx-auto my-10 w-full max-w-md">
          {/* Pending Membership Confirmation Screen */}
          {pendingNotice ? (
            <div className="border border-[var(--border-strong)] bg-[var(--surface)] p-7">
              <div className="flex items-center gap-3 text-[var(--accent)]">
                <Clock size={22} />
                <span className="text-xs font-semibold tracking-[0.16em] uppercase">
                  Membership Request Submitted
                </span>
              </div>
              <h1 className="font-editorial mt-3 text-3xl font-semibold text-[var(--text-strong)]">
                Awaiting Administrator Approval
              </h1>
              <p className="mt-3 text-sm leading-relaxed text-[var(--muted)]">
                Thank you, <strong className="text-[var(--text-strong)]">{pendingNotice.name}</strong>.
                Your reader registration for{' '}
                <span className="font-mono-tabular text-[var(--text-strong)]">{pendingNotice.email}</span>{' '}
                has been received. Once an administrator approves your membership, you will be able
                to purchase and download editions in INR.
              </p>

              {!emailVerifiedDone && (
                <div className="mt-5 border border-[var(--border)] bg-[var(--surface-elevated)] p-4">
                  <p className="text-xs font-semibold tracking-wider text-[var(--text-strong)] uppercase">
                    Optional: Verify Your Email Now
                  </p>
                  {pendingNotice.verificationCode && (
                    <p className="mt-1.5 text-xs text-[var(--muted)]">
                      Preview verification code:{' '}
                      <span className="font-mono-tabular font-semibold text-[var(--accent)]">
                        {pendingNotice.verificationCode}
                      </span>
                    </p>
                  )}
                  <div className="mt-3 flex gap-2">
                    <input
                      type="text"
                      value={verifyCodeInput}
                      onChange={(e) => setVerifyCodeInput(e.target.value)}
                      placeholder="6-digit code"
                      className="font-mono-tabular flex-1 border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text-strong)] focus:border-[var(--accent)] focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={verifyingEmail}
                      onClick={handleVerifyEmail}
                      className="bg-[var(--text-strong)] px-4 py-2 text-xs font-semibold tracking-wider text-[var(--surface)] uppercase hover:bg-[var(--accent)] disabled:opacity-50"
                    >
                      {verifyingEmail ? 'Verifying...' : 'Verify'}
                    </button>
                  </div>
                </div>
              )}

              {emailVerifiedDone && (
                <div className="mt-4 flex items-center gap-2 border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-700 dark:text-emerald-300">
                  <CheckCircle2 size={15} />
                  Email verified. Your membership request is prioritized for admin review.
                </div>
              )}

              {error && (
                <div className="mt-4 flex items-center gap-2 border border-[var(--accent)]/40 bg-[var(--accent-soft)] p-3 text-xs text-[var(--accent)]">
                  <AlertCircle size={15} />
                  {error}
                </div>
              )}

              <div className="mt-6 flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => navigate('account', { accountTab: 'membership' })}
                  className="flex-1 bg-[var(--accent)] py-3 text-xs font-semibold tracking-wider text-[#FFFCF6] uppercase"
                >
                  View Membership Status
                </button>
                <button
                  type="button"
                  onClick={() => navigate('home')}
                  className="border border-[var(--border-strong)] px-5 py-3 text-xs font-semibold tracking-wider text-[var(--text-strong)] uppercase"
                >
                  Browse Shelf
                </button>
              </div>
            </div>
          ) : mode === 'invite' ? (
            /* Admin-Invited Member Password Setup */
            <div className="border border-[var(--border-strong)] bg-[var(--surface)] p-7">
              <div className="flex items-center gap-2 text-xs font-semibold tracking-[0.16em] text-[var(--accent)] uppercase">
                <KeyRound size={15} />
                Member Invitation Setup
              </div>
              <h1 className="font-editorial mt-2 text-3xl font-semibold text-[var(--text-strong)]">
                Activate Your Reader Account
              </h1>

              {inviteLoading ? (
                <p className="mt-5 text-sm text-[var(--muted)]">Validating your single-use invitation link...</p>
              ) : inviteError ? (
                <div className="mt-5 space-y-4">
                  <div className="flex items-start gap-2.5 border border-[var(--accent)]/40 bg-[var(--accent-soft)] p-4 text-sm text-[var(--accent)]">
                    <AlertCircle size={17} className="mt-0.5 shrink-0" />
                    <span>{inviteError}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate('signin')}
                    className="w-full bg-[var(--text-strong)] py-3 text-xs font-semibold tracking-wider text-[var(--surface)] uppercase"
                  >
                    Go to Sign In
                  </button>
                </div>
              ) : inviteInfo ? (
                <form onSubmit={handleSubmit} className="mt-5 space-y-4">
                  <div className="border border-[var(--border)] bg-[var(--surface-elevated)] p-4 text-sm">
                    <p className="font-medium text-[var(--text-strong)]">{inviteInfo.name}</p>
                    <p className="font-mono-tabular text-xs text-[var(--muted)]">{inviteInfo.email}</p>
                    <p className="mt-2 text-xs text-[var(--muted)]">
                      Membership Status:{' '}
                      <span className="font-semibold text-[var(--accent)] uppercase">
                        {inviteInfo.membershipStatus}
                      </span>
                    </p>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-semibold tracking-wider text-[var(--text-strong)] uppercase">
                      Create Your Password
                    </label>
                    <div className="relative">
                      <Lock size={15} className="absolute top-1/2 left-3.5 -translate-y-1/2 text-[var(--muted)]" />
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={8}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Minimum 8 characters"
                        className="w-full border border-[var(--border-strong)] bg-[var(--bg)] py-2.5 pr-10 pl-10 text-sm text-[var(--text-strong)] focus:border-[var(--accent)] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((s) => !s)}
                        className="absolute top-1/2 right-3 -translate-y-1/2 text-[var(--muted)]"
                      >
                        {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-semibold tracking-wider text-[var(--text-strong)] uppercase">
                      Confirm Password
                    </label>
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={8}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter password"
                      className="w-full border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 py-2.5 text-sm text-[var(--text-strong)] focus:border-[var(--accent)] focus:outline-none"
                    />
                  </div>

                  {error && (
                    <div className="flex items-center gap-2 border border-[var(--accent)]/40 bg-[var(--accent-soft)] p-3 text-xs text-[var(--accent)]">
                      <AlertCircle size={15} />
                      {error}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full bg-[var(--accent)] py-3.5 text-xs font-semibold tracking-[0.14em] text-[#FFFCF6] uppercase transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-50"
                  >
                    {submitting ? 'Activating Account...' : 'Set Password & Sign In'}
                  </button>
                </form>
              ) : null}
            </div>
          ) : (
            /* Standard Sign In / Sign Up / Forgot Password / Admin Login */
            <>
              <div className="mb-7">
                {mode === 'admin-login' && (
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.18em] text-[var(--accent)] uppercase">
                    <Shield size={13} />
                    Administrator Portal
                  </span>
                )}
                <h1 className="font-editorial mt-1 text-3xl font-semibold text-[var(--text-strong)] sm:text-4xl">
                  {mode === 'signin' && 'Reader Sign In'}
                  {mode === 'signup' && 'Request Membership'}
                  {mode === 'forgot-password' && 'Reset Password'}
                  {mode === 'admin-login' &&
                    (claimMode ? 'Initialize Owner Studio' : 'Publishing Studio Sign In')}
                </h1>
                <p className="mt-2 text-sm text-[var(--muted)]">
                  {mode === 'signin' && 'Access your purchased digital library, orders, and membership status.'}
                  {mode === 'signup' &&
                    (authStatus?.requireApproval !== false
                      ? 'Submit your reader profile. Administrators approve memberships before purchasing.'
                      : 'Create your reader account to collect and read digital editions.')}
                  {mode === 'forgot-password' && 'Request a secure single-use reset token for your email address.'}
                  {mode === 'admin-login' &&
                    (claimMode
                      ? `First-run setup for owner email (${authStatus?.ownerEmail || 'configured owner'}).`
                      : 'Sign in with your Owner, Admin, Editor, or Support credentials.')}
                </p>
              </div>

              {mode === 'signup' && authStatus && !authStatus.registrationsOpen && (
                <div className="mb-5 flex items-start gap-2.5 border border-amber-500/35 bg-amber-500/10 p-4 text-xs text-amber-800 dark:text-amber-300">
                  <AlertCircle size={15} className="mt-0.5 shrink-0" />
                  <span>
                    Public membership registrations are currently closed by the administrator.
                    Existing or invited members can still sign in.
                  </span>
                </div>
              )}

              {pendingCheckoutBook && mode === 'signin' && (
                <div className="mb-5 border border-[var(--border-strong)] bg-[var(--surface)] p-3.5 text-xs text-[var(--muted)]">
                  Sign in with an approved membership to continue purchasing{' '}
                  <strong className="text-[var(--text-strong)]">“{pendingCheckoutBook.title}”</strong>.
                </div>
              )}

              {/* Google Sign-In option on Signin / Signup / Admin Login (when not in claim mode) */}
              {(mode === 'signin' || mode === 'signup' || (mode === 'admin-login' && !claimMode)) && (
                <>
                  <button
                    type="button"
                    disabled={googleBusy}
                    onClick={handleGoogleSignIn}
                    className="flex w-full items-center justify-center gap-2.5 border border-[var(--border-strong)] bg-[var(--surface)] py-3 text-xs font-semibold tracking-wider text-[var(--text-strong)] uppercase transition-colors hover:border-[var(--accent)] disabled:opacity-50"
                  >
                    <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        fill="currentColor"
                        d="M21.35 11.1h-9.18v2.92h5.27c-.23 1.24-.93 2.29-1.98 3v2.49h3.2c1.87-1.72 2.95-4.26 2.95-7.27 0-.4-.04-.78-.26-1.14z"
                      />
                      <path
                        fill="currentColor"
                        d="M12.17 22c2.67 0 4.91-.88 6.55-2.39l-3.2-2.49c-.88.59-2.01.95-3.35.95-2.58 0-4.77-1.74-5.55-4.08H3.31v2.57C4.94 19.79 8.29 22 12.17 22z"
                      />
                      <path
                        fill="currentColor"
                        d="M6.62 13.99A5.97 5.97 0 0 1 6.3 12c0-.69.12-1.36.32-1.99V7.44H3.31A9.97 9.97 0 0 0 2.17 12c0 1.61.39 3.13 1.14 4.56l3.31-2.57z"
                      />
                      <path
                        fill="currentColor"
                        d="M12.17 5.93c1.45 0 2.75.5 3.78 1.48l2.83-2.83C17.07 2.98 14.84 2 12.17 2 8.29 2 4.94 4.21 3.31 7.44l3.31 2.57c.78-2.34 2.97-4.08 5.55-4.08z"
                      />
                    </svg>
                    {googleBusy ? 'Connecting Google...' : 'Continue with Google'}
                  </button>

                  <div className="my-5 flex items-center gap-3 text-[11px] text-[var(--muted)] uppercase">
                    <span className="h-px flex-1 bg-[var(--border)]" />
                    <span>or continue with email</span>
                    <span className="h-px flex-1 bg-[var(--border)]" />
                  </div>
                </>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                {(mode === 'signup' || (mode === 'admin-login' && claimMode)) && (
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold tracking-wider text-[var(--text-strong)] uppercase">
                      Full Name
                    </label>
                    <div className="relative">
                      <User size={15} className="absolute top-1/2 left-3.5 -translate-y-1/2 text-[var(--muted)]" />
                      <input
                        type="text"
                        required
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder={claimMode ? 'Vinoth K' : 'Your full name'}
                        className="w-full border border-[var(--border-strong)] bg-[var(--surface)] py-2.5 pr-3.5 pl-10 text-sm text-[var(--text-strong)] focus:border-[var(--accent)] focus:outline-none"
                      />
                    </div>
                  </div>
                )}

                {!(mode === 'forgot-password' && resetStep === 'confirm') && (
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold tracking-wider text-[var(--text-strong)] uppercase">
                      Email Address
                    </label>
                    <div className="relative">
                      <Mail size={15} className="absolute top-1/2 left-3.5 -translate-y-1/2 text-[var(--muted)]" />
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder={claimMode ? authStatus?.ownerEmail || 'owner@domain.com' : 'reader@example.com'}
                        className="w-full border border-[var(--border-strong)] bg-[var(--surface)] py-2.5 pr-3.5 pl-10 text-sm text-[var(--text-strong)] focus:border-[var(--accent)] focus:outline-none"
                      />
                    </div>
                  </div>
                )}

                {mode === 'signup' && (
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold tracking-wider text-[var(--text-strong)] uppercase">
                      Phone Number <span className="font-normal text-[var(--muted)]">(Optional · for Razorpay UPI/SMS)</span>
                    </label>
                    <div className="relative">
                      <Phone size={15} className="absolute top-1/2 left-3.5 -translate-y-1/2 text-[var(--muted)]" />
                      <input
                        type="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="+91 98765 43210"
                        className="w-full border border-[var(--border-strong)] bg-[var(--surface)] py-2.5 pr-3.5 pl-10 text-sm text-[var(--text-strong)] focus:border-[var(--accent)] focus:outline-none"
                      />
                    </div>
                  </div>
                )}

                {mode === 'admin-login' && claimMode && authStatus?.envPasscodeConfigured && (
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold tracking-wider text-[var(--text-strong)] uppercase">
                      Admin Setup Secret
                    </label>
                    <input
                      type="password"
                      required
                      value={setupSecret}
                      onChange={(e) => setSetupSecret(e.target.value)}
                      placeholder="Configured ADMIN_SETUP_SECRET"
                      className="w-full border border-[var(--border-strong)] bg-[var(--surface)] px-3.5 py-2.5 text-sm text-[var(--text-strong)] focus:border-[var(--accent)] focus:outline-none"
                    />
                  </div>
                )}

                {mode === 'forgot-password' && resetStep === 'confirm' && (
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold tracking-wider text-[var(--text-strong)] uppercase">
                      Reset Token
                    </label>
                    <input
                      type="text"
                      required
                      value={resetToken}
                      onChange={(e) => setResetToken(e.target.value)}
                      placeholder="Paste reset token"
                      className="font-mono-tabular w-full border border-[var(--border-strong)] bg-[var(--surface)] px-3.5 py-2.5 text-xs text-[var(--text-strong)] focus:border-[var(--accent)] focus:outline-none"
                    />
                  </div>
                )}

                {!(mode === 'forgot-password' && resetStep === 'request') && (
                  <div>
                    <div className="mb-1.5 flex items-center justify-between">
                      <label className="text-xs font-semibold tracking-wider text-[var(--text-strong)] uppercase">
                        {mode === 'forgot-password' ? 'New Password' : 'Password'}
                      </label>
                      {mode === 'signin' && (
                        <button
                          type="button"
                          onClick={() => navigate('forgot-password')}
                          className="text-xs text-[var(--muted)] hover:text-[var(--accent)]"
                        >
                          Forgot password?
                        </button>
                      )}
                    </div>
                    <div className="relative">
                      <Lock size={15} className="absolute top-1/2 left-3.5 -translate-y-1/2 text-[var(--muted)]" />
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={8}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Minimum 8 characters"
                        className="w-full border border-[var(--border-strong)] bg-[var(--surface)] py-2.5 pr-10 pl-10 text-sm text-[var(--text-strong)] focus:border-[var(--accent)] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((s) => !s)}
                        aria-label="Toggle password visibility"
                        className="absolute top-1/2 right-3 -translate-y-1/2 text-[var(--muted)] hover:text-[var(--text-strong)]"
                      >
                        {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                      </button>
                    </div>
                    {(mode === 'signup' || claimMode || resetStep === 'confirm') && password.length > 0 && (
                      <div className="mt-2 flex items-center justify-between text-[11px]">
                        <div className="flex flex-1 gap-1 pr-3">
                          {[1, 2, 3, 4].map((level) => (
                            <span
                              key={level}
                              className={`h-1 flex-1 transition-colors ${
                                pwStrength.score >= level ? 'bg-[var(--accent)]' : 'bg-[var(--border)]'
                              }`}
                            />
                          ))}
                        </div>
                        <span className="text-[var(--muted)]">{pwStrength.label}</span>
                      </div>
                    )}
                  </div>
                )}

                {(mode === 'signup' || claimMode || (mode === 'forgot-password' && resetStep === 'confirm')) && (
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold tracking-wider text-[var(--text-strong)] uppercase">
                      Confirm Password
                    </label>
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={8}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter password"
                      className="w-full border border-[var(--border-strong)] bg-[var(--surface)] px-3.5 py-2.5 text-sm text-[var(--text-strong)] focus:border-[var(--accent)] focus:outline-none"
                    />
                  </div>
                )}

                {mode === 'signup' && (
                  <label className="flex items-start gap-2.5 text-xs text-[var(--muted)]">
                    <input
                      type="checkbox"
                      checked={acceptTerms}
                      onChange={(e) => setAcceptTerms(e.target.checked)}
                      className="mt-0.5 accent-[var(--accent)]"
                    />
                    <span>
                      I agree to the{' '}
                      <button
                        type="button"
                        onClick={() => navigate('legal-terms')}
                        className="text-[var(--text-strong)] underline underline-offset-2"
                      >
                        Terms of Service
                      </button>{' '}
                      and{' '}
                      <button
                        type="button"
                        onClick={() => navigate('legal-privacy')}
                        className="text-[var(--text-strong)] underline underline-offset-2"
                      >
                        Privacy Policy
                      </button>
                      .
                    </span>
                  </label>
                )}

                {infoMsg && (
                  <div className="flex items-start gap-2 border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-700 dark:text-emerald-300">
                    <CheckCircle2 size={15} className="mt-0.5 shrink-0" />
                    <span>{infoMsg}</span>
                  </div>
                )}

                {error && (
                  <div className="flex items-start gap-2 border border-[var(--accent)]/40 bg-[var(--accent-soft)] p-3 text-xs text-[var(--accent)]">
                    <AlertCircle size={15} className="mt-0.5 shrink-0" />
                    <span>{error}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting || (mode === 'signup' && authStatus !== null && !authStatus.registrationsOpen)}
                  className="w-full bg-[var(--accent)] py-3.5 text-xs font-semibold tracking-[0.14em] text-[#FFFCF6] uppercase transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-50"
                >
                  {submitting
                    ? 'Please wait...'
                    : mode === 'signin'
                      ? 'Sign In to Library'
                      : mode === 'signup'
                        ? 'Submit Membership Request'
                        : mode === 'forgot-password'
                          ? resetStep === 'request'
                            ? 'Send Reset Token'
                            : 'Update Password'
                          : claimMode
                            ? 'Claim Owner Studio'
                            : 'Enter Publishing Studio'}
                </button>
              </form>

              {/* Footer Mode Switches */}
              <div className="mt-6 space-y-2.5 border-t border-[var(--border)] pt-5 text-center text-xs text-[var(--muted)]">
                {mode === 'signin' && (
                  <>
                    <p>
                      New reader?{' '}
                      <button
                        type="button"
                        onClick={() => navigate('signup')}
                        className="font-semibold text-[var(--text-strong)] underline underline-offset-4 hover:text-[var(--accent)]"
                      >
                        Request Membership
                      </button>
                    </p>
                    <p>
                      Editorial staff?{' '}
                      <button
                        type="button"
                        onClick={() => navigate('admin-login')}
                        className="text-[var(--muted)] underline underline-offset-4 hover:text-[var(--accent)]"
                      >
                        Administrator Portal
                      </button>
                    </p>
                  </>
                )}

                {mode === 'signup' && (
                  <p>
                    Already have an account?{' '}
                    <button
                      type="button"
                      onClick={() => navigate('signin')}
                      className="font-semibold text-[var(--text-strong)] underline underline-offset-4 hover:text-[var(--accent)]"
                    >
                      Sign In
                    </button>
                  </p>
                )}

                {mode === 'forgot-password' && (
                  <p>
                    Remembered your password?{' '}
                    <button
                      type="button"
                      onClick={() => navigate('signin')}
                      className="font-semibold text-[var(--text-strong)] underline underline-offset-4 hover:text-[var(--accent)]"
                    >
                      Back to Sign In
                    </button>
                  </p>
                )}

                {mode === 'admin-login' && (
                  <>
                    {!authStatus?.ownerClaimed && (
                      <button
                        type="button"
                        onClick={() => {
                          setClaimMode((c) => !c);
                          setError(null);
                        }}
                        className="font-semibold text-[var(--accent)] underline underline-offset-4"
                      >
                        {claimMode
                          ? 'Already initialized? Sign in normally'
                          : 'First-time setup? Claim Owner Studio Credentials'}
                      </button>
                    )}
                    <p>
                      Looking for your reader account?{' '}
                      <button
                        type="button"
                        onClick={() => navigate('signin')}
                        className="text-[var(--text-strong)] underline underline-offset-4"
                      >
                        Reader Sign In
                      </button>
                    </p>
                  </>
                )}
              </div>
            </>
          )}
        </div>

        <div className="text-center text-[11px] text-[var(--muted)]">
          Protected with server-side scrypt password hashing &amp; HMAC-SHA256 sessions
        </div>
      </main>
    </div>
  );
}
