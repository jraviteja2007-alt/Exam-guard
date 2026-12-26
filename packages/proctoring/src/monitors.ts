import type { ProctoringEventType, TechnicalQualityIndicators } from '@examguard/types';

export interface BrowserMonitorCallbacks {
  onEvent: (eventType: ProctoringEventType, details?: Record<string, unknown>) => void;
  onClipboardAttempt?: (action: 'copy' | 'paste' | 'cut') => void;
}

export interface BrowserMonitorOptions {
  blockClipboard?: boolean;
  blockContextMenu?: boolean;
  monitorFullscreen?: boolean;
}

/**
 * Browser Activity Monitor using sanctioned Web APIs:
 * Page Visibility API, Window focus/blur, Fullscreen API, Clipboard events.
 * Note: Browser APIs cannot identify external native OS applications.
 */
export class BrowserActivityMonitor {
  private active = false;
  private cleanupFns: Array<() => void> = [];

  constructor(
    private readonly callbacks: BrowserMonitorCallbacks,
    private readonly options: BrowserMonitorOptions = {},
  ) {}

  public start(): void {
    if (this.active || typeof document === 'undefined' || typeof window === 'undefined') return;
    this.active = true;

    const handleVisibility = () => {
      if (document.hidden) {
        this.callbacks.onEvent('TAB_SWITCH', { visibilityState: document.visibilityState });
      }
    };

    const handleBlur = () => {
      this.callbacks.onEvent('WINDOW_FOCUS_LOST', { timestamp: new Date().toISOString() });
    };

    const handleFullscreen = () => {
      if (this.options.monitorFullscreen && !document.fullscreenElement) {
        this.callbacks.onEvent('FULLSCREEN_EXIT', { timestamp: new Date().toISOString() });
      }
    };

    const handleClipboard = (action: 'copy' | 'paste' | 'cut') => (e: ClipboardEvent) => {
      if (this.options.blockClipboard) {
        e.preventDefault();
      }
      this.callbacks.onClipboardAttempt?.(action);
    };

    const onCopy = handleClipboard('copy');
    const onPaste = handleClipboard('paste');
    const onCut = handleClipboard('cut');
    const onContextMenu = (e: MouseEvent) => {
      if (this.options.blockContextMenu) {
        e.preventDefault();
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('blur', handleBlur);
    document.addEventListener('fullscreenchange', handleFullscreen);
    document.addEventListener('copy', onCopy);
    document.addEventListener('paste', onPaste);
    document.addEventListener('cut', onCut);
    document.addEventListener('contextmenu', onContextMenu);

    this.cleanupFns.push(
      () => document.removeEventListener('visibilitychange', handleVisibility),
      () => window.removeEventListener('blur', handleBlur),
      () => document.removeEventListener('fullscreenchange', handleFullscreen),
      () => document.removeEventListener('copy', onCopy),
      () => document.removeEventListener('paste', onPaste),
      () => document.removeEventListener('cut', onCut),
      () => document.removeEventListener('contextmenu', onContextMenu),
    );
  }

  public stop(): void {
    this.active = false;
    for (const fn of this.cleanupFns) fn();
    this.cleanupFns = [];
  }
}

export interface SystemCompatibilityItem {
  id: string;
  label: string;
  status: 'PASS' | 'WARN' | 'FAIL';
  detail: string;
  remediation?: string;
}

export interface SystemCompatibilityReport {
  checkedAt: string;
  overallReady: boolean;
  items: SystemCompatibilityItem[];
}

export async function runSystemCompatibilityCheck(params: {
  requireWebcam: boolean;
  requireMicrophone: boolean;
  minScreenWidth?: number;
  minScreenHeight?: number;
  aiEngineHealthUrl?: string;
}): Promise<SystemCompatibilityReport> {
  const items: SystemCompatibilityItem[] = [];
  const minW = params.minScreenWidth ?? 1024;
  const minH = params.minScreenHeight ?? 680;

  // 1. Browser & OS
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : 'Unknown';
  const isModernBrowser =
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices) &&
    typeof window !== 'undefined' &&
    Boolean(window.WebSocket);

  items.push({
    id: 'browser',
    label: 'Supported Browser & Web APIs',
    status: isModernBrowser ? 'PASS' : 'FAIL',
    detail: isModernBrowser ? `Supported browser detected (${ua.slice(0, 64)}...)` : 'Browser lacks MediaDevices or WebSocket support.',
    remediation: isModernBrowser ? undefined : 'Use an updated version of Chrome, Edge, or Firefox.',
  });

  // 2. Screen resolution
  const screenW = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const screenH = typeof window !== 'undefined' ? window.innerHeight : 720;
  const resOk = screenW >= minW && screenH >= minH;
  items.push({
    id: 'resolution',
    label: 'Screen Resolution',
    status: resOk ? 'PASS' : 'WARN',
    detail: `Viewport ${screenW}x${screenH} (recommended >= ${minW}x${minH})`,
    remediation: resOk ? undefined : 'Maximize your browser window or switch to a larger display.',
  });

  // 3. Multi-display check (experimental Web API where supported)
  const isExtended =
    typeof window !== 'undefined' && 'isExtended' in window.screen
      ? Boolean((window.screen as Screen & { isExtended?: boolean }).isExtended)
      : false;
  items.push({
    id: 'displays',
    label: 'Display Configuration',
    status: isExtended ? 'WARN' : 'PASS',
    detail: isExtended
      ? 'Multiple displays detected. Disconnect secondary monitors if required by exam policy.'
      : 'Single active display detected or extended display API unavailable.',
  });

  // 4. Network connectivity
  const online = typeof navigator !== 'undefined' ? navigator.onLine : true;
  items.push({
    id: 'network',
    label: 'Internet Connectivity',
    status: online ? 'PASS' : 'FAIL',
    detail: online ? 'Online connection active.' : 'Offline — connect to internet or use Desktop Offline Mode.',
  });

  // 5. Camera & Microphone permissions
  if (params.requireWebcam || params.requireMicrophone) {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: params.requireWebcam,
        audio: params.requireMicrophone,
      });
      const vTracks = stream.getVideoTracks();
      const aTracks = stream.getAudioTracks();

      if (params.requireWebcam) {
        items.push({
          id: 'webcam',
          label: 'Webcam Availability & Permission',
          status: vTracks.length > 0 && vTracks[0].readyState === 'live' ? 'PASS' : 'FAIL',
          detail: vTracks[0]?.label ? `Active camera: ${vTracks[0].label}` : 'No active video track found.',
        });
      }
      if (params.requireMicrophone) {
        items.push({
          id: 'microphone',
          label: 'Microphone Availability & Permission',
          status: aTracks.length > 0 && aTracks[0].readyState === 'live' ? 'PASS' : 'FAIL',
          detail: aTracks[0]?.label ? `Active microphone: ${aTracks[0].label}` : 'No active audio track found.',
        });
      }
      stream.getTracks().forEach((t) => t.stop());
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Permission denied or device missing';
      if (params.requireWebcam) {
        items.push({
          id: 'webcam',
          label: 'Webcam Availability & Permission',
          status: 'FAIL',
          detail: `Camera unavailable: ${message}`,
          remediation: 'Allow camera permissions in browser site settings and ensure no other app is locking the webcam.',
        });
      }
      if (params.requireMicrophone) {
        items.push({
          id: 'microphone',
          label: 'Microphone Availability & Permission',
          status: 'FAIL',
          detail: `Microphone unavailable: ${message}`,
          remediation: 'Allow microphone permissions in browser site settings.',
        });
      }
    }
  }

  // 6. AI Engine Readiness
  if (params.aiEngineHealthUrl) {
    try {
      const start = performance.now();
      const res = await fetch(params.aiEngineHealthUrl);
      const latency = Math.round(performance.now() - start);
      if (res.ok) {
        items.push({
          id: 'ai_engine',
          label: 'AI Proctoring Service Health',
          status: 'PASS',
          detail: `AI service responsive (${latency} ms).`,
        });
      } else {
        items.push({
          id: 'ai_engine',
          label: 'AI Proctoring Service Health',
          status: 'WARN',
          detail: `AI service returned HTTP ${res.status}.`,
          remediation: 'Browser-level checks remain active; contact support if monitoring fails to initialize.',
        });
      }
    } catch {
      items.push({
        id: 'ai_engine',
        label: 'AI Proctoring Service Health',
        status: 'WARN',
        detail: 'Could not reach AI inference service directly.',
        remediation: 'Ensure the AI service is running or use local desktop inference.',
      });
    }
  }

  const overallReady = items.every((i) => i.status !== 'FAIL');
  return {
    checkedAt: new Date().toISOString(),
    overallReady,
    items,
  };
}

export function buildTechnicalQualityBaseline(
  partial?: Partial<TechnicalQualityIndicators>,
): TechnicalQualityIndicators {
  return {
    frameBrightness: partial?.frameBrightness ?? 128,
    blurScore: partial?.blurScore ?? 100,
    fps: partial?.fps ?? 2,
    cameraAvailable: partial?.cameraAvailable ?? true,
    microphoneAvailable: partial?.microphoneAvailable ?? true,
    networkOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
    modelLatencyMs: partial?.modelLatencyMs ?? 0,
    isTechnicalFailure: partial?.isTechnicalFailure ?? false,
    failureReason: partial?.failureReason,
  };
}
