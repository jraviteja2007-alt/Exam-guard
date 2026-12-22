import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  Building2,
  Camera,
  CheckCircle2,
  ChevronDown,
  Cpu,
  Eye,
  FileCheck2,
  Globe,
  Laptop,
  Lock,
  Mic,
  MonitorCheck,
  Shield,
  Users,
  WifiOff,
} from 'lucide-react';
import { Button, Card, StatusBadge } from '@examguard/ui';
import { useAuth } from '../../context/AuthContext';

const faqs = [
  {
    q: 'Does ExamGuard AI automatically fail or disqualify candidates based on AI alerts?',
    a: 'No. AI detections are treated strictly as assistive review signals. Every flagged event follows a structured human-review workflow where trained invigilators inspect evidence and examination context before any determination is made.',
  },
  {
    q: 'How does offline and hybrid examination delivery work?',
    a: 'The Electron desktop client downloads signed, integrity-verified examination packages and local AI models ahead of time. Answers and monitoring events are stored locally in encrypted SQLite and synchronized via idempotent APIs once connectivity returns.',
  },
  {
    q: 'Can ExamGuard AI integrate with an existing LMS or assessment engine?',
    a: 'Yes. Module B exposes a documented REST API and TypeScript SDK (@examguard/sdk) using organization-scoped API keys, without requiring unauthorized access to third-party platforms.',
  },
  {
    q: 'How are low-light rooms, glasses, and accessibility accommodations handled?',
    a: 'Pre-exam calibration captures a neutral baseline, technical quality indicators classify camera/lighting issues separately from behavioral events, and administrators can configure accommodations including extra time, permitted breaks, and gaze exemptions.',
  },
];

export const HomePage: React.FC = () => {
  const { branding } = useAuth();
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [demoSubmitted, setDemoSubmitted] = useState(false);

  return (
    <div>
      {/* Refined Enterprise Hero */}
      <section className="border-b border-slate-200/80 bg-white py-16 lg:py-24 dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto grid max-w-7xl gap-12 px-4 sm:px-6 lg:grid-cols-12 lg:items-center lg:px-8">
          <div className="space-y-6 lg:col-span-6">
            <div className="inline-flex items-center gap-2 rounded-full border border-blue-200 bg-blue-50/80 px-3 py-1 text-xs font-semibold text-blue-700 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-300">
              <span className="h-1.5 w-1.5 rounded-full bg-blue-600" />
              Enterprise Assessment & AI Proctoring
            </div>

            <h1 className="text-4xl font-bold tracking-tight text-slate-900 sm:text-[3.25rem] sm:leading-[1.08] dark:text-white">
              Smarter Examinations.{' '}
              <span className="text-blue-600 dark:text-blue-400">Stronger Integrity.</span>
            </h1>

            <p className="max-w-xl text-base sm:text-lg leading-relaxed text-slate-600 dark:text-slate-300">
              {branding.appName} unifies distraction-free assessment delivery, local-first AI
              proctoring, offline desktop reliability, and human-reviewed centralized invigilation.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link to="/register">
                <Button size="lg">
                  Get Started
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
              <Link to="/features">
                <Button variant="outline" size="lg">
                  Explore Platform
                </Button>
              </Link>
              <Link to="/ai-lab">
                <Button variant="ghost" size="lg">
                  Try AI Monitoring Lab
                </Button>
              </Link>
            </div>

            <div className="grid grid-cols-3 gap-4 border-t border-slate-200/80 pt-6 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-400">
              <div className="flex items-center gap-2 font-medium">
                <CheckCircle2 className="h-4 w-4 text-green-600 shrink-0" />
                <span>WCAG 2.2 AA</span>
              </div>
              <div className="flex items-center gap-2 font-medium">
                <Lock className="h-4 w-4 text-blue-600 shrink-0" />
                <span>AES-256 Vault</span>
              </div>
              <div className="flex items-center gap-2 font-medium">
                <WifiOff className="h-4 w-4 text-slate-700 dark:text-slate-300 shrink-0" />
                <span>Offline Desktop</span>
              </div>
            </div>
          </div>

          {/* Crisp Dashboard Interface Preview */}
          <div className="lg:col-span-6">
            <div className="rounded-2xl border border-slate-200/90 bg-slate-50 p-2 shadow-[0_12px_40px_rgba(15,23,42,0.08)] dark:border-slate-800 dark:bg-slate-950">
              <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
                <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-800">
                  <div className="flex items-center gap-2">
                    <span className="flex h-6 w-6 items-center justify-center rounded-md bg-blue-50 text-blue-600 dark:bg-blue-950">
                      <Activity className="h-3.5 w-3.5" />
                    </span>
                    <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      Command Centre — Interface Preview
                    </span>
                  </div>
                  <StatusBadge tone="success" label="Policy Locked v1" />
                </div>

                <div className="space-y-4 p-4">
                  <div className="grid grid-cols-3 gap-3">
                    {[
                      { k: 'Delivery', v: 'Online & Offline' },
                      { k: 'Inference', v: 'Local CV + VAD' },
                      { k: 'Governance', v: 'Human Review' },
                    ].map((stat) => (
                      <div
                        key={stat.k}
                        className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/60"
                      >
                        <p className="text-[11px] font-medium text-slate-500">{stat.k}</p>
                        <p className="mt-1 text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {stat.v}
                        </p>
                      </div>
                    ))}
                  </div>

                  <div className="rounded-xl border border-slate-200/80 bg-slate-50/50 p-3.5 space-y-2.5 dark:border-slate-800 dark:bg-slate-950/40">
                    <div className="flex items-center justify-between text-[11px] font-medium text-slate-500">
                      <span>Temporal Signal Lifecycle</span>
                      <span>Observed → Confirmed → Reviewed</span>
                    </div>
                    <div className="flex items-center justify-between rounded-lg border border-slate-200/70 bg-white px-3 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-900">
                      <span className="flex items-center gap-2 font-medium">
                        <Camera className="h-3.5 w-3.5 text-blue-600" />
                        Neutral Head-Pose Calibration
                      </span>
                      <StatusBadge tone="success" label="Verified" />
                    </div>
                    <div className="flex items-center justify-between rounded-lg border border-slate-200/70 bg-white px-3 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-900">
                      <span className="flex items-center gap-2 font-medium">
                        <Shield className="h-3.5 w-3.5 text-amber-600" />
                        Technical Issues Isolated from Alerts
                      </span>
                      <StatusBadge tone="warning" label="Guarded" />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Workflow Strip */}
      <section className="border-b border-slate-200/80 bg-slate-50 py-10 dark:border-slate-800 dark:bg-slate-950">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 grid gap-6 md:grid-cols-3">
          {[
            { step: '01', title: 'Calibrated Onboarding', desc: 'Compatibility checks, privacy consent, and neutral baseline calibration.' },
            { step: '02', title: 'Resilient Delivery', desc: 'Server-authoritative timer, autosave, sandboxed coding, and offline SQLite.' },
            { step: '03', title: 'Audited Human Review', desc: 'Priority-ranked alerts with encrypted snapshots and PDF/CSV/Excel reports.' },
          ].map((item) => (
            <div key={item.step} className="flex items-start gap-3.5">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-xs font-bold text-white dark:bg-blue-600">
                {item.step}
              </span>
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">{item.title}</h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">{item.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Core AI Detection Capabilities */}
      <section className="py-16 lg:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl space-y-2">
            <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">
              Transparent, Modular AI Proctoring
            </h2>
            <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400">
              Local-first computer vision, audio activity detection, and authorized browser/desktop
              telemetry smoothed across consecutive frames.
            </p>
          </div>

          <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {[
              {
                icon: Camera,
                title: 'Face Visibility & Multi-Face',
                desc: 'Verifies single-candidate presence and classifies camera disconnection or low lighting separately from candidate absence.',
              },
              {
                icon: Eye,
                title: 'Head Pose & Gaze Signals',
                desc: 'Calibrates neutral yaw, pitch, and roll at session start and treats gaze signals as assistive indicators—never proof of misconduct.',
              },
              {
                icon: Cpu,
                title: 'Visible Device Detection',
                desc: 'Supports licensed ONNX/YOLO object detection for mobile phones inside the camera field of view with bounding-box metadata.',
              },
              {
                icon: Mic,
                title: 'Voice Activity Detection',
                desc: 'Identifies sustained speech energy in the 300–3400 Hz band without continuous speech transcription by default.',
              },
              {
                icon: MonitorCheck,
                title: 'Browser & Focus Telemetry',
                desc: 'Records tab switches, window focus loss, and fullscreen exits with calm, non-accusatory candidate guidance.',
              },
              {
                icon: FileCheck2,
                title: 'Encrypted Evidence Vault',
                desc: 'Captures event-triggered AES-256 encrypted snapshots rather than continuous recording, enabling auditable human review.',
              },
            ].map((item) => (
              <Card
                key={item.title}
                className="space-y-3 transition-all duration-150 hover:border-blue-300/80 hover:shadow-md dark:hover:border-blue-700"
              >
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400">
                  <item.icon className="h-5 w-5" />
                </div>
                <h3 className="text-base font-semibold">{item.title}</h3>
                <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">{item.desc}</p>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* Dual Architecture */}
      <section className="border-y border-slate-200/80 bg-white py-16 dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 grid gap-6 lg:grid-cols-2">
          <Card className="space-y-4 bg-slate-50/50 dark:bg-slate-950/40">
            <div className="flex items-center gap-2 text-blue-600 font-semibold text-xs uppercase tracking-wider">
              <Globe className="h-4 w-4" />
              <span>Module A — Examination Management</span>
            </div>
            <h3 className="text-xl font-bold">End-to-End Assessment Operations</h3>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Author 8 question types including sandboxed coding tasks, organize multi-centre schedules,
              deliver distraction-free assessments with server-authoritative timers, and publish verified results.
            </p>
            <ul className="space-y-2 text-sm text-slate-700 dark:text-slate-300">
              <li className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-green-600" /> Multi-tenant organization & centre isolation</li>
              <li className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-green-600" /> Automatic answer saving with local recovery</li>
              <li className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-green-600" /> Exportable integrity reports (PDF, CSV, Excel)</li>
            </ul>
          </Card>

          <Card className="space-y-4 bg-slate-50/50 dark:bg-slate-950/40">
            <div className="flex items-center gap-2 text-blue-600 font-semibold text-xs uppercase tracking-wider">
              <Laptop className="h-4 w-4" />
              <span>Module B — Proctoring SDK & Desktop</span>
            </div>
            <h3 className="text-xl font-bold">Web, Desktop & Third-Party Integration</h3>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Run proctoring inside authorized third-party assessment platforms via REST & SDK, or
              deploy our sandboxed Electron desktop client with SQLite offline persistence and HMAC-signed packages.
            </p>
            <ul className="space-y-2 text-sm text-slate-700 dark:text-slate-300">
              <li className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-green-600" /> Local AI inference minimizes bandwidth & latency</li>
              <li className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-green-600" /> Idempotent offline-to-online synchronization</li>
              <li className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-green-600" /> Context-isolated Electron security model</li>
            </ul>
          </Card>
        </div>
      </section>

      {/* Sectors */}
      <section className="py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 grid gap-6 md:grid-cols-3">
          <Card className="space-y-3">
            <Building2 className="h-6 w-6 text-blue-600" />
            <h3 className="text-lg font-semibold">Educational Institutions</h3>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Conduct semester exams, entrance tests, and hybrid campus-centre assessments with
              accommodations and department-level governance.
            </p>
          </Card>
          <Card className="space-y-3">
            <Users className="h-6 w-6 text-blue-600" />
            <h3 className="text-lg font-semibold">Recruitment & Certification</h3>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Deliver coding and technical screening assessments at scale with sandboxed execution,
              calibrated proctoring, and transparent appeal workflows.
            </p>
          </Card>
          <Card className="space-y-3">
            <Shield className="h-6 w-6 text-blue-600" />
            <h3 className="text-lg font-semibold">Privacy & Fairness First</h3>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Explicit privacy disclosures before exam start, zero covert surveillance, and no
              inference of protected demographic attributes.
            </p>
          </Card>
        </div>
      </section>

      {/* FAQ & Demo Request */}
      <section className="border-t border-slate-200/80 bg-white py-16 dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 grid gap-12 lg:grid-cols-12">
          <div className="lg:col-span-7 space-y-4">
            <h2 className="text-2xl font-bold">Frequently Asked Questions</h2>
            <div className="space-y-3">
              {faqs.map((item, idx) => (
                <div
                  key={item.q}
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => setOpenFaq(openFaq === idx ? null : idx)}
                    className="flex w-full items-center justify-between px-5 py-4 text-left text-sm font-semibold hover:bg-slate-50 dark:hover:bg-slate-800/50"
                  >
                    <span>{item.q}</span>
                    <ChevronDown
                      className={`h-4 w-4 shrink-0 transition-transform ${openFaq === idx ? 'rotate-180' : ''}`}
                    />
                  </button>
                  {openFaq === idx && (
                    <p className="border-t border-slate-200 px-5 py-3.5 text-sm leading-relaxed text-slate-600 dark:border-slate-800 dark:text-slate-400">
                      {item.a}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-5">
            <Card className="space-y-4">
              <h2 className="text-xl font-bold">Request a Pilot Demonstration</h2>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                Evaluate {branding.appName} with your examination cell or hiring team.
              </p>
              {demoSubmitted ? (
                <div className="rounded-xl border border-green-200 bg-green-50 p-4 text-sm text-green-800 dark:border-green-800 dark:bg-green-950/50 dark:text-green-300">
                  Thank you. Your demonstration inquiry has been recorded locally for pilot follow-up.
                </div>
              ) : (
                <form
                  className="space-y-3"
                  onSubmit={(e) => {
                    e.preventDefault();
                    setDemoSubmitted(true);
                  }}
                >
                  <input
                    required
                    placeholder="Full name"
                    className="h-10 w-full rounded-xl border border-slate-200 px-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 dark:border-slate-700 dark:bg-slate-950"
                  />
                  <input
                    required
                    type="email"
                    placeholder="Work or institutional email"
                    className="h-10 w-full rounded-xl border border-slate-200 px-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 dark:border-slate-700 dark:bg-slate-950"
                  />
                  <input
                    required
                    placeholder="Institution / Organization"
                    className="h-10 w-full rounded-xl border border-slate-200 px-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 dark:border-slate-700 dark:bg-slate-950"
                  />
                  <Button type="submit" className="w-full">
                    Submit Request
                  </Button>
                </form>
              )}
            </Card>
          </div>
        </div>
      </section>
    </div>
  );
};
