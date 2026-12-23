import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
MODELS_DIR = Path(os.getenv("MODELS_DIR", BASE_DIR.parent.parent / "models"))

AI_FRAME_TARGET_WIDTH = int(os.getenv("AI_FRAME_TARGET_WIDTH", "640"))
AI_MAX_CONCURRENT_FRAMES = int(os.getenv("AI_MAX_CONCURRENT_FRAMES", "8"))
_env_mode = os.getenv("ENVIRONMENT", os.getenv("NODE_ENV", "development")).lower()
AI_INTERNAL_API_KEY = os.getenv("AI_INTERNAL_API_KEY", "" if _env_mode == "production" else "examguard-dev-internal-ai-key")

FACE_LANDMARKER_TASK = MODELS_DIR / "face_landmarker.task"
OBJECT_DETECTOR_ONNX = MODELS_DIR / "yolov8n.onnx"
OBJECT_DETECTOR_TFLITE = MODELS_DIR / "efficientdet_lite0.tflite"
SILERO_VAD_ONNX = MODELS_DIR / "silero_vad.onnx"
