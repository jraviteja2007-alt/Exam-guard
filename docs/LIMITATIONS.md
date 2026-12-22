# Known Technical Limitations & Scope Boundaries

1. **Browser OS Visibility**: Browser Web APIs (`visibilitychange`, `blur`, `fullscreenchange`) cannot enumerate or terminate external native OS applications. Native process checks require an explicitly authorized desktop/OS agent.
2. **Phone Detection Weights**: `yolov8n.onnx` is intentionally not pre-bundled due to size and AGPL-3.0 licensing considerations; when absent, phone detection reports `model_loaded: false` and never fabricates detections.
3. **MediaPipe Task Model**: `face_landmarker.task` is optional; when not downloaded via `models/download_models.py`, the AI engine uses its built-in OpenCV Haar + geometric eye-pair pose baseline.
4. **Code Execution Sandbox**: The included `sandboxRunner.ts` executes JS/Python in an isolated temp subprocess with stripped env and strict timeout. For untrusted public internet workloads, replace with container/microVM sandboxing (Firecracker/gVisor).
5. **Shared Hall Cameras**: Physical centre monitoring currently implements per-workstation webcam proctoring; shared room-wide CCTV analytics is out of scope for v1.0.
6. **Gaze Estimation**: Webcam iris/eye-position gaze estimation is an approximate assistive signal affected by glasses, camera angle, and lighting, never standalone proof of misconduct.
