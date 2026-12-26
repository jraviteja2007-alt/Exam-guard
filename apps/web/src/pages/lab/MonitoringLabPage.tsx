import React, { useEffect, useRef, useState } from 'react';
import { Activity, Camera, Mic, Play, Square, Sliders } from 'lucide-react';
import type { MonitoringEventRecord } from '@examguard/types';
import { DEFAULT_MONITORING_RULES, EVENT_LABELS } from '@examguard/config';
import {
  BrowserActivityMonitor,
  TemporalEventProcessor,
  buildTechnicalQualityBaseline,
} from '@examguard/proctoring';
import { AlertBanner, Button, Card, StatusBadge } from '@examguard/ui';
import { apiFetch } from '../../lib/api';

interface AnalysisOverlay {
  faceCount: number;
  headPose: { yaw: number; pitch: number; roll: number };
  gaze: { x: number; y: number };
  quality: { brightness: number; blur_score: number; lighting_status: string; is_technical_failure: boolean };
  boxes: Array<{ label: string; confidence: number; x: number; y: number; w: number; h: number }>;
  latencyMs: number;
  modelVersion: string;
  speechProb: number;
}

export const MonitoringLabPage: React.FC = () => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<TemporalEventProcessor | null>(null);

  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [telemetry, setTelemetry] = useState<AnalysisOverlay | null>(null);
  const [events, setEvents] = useState<MonitoringEventRecord[]>([]);
  const [minConfidence, setMinConfidence] = useState(0.65);
  const [minDurationSec, setMinDurationSec] = useState(2);

  useEffect(() => {
    const customRules = { ...DEFAULT_MONITORING_RULES };
    (['HEAD_TURN_LEFT', 'HEAD_TURN_RIGHT', 'NO_FACE', 'MULTIPLE_FACES', 'GAZE_AWAY'] as const).forEach(
      (k) => {
        customRules[k] = {
          ...customRules[k],
          minConfidence,
          minDurationMs: minDurationSec * 1000,
        };
      },
    );
    processorRef.current = new TemporalEventProcessor(
      {
        organizationId: 'lab',
        examId: 'lab-prototype',
        sessionId: 'lab-session',
        candidateId: 'lab-user',
        deviceId: 'web-lab',
        modelVersion: 'ai-engine-live',
        policy: { version: 1, rules: customRules },
      },
      2,
    );
  }, [minConfidence, minDurationSec]);

  const stopLab = () => {
    setRunning(false);
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  };

  const startLab = async () => {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: 640, height: 480 },
        audio: true,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setRunning(true);
    } catch (err) {
      setError(
        err instanceof Error
          ? `Camera/Microphone access failed: ${err.message}`
          : 'Unable to initialize webcam/microphone.',
      );
    }
  };

  useEffect(() => {
    if (!running) return;

    const browserMonitor = new BrowserActivityMonitor(
      {
        onEvent: (eventType) => {
          const evt = processorRef.current?.recordTransition(
            eventType,
            buildTechnicalQualityBaseline(),
          );
          if (evt) setEvents((prev) => [evt, ...prev].slice(0, 50));
        },
      },
      { monitorFullscreen: false },
    );
    browserMonitor.start();

    let audioCtx: AudioContext | null = null;
    let analyser: AnalyserNode | null = null;
    let latestSpeechProb = 0;

    if (streamRef.current && streamRef.current.getAudioTracks().length > 0) {
      audioCtx = new AudioContext();
      const src = audioCtx.createMediaStreamSource(streamRef.current);
      analyser = audioCtx.createAnalyser();
      analyser.fftSize = 2048;
      src.connect(analyser);
    }

    const interval = window.setInterval(async () => {
      if (!videoRef.current || !canvasRef.current) return;
      const canvas = canvasRef.current;
      canvas.width = 480;
      canvas.height = 360;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);
      const frameBase64 = canvas.toDataURL('image/jpeg', 0.75);

      try {
        const data = await apiFetch<{
          face_count: number;
          head_pose: { yaw: number; pitch: number; roll: number };
          gaze_estimate: { x: number; y: number };
          quality: { brightness: number; blur_score: number; lighting_status: string; is_technical_failure: boolean; failure_reason?: string };
          bounding_boxes?: Array<{ label: string; confidence: number; x: number; y: number; w: number; h: number }>;
          latency_ms: number;
          model_version: string;
          observations?: Array<{ event_type: MonitoringEventRecord['eventType']; confidence: number }>;
        }>('/proctoring/analyze/frame', {
          method: 'POST',
          body: JSON.stringify({ session_id: 'lab-session', frame_base64: frameBase64 }),
        });

        const observations = (data.observations ?? []).map(
          (o) => ({
            eventType: o.event_type,
            confidence: o.confidence,
            observedAtMs: Date.now(),
            technicalQuality: buildTechnicalQualityBaseline({
              frameBrightness: data.quality.brightness,
              blurScore: data.quality.blur_score,
              modelLatencyMs: data.latency_ms,
              isTechnicalFailure: data.quality.is_technical_failure,
              failureReason: data.quality.failure_reason,
            }),
          }),
        );

        if (analyser) {
          const pcm = new Float32Array(analyser.fftSize);
          analyser.getFloatTimeDomainData(pcm);
          try {
            const aData = await apiFetch<{
              speech_probability?: number;
              observations?: Array<{ event_type: MonitoringEventRecord['eventType']; confidence: number }>;
            }>('/proctoring/analyze/audio', {
              method: 'POST',
              body: JSON.stringify({
                session_id: 'lab-session',
                pcm_float32: Array.from(pcm.slice(0, 1024)),
                sample_rate: audioCtx?.sampleRate ?? 16000,
              }),
            });
            latestSpeechProb = aData.speech_probability ?? 0;
            for (const o of aData.observations ?? []) {
              observations.push({
                eventType: o.event_type,
                confidence: o.confidence,
                observedAtMs: Date.now(),
                technicalQuality: buildTechnicalQualityBaseline(),
              });
            }
          } catch {
            // ignore transient audio proxy error
          }
        }

        setTelemetry({
          faceCount: data.face_count,
          headPose: data.head_pose,
          gaze: data.gaze_estimate,
          quality: data.quality,
          boxes: data.bounding_boxes ?? [],
          latencyMs: data.latency_ms,
          modelVersion: data.model_version,
          speechProb: latestSpeechProb,
        });

        const confirmed = processorRef.current?.ingestObservations(observations, Date.now());
        if (confirmed?.confirmedEvents.length) {
          setEvents((prev) => [...confirmed.confirmedEvents, ...prev].slice(0, 50));
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'AI inference service unreachable');
      }
    }, 900);

    return () => {
      window.clearInterval(interval);
      browserMonitor.stop();
      void audioCtx?.close();
    };
  }, [running]);

  useEffect(() => () => stopLab(), []);

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 space-y-6 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">AI Monitoring Prototype Laboratory</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Real-time webcam, audio VAD, and browser event pipeline routed securely through the authenticated API proxy.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {!running ? (
            <Button onClick={startLab}>
              <Play className="h-4 w-4" />
              Start Live Monitoring Lab
            </Button>
          ) : (
            <Button variant="danger" onClick={stopLab}>
              <Square className="h-4 w-4" />
              Stop Lab
            </Button>
          )}
        </div>
      </div>

      {error && <AlertBanner tone="warning" title="Lab Notice" message={error} />}

      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-7 space-y-4">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-2 text-sm font-semibold">
              <Camera className="h-4 w-4 text-blue-600" />
              Live Camera Preview & Bounding Overlay
            </span>
            <StatusBadge
              tone={running ? 'success' : 'neutral'}
              label={running ? 'Streaming to AI Engine' : 'Idle'}
            />
          </div>

          <div className="relative aspect-video w-full overflow-hidden rounded-lg bg-slate-950">
            <video ref={videoRef} muted playsInline className="h-full w-full object-cover" />
            <canvas ref={canvasRef} className="hidden" />
            {telemetry?.boxes.map((box, idx) => (
              <div
                key={`${box.label}-${idx}`}
                style={{
                  left: `${box.x * 100}%`,
                  top: `${box.y * 100}%`,
                  width: `${box.w * 100}%`,
                  height: `${box.h * 100}%`,
                }}
                className="pointer-events-none absolute rounded border-2 border-blue-500"
              >
                <span className="bg-blue-600 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                  {box.label} ({Math.round(box.confidence * 100)}%)
                </span>
              </div>
            ))}
          </div>

          {telemetry && (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
              <div className="rounded-lg border border-slate-200 p-2.5 dark:border-slate-800">
                <span className="text-slate-500 block">Members / Faces</span>
                <strong className={`text-sm ${telemetry.faceCount > 1 ? 'text-red-600' : telemetry.faceCount === 1 ? 'text-emerald-600' : 'text-amber-600'}`}>
                  {telemetry.faceCount} {telemetry.faceCount === 1 ? 'Member' : 'Members'}
                </strong>
              </div>
              <div className="rounded-lg border border-slate-200 p-2.5 dark:border-slate-800">
                <span className="text-slate-500 block">Head Pose (Y/P/R)</span>
                <strong className="text-sm">
                  {telemetry.headPose.yaw}° / {telemetry.headPose.pitch}° / {telemetry.headPose.roll}°
                </strong>
              </div>
              <div className="rounded-lg border border-slate-200 p-2.5 dark:border-slate-800">
                <span className="text-slate-500 block">Gaze Vector (X/Y)</span>
                <strong className="text-sm">
                  {telemetry.gaze.x.toFixed(2)} / {telemetry.gaze.y.toFixed(2)}
                </strong>
              </div>
              <div className="rounded-lg border border-slate-200 p-2.5 dark:border-slate-800">
                <span className="text-slate-500 block">Lighting Quality</span>
                <strong className="text-sm">
                  {telemetry.quality.lighting_status} ({Math.round(telemetry.quality.brightness)})
                </strong>
              </div>
              <div className="rounded-lg border border-slate-200 p-2.5 dark:border-slate-800">
                <span className="text-slate-500 block flex items-center gap-1">
                  <Mic className="h-3 w-3" /> Voice / Audio
                </span>
                <strong className={`text-sm ${telemetry.speechProb >= 0.5 ? 'text-amber-600' : ''}`}>
                  {Math.round(telemetry.speechProb * 100)}% ({telemetry.speechProb >= 0.5 ? 'Speech' : 'Quiet'})
                </strong>
              </div>
              <div className="rounded-lg border border-slate-200 p-2.5 dark:border-slate-800">
                <span className="text-slate-500 block">Model & Latency</span>
                <strong className="text-sm">{telemetry.latencyMs}ms</strong>
              </div>
            </div>
          )}
        </Card>

        <div className="lg:col-span-5 space-y-5">
          <Card className="space-y-4">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <Sliders className="h-4 w-4 text-blue-600" />
              Configurable Thresholds
            </div>
            <div className="space-y-3 text-xs">
              <label className="block">
                <span className="flex justify-between font-medium">
                  <span>Minimum Confidence</span>
                  <span>{Math.round(minConfidence * 100)}%</span>
                </span>
                <input
                  type="range"
                  min={0.4}
                  max={0.95}
                  step={0.05}
                  value={minConfidence}
                  onChange={(e) => setMinConfidence(Number(e.target.value))}
                  className="mt-1 w-full"
                />
              </label>
              <label className="block">
                <span className="flex justify-between font-medium">
                  <span>Minimum Duration</span>
                  <span>{minDurationSec} seconds</span>
                </span>
                <input
                  type="range"
                  min={1}
                  max={10}
                  step={1}
                  value={minDurationSec}
                  onChange={(e) => setMinDurationSec(Number(e.target.value))}
                  className="mt-1 w-full"
                />
              </label>
            </div>
          </Card>

          <Card className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 text-sm font-semibold">
                <Activity className="h-4 w-4 text-blue-600" />
                Confirmed Temporal Event Timeline
              </span>
              <span className="text-xs text-slate-500">{events.length} events</span>
            </div>
            <div className="max-h-80 space-y-2 overflow-y-auto pr-1">
              {events.length === 0 ? (
                <p className="text-xs text-slate-500 py-6 text-center">
                  Start the lab to observe real-time temporal event confirmation.
                </p>
              ) : (
                events.map((ev) => (
                  <div
                    key={ev.eventId}
                    className="rounded-lg border border-slate-200 p-2.5 text-xs dark:border-slate-800 space-y-1"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold">{EVENT_LABELS[ev.eventType]}</span>
                      <StatusBadge
                        tone={ev.severity === 'HIGH' ? 'critical' : ev.severity === 'MEDIUM' ? 'warning' : 'info'}
                        label={ev.severity}
                      />
                    </div>
                    <div className="text-slate-500 flex justify-between">
                      <span>Conf: {Math.round(ev.confidence * 100)}%</span>
                      <span>Priority: {ev.priorityScore}</span>
                      <span>{new Date(ev.startTimestamp).toLocaleTimeString()}</span>
                    </div>
                    {ev.warningIssued && <p className="text-slate-600 dark:text-slate-400">{ev.warningIssued}</p>}
                  </div>
                ))
              )}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
};
