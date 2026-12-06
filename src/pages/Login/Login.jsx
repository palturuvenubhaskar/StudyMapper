import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  Eye,
  EyeOff,
  Flame,
  Lock,
  Mail,
  Phone,
  Play,
  ShieldCheck,
  WifiOff,
} from 'lucide-react';
import { useAuth } from '../../context/authState';
import { useToast } from '../../components/ToastProvider/toastContext';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import {
  ModalityTileIcon,
  StudyMapperAvatarSvg,
} from '../../components/StudyMapperArt/StudyMapperArt';
import './Login.css';

export default function Login() {
  const [activeTab, setActiveTab] = useState('email'); // 'email' or 'mobile'
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Email states
  const [isRegistering, setIsRegistering] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Mobile states
  const [countryCode, setCountryCode] = useState('+91');
  const [mobile, setMobile] = useState('');
  const [otp, setOtp] = useState('');
  const [showOtp, setShowOtp] = useState(false);
  const [confirmationResult, setConfirmationResult] = useState(null);

  const {
    loginWithGoogle,
    loginWithEmail,
    registerWithEmail,
    sendPhoneOtp,
    verifyPhoneOtp,
  } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();

  useDocumentTitle(isRegistering && activeTab === 'email' ? 'Create Account' : 'Sign In');

  const switchTab = (tab) => {
    setActiveTab(tab);
    setErrorMsg('');
  };

  const toggleRegisterMode = () => {
    setIsRegistering((prev) => !prev);
    setErrorMsg('');
  };

  const handleEmailAuth = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    if (!email || !password) {
      const msg = 'Please enter both your email address and password.';
      setErrorMsg(msg);
      toast(msg, 'error');
      return;
    }

    setIsLoading(true);
    try {
      if (isRegistering) {
        await registerWithEmail(email, password);
        toast('Account created successfully!', 'success');
      } else {
        await loginWithEmail(email, password);
        toast('Logged in successfully!', 'success');
      }
      navigate('/dashboard');
    } catch (error) {
      console.error(error);
      const msg = error.message || 'Authentication failed. Check your credentials and try again.';
      setErrorMsg(msg);
      toast(msg, 'error');
    } finally {
      setIsLoading(false);
    }
  };

  const handleSendOtp = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    if (!mobile) {
      const msg = 'Please enter your mobile number.';
      setErrorMsg(msg);
      toast(msg, 'error');
      return;
    }

    setIsLoading(true);
    try {
      const cleanMobile = mobile.replace(/\D/g, '');
      const formattedNumber = `${countryCode}${cleanMobile}`;
      const result = await sendPhoneOtp(formattedNumber, 'recaptcha-container');
      setConfirmationResult(result);
      setShowOtp(true);
      toast('OTP sent successfully!', 'success');
    } catch (error) {
      console.error(error);
      const msg = error.message || 'Failed to send OTP. Check the number and try again.';
      setErrorMsg(msg);
      toast(msg, 'error');
    } finally {
      setIsLoading(false);
    }
  };

  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    if (!otp) {
      const msg = 'Please enter the 6-digit verification code.';
      setErrorMsg(msg);
      toast(msg, 'error');
      return;
    }

    setIsLoading(true);
    try {
      await verifyPhoneOtp(confirmationResult, otp);
      toast('Logged in successfully!', 'success');
      navigate('/dashboard');
    } catch (error) {
      console.error(error);
      const msg = error.message || 'Invalid verification code. Please check and try again.';
      setErrorMsg(msg);
      toast(msg, 'error');
    } finally {
      setIsLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    setErrorMsg('');
    setIsLoading(true);
    try {
      await loginWithGoogle();
      toast('Logged in with Google!', 'success');
      navigate('/dashboard');
    } catch (error) {
      console.error(error);
      const msg = error.message || 'Failed to sign in with Google. Please try again.';
      setErrorMsg(msg);
      toast(msg, 'error');
    } finally {
      setIsLoading(false);
    }
  };

  const cardTitle =
    activeTab === 'mobile' && showOtp
      ? 'Verify your number'
      : isRegistering && activeTab === 'email'
        ? 'Create your account'
        : 'Welcome back';

  const cardSubtitle =
    activeTab === 'mobile' && showOtp
      ? `Enter the 6-digit code sent to ${countryCode} ${mobile}.`
      : isRegistering && activeTab === 'email'
        ? 'Start building your study map across devices.'
        : 'Sign in to pick up your study map and progress.';

  return (
    <div className="login-scroll">
      <div className="login-page">
        <div className="lg-ambient-glow" aria-hidden="true" />

        <header className="lg-header">
          <div className="lg-header-inner">
            <button
              type="button"
              className="lg-brand"
              onClick={() => navigate('/')}
              aria-label="StudyMapper home"
            >
              <span className="lg-brand-mark" aria-hidden="true">
                <StudyMapperAvatarSvg size={32} />
              </span>
              <span className="lg-brand-name">StudyMapper</span>
            </button>

            <div className="lg-header-actions">
              <button
                type="button"
                className="lg-btn lg-btn-ghost"
                onClick={() => navigate('/')}
              >
                <ArrowLeft size={15} aria-hidden="true" />
                <span>Home</span>
              </button>
              <button
                type="button"
                className="lg-btn lg-btn-outline"
                onClick={() => navigate('/dashboard')}
              >
                <span>Open workspace</span>
                <ArrowRight size={15} aria-hidden="true" />
              </button>
            </div>
          </div>
        </header>

        <main className="lg-stage">
          {/* Editorial Left Showcase — aligned to Landing hero & StudyMapper craft */}
          <section className="lg-showcase" aria-label="StudyMapper workspace overview">
            <h1 className="lg-headline">
              {isRegistering && activeTab === 'email' ? (
                <>
                  Start mapping
                  <br />
                  <em>your semester</em>
                </>
              ) : (
                <>
                  Pick up where
                  <br />
                  <em>you left off</em>
                </>
              )}
            </h1>

            <p className="lg-showcase-sub">
              Turn any syllabus into AI notes, spaced-repetition flashcards, mock exams, and an
              adaptive weekly plan — saved locally first, synced whenever you sign in.
            </p>

            <div className="lg-preview-stage" aria-hidden="true">
              <div className="lg-preview-window">
                <div className="lg-preview-bar">
                  <span className="lg-preview-dots">
                    <i />
                    <i />
                    <i />
                  </span>
                  <span className="lg-preview-url">studymapper.app/dashboard</span>
                  <span className="lg-preview-pill">
                    <Check size={11} /> Offline ready
                  </span>
                </div>

                <div className="lg-preview-body">
                  <div className="lg-preview-head">
                    <div>
                      <span className="lg-preview-label">Active study map</span>
                      <strong>Operating Systems</strong>
                    </div>
                    <span className="lg-preview-pct-badge">68% mapped</span>
                  </div>

                  <div className="lg-preview-progress">
                    <span style={{ width: '68%' }} />
                  </div>

                  <div className="lg-preview-units">
                    <div className="lg-unit is-done">
                      <span className="lg-unit-icon">
                        <Check size={11} />
                      </span>
                      <div className="lg-unit-copy">
                        <strong>Unit 1 · Foundations</strong>
                        <small>8 of 8 topics studied</small>
                      </div>
                      <span className="lg-unit-pct">100%</span>
                    </div>

                    <div className="lg-unit is-active">
                      <span className="lg-unit-icon">
                        <Play size={10} />
                      </span>
                      <div className="lg-unit-copy">
                        <strong>Unit 2 · Processes &amp; threads</strong>
                        <small>5 of 7 topics studied</small>
                      </div>
                      <span className="lg-unit-pct">72%</span>
                    </div>

                    <div className="lg-unit">
                      <span className="lg-unit-icon">
                        <BookOpen size={11} />
                      </span>
                      <div className="lg-unit-copy">
                        <strong>Unit 3 · Deadlocks</strong>
                        <small>2 of 6 topics studied</small>
                      </div>
                      <span className="lg-unit-pct">35%</span>
                    </div>
                  </div>

                  <div className="lg-modality-strip">
                    <span className="lg-modality-chip">
                      <ModalityTileIcon kind="notes" size={22} />
                      AI Notes
                    </span>
                    <span className="lg-modality-chip">
                      <ModalityTileIcon kind="flashcards" size={22} />
                      SM-2 Cards
                    </span>
                    <span className="lg-modality-chip">
                      <ModalityTileIcon kind="banks" size={22} />
                      Mock Exams
                    </span>
                    <span className="lg-modality-chip">
                      <ModalityTileIcon kind="planner" size={22} />
                      Study Plan
                    </span>
                  </div>
                </div>
              </div>

              <div className="lg-float-flash">
                <div className="lg-float-top">
                  <span className="lg-float-tag">Flashcard · SM-2</span>
                  <span className="lg-float-streak">
                    <Flame size={11} /> Active recall
                  </span>
                </div>
                <p className="lg-float-question">What breaks a circular wait condition?</p>
                <div className="lg-float-actions">
                  <span>Again</span>
                  <span className="is-good">Good</span>
                  <span>Easy</span>
                </div>
              </div>
            </div>

            <p className="lg-micro-list">
              <span>
                <Check size={13} aria-hidden="true" /> Free to start
              </span>
              <i aria-hidden="true" />
              <span>
                <Check size={13} aria-hidden="true" /> Local IndexedDB storage
              </span>
              <i aria-hidden="true" />
              <span>
                <Check size={13} aria-hidden="true" /> Works offline
              </span>
            </p>
          </section>

          {/* Right Auth Card — StudyMapper Tactile Paper Card */}
          <section className="lg-auth-col" aria-label="Authentication">
            <div className="lg-auth-card">
              <div className="lg-card-head">
                <div className="lg-card-avatar" aria-hidden="true">
                  <StudyMapperAvatarSvg size={44} />
                </div>
                <div>
                  <h2>{cardTitle}</h2>
                  <p>{cardSubtitle}</p>
                </div>
              </div>

              <button
                className="lg-social-btn"
                onClick={handleGoogleLogin}
                type="button"
                disabled={isLoading}
              >
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg"
                  aria-hidden="true"
                >
                  <path
                    d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                    fill="#4285F4"
                  />
                  <path
                    d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                    fill="#34A853"
                  />
                  <path
                    d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                    fill="#FBBC05"
                  />
                  <path
                    d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                    fill="#EA4335"
                  />
                </svg>
                <span>Continue with Google</span>
              </button>

              <div className="lg-divider">
                <span>or continue with</span>
              </div>

              <div className="lg-tabs" role="tablist" aria-label="Sign in method">
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'email'}
                  className={`lg-tab-btn ${activeTab === 'email' ? 'is-active' : ''}`}
                  onClick={() => switchTab('email')}
                >
                  Email
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'mobile'}
                  className={`lg-tab-btn ${activeTab === 'mobile' ? 'is-active' : ''}`}
                  onClick={() => switchTab('mobile')}
                >
                  Mobile Number
                </button>
              </div>

              {errorMsg && (
                <div className="lg-error-alert" role="alert">
                  <AlertCircle size={16} aria-hidden="true" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {activeTab === 'email' && (
                <form className="lg-form" onSubmit={handleEmailAuth} noValidate>
                  <div className="lg-field">
                    <label htmlFor="login-email">Email Address</label>
                    <div className="lg-input-wrap">
                      <Mail size={17} aria-hidden="true" />
                      <input
                        id="login-email"
                        name="email"
                        type="email"
                        placeholder="you@example.com"
                        autoComplete="email"
                        spellCheck={false}
                        value={email}
                        onChange={(e) => {
                          setEmail(e.target.value);
                          if (errorMsg) setErrorMsg('');
                        }}
                        required
                      />
                    </div>
                  </div>

                  <div className="lg-field">
                    <div className="lg-field-label-row">
                      <label htmlFor="login-password">Password</label>
                      {!isRegistering && (
                        <button
                          type="button"
                          className="lg-inline-link"
                          onClick={() => navigate('/forgot-password')}
                        >
                          Forgot password?
                        </button>
                      )}
                    </div>
                    <div className="lg-input-wrap">
                      <Lock size={17} aria-hidden="true" />
                      <input
                        id="login-password"
                        name="password"
                        type={showPassword ? 'text' : 'password'}
                        placeholder="••••••••"
                        autoComplete={isRegistering ? 'new-password' : 'current-password'}
                        value={password}
                        onChange={(e) => {
                          setPassword(e.target.value);
                          if (errorMsg) setErrorMsg('');
                        }}
                        required
                        minLength={6}
                        className="has-trailing-btn"
                      />
                      <button
                        type="button"
                        className="lg-password-toggle"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                      >
                        {showPassword ? (
                          <EyeOff size={17} aria-hidden="true" />
                        ) : (
                          <Eye size={17} aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  </div>

                  <button type="submit" className="lg-submit-btn" disabled={isLoading}>
                    <span>
                      {isLoading
                        ? 'Please wait…'
                        : isRegistering
                          ? 'Create Account'
                          : 'Sign In'}
                    </span>
                    <ArrowRight size={17} aria-hidden="true" />
                  </button>

                  <button
                    type="button"
                    className="lg-mode-switch"
                    onClick={toggleRegisterMode}
                    disabled={isLoading}
                  >
                    {isRegistering
                      ? 'Already have an account? Sign in'
                      : 'Need an account? Create one'}
                  </button>
                </form>
              )}

              {activeTab === 'mobile' && !showOtp && (
                <form className="lg-form" onSubmit={handleSendOtp} noValidate>
                  <div className="lg-field">
                    <label htmlFor="login-mobile">Mobile Number</label>
                    <div className="lg-input-wrap lg-phone-group">
                      <Phone size={17} aria-hidden="true" />
                      <select
                        value={countryCode}
                        onChange={(e) => setCountryCode(e.target.value)}
                        className="lg-country-select"
                        aria-label="Country code"
                      >
                        <option value="+91">+91 (IN)</option>
                        <option value="+1">+1 (US/CA)</option>
                        <option value="+44">+44 (UK)</option>
                        <option value="+61">+61 (AU)</option>
                      </select>
                      <input
                        id="login-mobile"
                        name="tel"
                        type="tel"
                        inputMode="tel"
                        autoComplete="tel"
                        placeholder="98765 43210"
                        value={mobile}
                        onChange={(e) => {
                          setMobile(e.target.value);
                          if (errorMsg) setErrorMsg('');
                        }}
                        required
                      />
                    </div>
                  </div>

                  <div id="recaptcha-container" className="lg-recaptcha" />

                  <button type="submit" className="lg-submit-btn" disabled={isLoading}>
                    <span>{isLoading ? 'Sending…' : 'Send OTP'}</span>
                    <ArrowRight size={17} aria-hidden="true" />
                  </button>
                </form>
              )}

              {activeTab === 'mobile' && showOtp && (
                <form className="lg-form" onSubmit={handleVerifyOtp} noValidate>
                  <div className="lg-field">
                    <label htmlFor="login-otp">6-digit OTP</label>
                    <div className="lg-input-wrap">
                      <ShieldCheck size={17} aria-hidden="true" />
                      <input
                        id="login-otp"
                        name="otp"
                        type="text"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        maxLength={6}
                        placeholder="123456"
                        value={otp}
                        onChange={(e) => {
                          setOtp(e.target.value);
                          if (errorMsg) setErrorMsg('');
                        }}
                        required
                      />
                    </div>
                  </div>

                  <button type="submit" className="lg-submit-btn" disabled={isLoading}>
                    <span>{isLoading ? 'Verifying…' : 'Verify & Sign In'}</span>
                    <ArrowRight size={17} aria-hidden="true" />
                  </button>

                  <button
                    type="button"
                    className="lg-mode-switch"
                    onClick={() => {
                      setShowOtp(false);
                      setErrorMsg('');
                    }}
                    disabled={isLoading}
                  >
                    Change phone number
                  </button>
                </form>
              )}

              <div className="lg-card-footer">
                <span className="lg-offline-note">
                  <WifiOff size={14} aria-hidden="true" />
                  No account required
                </span>
                <button
                  type="button"
                  className="lg-offline-link"
                  onClick={() => navigate('/dashboard')}
                >
                  Continue offline <ArrowRight size={14} aria-hidden="true" />
                </button>
              </div>
            </div>
          </section>
        </main>
      </div>
    </div>
  );
}
