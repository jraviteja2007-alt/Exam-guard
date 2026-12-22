import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Camera,
  CheckCircle2,
  Cpu,
  Eye,
  FileText,
  HelpCircle,
  Laptop,
  Lock,
  Mic,
  Monitor,
  Scale,
  Shield,
  Users,
  WifiOff,
} from 'lucide-react';
import { Button, Card, SearchInput, StatusBadge } from '@examguard/ui';
import { useAuth } from '../../context/AuthContext';

export const AboutPage: React.FC = () => {
  const { branding } = useAuth();
  return (
    <div className="mx-auto max-w-5xl px-4 py-14 space-y-10 sm:px-6 lg:px-8">
      <div className="space-y-3">
        <StatusBadge tone="info" label="About ExamGuard AI" />
        <h1 className="text-3xl font-bold tracking-tight">Fair, Transparent Examination Integrity</h1>
        <p className="text-base leading-relaxed text-slate-600 dark:text-slate-300">
          {branding.appName} was engineered to replace ad-hoc remote monitoring and manual incident
          spreadsheets with a unified, privacy-preserving examination and invigilation platform.
        </p>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <Card className="space-y-3">
          <Scale className="h-6 w-6 text-blue-600" />
          <h2 className="text-lg font-semibold">Core Integrity Principles</h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Automated computer vision and audio signals never equate to guilt. Every alert enters a
            human-reviewed workflow with full technical quality context so low lighting or camera drops
            are never mistaken for misconduct.
          </p>
        </Card>
        <Card className="space-y-3">
          <Lock className="h-6 w-6 text-blue-600" />
          <h2 className="text-lg font-semibold">Privacy & Ethical AI Commitments</h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            We avoid continuous video recording by default, collect minimal event-triggered snapshots,
            do not infer ethnicity, gender, or emotions, and disclose every enabled detection module
            to candidates before an assessment begins.
          </p>
        </Card>
      </div>
    </div>
  );
};

export const FeaturesPage: React.FC = () => {
  const features = [
    { icon: Camera, title: 'AI Face Monitoring', desc: 'Confirms candidate face visibility and detects camera obstruction or lighting loss separately.' },
    { icon: Users, title: 'Multiple-Face Detection', desc: 'Identifies additional faces in frame with start time, duration, and deduplication.' },
    { icon: Eye, title: 'Head Pose & Gaze Estimation', desc: 'Tracks yaw, pitch, roll, and approximate screen gaze relative to calibrated neutral baselines.' },
    { icon: Cpu, title: 'Mobile Phone Detection', desc: 'Supports ONNX/YOLO detection of visible phones inside the camera field of view with bounding boxes.' },
    { icon: Mic, title: 'Audio Event Detection', desc: 'Detects sustained speech-band activity without continuous speech transcription.' },
    { icon: Monitor, title: 'Browser Activity Monitoring', desc: 'Tracks tab switches, window focus loss, and fullscreen exits via standard Web APIs.' },
    { icon: Laptop, title: 'Desktop Exam Environment', desc: 'Context-isolated Electron client supporting fullscreen kiosk policy and emergency recovery.' },
    { icon: WifiOff, title: 'Offline & Centre Monitoring', desc: 'Signed exam packages, SQLite local persistence, local AI inference, and idempotent sync.' },
    { icon: FileText, title: 'Incident Reporting', desc: 'Chronological timelines, encrypted evidence inspection, and PDF/CSV/Excel exports.' },
  ];

  return (
    <div className="mx-auto max-w-6xl px-4 py-14 space-y-8 sm:px-6 lg:px-8">
      <div className="space-y-2">
        <h1 className="text-3xl font-bold">Platform Features</h1>
        <p className="text-slate-600 dark:text-slate-400">
          Every monitoring module is configurable by policy, version-locked at session start, and
          testable in our live AI Monitoring Lab.
        </p>
      </div>
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {features.map((f) => (
          <Card key={f.title} className="space-y-2.5">
            <f.icon className="h-5 w-5 text-blue-600" />
            <h2 className="text-base font-semibold">{f.title}</h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">{f.desc}</p>
          </Card>
        ))}
      </div>
    </div>
  );
};

export const HowItWorksPage: React.FC = () => (
  <div className="mx-auto max-w-6xl px-4 py-14 space-y-10 sm:px-6 lg:px-8">
    <h1 className="text-3xl font-bold">How ExamGuard AI Works</h1>
    <div className="grid gap-6 lg:grid-cols-3">
      <Card className="space-y-3">
        <StatusBadge tone="info" label="1. Candidate Workflow" />
        <ol className="space-y-2 text-sm text-slate-600 dark:text-slate-300 list-decimal list-inside">
          <li>Sign in and open assigned examination</li>
          <li>Review rules and explicit privacy disclosure</li>
          <li>Run automated browser, network, camera, and mic checks</li>
          <li>Complete neutral head-pose & ambient-audio calibration</li>
          <li>Take exam with autosave, server timer, and calm guidance</li>
          <li>Submit and view authorized results</li>
        </ol>
      </Card>
      <Card className="space-y-3">
        <StatusBadge tone="success" label="2. Administrator & Examiner" />
        <ol className="space-y-2 text-sm text-slate-600 dark:text-slate-300 list-decimal list-inside">
          <li>Author multi-format & coding questions in Question Bank</li>
          <li>Configure versioned monitoring thresholds & accommodations</li>
          <li>Schedule exam windows, centres, and candidate batches</li>
          <li>Publish exam or generate signed offline packages</li>
          <li>Review aggregate analytics and publish verified results</li>
        </ol>
      </Card>
      <Card className="space-y-3">
        <StatusBadge tone="warning" label="3. Invigilator Command Centre" />
        <ol className="space-y-2 text-sm text-slate-600 dark:text-slate-300 list-decimal list-inside">
          <li>Monitor live connected sessions and device health</li>
          <li>Receive priority-ranked confirmed alerts via Socket.IO</li>
          <li>Inspect encrypted snapshots and technical quality metrics</li>
          <li>Send calm warnings, request tech checks, or pause/extend time</li>
          <li>Dismiss, confirm, or escalate events and export reports</li>
        </ol>
      </Card>
    </div>
  </div>
);

export const SolutionsPage: React.FC = () => (
  <div className="mx-auto max-w-6xl px-4 py-14 space-y-8 sm:px-6 lg:px-8">
    <h1 className="text-3xl font-bold">Solutions by Sector</h1>
    <div className="grid gap-6 md:grid-cols-2">
      {[
        { title: 'Universities & Colleges', points: ['Multi-department isolation', 'TCS iON-style navigation & palette', 'Accessibility accommodations & extra time'] },
        { title: 'Recruitment & Technical Hiring', points: ['Sandboxed JavaScript & Python coding tests', 'Third-party platform integration SDK', 'Candidate-friendly non-accusatory UI'] },
        { title: 'Physical Examination Centres', points: ['Electron offline desktop app with SQLite', 'Signed exam bundles & idempotent sync', 'Registered workstation & centre management'] },
        { title: 'Certification & Government Bodies', points: ['Immutable audit logging with required reasons', 'Encrypted evidence vault with expiring URLs', 'PDF, CSV, and Excel human-reviewed reports'] },
      ].map((s) => (
        <Card key={s.title} className="space-y-3">
          <h2 className="text-lg font-semibold">{s.title}</h2>
          <ul className="space-y-1.5 text-sm text-slate-600 dark:text-slate-400">
            {s.points.map((p) => (
              <li key={p} className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-green-600 shrink-0" />
                <span>{p}</span>
              </li>
            ))}
          </ul>
        </Card>
      ))}
    </div>
  </div>
);

export const SecurityPrivacyPage: React.FC = () => (
  <div className="mx-auto max-w-5xl px-4 py-14 space-y-8 sm:px-6 lg:px-8">
    <h1 className="text-3xl font-bold">Security, Privacy & Accessibility</h1>
    <Card className="space-y-3">
      <div className="flex items-center gap-2 font-semibold">
        <Shield className="h-5 w-5 text-blue-600" />
        <span>Data Protection & Transparency</span>
      </div>
      <p className="text-sm text-slate-600 dark:text-slate-400">
        All evidence snapshots are encrypted at rest with AES-256-GCM and served only via short-lived
        HMAC-signed URLs to authorized invigilators and administrators. Technical Support accounts
        cannot view candidate evidence images. Organizations configure retention windows (default 90 days)
        and should evaluate local regulatory frameworks (such as India&apos;s DPDP Act) prior to production rollout.
      </p>
    </Card>
    <Card id="terms" className="space-y-2">
      <h2 className="text-lg font-semibold">Terms & Fair Review Policy</h2>
      <p className="text-sm text-slate-600 dark:text-slate-400">
        Candidates must acknowledge examination instructions and privacy terms before starting.
        No automated AI event may serve as the sole basis for disqualification; every escalated
        incident provides a human review and appeal status.
      </p>
    </Card>
    <Card id="accessibility" className="space-y-2">
      <h2 className="text-lg font-semibold">Accessibility (WCAG 2.2 AA Target)</h2>
      <p className="text-sm text-slate-600 dark:text-slate-400">
        Interfaces support keyboard navigation, visible focus outlines, reduced-motion media queries,
        non-color-only status indicators, and per-candidate accommodations (extra time, permitted breaks,
        and gaze-exemption flags).
      </p>
    </Card>
  </div>
);

const HELP_TOPICS = [
  { category: 'Login & Access', title: 'Login issues & session expiration', body: 'Ensure your account email is verified and active. If your token expires during an exam, sign back in—server-authoritative timing and locally saved answers preserve your progress.' },
  { category: 'Permissions', title: 'Camera permissions blocked', body: 'Click the camera/lock icon in your browser address bar, set Camera to Allow, and close video conferencing tools (Zoom/Teams) that may lock the webcam.' },
  { category: 'Permissions', title: 'Microphone permissions blocked', body: 'Allow microphone access in browser site settings and select the active input device in OS Sound Settings before retrying the compatibility check.' },
  { category: 'Compatibility', title: 'System compatibility check failures', body: 'Use an updated Chromium/Firefox browser, maintain at least 1024x680 viewport size, and disconnect secondary monitors if disallowed by exam policy.' },
  { category: 'Exam Rules', title: 'Examination instructions & calibration', body: 'Sit facing a soft front light source, keep your face centered during calibration, and remove unauthorized handheld devices from view.' },
  { category: 'Connectivity', title: 'Internet connectivity drops during an exam', body: 'ExamGuard saves every answer to local browser storage immediately and retries synchronization automatically. In Offline Desktop mode, answers persist in encrypted SQLite.' },
  { category: 'Submission', title: 'Examination submission & duplicate protection', body: 'Click Submit Examination and confirm. Duplicate clicks are idempotently ignored and auto-submission occurs safely at the authorized end time.' },
  { category: 'Desktop App', title: 'Desktop application installation & recovery', body: 'Download the signed ExamGuard Desktop installer for Windows. If an emergency exit is required, authorized technical support recovery codes are logged in the audit trail.' },
  { category: 'Accommodations', title: 'Accessibility requests & accommodations', body: 'Organization administrators can configure extra time percentage, permitted breaks, screen-reader mode, and gaze exemptions on your candidate profile.' },
  { category: 'Appeals', title: 'Incident review & appeals process', body: 'Flagged events appear as Pending Review until an invigilator inspects evidence and technical quality. Candidates may request human re-evaluation through their organization administrator.' },
];

export const HelpCentrePage: React.FC = () => {
  const [query, setQuery] = useState('');
  const filtered = useMemo(
    () =>
      HELP_TOPICS.filter(
        (t) =>
          t.title.toLowerCase().includes(query.toLowerCase()) ||
          t.category.toLowerCase().includes(query.toLowerCase()) ||
          t.body.toLowerCase().includes(query.toLowerCase()),
      ),
    [query],
  );

  return (
    <div className="mx-auto max-w-5xl px-4 py-14 space-y-8 sm:px-6 lg:px-8">
      <div className="space-y-3">
        <div className="flex items-center gap-2 text-blue-600 font-semibold text-sm">
          <HelpCircle className="h-4 w-4" />
          <span>Help Centre</span>
        </div>
        <h1 className="text-3xl font-bold">Troubleshooting & Candidate Support</h1>
        <SearchInput
          value={query}
          onChange={setQuery}
          placeholder="Search camera permissions, offline mode, accommodations, appeals..."
          className="max-w-xl"
        />
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {filtered.map((t) => (
          <Card key={t.title} className="space-y-2">
            <StatusBadge tone="neutral" label={t.category} />
            <h2 className="text-base font-semibold">{t.title}</h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">{t.body}</p>
          </Card>
        ))}
      </div>
    </div>
  );
};

export const ContactPage: React.FC = () => {
  const { branding } = useAuth();
  const [sent, setSent] = useState(false);

  return (
    <div className="mx-auto max-w-3xl px-4 py-14 space-y-6 sm:px-6 lg:px-8">
      <h1 className="text-3xl font-bold">Contact & Institutional Support</h1>
      <p className="text-slate-600 dark:text-slate-400">
        Reach out to {branding.organizationLegalName} at{' '}
        <span className="font-medium text-blue-600">{branding.supportEmail}</span> or submit a message below.
      </p>
      <Card>
        {sent ? (
          <div className="space-y-3 text-sm text-green-700 dark:text-green-300">
            <p className="font-semibold">Inquiry received.</p>
            <Link to="/">
              <Button variant="outline" size="sm">Return Home</Button>
            </Link>
          </div>
        ) : (
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              setSent(true);
            }}
          >
            <input required placeholder="Your Name" className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm dark:border-slate-700 dark:bg-slate-950" />
            <input required type="email" placeholder="Email Address" className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm dark:border-slate-700 dark:bg-slate-950" />
            <textarea required rows={4} placeholder="Describe your examination or technical inquiry..." className="w-full rounded-lg border border-slate-200 p-3 text-sm dark:border-slate-700 dark:bg-slate-950" />
            <Button type="submit">Send Message</Button>
          </form>
        )}
      </Card>
    </div>
  );
};
