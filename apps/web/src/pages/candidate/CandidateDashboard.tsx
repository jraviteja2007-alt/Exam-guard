import React, { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  ArrowRight,
  Bell,
  BookOpen,
  Calendar,
  Camera,
  CheckCircle2,
  Clock,
  Cpu,
  Eye,
  HelpCircle,
  Lock,
  LogOut,
  MessageSquare,
  Mic,
  MonitorCheck,
  Moon,
  PlayCircle,
  Shield,
  ShieldCheck,
  Sun,
  WifiOff,
} from 'lucide-react';
import { DEFAULT_MONITORING_RULES, EVENT_LABELS } from '@examguard/config';
import type { ProctoringEventType } from '@examguard/types';
import {
  AlertBanner,
  Button,
  Card,
  EmptyState,
  Input,
  SearchInput,
  Skeleton,
  StatusBadge,
} from '@examguard/ui';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { apiFetch } from '../../lib/api';

interface ExamItem {
  _id: string;
  title: string;
  subject: string;
  mode: string;
  status: string;
  durationMinutes: number;
  startWindow: string;
  endWindow: string;
  totalMarks: number;
  questionIds: string[];
}

interface NotificationItem {
  _id: string;
  title: string;
  message: string;
  read: boolean;
  createdAt: string;
}

const CANDIDATE_STEPS = [
  { id: 1, label: 'Home' },
  { id: 2, label: 'Features' },
  { id: 3, label: 'How It Works & Rules' },
  { id: 4, label: 'My Exams' },
  { id: 5, label: 'Support, Help & Feedback' },
];

const HELP_ITEMS = [
  { title: 'Camera Permissions Blocked', body: 'Click the camera/lock icon in your browser address bar, set Camera to Allow, and switch to your Integrated Webcam in the calibration device dropdown.' },
  { title: 'Microphone Permissions', body: 'Allow microphone access in browser settings and verify your active input device in OS Sound Settings.' },
  { title: 'Connectivity Drops During Exam', body: 'Answers save automatically to local browser storage and re-sync when connection restores.' },
  { title: 'Accommodations & Appeals', body: 'Extra time, permitted breaks, and gaze exemptions are configured by your organization administrator. Flagged events are always human-reviewed.' },
];

export const CandidateDashboard: React.FC = () => {
  const { user, branding, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const submittedFlag = searchParams.get('submitted') === '1';
  const rawStep = Number(searchParams.get('step') || (submittedFlag ? 5 : 1));
  // Step 5 (Support, Help & Feedback) only opens after exam submission
  const maxAllowedStep = submittedFlag ? 5 : 4;
  const initialStep = Math.min(maxAllowedStep, Math.max(1, rawStep));

  const [step, setStep] = useState<number>(initialStep);
  const [helpQuery, setHelpQuery] = useState('');
  const [feedbackRating, setFeedbackRating] = useState('5 - Excellent');
  const [feedbackNotes, setFeedbackNotes] = useState('');
  const [feedbackSent, setFeedbackSent] = useState(false);

  const examsQ = useQuery({
    queryKey: ['candidate-exams'],
    queryFn: () => apiFetch<ExamItem[]>('/exams'),
    refetchInterval: 15_000,
    refetchOnWindowFocus: true,
  });

  const notifsQ = useQuery({
    queryKey: ['candidate-notifs'],
    queryFn: () => apiFetch<NotificationItem[]>('/notifications'),
  });

  const filteredHelp = useMemo(
    () =>
      HELP_ITEMS.filter(
        (h) =>
          h.title.toLowerCase().includes(helpQuery.toLowerCase()) ||
          h.body.toLowerCase().includes(helpQuery.toLowerCase()),
      ),
    [helpQuery],
  );

  const goToStep = (nextStep: number) => {
    const cap = submittedFlag ? 5 : 4;
    const clamped = Math.min(cap, Math.max(1, nextStep));
    setStep(clamped);
    const nextParams: Record<string, string> = {};
    if (clamped !== 1) nextParams.step = String(clamped);
    if (submittedFlag) nextParams.submitted = '1';
    setSearchParams(nextParams, { replace: true });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  const ruleEntries = Object.entries(DEFAULT_MONITORING_RULES) as Array<
    [ProctoringEventType, (typeof DEFAULT_MONITORING_RULES)[ProctoringEventType]]
  >;

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] dark:bg-[#0B1120]">
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 backdrop-blur dark:border-slate-800 dark:bg-slate-900/95">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-white dark:bg-blue-600">
              <ShieldCheck className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <span className="block truncate font-bold text-sm text-slate-900 dark:text-white">
                {branding.appName}
              </span>
              <span className="block text-[11px] text-slate-500">Candidate Portal</span>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <div className="text-right hidden sm:block">
              <p className="text-sm font-medium">{user?.fullName}</p>
              <p className="text-xs text-slate-500">ID: {user?.candidateCode ?? 'N/A'}</p>
            </div>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle theme"
              className="rounded-xl border border-slate-200 p-2 text-slate-600 dark:border-slate-700 dark:text-slate-300"
            >
              {theme === 'light' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
            </button>
            <Button variant="ghost" size="sm" onClick={handleLogout}>
              <LogOut className="h-4 w-4" />
              Sign Out
            </Button>
          </div>
        </div>

        {/* Candidate Journey Stepper */}
        <div className="border-t border-slate-200/70 bg-slate-50/80 dark:border-slate-800 dark:bg-slate-950/60">
          <div className="mx-auto flex max-w-6xl items-center gap-1.5 overflow-x-auto px-4 py-2.5 sm:px-6 lg:px-8">
            {CANDIDATE_STEPS.map((s) => {
              const locked = s.id === 5 && !submittedFlag;
              const active = s.id === step;
              return (
                <button
                  key={s.id}
                  type="button"
                  disabled={locked}
                  onClick={() => goToStep(s.id)}
                  title={locked ? 'Unlocks after examination submission' : s.label}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                    locked
                      ? 'bg-slate-100 text-slate-400 border border-slate-200/60 cursor-not-allowed dark:bg-slate-900/40 dark:border-slate-800/60 dark:text-slate-600'
                      : active
                        ? 'bg-blue-600 text-white shadow-xs cursor-pointer'
                        : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100 cursor-pointer dark:bg-slate-900 dark:border-slate-800 dark:text-slate-300'
                  }`}
                >
                  <span className="opacity-75">{s.id}.</span>
                  <span>{s.label}</span>
                  {locked && <Lock className="h-3 w-3 opacity-60" />}
                </button>
              );
            })}
          </div>
        </div>
      </header>

      <main className="flex-1 mx-auto w-full max-w-6xl px-4 py-8 space-y-6 sm:px-6 lg:px-8">
        {submittedFlag && (
          <AlertBanner
            tone="success"
            title="Examination Submitted Successfully"
            message="Your answers have been recorded securely. Support, Help, and Feedback are now unlocked below."
          />
        )}

        {user?.accommodations &&
          ((user.accommodations.extraTimePercent ?? 0) > 0 ||
            user.accommodations.gazeAccommodation ||
            user.accommodations.screenReaderMode) && (
            <AlertBanner
              tone="info"
              title="Approved Examination Accommodations Active"
              message={`Extra Time: +${user.accommodations.extraTimePercent ?? 0}% | Gaze Accommodation: ${
                user.accommodations.gazeAccommodation ? 'Enabled' : 'Standard'
              }`}
            />
          )}

        {/* STEP 1: RICH CANDIDATE HOME PAGE (Inspired by Homepage) */}
        {step === 1 && (
          <div className="space-y-6">
            <Card className="bg-white dark:bg-slate-900">
              <div className="grid gap-8 lg:grid-cols-12 lg:items-center">
                <div className="lg:col-span-7 space-y-4">
                  <div className="inline-flex items-center gap-2 rounded-full border border-blue-200 bg-blue-50/80 px-3 py-1 text-xs font-semibold text-blue-700 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-300">
                    <span className="h-1.5 w-1.5 rounded-full bg-blue-600" />
                    Welcome, {user?.fullName}
                  </div>
                  <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 dark:text-white">
                    Smarter Examinations.{' '}
                    <span className="text-blue-600 dark:text-blue-400">Stronger Integrity.</span>
                  </h1>
                  <p className="text-sm sm:text-base leading-relaxed text-slate-600 dark:text-slate-300">
                    {branding.appName} unifies distraction-free assessment delivery, local-first AI
                    proctoring, resilient answer autosave, and human-reviewed fairness. Follow the
                    guided steps below before starting your exam.
                  </p>
                  <div className="grid grid-cols-3 gap-3 pt-2 text-xs text-slate-600 dark:text-slate-400">
                    <div className="flex items-center gap-1.5 font-medium">
                      <CheckCircle2 className="h-4 w-4 text-green-600 shrink-0" />
                      <span>WCAG 2.2 AA</span>
                    </div>
                    <div className="flex items-center gap-1.5 font-medium">
                      <Lock className="h-4 w-4 text-blue-600 shrink-0" />
                      <span>AES-256 Vault</span>
                    </div>
                    <div className="flex items-center gap-1.5 font-medium">
                      <WifiOff className="h-4 w-4 text-slate-700 dark:text-slate-300 shrink-0" />
                      <span>Auto-Recovery</span>
                    </div>
                  </div>
                </div>

                <div className="lg:col-span-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-1">
                  <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-4 dark:border-slate-800 dark:bg-slate-950/60 flex items-center justify-between">
                    <div>
                      <p className="text-xs text-slate-500">Assigned Examinations</p>
                      <p className="mt-1 text-2xl font-bold">{examsQ.data?.length ?? 0}</p>
                    </div>
                    <Calendar className="h-7 w-7 text-blue-600" />
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-4 dark:border-slate-800 dark:bg-slate-950/60 flex items-center justify-between">
                    <div>
                      <p className="text-xs text-slate-500">Candidate Verification</p>
                      <p className="mt-1 text-sm font-semibold">
                        {user?.emailVerified ? 'Verified Account' : 'Pending Verification'}
                      </p>
                    </div>
                    <CheckCircle2 className="h-7 w-7 text-green-600" />
                  </div>
                </div>
              </div>
            </Card>

            {/* 3-Step Assessment Workflow Strip */}
            <div className="grid gap-4 md:grid-cols-3">
              {[
                {
                  num: '01',
                  title: 'Calibrated Onboarding',
                  desc: 'Automated browser/device check, privacy consent, and neutral head-pose baseline.',
                },
                {
                  num: '02',
                  title: 'Resilient Exam Delivery',
                  desc: 'Server-authoritative timer, instant autosave, coding sandbox, and calm guidance.',
                },
                {
                  num: '03',
                  title: 'Human-Reviewed Fairness',
                  desc: 'AI signals never auto-disqualify; technical issues are separated from rule alerts.',
                },
              ].map((item) => (
                <Card key={item.num} className="space-y-2">
                  <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-xs font-bold text-white dark:bg-blue-600">
                    {item.num}
                  </span>
                  <h2 className="text-base font-semibold">{item.title}</h2>
                  <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    {item.desc}
                  </p>
                </Card>
              ))}
            </div>
          </div>
        )}

        {/* STEP 2: FEATURES CANDIDATE NEEDS TO KNOW */}
        {step === 2 && (
          <div className="space-y-5">
            <div className="space-y-1">
              <StatusBadge tone="info" label="Step 2 of 4 • Monitoring Features" />
              <h1 className="text-2xl font-bold">How AI Proctoring Works Fairly</h1>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                All monitoring is disclosed upfront. Signals never automatically disqualify you—every
                alert is reviewed by a human invigilator.
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {[
                { icon: Camera, title: 'Face Presence Check', desc: 'Confirms your face is visible in frame and separates camera/lighting glitches from absence.' },
                { icon: Eye, title: 'Head Pose & Gaze', desc: 'Calibrates your natural screen posture first so normal reading movements are respected.' },
                { icon: Cpu, title: 'Device Check', desc: 'Flags visible handheld phones inside the camera frame with clear, calm reminders.' },
                { icon: Mic, title: 'Voice Activity Check', desc: 'Detects sustained speech energy without recording or transcribing continuous audio.' },
                { icon: MonitorCheck, title: 'Browser Focus & Fullscreen', desc: 'Monitors tab switches and window focus changes during active assessment delivery.' },
                { icon: Lock, title: 'Encrypted Privacy', desc: 'Continuous video recording is disabled; snapshots are encrypted and access-restricted.' },
              ].map((f) => (
                <Card key={f.title} className="space-y-2.5">
                  <f.icon className="h-5 w-5 text-blue-600" />
                  <h2 className="text-base font-semibold">{f.title}</h2>
                  <p className="text-sm text-slate-600 dark:text-slate-400">{f.desc}</p>
                </Card>
              ))}
            </div>
          </div>
        )}

        {/* STEP 3: HOW IT WORKS, CONDUCT RULES & FULL POLICY THRESHOLD MATRIX */}
        {step === 3 && (
          <div className="space-y-6">
            <div className="space-y-1">
              <StatusBadge tone="info" label="Step 3 of 4 • Instructions & Policy Rules" />
              <h1 className="text-2xl font-bold">Examination Workflow & Monitoring Rules</h1>
            </div>

            <div className="grid gap-5 md:grid-cols-2">
              <Card className="space-y-3">
                <div className="flex items-center gap-2 font-semibold">
                  <BookOpen className="h-5 w-5 text-blue-600" />
                  <span>Step-by-Step Exam Flow</span>
                </div>
                <ol className="list-decimal list-inside space-y-2 text-sm text-slate-600 dark:text-slate-300">
                  <li>Select your assigned exam in Step 4 and acknowledge rules & privacy notice.</li>
                  <li>Run the automated browser, camera, microphone, and network check.</li>
                  <li>Complete neutral head-pose & lighting calibration (select your webcam if needed).</li>
                  <li>Verify your Candidate Code and test the unscored practice check.</li>
                  <li>Answer questions with automatic saving, question palette, and server-synced timer.</li>
                </ol>
              </Card>

              <Card className="space-y-3">
                <div className="flex items-center gap-2 font-semibold">
                  <Shield className="h-5 w-5 text-amber-600" />
                  <span>Candidate Conduct Rules</span>
                </div>
                <ul className="space-y-2 text-sm text-slate-600 dark:text-slate-300">
                  <li>• Sit in a well-lit private space with no additional people in camera view.</li>
                  <li>• Keep mobile phones, secondary monitors, and unauthorized notes away.</li>
                  <li>• Remain on the examination tab/window until you confirm final submission.</li>
                  <li>• If your network drops, keep answering—responses are cached locally and re-sync.</li>
                </ul>
              </Card>
            </div>

            {/* Policy Threshold Matrix matching Admin AI Configuration */}
            <Card className="space-y-4">
              <div>
                <h2 className="text-base font-bold">Standard Remote Proctoring Policy — Active Threshold Matrix</h2>
                <p className="text-xs text-slate-500">
                  These exact thresholds govern automated monitoring signals during your session. Brief natural glances under the duration threshold are ignored.
                </p>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 text-xs">
                {ruleEntries.map(([key, rule]) => (
                  <div
                    key={key}
                    className="rounded-xl border border-slate-200 p-3 dark:border-slate-800 space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {key}
                      </span>
                      <StatusBadge
                        tone={rule.enabled ? 'success' : 'neutral'}
                        label={rule.enabled ? 'Enabled' : 'Disabled'}
                      />
                    </div>
                    <p className="text-slate-500">
                      {EVENT_LABELS[key]} • Min Confidence: {Math.round(rule.minConfidence * 100)}% • Duration:{' '}
                      {rule.minDurationMs / 1000}s
                    </p>
                  </div>
                ))}
              </div>
            </Card>
          </div>
        )}

        {/* STEP 4: MY EXAMS (Results removed; Next disabled until exam submitted) */}
        {step === 4 && (
          <div className="space-y-6">
            <div className="space-y-1">
              <StatusBadge tone="success" label="Step 4 of 4 • Assigned Examinations" />
              <h1 className="text-2xl font-bold">My Examinations</h1>
              <p className="text-sm text-slate-500">
                Select your assessment to begin pre-exam calibration. Support & Feedback unlock once your exam is submitted.
              </p>
            </div>

            {examsQ.isLoading ? (
              <div className="grid gap-4 md:grid-cols-2">
                <Skeleton className="h-40 w-full" />
                <Skeleton className="h-40 w-full" />
              </div>
            ) : !examsQ.data?.length ? (
              <EmptyState
                title="No assigned examinations yet"
                description="When your organization assigns an assessment, it will appear here."
              />
            ) : (
              <div className="grid gap-4 md:grid-cols-2">
                {examsQ.data.map((exam) => (
                  <Card key={exam._id} className="flex flex-col justify-between space-y-4">
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h2 className="text-base font-semibold">{exam.title}</h2>
                          <p className="text-xs text-slate-500">
                            {exam.subject} • Mode: {exam.mode}
                          </p>
                        </div>
                        <StatusBadge
                          tone={exam.status === 'ACTIVE' ? 'success' : 'info'}
                          label={exam.status}
                        />
                      </div>
                      <div className="flex flex-wrap gap-4 text-xs text-slate-600 dark:text-slate-400">
                        <span className="flex items-center gap-1">
                          <Clock className="h-3.5 w-3.5" /> {exam.durationMinutes} min
                        </span>
                        <span>Total Marks: {exam.totalMarks}</span>
                        <span>Questions: {exam.questionIds?.length ?? 0}</span>
                      </div>
                    </div>

                    <div className="flex items-center justify-end border-t border-slate-200 pt-3 dark:border-slate-800">
                      <Link to={`/candidate/exam/${exam._id}/onboarding`}>
                        <Button size="sm">
                          <PlayCircle className="h-4 w-4" />
                          Start / Resume Examination
                        </Button>
                      </Link>
                    </div>
                  </Card>
                ))}
              </div>
            )}

            <Card className="space-y-3">
              <h2 className="text-base font-bold flex items-center gap-2">
                <Bell className="h-4 w-4 text-blue-600" />
                Notifications
              </h2>
              {!notifsQ.data?.length ? (
                <p className="text-sm text-slate-500">No notifications at this time.</p>
              ) : (
                notifsQ.data.slice(0, 5).map((n) => (
                  <div
                    key={n._id}
                    className="border-b border-slate-100 pb-2 last:border-0 last:pb-0 dark:border-slate-800"
                  >
                    <p className="text-sm font-medium">{n.title}</p>
                    <p className="text-xs text-slate-500">{n.message}</p>
                  </div>
                ))
              )}
            </Card>
          </div>
        )}

        {/* STEP 5: POST-SUBMISSION SUPPORT, HELP & FEEDBACK */}
        {step === 5 && submittedFlag && (
          <div className="space-y-6">
            <div className="space-y-1">
              <StatusBadge tone="info" label="Post-Submission • Support, Help & Feedback" />
              <h1 className="text-2xl font-bold">Contact, Institutional Support & Feedback</h1>
            </div>

            <div className="grid gap-6 lg:grid-cols-12">
              <div className="lg:col-span-7 space-y-4">
                <Card className="space-y-3">
                  <div className="flex items-center gap-2 font-semibold">
                    <HelpCircle className="h-5 w-5 text-blue-600" />
                    <span>Quick Help & Troubleshooting</span>
                  </div>
                  <SearchInput
                    value={helpQuery}
                    onChange={setHelpQuery}
                    placeholder="Search camera, mic, connectivity, appeals..."
                  />
                  <div className="space-y-2.5 pt-1">
                    {filteredHelp.map((item) => (
                      <div
                        key={item.title}
                        className="rounded-xl border border-slate-200 p-3 text-sm dark:border-slate-800"
                      >
                        <p className="font-semibold">{item.title}</p>
                        <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">{item.body}</p>
                      </div>
                    ))}
                  </div>
                </Card>

                <Card className="space-y-2">
                  <h2 className="text-base font-semibold">Institutional Support Contact</h2>
                  <p className="text-sm text-slate-600 dark:text-slate-400">
                    For technical interruptions, exam rescheduling, or incident review appeals,
                    contact <strong>{branding.organizationLegalName}</strong> at{' '}
                    <span className="font-medium text-blue-600">{branding.supportEmail}</span>
                    {branding.supportPhone ? ` (${branding.supportPhone})` : ''}.
                  </p>
                </Card>
              </div>

              <Card className="lg:col-span-5 space-y-4">
                <div className="flex items-center gap-2 font-semibold">
                  <MessageSquare className="h-5 w-5 text-blue-600" />
                  <span>Candidate Experience & Feedback</span>
                </div>
                {feedbackSent ? (
                  <AlertBanner
                    tone="success"
                    title="Feedback Recorded"
                    message="Thank you for sharing your examination experience with our assessment team."
                  />
                ) : (
                  <form
                    className="space-y-3"
                    onSubmit={(e) => {
                      e.preventDefault();
                      setFeedbackSent(true);
                    }}
                  >
                    <div className="space-y-1">
                      <label className="block text-sm font-medium">Overall Experience</label>
                      <select
                        value={feedbackRating}
                        onChange={(e) => setFeedbackRating(e.target.value)}
                        className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-900"
                      >
                        <option>5 - Excellent</option>
                        <option>4 - Good</option>
                        <option>3 - Fair</option>
                        <option>2 - Technical Issues</option>
                        <option>1 - Needs Support</option>
                      </select>
                    </div>
                    <Input
                      label="Assessment / Support Topic (optional)"
                      placeholder="e.g. Calibration, Timer, Coding Editor"
                    />
                    <div className="space-y-1">
                      <label className="block text-sm font-medium">Comments or Support Request</label>
                      <textarea
                        rows={4}
                        required
                        value={feedbackNotes}
                        onChange={(e) => setFeedbackNotes(e.target.value)}
                        placeholder="Share feedback or describe any technical issue experienced..."
                        className="w-full rounded-xl border border-slate-200 p-3 text-sm dark:border-slate-700 dark:bg-slate-950"
                      />
                    </div>
                    <Button type="submit" className="w-full">
                      Submit Feedback / Support Note
                    </Button>
                  </form>
                )}
              </Card>
            </div>
          </div>
        )}
      </main>

      {/* Bottom Back / Next Navigation Bar */}
      <footer className="sticky bottom-0 z-20 border-t border-slate-200 bg-white/95 backdrop-blur dark:border-slate-800 dark:bg-slate-900/95">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
          <Button
            variant="outline"
            disabled={step <= 1}
            onClick={() => goToStep(step - 1)}
          >
            <ArrowLeft className="h-4 w-4" />
            Back
          </Button>

          <span className="text-xs font-medium text-slate-500 text-center">
            {step === 4 && !submittedFlag
              ? 'Start & submit an examination to unlock Support & Feedback'
              : `Step ${step} of ${submittedFlag ? 5 : 4} — ${CANDIDATE_STEPS[step - 1].label}`}
          </span>

          <Button
            disabled={step >= maxAllowedStep}
            onClick={() => goToStep(step + 1)}
          >
            Next
            <ArrowRight className="h-4 w-4" />
          </Button>
        </div>
      </footer>
    </div>
  );
};
