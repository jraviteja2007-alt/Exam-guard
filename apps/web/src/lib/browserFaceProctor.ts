import { FaceLandmarker, FilesetResolver } from '@mediapipe/tasks-vision';
import type { ProctoringEventType } from '@examguard/types';

export interface BrowserFaceAnalysis {
  faceCount: number;
  yaw: number;
  pitch: number;
  observations: Array<{ eventType: ProctoringEventType; confidence: number }>;
}

let landmarkerPromise: Promise<FaceLandmarker | null> | null = null;
let lastLandmarkerError: string | null = null;

export function getBrowserAiStatus(): { ready: boolean; error: string | null } {
  return { ready: landmarkerPromise !== null && lastLandmarkerError === null, error: lastLandmarkerError };
}

export function warmupBrowserFaceProctor(): void {
  void getFaceLandmarker();
}

async function getFaceLandmarker(): Promise<FaceLandmarker | null> {
  if (!landmarkerPromise) {
    landmarkerPromise = (async () => {
      try {
        const vision = await FilesetResolver.forVisionTasks('/mediapipe-wasm');
        try {
          lastLandmarkerError = null;
          return await FaceLandmarker.createFromOptions(vision, {
            baseOptions: { modelAssetPath: '/models/face_landmarker.task', delegate: 'GPU' },
            runningMode: 'IMAGE',
            numFaces: 4,
            minFaceDetectionConfidence: 0.4,
            minFacePresenceConfidence: 0.4,
            minTrackingConfidence: 0.4,
          });
        } catch {
          lastLandmarkerError = null;
          return await FaceLandmarker.createFromOptions(vision, {
            baseOptions: { modelAssetPath: '/models/face_landmarker.task', delegate: 'CPU' },
            runningMode: 'IMAGE',
            numFaces: 4,
            minFaceDetectionConfidence: 0.4,
            minFacePresenceConfidence: 0.4,
            minTrackingConfidence: 0.4,
          });
        }
      } catch (err) {
        lastLandmarkerError = err instanceof Error ? err.message : 'MediaPipe init failed';
        console.error('[ExamGuard MediaPipe]', err);
        landmarkerPromise = null;
        return null;
      }
    })();
  }
  return landmarkerPromise;
}

export async function analyzeCanvasInBrowser(
  canvas: HTMLCanvasElement,
  gazeAccommodation = false,
): Promise<BrowserFaceAnalysis | null> {
  const landmarker = await getFaceLandmarker();
  if (!landmarker) return null;

  const result = landmarker.detect(canvas);
  const faces = result.faceLandmarks ?? [];
  const faceCount = faces.length;
  const observations: Array<{ eventType: ProctoringEventType; confidence: number }> = [];

  if (faceCount === 0) {
    observations.push({ eventType: 'NO_FACE', confidence: 0.85 });
    return { faceCount: 0, yaw: 0, pitch: 0, observations };
  }

  if (faceCount > 1) {
    observations.push({ eventType: 'MULTIPLE_FACES', confidence: 0.92 });
  }

  const lm = faces[0];
  const nose = lm[1];
  const leftEdge = lm[234];
  const rightEdge = lm[454];
  const topEdge = lm[10];
  const bottomEdge = lm[152];

  let yaw = 0;
  let pitch = 0;

  if (nose && leftEdge && rightEdge && topEdge && bottomEdge) {
    const faceW = Math.max(0.05, Math.abs(rightEdge.x - leftEdge.x));
    const faceH = Math.max(0.05, Math.abs(bottomEdge.y - topEdge.y));
    const midX = (leftEdge.x + rightEdge.x) / 2;
    const midY = (topEdge.y + bottomEdge.y) / 2;

    yaw = Math.round(((nose.x - midX) / faceW) * 140);
    pitch = Math.round(((nose.y - midY) / faceH) * 140);

    if (yaw <= -16) {
      observations.push({ eventType: 'HEAD_TURN_LEFT', confidence: 0.86 });
    } else if (yaw >= 16) {
      observations.push({ eventType: 'HEAD_TURN_RIGHT', confidence: 0.86 });
    }
    if (pitch <= -16) {
      observations.push({ eventType: 'HEAD_TURN_UP', confidence: 0.82 });
    } else if (pitch >= 16) {
      observations.push({ eventType: 'HEAD_TURN_DOWN', confidence: 0.82 });
    }
  }

  // Iris-based gaze estimation (landmarks 468 = left iris, 33/133 = left eye corners)
  if (!gazeAccommodation && lm[468] && lm[33] && lm[133]) {
    const eyeSpan = Math.abs(lm[133].x - lm[33].x);
    if (eyeSpan > 0.01) {
      const minX = Math.min(lm[33].x, lm[133].x);
      const ratio = (lm[468].x - minX) / eyeSpan;
      if (ratio < 0.28 || ratio > 0.72) {
        observations.push({ eventType: 'GAZE_AWAY', confidence: 0.78 });
      }
    }
  }

  return { faceCount, yaw, pitch, observations };
}
