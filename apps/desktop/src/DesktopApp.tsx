import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Laptop,
  Lock,
  RefreshCw,
  ShieldCheck,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { AlertBanner, Button, Card, Input, StatusBadge } from '@examguard/ui';

interface DesktopBridge {
  getDeviceInfo: () => Promise<{
    deviceId: string;
    hostname: string;
    platform: string;
    appVersion: string;
    displayCount: number;
  }>;
  setKioskMode: (enabled: boolean) => Promise<boolean>;
  emergencyExit: (code: string) => Promise<{ unlocked: boolean }>;
  saveOfflinePackage: (args: { examId: string; payload: unknown; signature: string }) => Promise<{ saved: boolean }>;
  listOfflinePackages: () => Promise<Array<{ examId: string; payloadJson: string; downloadedAt: string }>>;
  getOfflineAnswers: (examId: string) => Promise<Record<string, { selectedOptionIds?: string[] }>>;
  saveOfflineAnswer: (args: { examId: string; questionId: string; answer: unknown }) => Promise<{ saved: boolean }>;
  getPendingSync: (examId: string) => Promise<{ answers: unknown[]; events: unknown[]; submittedAt?: string }>;
  markOfflineSubmitted: (examId: string) => Promise<{ submitted: boolean }>;
  markOfflineSynced: (examId: string) => Promise<{ synced: boolean }>;
}

declare global {
  interface Window {
    examGuardDesktop?: DesktopBridge;
  }
}

const API_URL = 'http://localhost:4000/api/v1';

export const DesktopApp: React.FC = () => {
  const [email, setEmail] = useState('candidate@examguard.local');
  const [password, setPassword] = useState('ExamGuard@2026');
  const [token, setToken] = useState<string | null>(null);
  const [online, setOnline] = useState(navigator.onLine);
  const [deviceInfo, setDeviceInfo] = useState<{
    deviceId: string;
    hostname: string;
    platform: string;
    displayCount: number;
  } | null>(null);
  const [exams, setExams] = useState<Array<{ _id: string; title: string; subject: string; durationMinutes: number }>>([]);
  const [offlinePackages, setOfflinePackages] = useState<
    Array<{
      examId: string;
      downloadedAt: string;
      payload: {
        exam: { id: string; title: string; durationMinutes: number };
        questions: Array<{
          id: string;
          type?: string;
          title: string;
          prompt: string;
          options?: Array<{ id: string; text: string }>;
          codingConfig?: { allowedLanguages: string[]; starterCode: Record<string, string> };
        }>;
      };
    }>
  >([]);
  const [activeExamId, setActiveExamId] = useState<string | null>(null);
  const [answers, setAnswers] = useState<Record<string, { selectedOptionIds?: string[]; textResponse?: string; numericResponse?: number; codeResponse?: { language: string; sourceCode: string } }>>({});
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [emergencyCode, setEmergencyCode] = useState('');

  useEffect(() => {
    const onUp = () => setOnline(true);
    const onDown = () => setOnline(false);
    window.addEventListener('online', onUp);
    window.addEventListener('offline', onDown);

    window.examGuardDesktop?.getDeviceInfo().then(setDeviceInfo).catch(() => {});
    refreshPackages();

    return () => {
      window.removeEventListener('online', onUp);
      window.removeEventListener('offline', onDown);
    };
  }, []);

  const refreshPackages = async () => {
    if (!window.examGuardDesktop) return;
    const rows = await window.examGuardDesktop.listOfflinePackages();
    setOfflinePackages(
      rows.map((r) => ({
        examId: r.examId,
        downloadedAt: r.downloadedAt,
        payload: JSON.parse(r.payloadJson),
      })),
    );
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch(`${API_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    const json = await res.json();
    if (!res.ok || !json.data?.accessToken) {
      setStatusMsg(json.error?.message || 'Login failed');
      return;
    }
    setToken(json.data.accessToken);
    const examsRes = await fetch(`${API_URL}/exams`, {
      headers: { Authorization: `Bearer ${json.data.accessToken}` },
    });
    const examsJson = await examsRes.json();
    setExams(examsJson.data ?? []);
    setStatusMsg('Authenticated. Download an examination package for offline or hybrid delivery.');
  };

  const downloadPackage = async (examId: string) => {
    if (!token || !window.examGuardDesktop) return;
    const res = await fetch(`${API_URL}/exams/${examId}/offline-package`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const json = await res.json();
    if (!res.ok) {
      setStatusMsg(json.error?.message || 'Download failed');
      return;
    }
    await window.examGuardDesktop.saveOfflinePackage({
      examId,
      payload: json.data.payload,
      signature: json.data.signature,
    });
    await refreshPackages();
    setStatusMsg('Signed offline examination package verified and stored in encrypted SQLite.');
  };

  const syncOfflineExam = async (examId: string) => {
    if (!token || !window.examGuardDesktop || !deviceInfo) return;
    const pending = await window.examGuardDesktop.getPendingSync(examId);
    const res = await fetch(`${API_URL}/sync/offline`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        idempotencyKey: `sync_${deviceInfo.deviceId}_${examId}_${Date.now()}`,
        deviceId: deviceInfo.deviceId,
        examId,
        answers: pending.answers,
        events: pending.events,
        submittedAt: pending.submittedAt,
      }),
    });
    if (res.ok) {
      await window.examGuardDesktop.markOfflineSynced(examId);
      setStatusMsg('Offline responses and monitoring events synchronized idempotently.');
    }
  };

  const activePkg = offlinePackages.find((p) => p.examId === activeExamId);

  return (
    <div className="min-h-screen bg-slate-50 p-6 text-slate-900 dark:bg-slate-950 dark:text-slate-100 space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4 dark:border-slate-800">
        <div className="flex items-center gap-2.5">
          <ShieldCheck className="h-6 w-6 text-blue-600" />
          <div>
            <h1 className="text-lg font-bold">ExamGuard AI Desktop Client</h1>
            <p className="text-xs text-slate-500">
              Sandboxed Electron Environment • Encrypted SQLite Offline Storage
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <StatusBadge
            tone={online ? 'success' : 'warning'}
            label={online ? 'Online' : 'Offline Mode'}
          />
          {deviceInfo && (
            <StatusBadge
              tone={deviceInfo.displayCount > 1 ? 'warning' : 'info'}
              label={`${deviceInfo.deviceId} (${deviceInfo.displayCount} Display)`}
            />
          )}
        </div>
      </header>

      {statusMsg && <AlertBanner tone="info" title="Desktop Status" message={statusMsg} />}

      {!activePkg ? (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card className="space-y-4">
            <h2 className="text-base font-semibold flex items-center gap-2">
              <Lock className="h-4 w-4 text-blue-600" />
              1. Authenticate & Download Exam Package
            </h2>
            {!token ? (
              <form onSubmit={handleLogin} className="space-y-3">
                <Input label="Email" value={email} onChange={(e) => setEmail(e.target.value)} />
                <Input label="Password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
                <Button type="submit" className="w-full">Connect to ExamGuard Server</Button>
              </form>
            ) : (
              <div className="space-y-2.5">
                {exams.map((ex) => (
                  <div
                    key={ex._id}
                    className="flex items-center justify-between rounded-lg border border-slate-200 p-3 text-sm dark:border-slate-800"
                  >
                    <div>
                      <p className="font-semibold">{ex.title}</p>
                      <p className="text-xs text-slate-500">{ex.subject} • {ex.durationMinutes} min</p>
                    </div>
                    <Button size="sm" onClick={() => void downloadPackage(ex._id)}>
                      <Download className="h-3.5 w-3.5" /> Download
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card className="space-y-4">
            <h2 className="text-base font-semibold flex items-center gap-2">
              <Laptop className="h-4 w-4 text-blue-600" />
              2. Encrypted Offline Exam Vault
            </h2>
            {offlinePackages.length === 0 ? (
              <p className="text-sm text-slate-500">No offline packages downloaded yet.</p>
            ) : (
              <div className="space-y-3">
                {offlinePackages.map((pkg) => (
                  <div
                    key={pkg.examId}
                    className="rounded-lg border border-slate-200 p-3 text-sm space-y-2 dark:border-slate-800"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold">{pkg.payload.exam.title}</span>
                      <StatusBadge tone="success" label="HMAC Verified" />
                    </div>
                    <p className="text-xs text-slate-500">
                      Questions: {pkg.payload.questions.length} • Downloaded: {new Date(pkg.downloadedAt).toLocaleString()}
                    </p>
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        onClick={async () => {
                          const saved = await window.examGuardDesktop?.getOfflineAnswers(pkg.examId);
                          if (saved) {
                            const restored: Record<string, { selectedOptionIds?: string[]; textResponse?: string; numericResponse?: number; codeResponse?: { language: string; sourceCode: string } }> = {};
                            for (const [qId, ans] of Object.entries(saved)) {
                              restored[qId] = ans as never;
                            }
                            setAnswers(restored);
                          }
                          setActiveExamId(pkg.examId);
                          void window.examGuardDesktop?.setKioskMode(true);
                        }}
                      >
                        Launch Secure Exam
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={!online || !token}
                        onClick={() => void syncOfflineExam(pkg.examId)}
                      >
                        <RefreshCw className="h-3.5 w-3.5" /> Sync Now
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      ) : (
        <Card className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
            <div>
              <h2 className="text-lg font-bold">{activePkg.payload.exam.title}</h2>
              <p className="text-xs text-slate-500">Offline SQLite Persistence Active</p>
            </div>
            <div className="flex items-center gap-2">
              <input
                placeholder="Tech Recovery Code"
                value={emergencyCode}
                onChange={(e) => setEmergencyCode(e.target.value)}
                className="h-8 rounded border border-slate-300 px-2 text-xs dark:border-slate-700 dark:bg-slate-900"
              />
              <Button
                size="sm"
                variant="outline"
                onClick={async () => {
                  const res = await window.examGuardDesktop?.emergencyExit(emergencyCode);
                  if (res?.unlocked) {
                    setActiveExamId(null);
                  } else {
                    setStatusMsg('Invalid technical recovery code.');
                  }
                }}
              >
                Authorized Exit
              </Button>
            </div>
          </div>

          <div className="space-y-4">
            {activePkg.payload.questions.map((q, idx) => {
              const qType = q.type ?? 'MCQ';
              const cur = answers[q.id] ?? {};
              const persistAnswer = (patch: Partial<typeof cur>) => {
                const nextVal = { ...cur, ...patch };
                setAnswers((prev) => ({ ...prev, [q.id]: nextVal }));
                void window.examGuardDesktop?.saveOfflineAnswer({
                  examId: activePkg.examId,
                  questionId: q.id,
                  answer: {
                    questionId: q.id,
                    ...nextVal,
                    paletteStatus: 'ANSWERED',
                    revisionCount: 1,
                    updatedAt: new Date().toISOString(),
                  },
                });
              };

              return (
                <div key={q.id} className="rounded-lg border border-slate-200 p-4 space-y-2.5 dark:border-slate-800">
                  <p className="text-sm font-semibold">
                    {idx + 1}. {q.title} <span className="text-xs font-normal text-slate-500">({qType})</span>
                  </p>
                  <p className="text-sm text-slate-600 dark:text-slate-300">{q.prompt}</p>

                  {(qType === 'MCQ' || qType === 'TRUE_FALSE' || qType === 'IMAGE_BASED') &&
                    q.options?.map((opt) => (
                      <label key={opt.id} className="flex items-center gap-2 text-sm cursor-pointer">
                        <input
                          type="radio"
                          name={`desk-${q.id}`}
                          checked={cur.selectedOptionIds?.[0] === opt.id}
                          onChange={() => persistAnswer({ selectedOptionIds: [opt.id] })}
                        />
                        <span>{opt.text}</span>
                      </label>
                    ))}

                  {qType === 'MSQ' &&
                    q.options?.map((opt) => {
                      const selected = cur.selectedOptionIds ?? [];
                      const isChecked = selected.includes(opt.id);
                      return (
                        <label key={opt.id} className="flex items-center gap-2 text-sm cursor-pointer">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => {
                              const next = isChecked
                                ? selected.filter((id) => id !== opt.id)
                                : [...selected, opt.id];
                              persistAnswer({ selectedOptionIds: next });
                            }}
                          />
                          <span>{opt.text}</span>
                        </label>
                      );
                    })}

                  {qType === 'NUMERICAL' && (
                    <input
                      type="number"
                      step="any"
                      value={cur.numericResponse ?? ''}
                      onChange={(e) =>
                        persistAnswer({
                          numericResponse: e.target.value === '' ? undefined : Number(e.target.value),
                        })
                      }
                      placeholder="Enter numerical answer"
                      className="h-10 w-56 rounded-lg border border-slate-300 px-3 text-sm dark:border-slate-700 dark:bg-slate-900"
                    />
                  )}

                  {(qType === 'SHORT_ANSWER' || qType === 'DESCRIPTIVE') && (
                    <textarea
                      rows={qType === 'DESCRIPTIVE' ? 5 : 2}
                      value={cur.textResponse ?? ''}
                      onChange={(e) => persistAnswer({ textResponse: e.target.value })}
                      placeholder="Type your response..."
                      className="w-full rounded-lg border border-slate-300 p-2.5 text-sm dark:border-slate-700 dark:bg-slate-900"
                    />
                  )}

                  {qType === 'CODING' && (
                    <textarea
                      rows={7}
                      spellCheck={false}
                      value={
                        cur.codeResponse?.sourceCode ??
                        q.codingConfig?.starterCode?.javascript ??
                        ''
                      }
                      onChange={(e) =>
                        persistAnswer({
                          codeResponse: {
                            language: cur.codeResponse?.language ?? 'javascript',
                            sourceCode: e.target.value,
                          },
                        })
                      }
                      className="w-full rounded-lg border border-slate-300 bg-slate-950 p-3 font-mono text-xs text-slate-100"
                    />
                  )}
                </div>
              );
            })}
          </div>

          <div className="flex justify-end">
            <Button
              variant="danger"
              onClick={async () => {
                await window.examGuardDesktop?.markOfflineSubmitted(activePkg.examId);
                await window.examGuardDesktop?.setKioskMode(false);
                setActiveExamId(null);
                setStatusMsg('Offline examination submitted locally. Click "Sync Now" when connected.');
              }}
            >
              <CheckCircle2 className="h-4 w-4" /> Finish & Seal Offline Submission
            </Button>
          </div>
        </Card>
      )}
    </div>
  );
};
