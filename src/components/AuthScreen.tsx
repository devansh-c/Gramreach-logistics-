import React, { useEffect, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  updateProfile,
} from 'firebase/auth';
import {
  ArrowRight,
  Eye,
  EyeOff,
  Lock,
  Mail,
  Phone,
  ShieldCheck,
  User as UserIcon,
  X,
} from 'lucide-react';
import { auth } from '../lib/firebase';
import { upsertCustomerProfile } from '../lib/firestoreService';
import { useApp } from '../context/AppContext';
import { GramReachFullLogo } from './BrandMark';

interface AuthScreenProps {
  isModal?: boolean;
  onClose?: () => void;
}

export function AuthScreen({ isModal = false, onClose }: AuthScreenProps) {
  const { user, profile, refreshProfile, showToast } = useApp();

  const [mode, setMode] = useState<'login' | 'register' | 'complete_profile'>('login');
  const [fullName, setFullName] = useState('');
  const [mobile, setMobile] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  useEffect(() => {
    if (user && profile && (!profile.mobile || profile.mobile.length < 10)) {
      setFullName(profile.fullName || user.displayName || '');
      setEmail(profile.email || user.email || '');
      setMode('complete_profile');
    }
  }, [user, profile]);

  const mapAuthError = (err: unknown): string => {
    const code = (err as { code?: string })?.code || '';
    switch (code) {
      case 'auth/invalid-email':
        return 'Please enter a valid email address.';
      case 'auth/user-not-found':
      case 'auth/wrong-password':
      case 'auth/invalid-credential':
        return 'Incorrect email or password. Please check your credentials and try again.';
      case 'auth/email-already-in-use':
        return 'An account with this email already exists. Please switch to Login.';
      case 'auth/weak-password':
        return 'Password should be at least 6 characters long.';
      case 'auth/too-many-requests':
        return 'Too many attempts. Please wait a moment and try again.';
      case 'auth/operation-not-allowed':
        return 'Email/Password sign-in is not enabled yet in Firebase Console. Go to Firebase Console → Authentication → Sign-in method → enable Email/Password.';
      default:
        return err instanceof Error ? err.message : 'Authentication failed. Please try again.';
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setError('Please enter a valid email address.');
      return;
    }
    if (password.length < 6) {
      setError('Please enter your password (at least 6 characters).');
      return;
    }

    setLoading(true);
    try {
      const cred = await signInWithEmailAndPassword(auth, cleanEmail, password);
      showToast(`Welcome back, ${cred.user.displayName || 'Customer'}!`, 'success');
      onClose?.();
    } catch (err) {
      setError(mapAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);

    const cleanName = fullName.trim();
    const digits = mobile.replace(/\D/g, '').slice(-10);
    const cleanEmail = email.trim().toLowerCase();

    if (cleanName.length < 2) {
      setError('Please enter your full name (at least 2 characters).');
      return;
    }
    if (!/^[6-9]\d{9}$/.test(digits)) {
      setError('Please enter a valid 10-digit Indian mobile number.');
      return;
    }
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setError('Please enter a valid email address.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    setLoading(true);
    try {
      const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
      await updateProfile(cred.user, { displayName: cleanName }).catch(() => undefined);
      await upsertCustomerProfile(cred.user.uid, {
        fullName: cleanName,
        mobile: `+91${digits}`,
        email: cleanEmail,
        photoUrl: '',
        notificationsEnabled: true,
      });
      // Send verification link in background without blocking customer checkout
      sendEmailVerification(cred.user).catch(() => undefined);
      await refreshProfile();
      showToast('Account created successfully!', 'success');
      onClose?.();
    } catch (err) {
      setError(mapAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = async () => {
    setError(null);
    setInfoMessage(null);
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setError('Enter your registered email address first to receive a password reset link.');
      return;
    }
    setLoading(true);
    try {
      await sendPasswordResetEmail(auth, cleanEmail);
      setInfoMessage(`Password reset link sent to ${cleanEmail}. Please check your inbox.`);
    } catch (err) {
      setError(mapAuthError(err));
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
        email: (email || auth.currentUser.email || '').trim(),
        photoUrl: '',
      });
      await refreshProfile();
      showToast('Customer profile updated!', 'success');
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

      {mode !== 'complete_profile' && (
        <>
          {/* Login / Register Mode Switcher */}
          <div className="mt-6 grid grid-cols-2 gap-1.5 rounded-2xl border border-[#E2EAE5] bg-[#F7F9F8] p-1">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
                setInfoMessage(null);
              }}
              className={`min-h-[42px] rounded-xl text-sm font-bold transition-colors ${
                mode === 'login'
                  ? 'bg-[#064E3B] text-white shadow-sm'
                  : 'text-[#4A6156] hover:text-[#064E3B]'
              }`}
            >
              Login
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError(null);
                setInfoMessage(null);
              }}
              className={`min-h-[42px] rounded-xl text-sm font-bold transition-colors ${
                mode === 'register'
                  ? 'bg-[#064E3B] text-white shadow-sm'
                  : 'text-[#4A6156] hover:text-[#064E3B]'
              }`}
            >
              Register
            </button>
          </div>

          {/* Email Login Form */}
          {mode === 'login' && (
            <form onSubmit={handleLogin} className="mt-5 space-y-4">
              <div>
                <h3 className="font-display text-xl font-bold text-[#0F1F18]">
                  Welcome back
                </h3>
                <p className="mt-1 text-sm text-[#4A6156]">
                  Sign in with your email and password to book and track parcels.
                </p>
              </div>

              <div>
                <label
                  htmlFor="grl-login-email"
                  className="mb-1.5 block text-xs font-semibold text-[#23382E]"
                >
                  Email Address
                </label>
                <div className="flex items-center overflow-hidden rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] focus-within:border-[#16A34A] focus-within:bg-white focus-within:ring-2 focus-within:ring-[#16A34A]/20">
                  <span className="pl-3.5 text-[#16A34A]">
                    <Mail className="h-4 w-4" />
                  </span>
                  <input
                    id="grl-login-email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full bg-transparent px-3 py-3 text-sm text-[#0F1F18] outline-none placeholder:text-[#8CA096]"
                    required
                  />
                </div>
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label
                    htmlFor="grl-login-password"
                    className="block text-xs font-semibold text-[#23382E]"
                  >
                    Password
                  </label>
                  <button
                    type="button"
                    onClick={handleForgotPassword}
                    disabled={loading}
                    className="text-xs font-semibold text-[#16A34A] hover:text-[#15803D]"
                  >
                    Forgot password?
                  </button>
                </div>
                <div className="flex items-center overflow-hidden rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] focus-within:border-[#16A34A] focus-within:bg-white focus-within:ring-2 focus-within:ring-[#16A34A]/20">
                  <span className="pl-3.5 text-[#16A34A]">
                    <Lock className="h-4 w-4" />
                  </span>
                  <input
                    id="grl-login-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full bg-transparent px-3 py-3 text-sm text-[#0F1F18] outline-none placeholder:text-[#8CA096]"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="px-3 text-[#6C8277] hover:text-[#064E3B]"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {error && (
                <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs leading-relaxed text-red-900">
                  {error}
                </div>
              )}

              {infoMessage && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs leading-relaxed text-emerald-900">
                  {infoMessage}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#16A34A] px-5 text-sm font-bold text-white transition-colors hover:bg-[#15803D] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <span>{loading ? 'Signing in...' : 'Login with Email'}</span>
                <ArrowRight className="h-4 w-4" />
              </button>

              <p className="text-center text-xs text-[#52685D]">
                New to GramReach Logistics?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setMode('register');
                    setError(null);
                    setInfoMessage(null);
                  }}
                  className="font-bold text-[#064E3B] underline"
                >
                  Create an account
                </button>
              </p>
            </form>
          )}

          {/* Email Register Form */}
          {mode === 'register' && (
            <form onSubmit={handleRegister} className="mt-5 space-y-3.5">
              <div>
                <h3 className="font-display text-xl font-bold text-[#0F1F18]">
                  Create your account
                </h3>
                <p className="mt-1 text-sm text-[#4A6156]">
                  Register with your email to book parcels and download instant receipts.
                </p>
              </div>

              <div>
                <label
                  htmlFor="grl-reg-name"
                  className="mb-1 block text-xs font-semibold text-[#23382E]"
                >
                  Full Name *
                </label>
                <div className="flex items-center overflow-hidden rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] focus-within:border-[#16A34A] focus-within:bg-white">
                  <span className="pl-3.5 text-[#16A34A]">
                    <UserIcon className="h-4 w-4" />
                  </span>
                  <input
                    id="grl-reg-name"
                    type="text"
                    maxLength={100}
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="e.g. Aarav Verma"
                    className="w-full bg-transparent px-3 py-2.5 text-sm text-[#0F1F18] outline-none placeholder:text-[#8CA096]"
                    required
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="grl-reg-mobile"
                  className="mb-1 block text-xs font-semibold text-[#23382E]"
                >
                  Mobile Number *
                </label>
                <div className="flex items-center overflow-hidden rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] focus-within:border-[#16A34A] focus-within:bg-white">
                  <span className="flex items-center gap-1 border-r border-[#D4E0D9] px-3 py-2.5 font-mono text-xs font-semibold text-[#064E3B]">
                    <Phone className="h-3.5 w-3.5 text-[#16A34A]" />
                    +91
                  </span>
                  <input
                    id="grl-reg-mobile"
                    type="tel"
                    inputMode="numeric"
                    maxLength={10}
                    value={mobile.replace(/\D/g, '').slice(0, 10)}
                    onChange={(e) => setMobile(e.target.value.replace(/\D/g, '').slice(0, 10))}
                    placeholder="9876543210"
                    className="w-full bg-transparent px-3 py-2.5 font-mono text-sm text-[#0F1F18] outline-none placeholder:text-[#8CA096]"
                    required
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="grl-reg-email"
                  className="mb-1 block text-xs font-semibold text-[#23382E]"
                >
                  Email Address *
                </label>
                <div className="flex items-center overflow-hidden rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] focus-within:border-[#16A34A] focus-within:bg-white">
                  <span className="pl-3.5 text-[#16A34A]">
                    <Mail className="h-4 w-4" />
                  </span>
                  <input
                    id="grl-reg-email"
                    type="email"
                    autoComplete="email"
                    maxLength={160}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full bg-transparent px-3 py-2.5 text-sm text-[#0F1F18] outline-none placeholder:text-[#8CA096]"
                    required
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="grl-reg-password"
                  className="mb-1 block text-xs font-semibold text-[#23382E]"
                >
                  Password * (min. 6 characters)
                </label>
                <div className="flex items-center overflow-hidden rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] focus-within:border-[#16A34A] focus-within:bg-white">
                  <span className="pl-3.5 text-[#16A34A]">
                    <Lock className="h-4 w-4" />
                  </span>
                  <input
                    id="grl-reg-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Create a secure password"
                    className="w-full bg-transparent px-3 py-2.5 text-sm text-[#0F1F18] outline-none placeholder:text-[#8CA096]"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="px-3 text-[#6C8277] hover:text-[#064E3B]"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {error && (
                <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs leading-relaxed text-red-900">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#16A34A] px-5 text-sm font-bold text-white transition-colors hover:bg-[#15803D] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <span>{loading ? 'Creating Account...' : 'Register Account'}</span>
                <ArrowRight className="h-4 w-4" />
              </button>

              <p className="text-center text-xs text-[#52685D]">
                Already have an account?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setError(null);
                    setInfoMessage(null);
                  }}
                  className="font-bold text-[#064E3B] underline"
                >
                  Login here
                </button>
              </p>
            </form>
          )}

          <p className="mt-5 flex items-center justify-center gap-1.5 text-center text-xs text-[#6C8277]">
            <ShieldCheck className="h-4 w-4 text-[#16A34A]" />
            <span>Secured with Email &amp; Password Authentication</span>
          </p>
        </>
      )}

      {/* Fallback Complete Profile (for legacy accounts missing mobile number) */}
      {mode === 'complete_profile' && (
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
      <div className="fixed inset-0 z-50 overflow-y-auto bg-[#022C22]/55 p-4 backdrop-blur-sm">
        <div className="flex min-h-full items-start justify-center py-4 sm:items-center">
          {content}
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-start justify-center bg-[#F7F9F8] p-4 py-8 sm:items-center">
      {content}
    </div>
  );
}
