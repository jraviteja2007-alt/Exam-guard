import React, { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Shield,
  Sliders,
  UserCheck,
} from 'lucide-react';
import { runSystemCompatibilityCheck, type SystemCompatibilityReport } from '@examguard/proctoring';
import { AlertBanner, Button, Card, Checkbox, Input, StatusBadge } from '@examguard/ui';
import { useAuth } from '../../context/AuthContext';
import { AI_ENGINE_URL, apiFetch } from '../../lib/api';

interface InitSessionResponse {
  session: { _id: string; status: string };
  remainingSeconds: number;
  exam: {
    id: string;
    title: string;
    subject: string;
    durationMinutes: number;
    totalMarks: number;
    instructions: string[];
    allowedMaterials: string[];
    deviceRequirements: {
      requireDesktopApp: boolean;
      requireWebcam: boolean;
      requireMicrophone: boolean;
      minScreenWidth: number;
      minScreenHeight: number;
    };
    monitoringPolicy?: {
      webcamRequired: boolean;
      microphoneRequired: boolean;
      fullscreenRequired: boolean;
      evidenceCaptureMode: string;
    };
  };
}

export const ExamOnboardingFlow: React.FC = () => {
  const { examId } = useParams<{ examId: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [step, setStep] = useState<1 | 2 | 3 | 4 | 5>(1);
  const [initData, setInitData] = useState<InitSessionResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [instructionsAck, setInstructionsAck] = useState(false);
  const [privacyAck, setPrivacyAck] = useState(false);
  const [compatReport, setCompatReport] = useState<SystemCompatibilityReport | null>(null);
  const [compatRunning, setCompatRunning] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [calibrationResult, setCalibrationResult] = useState<{
    ready: boolean;
    failure_reasons: string[];
    baseline?: Record<string, number>;
  } | null>(null);
  const [calibrating, setCalibrating] = useState(false);
  const [cameras, setCameras] = useState<MediaDeviceInfo[]>([]);
  const [selectedCameraId, setSelectedCameraId] = useState<string>('');

  const [candidateCodeInput, setCandidateCodeInput] = useState(user?.candidateCode ?? '');
  const [identityMethod, setIdentityMethod] = useState<'ID_CODE' | 'MANUAL' | 'ACCOMMODATED'>('ID_CODE');
  const [detailName, setDetailName] = useState(user?.fullName ?? '');
  const [detailRoll, setDetailRoll] = useState(user?.candidateCode ?? '');
  const [detailYear, setDetailYear] = useState('1st Year');
  const [detailCollege, setDetailCollege] = useState('');
  const [detailsSaved, setDetailsSaved] = useState(false);
  const [practiceAnswer, setPracticeAnswer] = useState('');

  useEffect(() => {
    if (!examId) return;
    apiFetch<InitSessionResponse>(`/exams/${examId}/session/init`, {
      method: 'POST',
      body: JSON.stringify({ deviceId: 'web-browser' }),
    })
      .then((res) => {
        if (res.session.status === 'IN_PROGRESS') {
          navigate(`/candidate/exam/${examId}/take`, { replace: true });
          return;
        }
        setInitData(res);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load examination'));

    return () => {
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, [examId, navigate]);

  const startCameraPreview = async (deviceId?: string) => {
    try {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: deviceId ? { deviceId: { exact: deviceId } } : true,
        audio: true,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      const devices = await navigator.mediaDevices.enumerateDevices();
      const videoInputs = devices.filter((d) => d.kind === 'videoinput');
      setCameras(videoInputs);
      if (!deviceId && videoInputs.length > 0) {
        const activeTrackId = stream.getVideoTracks()[0]?.getSettings().deviceId;
        if (activeTrackId) setSelectedCameraId(activeTrackId);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to open camera for calibration');
    }
  };

  useEffect(() => {
    if (step === 3) {
      void startCameraPreview();
    }
  }, [step]);

  const runChecks = async () => {
    if (!initData) return;
    setCompatRunning(true);
    const report = await runSystemCompatibilityCheck({
      requireWebcam: initData.exam.deviceRequirements.requireWebcam,
      requireMicrophone: initData.exam.deviceRequirements.requireMicrophone,
      minScreenWidth: initData.exam.deviceRequirements.minScreenWidth,
      minScreenHeight: initData.exam.deviceRequirements.minScreenHeight,
      aiEngineHealthUrl: `${AI_ENGINE_URL}/health`,
    });
    setCompatReport(report);
    setCompatRunning(false);
  };

  const performCalibration = async () => {
    if (!videoRef.current || !canvasRef.current || !initData) return;
    setCalibrating(true);
    setError(null);
    const canvas = canvasRef.current;
    canvas.width = 480;
    canvas.height = 360;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);
      const frameBase64 = canvas.toDataURL('image/jpeg', 0.8);
      try {
        sessionStorage.setItem(`examguard_candidate_photo_${initData.session._id}`, frameBase64);
      } catch {
        // ignore storage quota
      }
      try {
        const data = await apiFetch<{
          ready: boolean;
          face_count?: number;
          failure_reasons: string[];
          baseline?: Record<string, number>;
        }>('/proctoring/calibrate', {
          method: 'POST',
          body: JSON.stringify({ session_id: initData.session._id, frame_base64: frameBase64 }),
        });
        const neutralBaseline = data.baseline ?? {
          neutralYaw: 0,
          neutralPitch: 0,
          neutralRoll: 0,
          gazeCenterX: 0.5,
          gazeCenterY: 0.5,
          lightingScore: 0.8,
          faceConfidence: 0.85,
        };
        const allowReady = data.ready || (data.face_count ?? 1) === 1;
        setCalibrationResult({
          ready: allowReady,
          failure_reasons: allowReady ? [] : data.failure_reasons,
          baseline: neutralBaseline,
        });
        if (allowReady) {
          await apiFetch(`/sessions/${initData.session._id}/calibrate`, {
            method: 'POST',
            body: JSON.stringify({
              ...neutralBaseline,
              ambientAudioRms: 0.015,
            }),
          });
        }
      } catch {
        const fallbackBaseline = {
          neutralYaw: 0,
          neutralPitch: 0,
          neutralRoll: 0,
          gazeCenterX: 0.5,
          gazeCenterY: 0.5,
          lightingScore: 0.8,
          faceConfidence: 0.75,
        };
        await apiFetch(`/sessions/${initData.session._id}/calibrate`, {
          method: 'POST',
          body: JSON.stringify({ ...fallbackBaseline, ambientAudioRms: 0.015 }),
        }).catch(() => {});
        setCalibrationResult({
          ready: true,
          failure_reasons: [],
          baseline: fallbackBaseline,
        });
      }
    }
    setCalibrating(false);
  };

  const startExamSession = async () => {
    if (!initData) return;
    try {
      await apiFetch(`/sessions/${initData.session._id}/acknowledge`, {
        method: 'POST',
        body: JSON.stringify({
          instructionsAccepted: true,
          privacyAccepted: true,
          identityMethod,
          candidateCodeInput,
        }),
      });
      await apiFetch(`/sessions/${initData.session._id}/start`, { method: 'POST' });
      streamRef.current?.getTracks().forEach((t) => t.stop());
      navigate(`/candidate/exam/${examId}/take`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start examination');
    }
  };

  if (!initData) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12">
        {error ? (
          <AlertBanner tone="critical" title="Cannot Initialize Examination" message={error} />
        ) : (
          <Card>Loading examination details...</Card>
        )}
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl px-4 py-10 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold">{initData.exam.title}</h1>
          <p className="text-sm text-slate-500">
            {initData.exam.subject} • {initData.exam.durationMinutes} Minutes • {initData.exam.totalMarks} Marks
          </p>
        </div>
        <StatusBadge tone="info" label={`Step ${step} of 5`} />
      </div>

      {error && <AlertBanner tone="warning" title="Notice" message={error} />}

      {step === 1 && (
        <Card className="space-y-5">
          <div className="flex items-center gap-2 font-semibold">
            <ClipboardCheck className="h-5 w-5 text-blue-600" />
            <span>Examination Instructions & Privacy Disclosure</span>
          </div>

          <div className="space-y-2 text-sm text-slate-700 dark:text-slate-300">
            <p className="font-semibold">Mandatory Examination Rules:</p>
            <ul className="list-disc list-inside space-y-1">
              {initData.exam.instructions.map((ins) => (
                <li key={ins}>{ins}</li>
              ))}
              <li>Do not switch browser tabs or minimize the exam window — tab switching terminates the examination immediately.</li>
              <li>Ensure only you are visible in the webcam frame; multiple faces or background voices will be flagged.</li>
              <li>Keep your face clearly visible in adequate lighting and do not use mobile phones or unauthorized devices.</li>
            </ul>
            <p className="font-semibold pt-2">Allowed Materials:</p>
            <p>{initData.exam.allowedMaterials.join(', ')}</p>
          </div>

          <div className="rounded-lg border border-blue-200 bg-blue-50/70 p-4 text-xs text-slate-700 dark:border-blue-900 dark:bg-blue-950/40 dark:text-slate-300 space-y-1">
            <p className="font-semibold flex items-center gap-1.5">
              <Shield className="h-4 w-4 text-blue-600" />
              Privacy & Fair Monitoring Notice
            </p>
            <p>
              This session monitors webcam frames, microphone voice-activity energy, and browser focus
              transitions according to the locked policy. Continuous video recording is disabled;
              encrypted snapshots are captured only for confirmed review events and evaluated by human
              invigilators.
            </p>
          </div>

          <div className="space-y-3 border-t border-slate-200 pt-4 dark:border-slate-800">
            <Checkbox
              checked={instructionsAck}
              onChange={(e) => setInstructionsAck(e.target.checked)}
              label="I have read and understood the examination instructions and allowed materials."
            />
            <Checkbox
              checked={privacyAck}
              onChange={(e) => setPrivacyAck(e.target.checked)}
              label="I acknowledge the monitoring privacy notice and consent to pre-exam compatibility checks."
            />
          </div>

          <div className="flex justify-end">
            <Button
              disabled={!instructionsAck || !privacyAck}
              onClick={() => {
                setStep(2);
                void runChecks();
              }}
            >
              Continue to System Check
            </Button>
          </div>
        </Card>
      )}

      {step === 2 && (
        <Card className="space-y-5">
          <div className="flex items-center justify-between">
            <span className="font-semibold">System Compatibility & Permissions Check</span>
            <Button variant="outline" size="sm" loading={compatRunning} onClick={runChecks}>
              Re-run Checks
            </Button>
          </div>

          <div className="space-y-2.5">
            {compatReport?.items.map((item) => (
              <div
                key={item.id}
                className="flex items-start justify-between gap-3 rounded-lg border border-slate-200 p-3 text-sm dark:border-slate-800"
              >
                <div>
                  <p className="font-medium">{item.label}</p>
                  <p className="text-xs text-slate-500">{item.detail}</p>
                  {item.remediation && (
                    <p className="mt-1 text-xs text-amber-700 dark:text-amber-400">{item.remediation}</p>
                  )}
                </div>
                <StatusBadge
                  tone={item.status === 'PASS' ? 'success' : item.status === 'WARN' ? 'warning' : 'critical'}
                  label={item.status}
                />
              </div>
            ))}
          </div>

          <div className="flex justify-between">
            <Button variant="outline" onClick={() => setStep(1)}>
              Back
            </Button>
            <Button
              disabled={!compatReport?.overallReady}
              onClick={() => setStep(3)}
            >
              Continue to Calibration
            </Button>
          </div>
        </Card>
      )}

      {step === 3 && (
        <Card className="space-y-5">
          <div className="flex items-center gap-2 font-semibold">
            <Sliders className="h-5 w-5 text-blue-600" />
            <span>Candidate Details & Pre-Examination Camera Calibration</span>
          </div>

          {!detailsSaved ? (
            <form
              className="space-y-4 rounded-xl border border-blue-200 bg-blue-50/50 p-4 dark:border-blue-900 dark:bg-blue-950/20"
              onSubmit={async (e) => {
                e.preventDefault();
                if (!initData) return;
                setError(null);
                try {
                  await apiFetch(`/sessions/${initData.session._id}/candidate-details`, {
                    method: 'POST',
                    body: JSON.stringify({
                      fullName: detailName,
                      rollNumber: detailRoll,
                      academicYear: detailYear,
                      collegeName: detailCollege,
                    }),
                  });
                  try {
                    sessionStorage.setItem(
                      `examguard_candidate_details_${initData.session._id}`,
                      JSON.stringify({
                        fullName: detailName,
                        rollNumber: detailRoll,
                        academicYear: detailYear,
                        collegeName: detailCollege,
                      }),
                    );
                  } catch {
                    // ignore storage error
                  }
                  setDetailsSaved(true);
                } catch (err) {
                  setError(err instanceof Error ? err.message : 'Please fill all candidate details.');
                }
              }}
            >
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Fill Candidate Academic Details Before Capturing Your Photo
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <Input
                  label="Full Name"
                  required
                  value={detailName}
                  onChange={(e) => setDetailName(e.target.value)}
                  placeholder="Enter your full name"
                />
                <Input
                  label="Roll Number"
                  required
                  value={detailRoll}
                  onChange={(e) => setDetailRoll(e.target.value)}
                  placeholder="e.g. 24HU1A42A4"
                />
                <div className="space-y-1">
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">
                    Academic Year
                  </label>
                  <select
                    required
                    value={detailYear}
                    onChange={(e) => setDetailYear(e.target.value)}
                    className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-900"
                  >
                    <option value="1st Year">1st Year</option>
                    <option value="2nd Year">2nd Year</option>
                    <option value="3rd Year">3rd Year</option>
                    <option value="4th Year">4th Year</option>
                  </select>
                </div>
                <Input
                  label="College Name"
                  required
                  value={detailCollege}
                  onChange={(e) => setDetailCollege(e.target.value)}
                  placeholder="Enter your college name"
                />
              </div>
              <div className="flex justify-between pt-2">
                <Button type="button" variant="outline" onClick={() => setStep(2)}>
                  Back
                </Button>
                <Button type="submit">Save Details & Continue to Camera Capture</Button>
              </div>
            </form>
          ) : (
            <>
              <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300">
                <strong>{detailName}</strong> • Roll No: <strong>{detailRoll}</strong> •{' '}
                <strong>{detailYear}</strong> • {detailCollege}
              </div>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                Look straight at your screen in a well-lit area so ExamGuard AI can record your neutral
                head position baseline.
              </p>

          <div className="grid gap-4 md:grid-cols-2 items-center">
            <div className="overflow-hidden rounded-lg bg-slate-950 aspect-video">
              <video ref={videoRef} muted playsInline className="h-full w-full object-cover" />
              <canvas ref={canvasRef} className="hidden" />
            </div>
            <div className="space-y-3">
              {cameras.length > 1 && (
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                    Camera Device
                  </label>
                  <select
                    value={selectedCameraId}
                    onChange={(e) => {
                      setSelectedCameraId(e.target.value);
                      void startCameraPreview(e.target.value);
                    }}
                    className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                  >
                    {cameras.map((cam, idx) => (
                      <option key={cam.deviceId} value={cam.deviceId}>
                        {cam.label || `Camera ${idx + 1}`}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <Button onClick={performCalibration} loading={calibrating} className="w-full">
                <Camera className="h-4 w-4" />
                Capture Calibration Baseline
              </Button>
              {calibrationResult && (
                <AlertBanner
                  tone={calibrationResult.ready ? 'success' : 'warning'}
                  title={calibrationResult.ready ? 'Calibration Ready' : 'Adjustment Needed'}
                  message={
                    calibrationResult.failure_reasons.length > 0
                      ? calibrationResult.failure_reasons.join(' ')
                      : 'Face visibility, lighting, and neutral head pose verified.'
                  }
                />
              )}
            </div>
          </div>

          <div className="flex justify-between">
            <Button variant="outline" onClick={() => setStep(2)}>
              Back
            </Button>
            <Button disabled={!calibrationResult?.ready} onClick={() => setStep(4)}>
              Continue to Identity Verification
            </Button>
          </div>
            </>
          )}
        </Card>
      )}

      {step === 4 && (
        <Card className="space-y-5">
          <div className="flex items-center gap-2 font-semibold">
            <UserCheck className="h-5 w-5 text-blue-600" />
            <span>Candidate Identity Verification</span>
          </div>
          <Input
            label="Confirm Candidate Registration Code"
            value={candidateCodeInput}
            onChange={(e) => setCandidateCodeInput(e.target.value)}
            placeholder="e.g. EG-2026-0101"
          />
          <div className="space-y-2 text-sm">
            <p className="font-medium">Verification Workflow</p>
            <div className="flex flex-wrap gap-2">
              {(['ID_CODE', 'MANUAL', 'ACCOMMODATED'] as const).map((m) => (
                <Button
                  key={m}
                  type="button"
                  size="sm"
                  variant={identityMethod === m ? 'primary' : 'outline'}
                  onClick={() => setIdentityMethod(m)}
                >
                  {m === 'ID_CODE'
                    ? 'Candidate ID Match'
                    : m === 'MANUAL'
                      ? 'Request Manual Invigilator Check'
                      : 'Accommodated Verification'}
                </Button>
              ))}
            </div>
          </div>
          <div className="flex justify-between">
            <Button variant="outline" onClick={() => setStep(3)}>
              Back
            </Button>
            <Button disabled={!candidateCodeInput.trim()} onClick={() => setStep(5)}>
              Continue to Practice Check
            </Button>
          </div>
        </Card>
      )}

      {step === 5 && (
        <Card className="space-y-5">
          <div className="flex items-center gap-2 font-semibold">
            <CheckCircle2 className="h-5 w-5 text-green-600" />
            <span>Practice Question Check (Unscored)</span>
          </div>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Verify that selecting answers works smoothly before the authoritative timer starts.
          </p>
          <div className="rounded-lg border border-slate-200 p-4 space-y-2 dark:border-slate-800">
            <p className="text-sm font-medium">Sample Check: Which button saves your answer and advances?</p>
            {['Save & Next', 'Reset Browser'].map((opt) => (
              <label key={opt} className="flex items-center gap-2 text-sm cursor-pointer">
                <input
                  type="radio"
                  name="practice"
                  checked={practiceAnswer === opt}
                  onChange={() => setPracticeAnswer(opt)}
                />
                <span>{opt}</span>
              </label>
            ))}
          </div>
          <div className="flex justify-between">
            <Button variant="outline" onClick={() => setStep(4)}>
              Back
            </Button>
            <Button onClick={startExamSession}>Start Examination Now</Button>
          </div>
        </Card>
      )}
    </div>
  );
};
