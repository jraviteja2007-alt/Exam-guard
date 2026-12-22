# Privacy & Fair AI Commitments

1. **Explicit Consent**: Candidates review and acknowledge examination rules and privacy disclosures before camera/mic monitoring begins.
2. **Minimal Evidence**: Continuous video recording is disabled (`continuousRecording: false`). Only event-triggered snapshots are stored when enabled by policy.
3. **No Demographic Inference**: ExamGuard AI never infers ethnicity, gender, age, or emotional states.
4. **No Automated Disqualification**: AI signals produce review-priority scores for human invigilators (`PENDING_REVIEW -> DISMISSED | CONFIRMED_VIOLATION | ESCALATED | RESOLVED`).
5. **No Covert Surveillance**: Browser monitoring uses standard Web APIs (Page Visibility, Focus, Fullscreen); no keyloggers or hidden OS drivers are installed.
6. **Regulatory Review**: Organizations operating in India or the EU must review retention periods and consent notices against DPDP / GDPR legal requirements prior to production deployment.
