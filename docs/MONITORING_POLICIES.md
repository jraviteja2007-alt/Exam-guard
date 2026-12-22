# Monitoring Policies & Engineering Thresholds

## Default Starting Thresholds (Section 59)
These thresholds are engineering starting points defined in `packages/config/src/index.ts` (`DEFAULT_MONITORING_RULES`) and must be validated for each institutional deployment:

| Event Type | Initial Min Duration | Min Confidence | Cooldown | Severity |
|---|---|---|---|---|
| `HEAD_TURN_LEFT` / `RIGHT` / `UP` / `DOWN` | 3 seconds | 0.65 | 8s | Low |
| `GAZE_AWAY` | 4 seconds | 0.60 | 10s | Informational |
| `MULTIPLE_FACES` | 2 seconds | 0.72 | 10s | High |
| `NO_FACE` | 5 seconds | 0.70 | 12s | Medium |
| `PHONE_DETECTED` | 2 seconds | 0.55 | 12s | High |
| `CANDIDATE_ABSENT` | 8 seconds | 0.70 | 15s | Medium |
| `SPEECH_ACTIVITY` | 3 seconds | 0.65 | 10s | Medium |
| `TAB_SWITCH` / `FULLSCREEN_EXIT` | Immediate transition | 1.00 | 3s | Medium |

## Policy Versioning
Each `MonitoringPolicy` maintains an incrementing `version` and audit `history`. When a candidate initializes an exam session, `lockedPolicyVersion` locks that policy version for the session's duration.
