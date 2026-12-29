import { useEffect, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  CalendarCheck2,
  CheckCircle2,
  CloudCog,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
  Sparkles,
  User,
} from 'lucide-react';
import { getAuthRedirectUrl, isSupabaseConfigured, supabase } from '../lib/supabase';
import type { AuthScreen } from '../types/app';

interface AuthFlowProps {
  onContinueOfflineGuest?: () => void;
  initialScreen?: AuthScreen;
  onAuthNotice?: (kind: 'success' | 'info' | 'warning', text: string) => void;
}

export function BrandLogo({ size = 44 }: { size?: number }) {
  const pad = Math.round(size * 0.2);
  const gap = Math.max(3, Math.round(size * 0.1));
  return (
    <div
      className="brand-mark-modern"
      style={{
        width: size,
        height: size,
        padding: pad,
        gap,
        borderRadius: Math.round(size * 0.26),
      }}
      aria-hidden="true"
    >
      <span />
      <span />
      <span />
      <span />
    </div>
  );
}

export function SplashScreen() {
  return (
    <div className="splash-screen">
      <div className="splash-content">
        <BrandLogo size={68} />
        <h1>Timetable Studio</h1>
        <p>Smart conflict-free school &amp; college scheduler</p>
        <Loader2 className="spin splash-spinner" size={24} />
      </div>
    </div>
  );
}

export function AuthFlow({ initialScreen = 'welcome', onAuthNotice }: AuthFlowProps) {
  const [screen, setScreen] = useState<AuthScreen>(initialScreen);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [googleEnabled, setGoogleEnabled] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Check whether Google OAuth is actually enabled in Supabase before displaying the button
  useEffect(() => {
    const url = (import.meta.env.VITE_SUPABASE_URL ?? '').trim();
    const key = (import.meta.env.VITE_SUPABASE_ANON_KEY ?? '').trim();
    if (!isSupabaseConfigured || !url || !key) return;
    let active = true;
    void fetch(`${url}/auth/v1/settings`, { headers: { apikey: key } })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { external?: { google?: boolean } } | null) => {
        if (active && data?.external?.google === true) {
          setGoogleEnabled(true);
        }
      })
      .catch(() => {
        // Leave Google button hidden if offline or unreachable
      });
    return () => {
      active = false;
    };
  }, []);

  const switchScreen = (next: AuthScreen) => {
    setScreen(next);
    setError(null);
    setSuccessMsg(null);
  };

  const validateEmail = (val: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val.trim());

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    if (!validateEmail(email)) {
      setError('Please enter a valid email address.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    if (!supabase) {
      setError('Backend is not configured yet. Add your Supabase URL and Anon Key in .env.');
      return;
    }

    setBusy(true);
    try {
      const { error: authError } = await supabase.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });
      if (authError) throw authError;
      onAuthNotice?.('success', 'Welcome back to Timetable Studio!');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const handleRegister = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    if (fullName.trim().length < 2) {
      setError('Please enter your full name.');
      return;
    }
    if (!validateEmail(email)) {
      setError('Please enter a valid email address.');
      return;
    }
    if (password.length < 8) {
      setError('Use a strong password with at least 8 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    if (!supabase) {
      setError('Backend is not configured yet. Add your Supabase URL and Anon Key in .env.');
      return;
    }

    setBusy(true);
    try {
      const { data, error: signUpError } = await supabase.auth.signUp({
        email: email.trim().toLowerCase(),
        password,
        options: {
          emailRedirectTo: getAuthRedirectUrl(),
          data: {
            full_name: fullName.trim(),
          },
        },
      });
      if (signUpError) throw signUpError;

      if (data.session) {
        onAuthNotice?.('success', 'Account created! Welcome to Timetable Studio.');
      } else {
        setSuccessMsg(
          'Account created! Please check your email inbox and click the verification link to sign in.',
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const handleForgotPassword = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    if (!validateEmail(email)) {
      setError('Please enter your registered email address.');
      return;
    }
    if (!supabase) {
      setError('Backend is not configured yet. Add your Supabase URL and Anon Key in .env.');
      return;
    }

    setBusy(true);
    try {
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(
        email.trim().toLowerCase(),
        { redirectTo: getAuthRedirectUrl() },
      );
      if (resetError) throw resetError;
      setSuccessMsg(
        'Password reset link sent! Check your email inbox to set a new password.',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send reset email.');
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    if (!supabase) {
      setError('Backend is not configured yet. Add your Supabase URL and Anon Key in .env.');
      return;
    }
    setBusy(true);
    try {
      const { error: oauthError } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: getAuthRedirectUrl(),
        },
      });
      if (oauthError) throw oauthError;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google Sign-In failed.');
      setBusy(false);
    }
  };

  if (!isSupabaseConfigured) {
    return (
      <div className="auth-shell">
        <div className="auth-card">
          <div className="auth-brand-row">
            <BrandLogo size={46} />
            <div>
              <h2>Supabase Setup Required</h2>
              <p>Connect your real backend to enable secure authentication &amp; sync</p>
            </div>
          </div>

          <div className="setup-steps">
            <div className="setup-step">
              <CloudCog size={18} />
              <div>
                <strong>1. Create a free Supabase project</strong>
                <span>Go to supabase.com and create a project for Timetable Studio.</span>
              </div>
            </div>
            <div className="setup-step">
              <ShieldCheck size={18} />
              <div>
                <strong>2. Run the database schema</strong>
                <span>
                  Open <em>SQL Editor</em> and run <code>supabase/schema.sql</code> to create{' '}
                  <code>profiles</code>, <code>timetables</code>, <code>notifications</code>, RLS
                  policies, and avatar storage.
                </span>
              </div>
            </div>
            <div className="setup-step">
              <Lock size={18} />
              <div>
                <strong>3. Add public keys to .env</strong>
                <span>
                  Copy <code>.env.example</code> to <code>.env</code> and fill in{' '}
                  <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> (never use
                  the service_role key).
                </span>
              </div>
            </div>
          </div>

          <p className="auth-footnote">
            Authentication is never faked or hardcoded — rebuild or reload after adding your
            Supabase credentials to sign in securely.
          </p>
        </div>
      </div>
    );
  }

  // WELCOME SCREEN
  if (screen === 'welcome') {
    return (
      <div className="auth-shell welcome-shell">
        <div className="welcome-card">
          <div className="welcome-hero">
            <BrandLogo size={64} />
            <span className="pill-badge">Android &amp; Web App</span>
            <h1>Timetable Studio</h1>
            <p>
              Build conflict-free school and college timetables in seconds, balance staff workloads,
              and sync every schedule securely across your devices.
            </p>
          </div>

          <div className="welcome-features">
            <div className="welcome-feature">
              <div className="wf-icon">
                <CalendarCheck2 size={20} />
              </div>
              <div>
                <strong>Zero-Overlap Scheduling</strong>
                <span>Automatic teacher &amp; class conflict verification</span>
              </div>
            </div>
            <div className="welcome-feature">
              <div className="wf-icon">
                <Sparkles size={20} />
              </div>
              <div>
                <strong>Min/Max Workload Limits</strong>
                <span>Smart free-period &amp; staff count optimization</span>
              </div>
            </div>
            <div className="welcome-feature">
              <div className="wf-icon">
                <ShieldCheck size={20} />
              </div>
              <div>
                <strong>Private Cloud Sync</strong>
                <span>Your timetables belong only to your account</span>
              </div>
            </div>
          </div>

          <div className="welcome-actions">
            <button
              type="button"
              className="btn btn-primary btn-lg btn-block"
              onClick={() => switchScreen('register')}
            >
              Get Started — Create Account
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-lg btn-block"
              onClick={() => switchScreen('login')}
            >
              I Already Have an Account
            </button>
          </div>
        </div>
      </div>
    );
  }

  // LOGIN / REGISTER / FORGOT
  return (
    <div className="auth-shell">
      <div className="auth-card">
        <button
          type="button"
          className="auth-back"
          onClick={() => switchScreen(screen === 'forgot' ? 'login' : 'welcome')}
        >
          <ArrowLeft size={18} />
          <span>Back</span>
        </button>

        <div className="auth-brand-row">
          <BrandLogo size={44} />
          <div>
            <h2>
              {screen === 'login'
                ? 'Welcome back'
                : screen === 'register'
                  ? 'Create account'
                  : 'Reset password'}
            </h2>
            <p>
              {screen === 'login'
                ? 'Sign in to access your saved timetables'
                : screen === 'register'
                  ? 'Start building conflict-free schedules'
                  : 'We will email you a secure reset link'}
            </p>
          </div>
        </div>

        {error && <div className="auth-alert auth-alert-error">{error}</div>}
        {successMsg && (
          <div className="auth-alert auth-alert-success">
            <CheckCircle2 size={18} />
            <span>{successMsg}</span>
          </div>
        )}

        <form
          onSubmit={
            screen === 'login'
              ? handleLogin
              : screen === 'register'
                ? handleRegister
                : handleForgotPassword
          }
          className="auth-form"
          noValidate
        >
          {screen === 'register' && (
            <div className="form-group">
              <label htmlFor="auth-name">Full Name</label>
              <div className="input-with-icon">
                <User size={18} className="input-icon" />
                <input
                  id="auth-name"
                  type="text"
                  autoComplete="name"
                  placeholder="Enter your full name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  disabled={busy}
                />
              </div>
            </div>
          )}

          <div className="form-group">
            <label htmlFor="auth-email">Email Address</label>
            <div className="input-with-icon">
              <Mail size={18} className="input-icon" />
              <input
                id="auth-email"
                type="email"
                autoComplete="email"
                inputMode="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={busy}
              />
            </div>
          </div>

          {screen !== 'forgot' && (
            <div className="form-group">
              <label htmlFor="auth-password">Password</label>
              <div className="input-with-icon">
                <Lock size={18} className="input-icon" />
                <input
                  id="auth-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={screen === 'login' ? 'current-password' : 'new-password'}
                  placeholder={screen === 'login' ? 'Enter password' : 'Minimum 8 characters'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={busy}
                />
                <button
                  type="button"
                  className="password-toggle"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>
          )}

          {screen === 'register' && (
            <div className="form-group">
              <label htmlFor="auth-confirm-password">Confirm Password</label>
              <div className="input-with-icon">
                <Lock size={18} className="input-icon" />
                <input
                  id="auth-confirm-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  placeholder="Re-enter your password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  disabled={busy}
                />
              </div>
            </div>
          )}

          {screen === 'login' && (
            <div className="auth-inline-row">
              <button
                type="button"
                className="link-btn"
                onClick={() => switchScreen('forgot')}
              >
                Forgot password?
              </button>
            </div>
          )}

          <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={busy}>
            {busy ? (
              <>
                <Loader2 size={18} className="spin" />
                <span>Please wait...</span>
              </>
            ) : screen === 'login' ? (
              'Sign In'
            ) : screen === 'register' ? (
              'Create Account'
            ) : (
              'Send Reset Link'
            )}
          </button>
        </form>

        {screen !== 'forgot' && googleEnabled && (
          <>
            <div className="auth-divider">
              <span>or continue with</span>
            </div>
            <button
              type="button"
              className="btn btn-secondary btn-lg btn-block google-btn"
              onClick={handleGoogleSignIn}
              disabled={busy}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
                />
              </svg>
              <span>Continue with Google</span>
            </button>
          </>
        )}

        <p className="auth-switch">
          {screen === 'login' ? (
            <>
              Don&apos;t have an account?{' '}
              <button type="button" className="link-btn" onClick={() => switchScreen('register')}>
                Sign up
              </button>
            </>
          ) : (
            <>
              Already have an account?{' '}
              <button type="button" className="link-btn" onClick={() => switchScreen('login')}>
                Sign in
              </button>
            </>
          )}
        </p>
      </div>
    </div>
  );
}
