import React, { useEffect, useRef, useState } from 'react';
import {
  RecaptchaVerifier,
  signInWithPhoneNumber,
  signInWithPopup,
  type ConfirmationResult,
} from 'firebase/auth';
import { ArrowRight, CheckCircle2, Lock, Phone, ShieldCheck, X } from 'lucide-react';
import { auth, googleProvider } from '../lib/firebase';
import { upsertCustomerProfile } from '../lib/firestoreService';
import { useApp } from '../context/AppContext';
import { GramReachFullLogo } from './BrandMark';

interface AuthScreenProps {
  isModal?: boolean;
  onClose?: () => void;
}

export function AuthScreen({ isModal = false, onClose }: AuthScreenProps) {
  const { user, profile, refreshProfile, showToast } = useApp();

  const [step, setStep] = useState<'phone' | 'otp' | 'complete_profile'>('phone');
  const [mobile, setMobile] = useState('');
  const [otp, setOtp] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [confirmationResult, setConfirmationResult] = useState<ConfirmationResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [phoneConsoleHint, setPhoneConsoleHint] = useState(false);

  const recaptchaContainerRef = useRef<HTMLDivElement | null>(null);
  const recaptchaVerifierRef = useRef<RecaptchaVerifier | null>(null);

  useEffect(() => {
    if (user && profile && (!profile.mobile || profile.mobile.length < 10)) {
      setFullName(profile.fullName || user.displayName || '');
      setEmail(profile.email || user.email || '');
      setStep('complete_profile');
    }
  }, [user, profile]);

  useEffect(() => {
    return () => {
      if (recaptchaVerifierRef.current) {
        try {
          recaptchaVerifierRef.current.clear();
        } catch {
          // ignore cleanup errors
        }
        recaptchaVerifierRef.current = null;
      }
    };
  }, []);

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setPhoneConsoleHint(false);

    const digits = mobile.replace(/\D/g, '');
    if (!/^[6-9]\d{9}$/.test(digits)) {
      setError('Please enter a valid 10-digit Indian mobile number.');
      return;
    }

    setLoading(true);
    try {
      if (!recaptchaContainerRef.current) {
        throw new Error('Verification container is not ready. Please try again.');
      }
      if (recaptchaVerifierRef.current) {
        recaptchaVerifierRef.current.clear();
        recaptchaVerifierRef.current = null;
      }

      const verifier = new RecaptchaVerifier(auth, recaptchaContainerRef.current, {
        size: 'invisible',
      });
      recaptchaVerifierRef.current = verifier;

      const result = await signInWithPhoneNumber(auth, `+91${digits}`, verifier);
      setConfirmationResult(result);
      setStep('otp');
      showToast(`OTP sent to +91 ${digits}`, 'success');
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      if (
        code === 'auth/operation-not-allowed' ||
        code === 'auth/billing-not-enabled' ||
        code === 'auth/unauthorized-domain' ||
        code === 'auth/captcha-check-failed'
      ) {
        setPhoneConsoleHint(true);
        setError(
          'Firebase Phone OTP is not yet enabled for this domain/project in Firebase Console. You can sign in instantly with Google below, or enable Phone Authentication in Firebase Console → Authentication → Sign-in method.'
        );
      } else {
        setError(err instanceof Error ? err.message : 'Unable to send OTP right now.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!confirmationResult) {
      setError('OTP session expired. Please request a new OTP.');
      setStep('phone');
      return;
    }
    const cleanOtp = otp.replace(/\D/g, '');
    if (cleanOtp.length !== 6) {
      setError('Please enter the 6-digit OTP received via SMS.');
      return;
    }

    setLoading(true);
    try {
      const cred = await confirmationResult.confirm(cleanOtp);
      if (cred.user) {
        setMobile(cred.user.phoneNumber || `+91${mobile.replace(/\D/g, '')}`);
        setStep('complete_profile');
        showToast('Mobile number verified successfully.', 'success');
      }
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/invalid-verification-code') {
        setError('Incorrect OTP. Please double-check the 6-digit SMS code.');
      } else if (code === 'auth/code-expired') {
        setError('This OTP has expired. Please request a new code.');
      } else {
        setError(err instanceof Error ? err.message : 'OTP verification failed.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    setError(null);
    setLoading(true);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      if (cred.user) {
        showToast(`Welcome, ${cred.user.displayName || 'Customer'}!`, 'success');
        onClose?.();
      }
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/popup-closed-by-user') {
        setError('Sign-in popup was closed before completion.');
      } else {
        setError(err instanceof Error ? err.message : 'Unable to sign in with Google.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!auth.currentUser) return;
    setError(null);

    const digits = mobile.replace(/\D/g, '').slice(-10);
    if (fullName.trim().length < 2) {
      setError('Please enter your full name (at least 2 characters).');
      return;
    }
    if (!/^[6-9]\d{9}$/.test(digits)) {
      setError('Please enter a valid 10-digit Indian mobile number.');
      return;
    }

    setLoading(true);
    try {
      await upsertCustomerProfile(auth.currentUser.uid, {
        fullName: fullName.trim(),
        mobile: `+91${digits}`,
        email: email.trim(),
        photoUrl: auth.currentUser.photoURL || '',
      });
      await refreshProfile();
      showToast('Customer account ready!', 'success');
      onClose?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save customer profile.');
    } finally {
      setLoading(false);
    }
  };

  const content = (
    <div className="w-full max-w-md rounded-3xl border border-[#E2EAE5] bg-white p-6 shadow-xl sm:p-8">
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-center gap-3">
          <GramReachFullLogo className="h-12" />
        </div>
        {isModal && onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sign in dialog"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-[#4A6156] hover:bg-[#EEF3F0]"
          >
            <X className="h-5 w-5" />
          </button>
        )}
      </div>

      {/* Step 1: Enter Mobile Number */}
      {step === 'phone' && (
        <div className="mt-6">
          <h3 className="font-display text-xl font-bold text-[#0F1F18]">
            Sign in to book &amp; track parcels
          </h3>
          <p className="mt-1 text-sm text-[#4A6156]">
            Verify your Indian mobile number via Firebase Phone OTP or sign in with Google.
          </p>

          <form onSubmit={handleSendOtp} className="mt-5 space-y-4">
            <div>
              <label
                htmlFor="grl-mobile-input"
                className="mb-1.5 block text-xs font-semibold text-[#23382E]"
              >
                Mobile Number
              </label>
              <div className="flex items-center overflow-hidden rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] focus-within:border-[#16A34A] focus-within:bg-white focus-within:ring-2 focus-within:ring-[#16A34A]/20">
                <span className="flex items-center gap-1.5 border-r border-[#D4E0D9] px-3.5 py-3 font-mono text-sm font-semibold text-[#064E3B]">
                  <Phone className="h-4 w-4 text-[#16A34A]" />
                  +91
                </span>
                <input
                  id="grl-mobile-input"
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  value={mobile}
                  onChange={(e) => setMobile(e.target.value.replace(/\D/g, '').slice(0, 10))}
                  placeholder="9876543210"
                  className="w-full bg-transparent px-3.5 py-3 font-mono text-sm text-[#0F1F18] outline-none placeholder:text-[#8CA096]"
                  required
                />
              </div>
            </div>

            <div ref={recaptchaContainerRef} />

            {error && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-relaxed text-amber-900">
                <p className="font-medium">{error}</p>
                {phoneConsoleHint && (
                  <p className="mt-1.5 text-[11px] text-amber-800">
                    Tip: In Firebase Console → Authentication → Sign-in method, enable <strong>Phone</strong> and add this preview host under Authorized domains.
                  </p>
                )}
              </div>
            )}

            <button
              type="submit"
              disabled={loading || mobile.length < 10}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#16A34A] px-5 text-sm font-bold text-white transition-colors hover:bg-[#15803D] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <span>{loading ? 'Sending OTP...' : 'Send Verification OTP'}</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          <div className="my-5 flex items-center gap-3">
            <div className="h-px flex-1 bg-[#E2EAE5]" />
            <span className="text-xs font-medium text-[#6C8277]">or continue instantly</span>
            <div className="h-px flex-1 bg-[#E2EAE5]" />
          </div>

          <button
            type="button"
            onClick={handleGoogleLogin}
            disabled={loading}
            className="flex min-h-[48px] w-full items-center justify-center gap-3 rounded-xl border border-[#D4E0D9] bg-white px-5 text-sm font-semibold text-[#0F1F18] transition-colors hover:bg-[#F7F9F8] disabled:opacity-50"
          >
            <svg className="h-5 w-5" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47a5.53 5.53 0 0 1-2.4 3.63v3.02h3.88c2.27-2.09 3.54-5.17 3.54-8.89Z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.08 7.94-2.91l-3.88-3.02c-1.08.72-2.45 1.16-4.06 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.11A12 12 0 0 0 12 24Z"
              />
              <path
                fill="#FBBC05"
                d="M5.28 14.27A7.21 7.21 0 0 1 4.9 12c0-.79.14-1.56.38-2.27V6.62H1.29A12 12 0 0 0 0 12c0 1.94.46 3.77 1.29 5.38l3.99-3.11Z"
              />
              <path
                fill="#EA4335"
                d="M12 4.77c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.29 6.62l3.99 3.11C6.23 6.88 8.88 4.77 12 4.77Z"
              />
            </svg>
            <span>Continue with Google</span>
          </button>

          <p className="mt-5 flex items-center justify-center gap-1.5 text-center text-xs text-[#6C8277]">
            <ShieldCheck className="h-4 w-4 text-[#16A34A]" />
            <span>Protected by Firebase Authentication</span>
          </p>
        </div>
      )}

      {/* Step 2: Verify 6-Digit SMS OTP */}
      {step === 'otp' && (
        <form onSubmit={handleVerifyOtp} className="mt-6 space-y-4">
          <div>
            <h3 className="font-display text-xl font-bold text-[#0F1F18]">Enter 6-digit OTP</h3>
            <p className="mt-1 text-sm text-[#4A6156]">
              Sent via SMS to <span className="font-mono font-semibold text-[#064E3B]">+91 {mobile}</span>
            </p>
          </div>

          <div>
            <label htmlFor="grl-otp-input" className="mb-1.5 block text-xs font-semibold text-[#23382E]">
              Verification Code
            </label>
            <div className="flex items-center overflow-hidden rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] focus-within:border-[#16A34A] focus-within:bg-white">
              <span className="px-3.5 text-[#16A34A]">
                <Lock className="h-4 w-4" />
              </span>
              <input
                id="grl-otp-input"
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="6-digit OTP"
                className="w-full bg-transparent px-2 py-3 font-mono text-base tracking-[0.3em] text-[#0F1F18] outline-none"
                required
              />
            </div>
          </div>

          {error && (
            <p className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">{error}</p>
          )}

          <button
            type="submit"
            disabled={loading || otp.length !== 6}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#16A34A] px-5 text-sm font-bold text-white transition-colors hover:bg-[#15803D] disabled:opacity-50"
          >
            <CheckCircle2 className="h-4 w-4" />
            <span>{loading ? 'Verifying...' : 'Verify & Continue'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setStep('phone');
              setOtp('');
              setError(null);
            }}
            className="min-h-[44px] w-full text-center text-xs font-semibold text-[#4A6156] hover:text-[#064E3B]"
          >
            Change mobile number
          </button>
        </form>
      )}

      {/* Step 3: Complete Customer Account */}
      {step === 'complete_profile' && (
        <form onSubmit={handleSaveProfile} className="mt-6 space-y-4">
          <div>
            <h3 className="font-display text-xl font-bold text-[#0F1F18]">
              Complete your customer profile
            </h3>
            <p className="mt-1 text-sm text-[#4A6156]">
              Used on pickup slips, delivery receipts, and shipment updates.
            </p>
          </div>

          <div>
            <label htmlFor="grl-fullname" className="mb-1.5 block text-xs font-semibold text-[#23382E]">
              Full Name *
            </label>
            <input
              id="grl-fullname"
              type="text"
              maxLength={100}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="e.g. Aarav Verma"
              className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3.5 py-3 text-sm text-[#0F1F18] outline-none focus:border-[#16A34A] focus:bg-white"
              required
            />
          </div>

          <div>
            <label htmlFor="grl-prof-mobile" className="mb-1.5 block text-xs font-semibold text-[#23382E]">
              10-Digit Mobile Number *
            </label>
            <div className="flex items-center overflow-hidden rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] focus-within:border-[#16A34A] focus-within:bg-white">
              <span className="border-r border-[#D4E0D9] px-3.5 py-3 font-mono text-sm font-semibold text-[#064E3B]">
                +91
              </span>
              <input
                id="grl-prof-mobile"
                type="tel"
                inputMode="numeric"
                maxLength={10}
                value={mobile.replace(/^\+?91/, '').replace(/\D/g, '').slice(0, 10)}
                onChange={(e) => setMobile(e.target.value.replace(/\D/g, '').slice(0, 10))}
                placeholder="9876543210"
                className="w-full bg-transparent px-3.5 py-3 font-mono text-sm text-[#0F1F18] outline-none"
                required
              />
            </div>
          </div>

          <div>
            <label htmlFor="grl-prof-email" className="mb-1.5 block text-xs font-semibold text-[#23382E]">
              Email (Optional)
            </label>
            <input
              id="grl-prof-email"
              type="email"
              maxLength={160}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="aarav@example.com"
              className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3.5 py-3 text-sm text-[#0F1F18] outline-none focus:border-[#16A34A] focus:bg-white"
            />
          </div>

          {error && (
            <p className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">{error}</p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#16A34A] px-5 text-sm font-bold text-white transition-colors hover:bg-[#15803D] disabled:opacity-50"
          >
            <span>{loading ? 'Saving...' : 'Save & Continue'}</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </form>
      )}
    </div>
  );

  if (isModal) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#022C22]/55 p-4 backdrop-blur-sm">
        {content}
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F7F9F8] p-4">
      {content}
    </div>
  );
}
