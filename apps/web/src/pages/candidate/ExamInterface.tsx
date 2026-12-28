import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Clock,
  Code2,
  Maximize2,
  Play,
  Send,
  Wifi,
  WifiOff,
} from 'lucide-react';
import type {
  CandidateAnswer,
  MonitoringPolicy,
  Question,
  QuestionPaletteStatus,
} from '@examguard/types';
import { DEFAULT_MONITORING_RULES, EVENT_LABELS } from '@examguard/config';
import { analyzeCanvasInBrowser, warmupBrowserFaceProctor } from '../../lib/browserFaceProctor';
import {
  BrowserActivityMonitor,
  TemporalEventProcessor,
  buildTechnicalQualityBaseline,
} from '@examguard/proctoring';
import { AlertBanner, Button, Card, Dialog, StatusBadge } from '@examguard/ui';
import { useAuth } from '../../context/AuthContext';
import { useSocket } from '../../context/SocketContext';
import { apiFetch } from '../../lib/api';

interface LoadedExamPayload {
  _id: string;
  title: string;
  subject: string;
  durationMinutes: number;
  monitoringPolicyId: MonitoringPolicy;
  questionIds: Array<Question & { _id: string }>;
}

const PALETTE_STYLE: Record<QuestionPaletteStatus, { label: string; cls: string }> = {
  NOT_VISITED: { label: 'Not Visited', cls: 'bg-slate-100 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-300' },
  NOT_ANSWERED: { label: 'Not Answered', cls: 'bg-red-50 text-red-700 border-red-300 dark:bg-red-950/60 dark:text-red-300' },
  ANSWERED: { label: 'Answered', cls: 'bg-green-50 text-green-700 border-green-400 dark:bg-green-950/60 dark:text-green-300' },
  MARKED_FOR_REVIEW: { label: 'Review', cls: 'bg-amber-50 text-amber-800 border-amber-400 dark:bg-amber-950/60 dark:text-amber-300' },
  ANSWERED_AND_MARKED: { label: 'Ans + Review', cls: 'bg-blue-50 text-blue-700 border-blue-400 dark:bg-blue-950/60 dark:text-blue-300' },
};

function formatTimer(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const ExamInterface: React.FC = () => {
  const { examId } = useParams<{ examId: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const socket = useSocket();

  const [exam, setExam] = useState<LoadedExamPayload | null>(null);
  const [sessionId, setSessionId] = useState<string>('');
  const [remainingSeconds, setRemainingSeconds] = useState<number>(0);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [imageLoadError, setImageLoadError] = useState(false);

  useEffect(() => {
    setImageLoadError(false);
  }, [currentIdx]);
  const [answers, setAnswers] = useState<Record<string, CandidateAnswer>>({});
  const [online, setOnline] = useState<boolean>(navigator.onLine);
  const [calmWarning, setCalmWarning] = useState<string | null>(null);
  const [submitModalOpen, setSubmitModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [codeOutput, setCodeOutput] = useState<string | null>(null);
  const [runningCode, setRunningCode] = useState(false);
  const [cameraOk, setCameraOk] = useState(true);
  const [candidatePhoto, setCandidatePhoto] = useState<string | null>(null);
  const [candidateDetails, setCandidateDetails] = useState<{
    fullName?: string;
    rollNumber?: string;
    academicYear?: string;
    collegeName?: string;
  } | null>(null);
  const [showIdentityBanner, setShowIdentityBanner] = useState(true);
  const [preStartSeconds, setPreStartSeconds] = useState<number>(30);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(
    typeof document !== 'undefined' ? Boolean(document.fullscreenElement) : false,
  );
  const [activeIssue, setActiveIssue] = useState<string | null>(null);
  const [terminatedReason, setTerminatedReason] = useState<string | null>(null);
  const [submittedSuccess, setSubmittedSuccess] = useState(false);
  const cameraOkRef = useRef(true);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<TemporalEventProcessor | null>(null);

  // Load exam, session, and local recovery cache
  useEffect(() => {
    if (!examId || !user) return;

    Promise.all([
      apiFetch<LoadedExamPayload>(`/exams/${examId}`),
      apiFetch<{
        session: {
          _id: string;
          status: string;
          terminationReason?: string;
          answers?: Record<string, CandidateAnswer>;
          lockedPolicyVersion?: number;
        };
        remainingSeconds: number;
      }>(
        `/exams/${examId}/session/init`,
        { method: 'POST', body: JSON.stringify({ deviceId: 'web-browser' }) },
      ),
    ])
      .then(([examData, sessionData]) => {
        if (sessionData.session.status === 'SUBMITTED' || sessionData.session.status === 'AUTO_SUBMITTED') {
          navigate('/candidate?submitted=1&step=5', { replace: true });
          return;
        }
        if (sessionData.session.status === 'TERMINATED') {
          setExam(examData);
          setSessionId(sessionData.session._id);
          setTerminatedReason(
            sessionData.session.terminationReason ||
              'Examination was terminated due to a policy violation. Contact your administrator for Exam Rescue.',
          );
          return;
        }
        setExam(examData);
        setSessionId(sessionData.session._id);
        setRemainingSeconds(sessionData.remainingSeconds);
        const savedPhoto = sessionStorage.getItem(`examguard_candidate_photo_${sessionData.session._id}`);
        if (savedPhoto) setCandidatePhoto(savedPhoto);
        const savedDetails = sessionStorage.getItem(`examguard_candidate_details_${sessionData.session._id}`);
        if (savedDetails) {
          try {
            setCandidateDetails(JSON.parse(savedDetails));
          } catch {
            // ignore
          }
        }

        const localCacheKey = `examguard_answers_${sessionData.session._id}`;
        const cachedRaw = localStorage.getItem(localCacheKey);
        const cachedAnswers = cachedRaw ? (JSON.parse(cachedRaw) as Record<string, CandidateAnswer>) : {};
        const serverAnswers = sessionData.session.answers ?? {};
        const merged: Record<string, CandidateAnswer> = { ...serverAnswers };
        for (const [qId, localAns] of Object.entries(cachedAnswers)) {
          const srv = merged[qId];
          const srvTime = srv ? Date.parse(srv.updatedAt || '') || 0 : 0;
          const locTime = Date.parse(localAns.updatedAt || '') || 0;
          if (!srv || locTime > srvTime || (locTime === srvTime && localAns.revisionCount >= srv.revisionCount)) {
            merged[qId] = localAns;
          }
        }
        setAnswers(merged);

        const rules = examData.monitoringPolicyId?.rules ?? DEFAULT_MONITORING_RULES;
        processorRef.current = new TemporalEventProcessor({
          organizationId: user.organizationId,
          examId: examData._id,
          sessionId: sessionData.session._id,
          candidateId: user.id,
          deviceId: 'web-browser',
          modelVersion: 'hybrid-1.0',
          policy: {
            version: sessionData.session.lockedPolicyVersion ?? 1,
            rules,
          },
        });
      })
      .catch((err) => {
        setCalmWarning(err instanceof Error ? err.message : 'Failed to load examination');
      });
  }, [examId, user, navigate]);

  // Join Socket.IO room for live invigilator messages
  useEffect(() => {
    if (!socket || !sessionId) return;
    socket.emit('join:session', { sessionId });
    const handler = (payload: { message: string }) => {
      setCalmWarning(`Invigilator Message: ${payload.message}`);
    };
    socket.on('invigilator:message', handler);
    return () => {
      socket.off('invigilator:message', handler);
    };
  }, [socket, sessionId]);

  const handleSubmitExam = useCallback(
    async (autoSubmitted = false) => {
      if (!sessionId || submitting) return;
      setSubmitting(true);
      try {
        await apiFetch(`/sessions/${sessionId}/submit`, {
          method: 'POST',
          body: JSON.stringify({ autoSubmitted }),
        });
        localStorage.removeItem(`examguard_answers_${sessionId}`);
        streamRef.current?.getTracks().forEach((t) => t.stop());
        setSubmittedSuccess(true);
        window.setTimeout(() => {
          navigate('/candidate?submitted=1&step=5', { replace: true });
        }, 1600);
      } catch (err) {
        setCalmWarning(err instanceof Error ? err.message : 'Submission encountered an error; retrying.');
        setSubmitting(false);
      }
    },
    [sessionId, submitting, navigate],
  );

  useEffect(() => {
    warmupBrowserFaceProctor();
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // 30-second Pre-Start Banner countdown
  useEffect(() => {
    if (!exam || terminatedReason || submittedSuccess || preStartSeconds <= 0) return;
    const t = window.setInterval(() => {
      setPreStartSeconds((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(t);
  }, [exam, terminatedReason, submittedSuccess, preStartSeconds]);

  // Authoritative countdown tick & heartbeat
  useEffect(() => {
    if (!sessionId || preStartSeconds > 0) return;
    const timer = window.setInterval(() => {
      setRemainingSeconds((prev) => {
        if (prev <= 1) {
          void handleSubmitExam(true);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    const hb = window.setInterval(() => {
      if (navigator.onLine) {
        apiFetch<{ remainingSeconds: number }>(`/sessions/${sessionId}/heartbeat`, {
          method: 'POST',
          body: JSON.stringify({ cameraActive: cameraOk, microphoneActive: true }),
        })
          .then((res) => {
            if (res.remainingSeconds > 0) setRemainingSeconds(res.remainingSeconds);
          })
          .catch(() => {});
      }
    }, 15000);

    return () => {
      window.clearInterval(timer);
      window.clearInterval(hb);
    };
  }, [sessionId, preStartSeconds, cameraOk, handleSubmitExam]);

  // Network listeners & automatic offline-cache flush on reconnect
  useEffect(() => {
    const onUp = () => {
      setOnline(true);
      if (sessionId) {
        const cachedRaw = localStorage.getItem(`examguard_answers_${sessionId}`);
        if (cachedRaw) {
          const cached = JSON.parse(cachedRaw) as Record<string, CandidateAnswer>;
          for (const ans of Object.values(cached)) {
            void apiFetch(`/sessions/${sessionId}/answers`, {
              method: 'PUT',
              body: JSON.stringify(ans),
            }).catch(() => {});
          }
        }
      }
    };
    const onDown = () => {
      setOnline(false);
      setCalmWarning('Your internet connection was interrupted. Answers are saved locally and will sync automatically.');
    };
    window.addEventListener('online', onUp);
    window.addEventListener('offline', onDown);
    return () => {
      window.removeEventListener('online', onUp);
      window.removeEventListener('offline', onDown);
    };
  }, [sessionId]);

  // Webcam + AI Engine + Browser Activity Monitoring loop (starts after 30s pre-start banner)
  useEffect(() => {
    if (!sessionId || !exam || preStartSeconds > 0 || Boolean(terminatedReason)) return;

    const ISSUE_DISPLAY_NAMES: Record<string, string> = {
      ...EVENT_LABELS,
      HEAD_TURN_LEFT: 'Head is Turned Left',
      HEAD_TURN_RIGHT: 'Head is Turned Right',
      HEAD_TURN_UP: 'Head is Tilted Upward',
      HEAD_TURN_DOWN: 'Head is Tilted Downward',
      MULTIPLE_FACES: 'Multiple Members / Faces Detected',
      SPEECH_ACTIVITY: 'Multiple Voices / Speech Identified',
      AUDIO_ANOMALY: 'Background Voice / Audio Anomaly Detected',
      TAB_SWITCH: 'Tab Switch Detected',
      PHONE_DETECTED: 'Mobile Phone Detected',
    };

    const terminateForViolation = (reason: string) => {
      setActiveIssue(reason);
      setTerminatedReason(reason);
      streamRef.current?.getTracks().forEach((t) => t.stop());
      void apiFetch(`/sessions/${sessionId}/terminate`, {
        method: 'POST',
        body: JSON.stringify({ reason }),
      }).catch(() => {});
    };

    const persistEvent = async (
      evt: ReturnType<TemporalEventProcessor['recordTransition']> | undefined,
      snapshot?: string,
    ) => {
      if (!evt) return;
      const issueLabel = ISSUE_DISPLAY_NAMES[evt.eventType] ?? evt.eventType;
      setActiveIssue(issueLabel);
      if (evt.warningIssued) setCalmWarning(`${issueLabel}: ${evt.warningIssued}`);
      try {
        await apiFetch('/monitoring/events', {
          method: 'POST',
          body: JSON.stringify({ ...evt, snapshotBase64: snapshot }),
        });
      } catch {
        // offline queueing handled gracefully
      }
      if (['TAB_SWITCH', 'WINDOW_FOCUS_LOST', 'PHONE_DETECTED', 'MULTIPLE_FACES'].includes(evt.eventType)) {
        terminateForViolation(`${issueLabel} — Policy rule violated during active examination`);
      }
    };

    const browserMonitor = new BrowserActivityMonitor(
      {
        onEvent: (eventType) => {
          const evt = processorRef.current?.recordTransition(
            eventType,
            buildTechnicalQualityBaseline({ cameraAvailable: cameraOkRef.current }),
          );
          void persistEvent(evt);
          if (eventType === 'TAB_SWITCH' || eventType === 'WINDOW_FOCUS_LOST' || eventType === 'FULLSCREEN_EXIT') {
            terminateForViolation(
              eventType === 'TAB_SWITCH'
                ? 'Tab switch detected during active examination'
                : eventType === 'FULLSCREEN_EXIT'
                  ? 'Exited fullscreen mode during active examination'
                  : 'Exam window focus lost during active examination',
            );
          }
        },
        onClipboardAttempt: (action) => {
          setActiveIssue(`Clipboard (${action.toUpperCase()}) Blocked`);
          setCalmWarning(`Clipboard ${action} is disabled during the examination.`);
        },
      },
      {
        blockClipboard: true,
        blockContextMenu: true,
        monitorFullscreen: true,
      },
    );
    browserMonitor.start();

    let cancelled = false;
    let audioCtx: AudioContext | null = null;
    let analyser: AnalyserNode | null = null;

    navigator.mediaDevices
      .getUserMedia({ video: { width: 480, height: 360 }, audio: true })
      .then((stream) => {
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        cameraOkRef.current = true;
        setCameraOk(true);
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play();
        }
        if (stream.getAudioTracks().length > 0) {
          const micTrack = stream.getAudioTracks()[0];
          micTrack.onended = () => {
            setActiveIssue('Microphone Disconnected');
            setCalmWarning('Your microphone connection was interrupted. Please reconnect your microphone.');
            const evt = processorRef.current?.recordTransition(
              'MICROPHONE_DISABLED',
              buildTechnicalQualityBaseline({ microphoneAvailable: false, isTechnicalFailure: true }),
            );
            void persistEvent(evt);
          };
          try {
            audioCtx = new AudioContext();
            const src = audioCtx.createMediaStreamSource(stream);
            analyser = audioCtx.createAnalyser();
            analyser.fftSize = 2048;
            src.connect(analyser);
          } catch {
            // AudioContext unavailable
          }
        }
        if (stream.getVideoTracks().length > 0) {
          stream.getVideoTracks()[0].onended = () => {
            cameraOkRef.current = false;
            setCameraOk(false);
            setActiveIssue('Camera Disconnected');
            setCalmWarning('Your camera connection was interrupted. Please keep your webcam active.');
            const evt = processorRef.current?.recordTransition(
              'CAMERA_DISABLED',
              buildTechnicalQualityBaseline({ cameraAvailable: false, isTechnicalFailure: true }),
            );
            void persistEvent(evt);
          };
        }
      })
      .catch(() => {
        cameraOkRef.current = false;
        setCameraOk(false);
        const evt = processorRef.current?.recordTransition(
          'CAMERA_DISABLED',
          buildTechnicalQualityBaseline({ cameraAvailable: false, isTechnicalFailure: true }),
        );
        void persistEvent(evt);
      });

    let aiBusy = false;
    let frameTick = 0;

    const aiInterval = window.setInterval(async () => {
      if (aiBusy || !videoRef.current || !canvasRef.current || !streamRef.current) return;
      if (videoRef.current.readyState < 2 || videoRef.current.videoWidth === 0) return;
      aiBusy = true;
      frameTick += 1;
      try {
        const canvas = canvasRef.current;
        canvas.width = 320;
        canvas.height = 240;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);

        const observations: Array<{
          eventType: CandidateAnswer['paletteStatus'] & never;
          confidence: number;
          observedAtMs: number;
          technicalQuality: ReturnType<typeof buildTechnicalQualityBaseline>;
        }> = [];

        // 1. Instant local Audio RMS check (<1ms, zero network wait)
        if (analyser) {
          const pcm = new Float32Array(analyser.fftSize);
          analyser.getFloatTimeDomainData(pcm);
          let sumSq = 0;
          for (let i = 0; i < pcm.length; i++) sumSq += pcm[i] * pcm[i];
          const rms = Math.sqrt(sumSq / pcm.length);
          if (rms > 0.045) {
            observations.push({
              eventType: 'SPEECH_ACTIVITY' as CandidateAnswer['paletteStatus'] & never,
              confidence: Math.min(0.95, 0.65 + rms),
              observedAtMs: Date.now(),
              technicalQuality: buildTechnicalQualityBaseline(),
            });
            setActiveIssue('Multiple Voices / Speech Identified');
            setCalmWarning('Speech or background voice detected — maintain silence during the exam.');
          }
        }

        // 2. Instant in-browser MediaPipe FaceLandmarker + Head Pose + Gaze (~15-30ms)
        let usedBrowserAi = false;
        let frameBase64: string | undefined;
        const ensureFrameBase64 = () => {
          if (!frameBase64) frameBase64 = canvas.toDataURL('image/jpeg', 0.68);
          return frameBase64;
        };

        try {
          const localRes = await analyzeCanvasInBrowser(
            canvas,
            Boolean(user?.accommodations?.gazeAccommodation),
          );
          if (localRes) {
            usedBrowserAi = true;
            setCandidatePhoto((prev) => prev ?? ensureFrameBase64());
            const quality = buildTechnicalQualityBaseline();
            for (const o of localRes.observations) {
              observations.push({
                eventType: o.eventType as CandidateAnswer['paletteStatus'] & never,
                confidence: o.confidence,
                observedAtMs: Date.now(),
                technicalQuality: quality,
              });
              const immediateLabel = ISSUE_DISPLAY_NAMES[o.eventType] ?? o.eventType;
              setActiveIssue(immediateLabel);
              setCalmWarning(`${immediateLabel} detected — please follow examination rules.`);
              if (o.eventType === 'MULTIPLE_FACES') {
                await persistEvent(
                  processorRef.current?.recordTransition('MULTIPLE_FACES', quality) ?? undefined,
                  ensureFrameBase64(),
                );
                terminateForViolation('Multiple Members / Faces Detected — Policy rule violated during active examination');
                return;
              }
            }
          }
        } catch {
          // fall through to API proxy if needed
        }

        // 3. Only call backend AI proxy if browser MediaPipe failed OR every 10th tick (~4s) for phone object detection
        if (!usedBrowserAi || frameTick % 10 === 0) {
          void apiFetch<{
            face_count?: number;
            head_pose?: { yaw: number; pitch: number; roll: number };
            quality: { brightness: number; blur_score: number; is_technical_failure: boolean; failure_reason?: string };
            latency_ms: number;
            observations?: Array<{ event_type: CandidateAnswer['paletteStatus'] & never; confidence: number }>;
          }>('/proctoring/analyze/frame', {
            method: 'POST',
            body: JSON.stringify({
              session_id: sessionId,
              frame_base64: ensureFrameBase64(),
              gaze_accommodation: Boolean(user?.accommodations?.gazeAccommodation),
            }),
          })
            .then((data) => {
              for (const o of data.observations ?? []) {
                const immediateLabel = ISSUE_DISPLAY_NAMES[o.event_type] ?? o.event_type;
                setActiveIssue(immediateLabel);
                setCalmWarning(`${immediateLabel} detected — please follow examination rules.`);
                if (o.event_type === 'MULTIPLE_FACES' || o.event_type === 'PHONE_DETECTED') {
                  terminateForViolation(`${immediateLabel} — Policy rule violated during active examination`);
                }
              }
            })
            .catch(() => {
              // Non-blocking: local MediaPipe + Audio already handled real-time warnings
            });
        }

        if (observations.length > 0) {
          const confirmed = processorRef.current?.ingestObservations(observations, Date.now());
          for (const evt of confirmed?.confirmedEvents ?? []) {
            await persistEvent(evt, ensureFrameBase64());
          }
        }
      } finally {
        aiBusy = false;
      }
    }, 400);

    return () => {
      cancelled = true;
      window.clearInterval(aiInterval);
      browserMonitor.stop();
      void audioCtx?.close();
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, [sessionId, exam, user, preStartSeconds, terminatedReason]);

  const currentQuestion = exam?.questionIds[currentIdx];

  const saveAnswer = async (
    qId: string,
    patch: Partial<CandidateAnswer>,
    paletteStatus: QuestionPaletteStatus,
  ) => {
    const prev = answers[qId] ?? { questionId: qId, paletteStatus: 'NOT_VISITED', revisionCount: 0, updatedAt: '' };
    const nextAns: CandidateAnswer = {
      ...prev,
      ...patch,
      questionId: qId,
      paletteStatus,
      revisionCount: prev.revisionCount + 1,
      updatedAt: new Date().toISOString(),
    };

    const nextMap = { ...answers, [qId]: nextAns };
    setAnswers(nextMap);
    if (sessionId) {
      localStorage.setItem(`examguard_answers_${sessionId}`, JSON.stringify(nextMap));
      try {
        await apiFetch(`/sessions/${sessionId}/answers`, {
          method: 'PUT',
          body: JSON.stringify(nextAns),
        });
      } catch {
        // local recovery storage keeps answer safe
      }
    }
  };

  const runCodingTests = async () => {
    if (!currentQuestion || !sessionId) return;
    const ans = answers[currentQuestion._id];
    const lang = (ans?.codeResponse?.language as 'javascript' | 'python') || 'javascript';
    const src =
      ans?.codeResponse?.sourceCode ?? currentQuestion.codingConfig?.starterCode?.[lang] ?? '';
    setRunningCode(true);
    setCodeOutput(null);
    try {
      const res = await apiFetch<{
        passedCount: number;
        totalCount: number;
        cases: Array<{ id: string; passed: boolean; actualOutput: string; expectedOutput: string; error?: string }>;
      }>(`/sessions/${sessionId}/code/run`, {
        method: 'POST',
        body: JSON.stringify({ questionId: currentQuestion._id, language: lang, sourceCode: src }),
      });
      await saveAnswer(
        currentQuestion._id,
        {
          codeResponse: {
            language: lang,
            sourceCode: src,
            lastTestRunPassed: res.passedCount,
            lastTestRunTotal: res.totalCount,
          },
        },
        'ANSWERED',
      );
      setCodeOutput(
        `Passed ${res.passedCount}/${res.totalCount} test cases.\n` +
          res.cases
            .map((c) => `${c.id}: ${c.passed ? 'PASS' : 'FAIL'} (output: ${c.actualOutput}${c.error ? ` | err: ${c.error}` : ''})`)
            .join('\n'),
      );
    } catch (err) {
      setCodeOutput(err instanceof Error ? err.message : 'Execution failed');
    } finally {
      setRunningCode(false);
    }
  };

  const examSections = useMemo(() => {
    if (!exam) return [];
    const map = new Map<string, { name: string; firstIndex: number; count: number; answeredCount: number }>();
    exam.questionIds.forEach((q, idx) => {
      const name = q.sectionName || q.category || 'General';
      const st = answers[q._id]?.paletteStatus ?? 'NOT_VISITED';
      const isAns = st === 'ANSWERED' || st === 'ANSWERED_AND_MARKED';
      const existing = map.get(name);
      if (!existing) {
        map.set(name, { name, firstIndex: idx, count: 1, answeredCount: isAns ? 1 : 0 });
      } else {
        existing.count += 1;
        if (isAns) existing.answeredCount += 1;
      }
    });
    return Array.from(map.values());
  }, [exam, answers]);

  const currentSectionName = currentQuestion?.sectionName || currentQuestion?.category || 'General';

  const summaryCounts = useMemo(() => {
    if (!exam) return { answered: 0, marked: 0 };
    let answered = 0;
    let marked = 0;
    for (const q of exam.questionIds) {
      const st = answers[q._id]?.paletteStatus ?? 'NOT_VISITED';
      if (st === 'ANSWERED' || st === 'ANSWERED_AND_MARKED') answered += 1;
      if (st === 'MARKED_FOR_REVIEW' || st === 'ANSWERED_AND_MARKED') marked += 1;
    }
    return { answered, marked };
  }, [exam, answers]);

  if (!exam || !currentQuestion) {
    return <div className="p-8 text-center text-sm">Preparing secure examination workspace...</div>;
  }

  if (submittedSuccess) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-6 dark:bg-slate-950">
        <Card className="max-w-lg w-full space-y-4 text-center p-8">
          <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-600" />
          <h1 className="text-2xl font-bold">Examination Submitted</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Your responses for <strong>{exam.title}</strong> have been saved securely. Redirecting to Support, Help & Feedback...
          </p>
        </Card>
      </div>
    );
  }

  if (terminatedReason) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-red-50/40 p-6 dark:bg-slate-950">
        <Card className="max-w-lg w-full space-y-4 border-red-300 p-8 dark:border-red-900">
          <AlertBanner
            tone="critical"
            title="Examination Terminated"
            message={`Issue Detected: ${terminatedReason}`}
          />
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Your examination session has been locked and logged for administrator review. If this occurred due to an unavoidable technical interruption, ask your Exam Administrator or Invigilator to trigger <strong>Exam Rescue</strong> from the Candidates panel.
          </p>
          <Button className="w-full" onClick={() => navigate('/candidate', { replace: true })}>
            Return to Candidate Portal
          </Button>
        </Card>
      </div>
    );
  }

  if (preStartSeconds > 0) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-100 p-4 dark:bg-slate-950">
        <Card className="max-w-2xl w-full space-y-5 border-blue-200 p-6 sm:p-8 dark:border-blue-900">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4 dark:border-slate-800">
            <div>
              <span className="text-xs font-semibold uppercase tracking-wide text-blue-600">
                Pre-Examination Verification & Instructions
              </span>
              <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">{exam.title}</h1>
            </div>
            <div className="flex items-center gap-2 rounded-xl border border-blue-300 bg-blue-50 px-4 py-2 font-mono text-lg font-bold text-blue-700 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-300">
              <Clock className="h-5 w-5" />
              <span>{preStartSeconds}s</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-900">
            {candidatePhoto ? (
              <img
                src={candidatePhoto}
                alt={user?.fullName ?? 'Candidate'}
                className="h-20 w-20 rounded-xl border border-blue-300 object-cover"
              />
            ) : (
              <div className="flex h-20 w-20 items-center justify-center rounded-xl bg-blue-600 text-2xl font-bold text-white">
                {(user?.fullName ?? 'C').charAt(0)}
              </div>
            )}
            <div className="space-y-1 text-sm">
              <p className="font-bold text-slate-900 dark:text-slate-100">
                {candidateDetails?.fullName || user?.fullName}
              </p>
              <p className="text-slate-600 dark:text-slate-400">
                Roll No: <strong>{candidateDetails?.rollNumber || user?.candidateCode || 'CAND'}</strong>
                {candidateDetails?.academicYear ? ` • ${candidateDetails.academicYear}` : ''}
                {candidateDetails?.collegeName ? ` • ${candidateDetails.collegeName}` : ''}
              </p>
              <p className="text-slate-600 dark:text-slate-400">
                {user?.email} • Duration: <strong>{exam.durationMinutes} mins</strong> • Questions: <strong>{exam.questionIds.length}</strong>
              </p>
            </div>
          </div>

          <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50/70 p-4 text-sm text-slate-800 dark:border-amber-900 dark:bg-amber-950/30 dark:text-slate-200">
            <p className="font-semibold">Mandatory Examination Rules (Read Carefully):</p>
            <ul className="list-disc list-inside space-y-1 text-xs sm:text-sm">
              <li>Do not switch tabs or leave the exam window — tab switching terminates the examination immediately.</li>
              <li>Ensure only you are visible in the webcam; multiple faces or mobile phones will terminate the session.</li>
              <li>Keep your face centered in good lighting and avoid background speech or unauthorized voices.</li>
              <li>Answers save automatically after every selection.</li>
            </ul>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <span className="text-xs text-slate-500">
              Examination starts automatically when the 30-second timer reaches 0.
            </span>
            <Button
              onClick={() => {
                document.documentElement.requestFullscreen?.().catch(() => {});
                setPreStartSeconds(0);
              }}
            >
              Start Examination in Fullscreen ({preStartSeconds}s)
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  if (!isFullscreen) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-950 p-6 text-white">
        <Card className="max-w-md w-full space-y-4 border-blue-500 bg-slate-900 p-8 text-center text-slate-100">
          <Maximize2 className="mx-auto h-10 w-10 text-blue-400" />
          <h2 className="text-xl font-bold">Fullscreen Mode Required</h2>
          <p className="text-sm text-slate-300">
            To hide other browser tabs and maintain examination integrity, click below to enter fullscreen mode.
          </p>
          <Button
            className="w-full"
            onClick={() => {
              document.documentElement.requestFullscreen?.().catch(() => {});
            }}
          >
            Enter Fullscreen & Continue Exam
          </Button>
        </Card>
      </div>
    );
  }

  const currentAns = answers[currentQuestion._id];

  return (
    <div className="min-h-screen flex flex-col bg-slate-100 dark:bg-slate-950">
      {/* Top Distraction-Free Header */}
      <header className="sticky top-0 z-30 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-2.5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div>
          <h1 className="text-sm sm:text-base font-bold">{exam.title}</h1>
          <p className="text-xs text-slate-500">
            {exam.subject} • Candidate: {user?.fullName} ({user?.candidateCode})
          </p>
        </div>

        <div className="flex items-center gap-3">
          <StatusBadge
            tone={online ? 'success' : 'warning'}
            label={online ? 'Connected & Synced' : 'Offline Recovery Active'}
          />
          <div
            aria-live="polite"
            className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm font-mono font-semibold ${
              remainingSeconds < 300
                ? 'border-red-300 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-950/60 dark:text-red-300'
                : 'border-slate-200 bg-slate-50 text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100'
            }`}
          >
            <Clock className="h-4 w-4" />
            <span>{formatTimer(remainingSeconds)}</span>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => document.documentElement.requestFullscreen?.().catch(() => {})}
            title="Enter Fullscreen"
          >
            <Maximize2 className="h-4 w-4" />
          </Button>
          <Button size="sm" variant="danger" onClick={() => setSubmitModalOpen(true)}>
            <Send className="h-4 w-4" />
            Submit
          </Button>
        </div>
      </header>

      {showIdentityBanner && (
        <div className="px-4 pt-3">
          <Card className="flex flex-wrap items-center justify-between gap-4 border-blue-200 bg-blue-50/70 p-3 dark:border-blue-900 dark:bg-blue-950/30">
            <div className="flex items-center gap-3">
              {candidatePhoto ? (
                <img
                  src={candidatePhoto}
                  alt={user?.fullName ?? 'Candidate'}
                  className="h-14 w-14 rounded-lg border border-blue-300 object-cover"
                />
              ) : (
                <div className="flex h-14 w-14 items-center justify-center rounded-lg bg-blue-600 text-lg font-bold text-white">
                  {(user?.fullName ?? 'C').charAt(0)}
                </div>
              )}
              <div className="text-xs sm:text-sm">
                <div className="flex items-center gap-2">
                  <strong className="text-slate-900 dark:text-slate-100">{user?.fullName}</strong>
                  <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
                    Verified Candidate
                  </span>
                </div>
                <p className="text-slate-600 dark:text-slate-400">
                  ID: {user?.candidateCode ?? 'CAND'} • {user?.email} • {exam.title}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowIdentityBanner(false)}
              className="text-xs font-medium text-blue-700 underline dark:text-blue-300"
            >
              Hide Banner
            </button>
          </Card>
        </div>
      )}

      {(activeIssue || calmWarning) && (
        <div className="px-4 pt-3">
          <AlertBanner
            tone="warning"
            title={activeIssue ? `Live Monitoring Issue: ${activeIssue}` : 'Monitoring Guidance'}
            message={calmWarning ?? `Active issue detected: ${activeIssue}`}
            action={
              <button
                type="button"
                onClick={() => {
                  setCalmWarning(null);
                  setActiveIssue(null);
                }}
                className="text-xs font-semibold underline"
              >
                Dismiss
              </button>
            }
          />
        </div>
      )}

      {/* Top Section Traversal Bar */}
      {examSections.length > 0 && (
        <div className="border-b border-slate-200 bg-white px-4 py-2.5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500 mr-1">
              Sections:
            </span>
            {examSections.map((sec) => {
              const isActive = sec.name === currentSectionName;
              return (
                <button
                  key={sec.name}
                  type="button"
                  onClick={() => setCurrentIdx(sec.firstIndex)}
                  className={`flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                    isActive
                      ? 'border-blue-600 bg-blue-600 text-white shadow-xs'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  <span>{sec.name}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] ${
                      isActive ? 'bg-blue-500 text-white' : 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200'
                    }`}
                  >
                    {sec.answeredCount}/{sec.count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Main Split Workspace */}
      <div className="flex-1 grid gap-4 p-4 lg:grid-cols-12">
        {/* Question Workspace */}
        <Card className="lg:col-span-8 xl:col-span-9 flex flex-col justify-between space-y-6">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
              <span className="text-sm font-semibold text-blue-600">
                Section: {currentSectionName} • Question {currentIdx + 1} of {exam.questionIds.length} ({currentQuestion.type})
              </span>
              <span className="text-xs text-slate-500">
                +{currentQuestion.marks} Marks
                {currentQuestion.negativeMarks > 0 ? ` / -${currentQuestion.negativeMarks} Negative` : ''}
              </span>
            </div>

            <div className="space-y-2">
              <h2 className="text-base font-semibold">{currentQuestion.title}</h2>
              <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300 whitespace-pre-wrap">
                {currentQuestion.prompt}
              </p>
              {currentQuestion.imageUrl && !imageLoadError && (
                <img
                  key={currentQuestion._id}
                  src={currentQuestion.imageUrl}
                  alt={currentQuestion.title}
                  loading="lazy"
                  onError={() => setImageLoadError(true)}
                  className="max-h-64 rounded-lg border border-slate-200"
                />
              )}
              {currentQuestion.imageUrl && imageLoadError && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
                  Question image could not be loaded.{' '}
                  <button
                    type="button"
                    className="underline font-medium"
                    onClick={() => setImageLoadError(false)}
                  >
                    Retry
                  </button>
                </div>
              )}
            </div>

            {/* Answer Controls by Question Type */}
            {(currentQuestion.type === 'MCQ' ||
              currentQuestion.type === 'TRUE_FALSE' ||
              currentQuestion.type === 'IMAGE_BASED') && (
              <div className="space-y-2.5">
                {currentQuestion.options?.map((opt) => {
                  const checked = currentAns?.selectedOptionIds?.includes(opt.id) ?? false;
                  return (
                    <label
                      key={opt.id}
                      className={`flex items-center gap-3 rounded-lg border p-3.5 text-sm cursor-pointer transition-colors ${
                        checked
                          ? 'border-blue-600 bg-blue-50/70 dark:border-blue-500 dark:bg-blue-950/40'
                          : 'border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <input
                        type="radio"
                        name={`q-${currentQuestion._id}`}
                        checked={checked}
                        onChange={() =>
                          void saveAnswer(currentQuestion._id, { selectedOptionIds: [opt.id] }, 'ANSWERED')
                        }
                      />
                      <span>{opt.text}</span>
                    </label>
                  );
                })}
              </div>
            )}

            {currentQuestion.type === 'MSQ' && (
              <div className="space-y-2.5">
                {currentQuestion.options?.map((opt) => {
                  const selected = currentAns?.selectedOptionIds ?? [];
                  const checked = selected.includes(opt.id);
                  return (
                    <label
                      key={opt.id}
                      className="flex items-center gap-3 rounded-lg border border-slate-200 p-3.5 text-sm cursor-pointer dark:border-slate-800"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => {
                          const next = checked
                            ? selected.filter((id) => id !== opt.id)
                            : [...selected, opt.id];
                          void saveAnswer(
                            currentQuestion._id,
                            { selectedOptionIds: next },
                            next.length > 0 ? 'ANSWERED' : 'NOT_ANSWERED',
                          );
                        }}
                      />
                      <span>{opt.text}</span>
                    </label>
                  );
                })}
              </div>
            )}

            {currentQuestion.type === 'NUMERICAL' && (
              <input
                type="number"
                step="any"
                value={currentAns?.numericResponse ?? ''}
                onChange={(e) => {
                  const val = e.target.value;
                  void saveAnswer(
                    currentQuestion._id,
                    { numericResponse: val === '' ? undefined : Number(val) },
                    val === '' ? 'NOT_ANSWERED' : 'ANSWERED',
                  );
                }}
                placeholder="Enter numerical answer"
                className="h-11 w-full max-w-xs rounded-lg border border-slate-300 px-3 text-sm dark:border-slate-700 dark:bg-slate-900"
              />
            )}

            {(currentQuestion.type === 'SHORT_ANSWER' || currentQuestion.type === 'DESCRIPTIVE') && (
              <textarea
                rows={currentQuestion.type === 'DESCRIPTIVE' ? 7 : 3}
                value={currentAns?.textResponse ?? ''}
                onChange={(e) => {
                  const val = e.target.value;
                  void saveAnswer(
                    currentQuestion._id,
                    { textResponse: val },
                    val.trim() ? 'ANSWERED' : 'NOT_ANSWERED',
                  );
                }}
                placeholder="Type your response here..."
                className="w-full rounded-lg border border-slate-300 p-3 text-sm dark:border-slate-700 dark:bg-slate-900"
              />
            )}

            {currentQuestion.type === 'CODING' && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-medium">
                    <Code2 className="h-4 w-4 text-blue-600" />
                    <span>Language:</span>
                    <select
                      value={currentAns?.codeResponse?.language ?? 'javascript'}
                      onChange={(e) => {
                        const lang = e.target.value;
                        const starter = currentQuestion.codingConfig?.starterCode?.[lang] ?? '';
                        void saveAnswer(
                          currentQuestion._id,
                          { codeResponse: { language: lang, sourceCode: starter } },
                          'ANSWERED',
                        );
                      }}
                      className="rounded border border-slate-300 px-2 py-1 dark:border-slate-700 dark:bg-slate-900"
                    >
                      {(currentQuestion.codingConfig?.allowedLanguages ?? ['javascript', 'python']).map((l) => (
                        <option key={l} value={l}>
                          {l}
                        </option>
                      ))}
                    </select>
                  </div>
                  <Button size="sm" variant="secondary" loading={runningCode} onClick={runCodingTests}>
                    <Play className="h-3.5 w-3.5" />
                    Run Sandboxed Test Cases
                  </Button>
                </div>

                <textarea
                  rows={10}
                  spellCheck={false}
                  value={
                    currentAns?.codeResponse?.sourceCode ??
                    currentQuestion.codingConfig?.starterCode?.[
                      currentAns?.codeResponse?.language ?? 'javascript'
                    ] ??
                    ''
                  }
                  onChange={(e) =>
                    void saveAnswer(
                      currentQuestion._id,
                      {
                        codeResponse: {
                          language: currentAns?.codeResponse?.language ?? 'javascript',
                          sourceCode: e.target.value,
                        },
                      },
                      'ANSWERED',
                    )
                  }
                  className="w-full rounded-lg border border-slate-300 bg-slate-950 p-3 font-mono text-xs text-slate-100"
                />

                {codeOutput && (
                  <pre className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs whitespace-pre-wrap dark:border-slate-800 dark:bg-slate-900">
                    {codeOutput}
                  </pre>
                )}
              </div>
            )}
          </div>

          {/* Action Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-4 dark:border-slate-800">
            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={currentIdx === 0}
                onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
              >
                Previous
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() =>
                  void saveAnswer(
                    currentQuestion._id,
                    { selectedOptionIds: [], textResponse: '', numericResponse: undefined },
                    'NOT_ANSWERED',
                  )
                }
              >
                Clear Response
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  const hasValue = Boolean(
                    currentAns?.selectedOptionIds?.length ||
                      currentAns?.textResponse?.trim() ||
                      currentAns?.numericResponse !== undefined ||
                      currentAns?.codeResponse?.sourceCode?.trim(),
                  );
                  void saveAnswer(
                    currentQuestion._id,
                    {},
                    hasValue ? 'ANSWERED_AND_MARKED' : 'MARKED_FOR_REVIEW',
                  );
                  if (currentIdx < exam.questionIds.length - 1) setCurrentIdx((i) => i + 1);
                }}
              >
                Mark for Review & Next
              </Button>
            </div>

            <Button
              size="sm"
              onClick={() => {
                if (currentIdx < exam.questionIds.length - 1) {
                  setCurrentIdx((i) => i + 1);
                } else {
                  setSubmitModalOpen(true);
                }
              }}
            >
              {currentIdx < exam.questionIds.length - 1 ? 'Save & Next' : 'Review & Submit'}
            </Button>
          </div>
        </Card>

        {/* Right Sidebar: Webcam Preview & Question Palette */}
        <div className="lg:col-span-4 xl:col-span-3 space-y-4">
          <Card className="space-y-3 p-3.5">
            <div className="flex items-center justify-between text-xs font-semibold">
              <span className="flex items-center gap-1.5">
                <Camera className="h-3.5 w-3.5 text-blue-600" />
                Proctoring Monitor
              </span>
              <StatusBadge tone={cameraOk ? 'success' : 'critical'} label={cameraOk ? 'Active' : 'Camera Issue'} />
            </div>
            <div className="aspect-video overflow-hidden rounded-lg bg-slate-950">
              <video ref={videoRef} muted playsInline className="h-full w-full object-cover" />
              <canvas ref={canvasRef} className="hidden" />
            </div>
            <div className="flex items-center justify-between text-[11px] text-slate-500">
              <span className="flex items-center gap-1">
                {online ? <Wifi className="h-3 w-3 text-green-600" /> : <WifiOff className="h-3 w-3 text-amber-600" />}
                {online ? 'Auto-sync active' : 'Local cache active'}
              </span>
              <span>AI Monitoring On</span>
            </div>
          </Card>

          <Card className="space-y-3 p-3.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Question Palette
              </h3>
              <span className="text-xs text-slate-500">
                {summaryCounts.answered}/{exam.questionIds.length} answered
              </span>
            </div>

            <div className="grid grid-cols-5 gap-2">
              {exam.questionIds.map((q, idx) => {
                const status = answers[q._id]?.paletteStatus ?? 'NOT_VISITED';
                const active = idx === currentIdx;
                return (
                  <button
                    key={q._id}
                    type="button"
                    onClick={() => setCurrentIdx(idx)}
                    aria-label={`Question ${idx + 1}: ${PALETTE_STYLE[status].label}`}
                    className={`rounded-lg border py-2 text-xs font-semibold transition ${
                      PALETTE_STYLE[status].cls
                    } ${active ? 'ring-2 ring-blue-600 ring-offset-1' : ''}`}
                  >
                    {idx + 1}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-2 gap-1.5 pt-2 text-[11px] text-slate-600 dark:text-slate-400">
              {Object.entries(PALETTE_STYLE).map(([key, meta]) => (
                <div key={key} className="flex items-center gap-1.5">
                  <span className={`inline-block h-3 w-3 rounded border ${meta.cls}`} />
                  <span>{meta.label}</span>
                </div>
              ))}
            </div>
          </Card>
        </div>
      </div>

      <Dialog
        open={submitModalOpen}
        onClose={() => setSubmitModalOpen(false)}
        title="Confirm Examination Submission"
        description="Once submitted, you cannot modify your answers for this assessment."
        footer={
          <>
            <Button variant="outline" onClick={() => setSubmitModalOpen(false)}>
              Return to Exam
            </Button>
            <Button variant="danger" loading={submitting} onClick={() => void handleSubmitExam(false)}>
              <CheckCircle2 className="h-4 w-4" />
              Confirm Final Submit
            </Button>
          </>
        }
      >
        <div className="space-y-2 text-sm">
          <p className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 text-blue-600" />
            <span>
              Total Questions: <strong>{exam.questionIds.length}</strong> | Answered:{' '}
              <strong>{summaryCounts.answered}</strong> | Marked for Review:{' '}
              <strong>{summaryCounts.marked}</strong>
            </span>
          </p>
        </div>
      </Dialog>
    </div>
  );
};
