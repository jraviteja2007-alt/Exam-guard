# Model Licenses & Asset Manifest

See [`models/manifest.json`](../models/manifest.json) for machine-readable details.

| Component | Model / Library | License | Notes |
|---|---|---|---|
| Computer Vision Runtime | OpenCV (`opencv-python-headless`) | Apache-2.0 | Built-in Haar cascades & solvePnP |
| Face & Iris Landmarks | MediaPipe (`face_landmarker.task`) | Apache-2.0 | Downloadable via `models/download_models.py` |
| Voice Activity Detection | Silero VAD (`silero_vad.onnx`) | MIT | Optional; NumPy spectral VAD built-in |
| Object Detection | YOLOv8n (`yolov8n.onnx`) | AGPL-3.0 (Ultralytics) | Commercial deployments require Ultralytics commercial license or Apache-2.0 EfficientDet-Lite0 substitution |
| Inference Runtime | ONNX Runtime | MIT | CPUExecutionProvider default |
