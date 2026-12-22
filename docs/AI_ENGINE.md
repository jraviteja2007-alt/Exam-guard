# AI Proctoring Engine (`services/ai-engine`)

## Pipeline Components
1. **Frame Quality Assessment (`app/detectors/quality.py`)**: Measures brightness, pixel variance, and Laplacian blur score to separate camera obstruction/blank frames (`is_technical_failure: true`) and low-light conditions from candidate absence.
2. **Face, Head Pose & Gaze (`app/detectors/face_head_gaze.py`)**:
   - Primary high-precision mode: MediaPipe Tasks `FaceLandmarker` + `cv2.solvePnP` 6-point head pose + iris landmark gaze ratio when `models/face_landmarker.task` is present.
   - Built-in deterministic baseline: OpenCV Haar frontal/profile/eye cascades + geometric pose estimation.
3. **Object Detection (`app/detectors/object_detector.py`)**: ONNX Runtime YOLOv8n (`models/yolov8n.onnx`, COCO class `67` cell phone). Never fabricates phone detections when model weights are absent.
4. **Audio Voice Activity Detection (`app/detectors/audio_vad.py`)**: Silero VAD ONNX (`models/silero_vad.onnx`) or 300–3400 Hz speech-band FFT energy + SNR ratio relative to calibrated ambient floor. Speech transcription is disabled by default.
5. **Temporal Event Processor (`packages/proctoring/src/temporal.ts`)**: Consecutive-frame confirmation, duration gating, deduplication, and cooldown periods.
