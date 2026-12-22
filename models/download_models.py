"""Download Apache-2.0 / MIT verified local AI model weights into ./models."""
import urllib.request
from pathlib import Path

MODELS_DIR = Path(__file__).resolve().parent

DOWNLOADS = {
    "face_landmarker.task": (
        "https://storage.googleapis.com/mediapipe-models/"
        "face_landmarker/face_landmarker/float16/latest/face_landmarker.task"
    ),
    "silero_vad.onnx": (
        "https://github.com/snakers4/silero-vad/raw/master/"
        "src/silero_vad/data/silero_vad.onnx"
    ),
}

if __name__ == "__main__":
    for filename, url in DOWNLOADS.items():
        dest = MODELS_DIR / filename
        if dest.exists():
            print(f"[skip] {filename} already exists")
            continue
        print(f"[download] {filename} from {url}")
        urllib.request.urlretrieve(url, dest)
        print(f"[done] saved {dest} ({dest.stat().st_size} bytes)")
