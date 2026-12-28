// ============================================================================
// ExamGuard AI — Shared Domain Types & Contracts
// ============================================================================

export type UserRole =
  | 'SUPER_ADMIN'
  | 'ORG_ADMIN'
  | 'EXAMINER'
  | 'INVIGILATOR'
  | 'CANDIDATE'
  | 'TECH_SUPPORT';

export type ExamMode = 'ONLINE' | 'OFFLINE' | 'HYBRID' | 'REMOTE' | 'CENTRE';

export type ExamStatus = 'DRAFT' | 'PUBLISHED' | 'ACTIVE' | 'COMPLETED' | 'ARCHIVED' | 'CANCELLED';

export type QuestionType =
  | 'MCQ'
  | 'MSQ'
  | 'TRUE_FALSE'
  | 'NUMERICAL'
  | 'SHORT_ANSWER'
  | 'DESCRIPTIVE'
  | 'CODING'
  | 'IMAGE_BASED';

export type DifficultyLevel = 'EASY' | 'MEDIUM' | 'HARD';

export type QuestionPaletteStatus =
  | 'NOT_VISITED'
  | 'NOT_ANSWERED'
  | 'ANSWERED'
  | 'MARKED_FOR_REVIEW'
  | 'ANSWERED_AND_MARKED';

export type ProctoringEventType =
  | 'HEAD_TURN_LEFT'
  | 'HEAD_TURN_RIGHT'
  | 'HEAD_TURN_UP'
  | 'HEAD_TURN_DOWN'
  | 'GAZE_AWAY'
  | 'MULTIPLE_FACES'
  | 'NO_FACE'
  | 'PHONE_DETECTED'
  | 'CANDIDATE_ABSENT'
  | 'SPEECH_ACTIVITY'
  | 'AUDIO_ANOMALY'
  | 'TAB_SWITCH'
  | 'WINDOW_FOCUS_LOST'
  | 'FULLSCREEN_EXIT'
  | 'CAMERA_DISABLED'
  | 'MICROPHONE_DISABLED'
  | 'CONNECTION_LOST'
  | 'MODEL_FAILURE'
  | 'UNAUTHORIZED_APP_DETECTED';

export type EventLifecycleState =
  | 'OBSERVED'
  | 'PENDING_CONFIRMATION'
  | 'CONFIRMED_SIGNAL'
  | 'ALERT_GENERATED'
  | 'RESOLVED'
  | 'HUMAN_REVIEWED';

export type AlertSeverity =
  | 'INFORMATIONAL'
  | 'LOW'
  | 'MEDIUM'
  | 'HIGH'
  | 'CRITICAL_TECHNICAL';

export type IncidentReviewStatus =
  | 'PENDING_REVIEW'
  | 'UNDER_REVIEW'
  | 'DISMISSED'
  | 'CONFIRMED_VIOLATION'
  | 'INCONCLUSIVE'
  | 'ESCALATED'
  | 'APPEALED'
  | 'RESOLVED';

export type SessionStatus =
  | 'NOT_STARTED'
  | 'CALIBRATING'
  | 'IN_PROGRESS'
  | 'PAUSED'
  | 'SUBMITTED'
  | 'AUTO_SUBMITTED'
  | 'TERMINATED'
  | 'TERMINATED_TECH';

export type SyncStatus = 'PENDING' | 'SYNCED' | 'CONFLICT' | 'FAILED';

export interface BrandingConfig {
  appName: string;
  tagline: string;
  logoUrl?: string;
  faviconUrl?: string;
  primaryColor: string;
  accentColor: string;
  supportEmail: string;
  supportPhone?: string;
  organizationLegalName: string;
  copyrightText: string;
}

export interface MonitoringThresholdRule {
  enabled: boolean;
  minConfidence: number;
  minDurationMs: number;
  cooldownMs: number;
  repetitionThreshold: number;
  captureEvidence: boolean;
  issueWarning: boolean;
  severity: AlertSeverity;
  reviewPriorityWeight: number;
}

export interface MonitoringPolicy {
  id: string;
  organizationId: string;
  name: string;
  version: number;
  webcamRequired: boolean;
  microphoneRequired: boolean;
  fullscreenRequired: boolean;
  tabSwitchLimitWarning: number;
  allowApprovedBreaks: boolean;
  maxBreakMinutes: number;
  evidenceCaptureMode: 'NONE' | 'EVENT_SNAPSHOT' | 'SHORT_CLIP';
  continuousRecording: false; // Explicitly disallowed by default per privacy spec
  rules: Record<ProctoringEventType, MonitoringThresholdRule>;
  createdAt: string;
  updatedAt: string;
}

export interface CalibrationBaseline {
  neutralYaw: number;
  neutralPitch: number;
  neutralRoll: number;
  gazeCenterX: number;
  gazeCenterY: number;
  ambientAudioRms: number;
  lightingScore: number;
  faceConfidence: number;
  calibratedAt: string;
}

export interface TechnicalQualityIndicators {
  frameBrightness: number;
  blurScore: number;
  fps: number;
  cameraAvailable: boolean;
  microphoneAvailable: boolean;
  networkOnline: boolean;
  modelLatencyMs: number;
  isTechnicalFailure: boolean;
  failureReason?: string;
}

export interface MonitoringEventRecord {
  eventId: string;
  organizationId: string;
  examId: string;
  sessionId: string;
  candidateId: string;
  deviceId: string;
  eventType: ProctoringEventType;
  lifecycleState: EventLifecycleState;
  startTimestamp: string;
  endTimestamp?: string;
  durationMs: number;
  confidence: number;
  evidenceRefs: string[];
  technicalQuality: TechnicalQualityIndicators;
  severity: AlertSeverity;
  priorityScore: number;
  policyVersion: number;
  modelVersion: string;
  reviewStatus: IncidentReviewStatus;
  warningIssued?: string;
  reviewerId?: string;
  reviewerNotes?: string;
  reviewedAt?: string;
  syncStatus: SyncStatus;
  isSimulated?: boolean;
}

export interface Organization {
  id: string;
  name: string;
  slug: string;
  type: 'SCHOOL' | 'UNIVERSITY' | 'CORPORATE' | 'CERTIFICATION' | 'GOVERNMENT' | 'TRAINING';
  branding: BrandingConfig;
  retentionDays: number;
  isActive: boolean;
  createdAt: string;
}

export interface UserSummary {
  id: string;
  organizationId: string;
  email: string;
  fullName: string;
  role: UserRole;
  candidateCode?: string;
  mfaEnabled: boolean;
  isActive: boolean;
  emailVerified: boolean;
  accommodations?: {
    extraTimePercent?: number;
    permittedBreaks?: number;
    screenReaderMode?: boolean;
    gazeAccommodation?: boolean;
    notes?: string;
  };
}

export interface QuestionOption {
  id: string;
  text: string;
  isCorrect?: boolean;
}

export interface CodingTestCase {
  id: string;
  input: string;
  expectedOutput: string;
  isHidden: boolean;
  weight: number;
}

export interface Question {
  id: string;
  organizationId: string;
  subject: string;
  sectionName?: string;
  category: string;
  difficulty: DifficultyLevel;
  type: QuestionType;
  title: string;
  prompt: string;
  imageUrl?: string;
  options?: QuestionOption[];
  correctAnswer?: string | string[] | number;
  tolerance?: number;
  codingConfig?: {
    allowedLanguages: ('javascript' | 'python')[];
    starterCode: Record<string, string>;
    timeLimitMs: number;
    memoryLimitMb: number;
    testCases: CodingTestCase[];
  };
  marks: number;
  negativeMarks: number;
  tags: string[];
  explanation?: string;
  version: number;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Exam {
  id: string;
  organizationId: string;
  title: string;
  description: string;
  subject: string;
  mode: ExamMode;
  status: ExamStatus;
  durationMinutes: number;
  startWindow: string;
  endWindow: string;
  totalMarks: number;
  passingMarks: number;
  negativeMarkingEnabled: boolean;
  randomizeQuestions: boolean;
  randomizeSections: boolean;
  monitoringPolicyId: string;
  monitoringPolicyVersion?: number;
  allowedMaterials: string[];
  instructions: string[];
  deviceRequirements: {
    requireDesktopApp: boolean;
    requireWebcam: boolean;
    requireMicrophone: boolean;
    minScreenWidth: number;
    minScreenHeight: number;
  };
  publishResultsImmediately: boolean;
  questionIds: string[];
  centreIds: string[];
  assignedCandidateIds: string[];
  assignedInvigilatorIds: string[];
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface CandidateAnswer {
  questionId: string;
  selectedOptionIds?: string[];
  textResponse?: string;
  numericResponse?: number;
  codeResponse?: {
    language: string;
    sourceCode: string;
    lastTestRunPassed?: number;
    lastTestRunTotal?: number;
  };
  paletteStatus: QuestionPaletteStatus;
  revisionCount: number;
  updatedAt: string;
}

export interface ExamSession {
  id: string;
  organizationId: string;
  examId: string;
  candidateId: string;
  deviceId: string;
  status: SessionStatus;
  startedAt?: string;
  authorizedEndAt?: string;
  submittedAt?: string;
  extraTimeMinutes: number;
  remainingSeconds: number;
  calibration?: CalibrationBaseline;
  identityVerification: {
    verified: boolean;
    method: 'ID_CODE' | 'MANUAL' | 'DOCUMENT' | 'ACCOMMODATED';
    verifiedBy?: string;
    verifiedAt?: string;
  };
  instructionsAcknowledgedAt?: string;
  privacyNoticeAcknowledgedAt?: string;
  answers: Record<string, CandidateAnswer>;
  lastHeartbeatAt?: string;
  connectionOnline: boolean;
  cameraActive: boolean;
  microphoneActive: boolean;
  syncStatus: SyncStatus;
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
    details?: unknown;
  };
  timestamp: string;
}
