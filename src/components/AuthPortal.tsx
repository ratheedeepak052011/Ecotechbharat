import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  HardHat,
  KeyRound,
  Moon,
  ShieldCheck,
  Smartphone,
  Sun,
  Users,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import type { AuthSession, City, UserRole } from '../types.ts';
import { PWAInstallButton } from './PWAControls.tsx';

interface AuthPortalProps {
  cities: City[];
  darkMode: boolean;
  onToggleDark: () => void;
  onAuthenticated: (session: AuthSession) => void;
}

interface AdminStatusResponse {
  claimed: boolean;
  envConfigured: boolean;
  adminEmailHint?: string;
}

export const AuthPortal: React.FC<AuthPortalProps> = ({
  cities,
  darkMode,
  onToggleDark,
  onAuthenticated,
}) => {
  const [portal, setPortal] = useState<UserRole>('admin');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Admin state
  const [adminStatus, setAdminStatus] = useState<AdminStatusResponse | null>(null);
  const [adminName, setAdminName] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [showAdminPass, setShowAdminPass] = useState(false);

  // Citizen OTP state
  const [citizenPhone, setCitizenPhone] = useState('');
  const [citizenName, setCitizenName] = useState('');
  const [citizenCityId, setCitizenCityId] = useState<number>(cities[0]?.id || 1);
  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [previewOtp, setPreviewOtp] = useState<string | null>(null);

  // Staff state
  const [staffMode, setStaffMode] = useState<'login' | 'register'>('login');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffPassword, setStaffPassword] = useState('');
  const [staffName, setStaffName] = useState('');
  const [staffPhone, setStaffPhone] = useState('');
  const [staffEmployeeId, setStaffEmployeeId] = useState('');
  const [staffZone, setStaffZone] = useState('Connaught Place');
  const [staffCityId, setStaffCityId] = useState<number>(cities[0]?.id || 1);

  useEffect(() => {
    apiFetch<AdminStatusResponse>('/api/auth/admin-status', null)
      .then((res) => {
        setAdminStatus(res);
        if (res.adminEmailHint) setAdminEmail(res.adminEmailHint);
      })
      .catch(() => {
        setAdminStatus({ claimed: false, envConfigured: false });
      });
  }, []);

  const switchPortal = (next: UserRole) => {
    setPortal(next);
    setError(null);
    setNotice(null);
  };

  const handleAdminSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setLoading(true);
    try {
      const needsClaim = adminStatus && !adminStatus.claimed && !adminStatus.envConfigured;
      const endpoint = needsClaim ? '/api/auth/admin-claim' : '/api/auth/admin-login';
      const body = needsClaim
        ? { name: adminName, email: adminEmail, password: adminPassword }
        : { email: adminEmail, password: adminPassword };
      const session = await apiFetch<AuthSession>(endpoint, null, {
        method: 'POST',
        body: JSON.stringify(body),
      });
      onAuthenticated(session);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setLoading(false);
    }
  };

  const handleRequestOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setPreviewOtp(null);
    setLoading(true);
    try {
      const res = await apiFetch<{
        sent: boolean;
        deliveryMode: string;
        previewOtp?: string;
      }>('/api/auth/citizen/request-otp', null, {
        method: 'POST',
        body: JSON.stringify({ phone: citizenPhone }),
      });
      setOtpSent(true);
      if (res.deliveryMode === 'preview' && res.previewOtp) {
        setPreviewOtp(res.previewOtp);
        setNotice(
          'SMS Gateway Preview mode active (configure SMS_WEBHOOK_URL for live carrier delivery).'
        );
      } else {
        setNotice('A 6-digit verification code has been sent to your mobile number.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send OTP.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const session = await apiFetch<AuthSession>('/api/auth/citizen/verify-otp', null, {
        method: 'POST',
        body: JSON.stringify({
          phone: citizenPhone,
          otp: otpCode,
          name: citizenName,
          cityId: citizenCityId,
        }),
      });
      onAuthenticated(session);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'OTP verification failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleStaffSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setLoading(true);
    try {
      if (staffMode === 'register') {
        const res = await apiFetch<{ message: string }>('/api/auth/staff/register', null, {
          method: 'POST',
          body: JSON.stringify({
            name: staffName,
            email: staffEmail,
            phone: staffPhone,
            employeeId: staffEmployeeId,
            assignedZone: staffZone,
            cityId: staffCityId,
            password: staffPassword,
          }),
        });
        setNotice(res.message);
        setStaffMode('login');
        setStaffPassword('');
      } else {
        const session = await apiFetch<AuthSession>('/api/auth/staff/login', null, {
          method: 'POST',
          body: JSON.stringify({ email: staffEmail, password: staffPassword }),
        });
        onAuthenticated(session);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Staff authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  const isClaimFlow = adminStatus && !adminStatus.claimed && !adminStatus.envConfigured;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      {/* Top Bar Contract: Brand wordmark — Nav links — 1 primary action */}
      <header className="border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-8 px-4 sm:px-6 py-4">
          <a
            href="#top"
            className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0"
          >
            Ecotechbharat
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-300">
            <a href="#portals" className="hover:text-emerald-600 transition-colors whitespace-nowrap shrink-0">
              Access Portals
            </a>
            <a href="#telemetry-rules" className="hover:text-emerald-600 transition-colors whitespace-nowrap shrink-0">
              IoT Thresholds
            </a>
            <a href="#capabilities" className="hover:text-emerald-600 transition-colors whitespace-nowrap shrink-0">
              City Operations
            </a>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <PWAInstallButton />
            <button
              type="button"
              onClick={onToggleDark}
              className="inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 p-2 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              aria-label="Toggle dark mode"
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Split */}
      <main id="portals" className="flex-1 mx-auto w-full max-w-7xl px-4 sm:px-6 py-8 lg:py-12">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
          {/* Left Column: Multi-Role Portal Switcher & Form */}
          <div className="lg:col-span-6 flex flex-col justify-center">
            <div className="mb-6">
              <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                Smart City Waste Operations · Multi-City Platform
              </p>
              <h1 className="mt-2 font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 dark:text-white [text-wrap:balance]">
                Smart Dustbin Monitoring & Collection Dispatch
              </h1>
              <p className="mt-3 text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed">
                Select your municipal portal below to monitor ultrasonic fill levels, dispatch
                collection crews, or submit neighborhood overflow reports.
              </p>
            </div>

            {/* Segmented Portal Switcher */}
            <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-slate-200/70 dark:bg-slate-900 p-1.5 border border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => switchPortal('admin')}
                className={`flex items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  portal === 'admin'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0" />
                Admin
              </button>
              <button
                type="button"
                onClick={() => switchPortal('citizen')}
                className={`flex items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  portal === 'citizen'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Users className="h-4 w-4 text-emerald-600 shrink-0" />
                Citizen
              </button>
              <button
                type="button"
                onClick={() => switchPortal('staff')}
                className={`flex items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  portal === 'staff'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <HardHat className="h-4 w-4 text-emerald-600 shrink-0" />
                Staff
              </button>
            </div>

            {/* Auth Card */}
            <div className="mt-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
              {error && (
                <div className="mb-4 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-xs sm:text-sm text-red-700 dark:text-red-300">
                  {error}
                </div>
              )}
              {notice && (
                <div className="mb-4 rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-3 text-xs sm:text-sm text-emerald-800 dark:text-emerald-200">
                  {notice}
                </div>
              )}

              {/* ADMIN LOGIN / FIRST-RUN CLAIM */}
              {portal === 'admin' && (
                <form onSubmit={handleAdminSubmit} className="space-y-4">
                  <div>
                    <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                      {isClaimFlow ? 'Initial Administrator Setup' : 'Administrator Sign In'}
                    </h2>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      {isClaimFlow
                        ? 'Create the primary municipal administrator account to manage bins, staff approvals, and analytics.'
                        : 'Sign in with your administrator email and password.'}
                    </p>
                  </div>

                  {isClaimFlow && (
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                        Administrator Full Name
                      </label>
                      <input
                        type="text"
                        required
                        value={adminName}
                        onChange={(e) => setAdminName(e.target.value)}
                        placeholder="e.g. Jordan Mercer"
                        className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
                      />
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      Work Email
                    </label>
                    <input
                      type="email"
                      required
                      value={adminEmail}
                      onChange={(e) => setAdminEmail(e.target.value)}
                      placeholder="admin@city-waste.gov"
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      Password
                    </label>
                    <div className="relative">
                      <input
                        type={showAdminPass ? 'text' : 'password'}
                        required
                        minLength={isClaimFlow ? 8 : 1}
                        value={adminPassword}
                        onChange={(e) => setAdminPassword(e.target.value)}
                        placeholder={isClaimFlow ? 'Minimum 8 characters' : 'Enter password'}
                        className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-3.5 pr-10 py-2.5 text-sm text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowAdminPass((v) => !v)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                        aria-label="Toggle password visibility"
                      >
                        {showAdminPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60 transition-colors cursor-pointer"
                  >
                    {loading
                      ? 'Authenticating...'
                      : isClaimFlow
                      ? 'Claim Admin Account & Enter Dashboard'
                      : 'Sign In to Admin Console'}
                  </button>
                </form>
              )}

              {/* CITIZEN MOBILE OTP PORTAL */}
              {portal === 'citizen' && (
                <div className="space-y-4">
                  <div>
                    <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                      Citizen Mobile OTP Access
                    </h2>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      Verify your mobile number to view nearby dustbins, submit photo complaints, and track cleanup progress.
                    </p>
                  </div>

                  {!otpSent ? (
                    <form onSubmit={handleRequestOtp} className="space-y-4">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                          Mobile Number
                        </label>
                        <div className="relative">
                          <Smartphone className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                          <input
                            type="tel"
                            required
                            value={citizenPhone}
                            onChange={(e) => setCitizenPhone(e.target.value)}
                            placeholder="+91 98110 01199"
                            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-9 pr-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                            Your Name (Optional)
                          </label>
                          <input
                            type="text"
                            value={citizenName}
                            onChange={(e) => setCitizenName(e.target.value)}
                            placeholder="Resident Name"
                            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                            City
                          </label>
                          <select
                            value={citizenCityId}
                            onChange={(e) => setCitizenCityId(Number(e.target.value))}
                            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2.5 text-sm text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
                          >
                            {cities.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.name}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <button
                        type="submit"
                        disabled={loading}
                        className="w-full rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60 transition-colors cursor-pointer"
                      >
                        {loading ? 'Sending OTP...' : 'Send 6-Digit Verification OTP'}
                      </button>
                    </form>
                  ) : (
                    <form onSubmit={handleVerifyOtp} className="space-y-4">
                      {previewOtp && (
                        <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-4 py-3 flex items-center justify-between">
                          <span className="text-xs text-slate-600 dark:text-slate-300">
                            Preview OTP Code:
                          </span>
                          <span className="font-mono text-base font-bold tracking-widest text-emerald-700 dark:text-emerald-400">
                            {previewOtp}
                          </span>
                        </div>
                      )}

                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                          Enter 6-Digit OTP sent to {citizenPhone}
                        </label>
                        <div className="relative">
                          <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                          <input
                            type="text"
                            inputMode="numeric"
                            pattern="[0-9]{6}"
                            maxLength={6}
                            required
                            value={otpCode}
                            onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ''))}
                            placeholder="123456"
                            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-9 pr-3.5 py-2.5 font-mono text-base tracking-widest text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
                          />
                        </div>
                      </div>

                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => {
                            setOtpSent(false);
                            setOtpCode('');
                            setPreviewOtp(null);
                          }}
                          className="rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          Change Number
                        </button>
                        <button
                          type="submit"
                          disabled={loading}
                          className="flex-1 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60 transition-colors cursor-pointer"
                        >
                          {loading ? 'Verifying...' : 'Verify & Open Citizen Portal'}
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              )}

              {/* STAFF REGISTRATION & APPROVAL-GATED LOGIN */}
              {portal === 'staff' && (
                <form onSubmit={handleStaffSubmit} className="space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                        {staffMode === 'login' ? 'Collection Staff Sign In' : 'Staff Registration'}
                      </h2>
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        {staffMode === 'login'
                          ? 'Requires an Administrator-approved staff account.'
                          : 'New registrations require Administrator approval before activation.'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setStaffMode((m) => (m === 'login' ? 'register' : 'login'));
                        setError(null);
                        setNotice(null);
                      }}
                      className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline whitespace-nowrap cursor-pointer"
                    >
                      {staffMode === 'login' ? 'Register New Staff' : 'Back to Sign In'}
                    </button>
                  </div>

                  {staffMode === 'register' && (
                    <>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                            Full Name
                          </label>
                          <input
                            type="text"
                            required
                            value={staffName}
                            onChange={(e) => setStaffName(e.target.value)}
                            placeholder="Alex Rivera"
                            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                            Mobile Phone
                          </label>
                          <input
                            type="tel"
                            required
                            value={staffPhone}
                            onChange={(e) => setStaffPhone(e.target.value)}
                            placeholder="+91 98110 01140"
                            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                            Employee ID
                          </label>
                          <input
                            type="text"
                            value={staffEmployeeId}
                            onChange={(e) => setStaffEmployeeId(e.target.value)}
                            placeholder="EMP-2041"
                            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2.5 text-sm text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                            City
                          </label>
                          <select
                            value={staffCityId}
                            onChange={(e) => setStaffCityId(Number(e.target.value))}
                            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2.5 text-sm text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
                          >
                            {cities.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.name}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                            Assigned Zone
                          </label>
                          <input
                            type="text"
                            required
                            value={staffZone}
                            onChange={(e) => setStaffZone(e.target.value)}
                            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2.5 text-sm text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
                          />
                        </div>
                      </div>
                    </>
                  )}

                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      Staff Email
                    </label>
                    <input
                      type="email"
                      required
                      value={staffEmail}
                      onChange={(e) => setStaffEmail(e.target.value)}
                      placeholder="crew@ecotechbharat.in"
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      Password
                    </label>
                    <input
                      type="password"
                      required
                      minLength={staffMode === 'register' ? 8 : 1}
                      value={staffPassword}
                      onChange={(e) => setStaffPassword(e.target.value)}
                      placeholder={staffMode === 'register' ? 'Minimum 8 characters' : 'Enter password'}
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60 transition-colors cursor-pointer"
                  >
                    {loading
                      ? 'Submitting...'
                      : staffMode === 'register'
                      ? 'Submit Staff Application'
                      : 'Sign In to Staff Workspace'}
                  </button>
                </form>
              )}
            </div>
          </div>

          {/* Right Column: Commercial Hardware Spotlight & IoT Threshold Rules */}
          <div className="lg:col-span-6 flex flex-col justify-between gap-6">
            <div className="relative overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-900 min-h-[320px] flex-1">
              <img
                src="/src/assets/images/smart_bin_hardware_1796352532411.jpg"
                alt="Solar-powered smart city IoT waste station"
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/35 to-transparent flex flex-col justify-end p-6">
                <p className="text-xs font-medium text-emerald-300">
                  Solar Ultrasonic Sensor Node · LoRaWAN / HTTPS Telemetry
                </p>
                <h3 className="mt-1 font-display text-xl font-semibold text-white">
                  Real-Time Capacity & Dispatch Intelligence
                </h3>
                <p className="mt-1.5 text-xs sm:text-sm text-slate-200 max-w-lg">
                  Automated threshold alerts notify operations at 80% warning and 100% critical capacity, with instant crew dispatch and mobile photo verification.
                </p>
              </div>
            </div>

            <div
              id="telemetry-rules"
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5"
            >
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Automated IoT Fill-Level Thresholds
              </h3>
              <div className="mt-4 grid grid-cols-3 gap-4 border-t border-slate-100 dark:border-slate-800 pt-4">
                <div>
                  <p className="font-mono text-sm font-bold text-emerald-600 tabular-nums">0–79%</p>
                  <p className="mt-0.5 text-xs font-semibold text-slate-900 dark:text-white">Normal</p>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Green map pin · Routine schedule
                  </p>
                </div>
                <div>
                  <p className="font-mono text-sm font-bold text-amber-600 tabular-nums">80–99%</p>
                  <p className="mt-0.5 text-xs font-semibold text-slate-900 dark:text-white">Warning</p>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Yellow pin · Alert generated
                  </p>
                </div>
                <div>
                  <p className="font-mono text-sm font-bold text-red-600 tabular-nums">100%</p>
                  <p className="mt-0.5 text-xs font-semibold text-slate-900 dark:text-white">Full / Critical</p>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Red pin · Priority Admin alert
                  </p>
                </div>
              </div>
            </div>

            <div
              id="capabilities"
              className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs text-slate-600 dark:text-slate-300"
            >
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 mb-2" />
                <p className="font-semibold text-slate-900 dark:text-white">India Live Map</p>
                <p className="mt-1 text-slate-500 dark:text-slate-400">
                  Real-time bins across New Delhi, Mumbai, Bengaluru, and Jaipur.
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 mb-2" />
                <p className="font-semibold text-slate-900 dark:text-white">Photo Proof Loop</p>
                <p className="mt-1 text-slate-500 dark:text-slate-400">
                  Citizens report overflows; field crews upload before and after cleaning photos.
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 mb-2" />
                <p className="font-semibold text-slate-900 dark:text-white">Android PWA Ready</p>
                <p className="mt-1 text-slate-500 dark:text-slate-400">
                  Install directly onto field staff and citizen Android phones with offline support.
                </p>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};
