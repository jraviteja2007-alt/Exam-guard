import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Activity,
  CheckCircle2,
  ClipboardList,
  GraduationCap,
  Laptop,
  Lock,
  ShieldCheck,
  Sliders,
  Wrench,
} from 'lucide-react';
import type { UserRole } from '@examguard/types';
import { AlertBanner, Button, Card, Input } from '@examguard/ui';
import { useAuth } from '../../context/AuthContext';
import { apiFetch } from '../../lib/api';

interface RolePortalMeta {
  slug: string;
  role: UserRole;
  label: string;
  title: string;
  subtitle: string;
  destination: string;
  seedEmail: string;
  icon: React.ComponentType<{ className?: string }>;
  highlights: string[];
}

const ROLE_PORTALS: RolePortalMeta[] = [
  {
    slug: 'candidate',
    role: 'CANDIDATE',
    label: 'Candidate',
    title: 'Candidate Examination Sign In',
    subtitle: 'Access assigned assessments, pre-exam compatibility checks, and published results.',
    destination: '/candidate',
    seedEmail: 'candidate@examguard.local',
    icon: GraduationCap,
    highlights: [
      'Guided system check & neutral head-pose calibration',
      'Distraction-free exam screen with autosave & recovery',
      'Transparent privacy disclosure & accommodations',
    ],
  },
  {
    slug: 'invigilator',
    role: 'INVIGILATOR',
    label: 'Invigilator',
    title: 'Invigilator Command Centre Sign In',
    subtitle: 'Monitor live examination sessions, inspect alerts, and record human review decisions.',
    destination: '/command-centre',
    seedEmail: 'invigilator@examguard.local',
    icon: Activity,
    highlights: [
      'Real-time candidate grid & Socket.IO alert queue',
      'Encrypted snapshot inspection & calm candidate warnings',
      'Audited pause/resume/extra-time & PDF/CSV/Excel exports',
    ],
  },
  {
    slug: 'examiner',
    role: 'EXAMINER',
    label: 'Examiner',
    title: 'Examiner & Authoring Portal Sign In',
    subtitle: 'Build multi-format question banks, configure coding tests, and schedule assessments.',
    destination: '/portal/exams',
    seedEmail: 'examiner@examguard.local',
    icon: ClipboardList,
    highlights: [
      '8 question types including sandboxed JS & Python coding',
      'Bulk import, question versioning & exam scheduling',
      'Result publication & evaluation breakdown',
    ],
  },
  {
    slug: 'admin',
    role: 'ORG_ADMIN',
    label: 'Org Admin',
    title: 'Organization Administrator Sign In',
    subtitle: 'Manage organization branding, candidates, staff, monitoring policies, and compliance.',
    destination: '/portal',
    seedEmail: 'admin@examguard.local',
    icon: Sliders,
    highlights: [
      'Configurable branding, tagline & retention policies',
      'Versioned AI threshold policies & SDK API keys',
      'Organization-isolated users, centres & audit logs',
    ],
  },
  {
    slug: 'superadmin',
    role: 'SUPER_ADMIN',
    label: 'Super Admin',
    title: 'Platform Super Admin Sign In',
    subtitle: 'Govern multi-tenant organizations, global platform security, and system-wide operations.',
    destination: '/portal/organizations',
    seedEmail: 'superadmin@examguard.local',
    icon: ShieldCheck,
    highlights: [
      'Multi-tenant organization onboarding & governance',
      'Cross-organization oversight & policy standards',
      'Full platform security & audit visibility',
    ],
  },
  {
    slug: 'support',
    role: 'TECH_SUPPORT',
    label: 'Tech Support',
    title: 'Technical Support Sign In',
    subtitle: 'Assist candidates and examination centres with device health and connectivity diagnostics.',
    destination: '/portal/devices',
    seedEmail: 'support@examguard.local',
    icon: Wrench,
    highlights: [
      'Registered desktop devices & centre status monitoring',
      'Diagnostic audit logs without unnecessary evidence access',
      'Privacy-restricted support boundary enforced by RBAC',
    ],
  },
];

function getDefaultRouteForRole(role?: UserRole): string {
  const match = ROLE_PORTALS.find((r) => r.role === role);
  return match?.destination ?? '/portal';
}

export const LoginPage: React.FC = () => {
  const { roleSlug } = useParams<{ roleSlug?: string }>();
  const { login, branding } = useAuth();
  const navigate = useNavigate();

  const initialPortal =
    ROLE_PORTALS.find((p) => p.slug === roleSlug?.toLowerCase()) ?? ROLE_PORTALS[0];

  const [selectedPortal, setSelectedPortal] = useState<RolePortalMeta>(initialPortal);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [mfaCode, setMfaCode] = useState('');
  const [mfaRequired, setMfaRequired] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (roleSlug) {
      const matched = ROLE_PORTALS.find((p) => p.slug === roleSlug.toLowerCase());
      if (matched) setSelectedPortal(matched);
    }
  }, [roleSlug]);

  const handleSelectPortal = (portal: RolePortalMeta) => {
    setSelectedPortal(portal);
    setError(null);
    navigate(`/login/${portal.slug}`, { replace: true });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await login(email, password, mfaRequired ? mfaCode : undefined);
      if (res.mfaRequired) {
        setMfaRequired(true);
        setSubmitting(false);
        return;
      }
      // Fetch current user role via /auth/me or route by matched portal/email
      const me = await apiFetch<{ user: { role: UserRole } }>('/auth/me');
      navigate(getDefaultRouteForRole(me.user.role));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed');
    } finally {
      setSubmitting(false);
    }
  };

  const PortalIcon = selectedPortal.icon;

  return (
    <div className="min-h-[85vh] flex flex-col items-center justify-center px-4 py-10 space-y-6">
      {/* Role Selector Bar */}
      <div className="w-full max-w-4xl">
        <div
          role="tablist"
          aria-label="Select login portal role"
          className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 rounded-2xl border border-slate-200 bg-white p-2 shadow-xs dark:border-slate-800 dark:bg-slate-900"
        >
          {ROLE_PORTALS.map((portal) => {
            const Icon = portal.icon;
            const active = portal.slug === selectedPortal.slug;
            return (
              <button
                key={portal.slug}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => handleSelectPortal(portal)}
                className={`flex items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-xs font-semibold transition-all cursor-pointer ${
                  active
                    ? 'bg-slate-900 text-white shadow-xs dark:bg-blue-600'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{portal.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Split-Screen Portal Login Card */}
      <div className="grid w-full max-w-4xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_12px_40px_rgba(15,23,42,0.08)] lg:grid-cols-12 dark:border-slate-800 dark:bg-slate-900">
        {/* Left Role Context Panel */}
        <div className="lg:col-span-5 flex flex-col justify-between bg-slate-900 p-8 text-white">
          <div className="space-y-4">
            <div className="flex items-center gap-2.5">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600">
                <PortalIcon className="h-5 w-5" />
              </span>
              <div>
                <span className="block text-xs font-semibold uppercase tracking-wider text-blue-400">
                  {selectedPortal.label} Portal
                </span>
                <span className="block text-sm font-bold">{branding.appName}</span>
              </div>
            </div>

            <h2 className="text-xl font-bold leading-snug pt-2">{selectedPortal.title}</h2>
            <p className="text-sm leading-relaxed text-slate-300">{selectedPortal.subtitle}</p>
          </div>

          <div className="mt-8 space-y-2.5 border-t border-slate-800 pt-6 text-xs text-slate-300">
            {selectedPortal.highlights.map((item) => (
              <div key={item} className="flex items-start gap-2">
                <CheckCircle2 className="h-4 w-4 text-green-400 shrink-0 mt-0.5" />
                <span>{item}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Right Sign-In Form */}
        <div className="lg:col-span-7 p-6 sm:p-8 space-y-5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h1 className="text-2xl font-bold">{selectedPortal.label} Sign In</h1>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                Server-side RBAC routes you to your authorized workspace.
              </p>
            </div>
            <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              <Lock className="h-3 w-3" /> {selectedPortal.role}
            </span>
          </div>

          {error && <AlertBanner tone="critical" title="Authentication Error" message={error} />}

          <form onSubmit={handleSubmit} className="space-y-4">
            <Input
              label={`${selectedPortal.label} Email Address`}
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={selectedPortal.seedEmail}
            />
            <Input
              label="Password"
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter your password"
            />
            {mfaRequired && (
              <Input
                label="Multi-Factor Verification Code"
                required
                value={mfaCode}
                onChange={(e) => setMfaCode(e.target.value)}
                placeholder="6-digit code"
              />
            )}
            <Button type="submit" className="w-full" size="lg" loading={submitting}>
              {mfaRequired ? 'Verify & Sign In' : `Sign In as ${selectedPortal.label}`}
            </Button>
          </form>

          <div className="flex items-center justify-between text-xs text-slate-500">
            <Link to="/reset-password" className="hover:text-blue-600 font-medium">
              Forgot password?
            </Link>
            {selectedPortal.role === 'CANDIDATE' ? (
              <Link to="/register" className="hover:text-blue-600 font-medium">
                New candidate? Register
              </Link>
            ) : (
              <span className="flex items-center gap-1 text-slate-400">
                <Laptop className="h-3.5 w-3.5" /> Staff accounts managed by Org Admin
              </span>
            )}
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-950/60 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Development Seed Credential ({selectedPortal.label})
              </span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  setEmail(selectedPortal.seedEmail);
                  setPassword('ExamGuard@2026');
                }}
              >
                Fill {selectedPortal.label} Credentials
              </Button>
            </div>
            <p className="text-xs text-slate-500 font-mono">
              {selectedPortal.seedEmail} • ExamGuard@2026
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};

export const RegisterPage: React.FC = () => {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [organizationSlug, setOrganizationSlug] = useState('demo-university');
  const [resultMsg, setResultMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiFetch<{ candidateCode: string; verificationNotice: string }>(
        '/auth/register',
        {
          method: 'POST',
          skipAuth: true,
          body: JSON.stringify({ organizationSlug, fullName, email, password }),
        },
      );
      setResultMsg(`Account created! Candidate Code: ${res.candidateCode}. ${res.verificationNotice}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[80vh] flex items-center justify-center px-4 py-12">
      <Card className="w-full max-w-md space-y-5">
        <div>
          <h1 className="text-2xl font-bold">Candidate Registration</h1>
          <p className="mt-1 text-sm text-slate-500">
            Create your verified candidate profile to attend assigned assessments.
          </p>
        </div>
        {error && <AlertBanner tone="critical" title="Registration Failed" message={error} />}
        {resultMsg ? (
          <div className="space-y-3">
            <AlertBanner tone="success" title="Registration Successful" message={resultMsg} />
            <Link to="/login/candidate">
              <Button className="w-full">Proceed to Candidate Sign In</Button>
            </Link>
          </div>
        ) : (
          <form onSubmit={onSubmit} className="space-y-3.5">
            <Input
              label="Organization Code"
              value={organizationSlug}
              onChange={(e) => setOrganizationSlug(e.target.value)}
              required
            />
            <Input
              label="Full Name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              required
            />
            <Input
              label="Email Address"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
            <Input
              label="Password (min 8 characters)"
              type="password"
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
            <Button type="submit" className="w-full" size="lg" loading={loading}>
              Create Candidate Account
            </Button>
          </form>
        )}
      </Card>
    </div>
  );
};

export const ResetPasswordPage: React.FC = () => {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch('/auth/password-reset/request', {
      method: 'POST',
      skipAuth: true,
      body: JSON.stringify({ email }),
    });
    setSent(true);
  };

  return (
    <div className="min-h-[70vh] flex items-center justify-center px-4 py-12">
      <Card className="w-full max-w-md space-y-4">
        <h1 className="text-xl font-bold">Reset Password</h1>
        {sent ? (
          <AlertBanner
            tone="info"
            title="Request Processed"
            message="If an account matches that email, password reset instructions have been issued."
          />
        ) : (
          <form onSubmit={onSubmit} className="space-y-4">
            <Input
              label="Registered Email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <Button type="submit" className="w-full">
              Request Password Reset
            </Button>
          </form>
        )}
      </Card>
    </div>
  );
};
