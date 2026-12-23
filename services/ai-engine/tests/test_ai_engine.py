import base64
import cv2
import numpy as np
from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def _encode_png_base64(img: np.ndarray) -> str:
    ok, buf = cv2.imencode(".png", img)
    assert ok
    return base64.b64encode(buf.tobytes()).decode("ascii")


def test_health_and_models():
    res = client.get("/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "ok"
    assert "face_head_gaze" in body["models"]

    mres = client.get("/api/v1/models")
    assert mres.status_code == 200
    assert mres.json()["audio_vad"]["active"] is True


def test_blank_frame_detected_as_technical_failure():
    blank = np.zeros((240, 320, 3), dtype=np.uint8)
    res = client.post(
        "/api/v1/analyze/frame",
        json={"session_id": "test-1", "frame_base64": _encode_png_base64(blank)},
    )
    assert res.status_code == 200
    data = res.json()
    assert data["quality"]["is_technical_failure"] is True
    assert any(obs["event_type"] == "CAMERA_DISABLED" for obs in data["observations"])


def test_normal_textured_frame_without_face_reports_no_face():
    # Textured scene with no human face -> NO_FACE (not technical failure)
    rng = np.random.default_rng(42)
    scene = rng.integers(70, 180, size=(240, 320, 3), dtype=np.uint8)
    res = client.post(
        "/api/v1/analyze/frame",
        json={"session_id": "test-2", "frame_base64": _encode_png_base64(scene)},
    )
    assert res.status_code == 200
    data = res.json()
    assert data["quality"]["is_technical_failure"] is False
    assert data["face_count"] == 0
    assert any(obs["event_type"] == "NO_FACE" for obs in data["observations"])


def test_audio_vad_detects_speech_band_vs_silence():
    silence = [0.001] * 1600
    res_silent = client.post(
        "/api/v1/analyze/audio",
        json={"session_id": "test-a1", "pcm_float32": silence, "sample_rate": 16000},
    )
    assert res_silent.status_code == 200
    assert res_silent.json()["observations"] == []

    # 800 Hz sine wave (within 300-3400 Hz speech band) at audible amplitude
    t = np.linspace(0, 0.2, 3200, endpoint=False)
    tone = (0.25 * np.sin(2 * np.pi * 800 * t)).tolist()
    res_speech = client.post(
        "/api/v1/analyze/audio",
        json={"session_id": "test-a2", "pcm_float32": tone, "sample_rate": 16000},
    )
    assert res_speech.status_code == 200
    body = res_speech.json()
    assert body["speech_band_ratio"] > 0.8
    assert body["rms_energy"] > 0.1
    if body["model_version"] == "numpy-spectral-vad":
        assert any(o["event_type"] == "SPEECH_ACTIVITY" for o in body["observations"])


def test_mediapipe_head_pose_frontal_is_near_zero():
    from types import SimpleNamespace
    from app.main import face_detector

    # Normalized frontal 2D landmarks mapped into 480x360
    pts = {
        1: (0.50, 0.50),
        152: (0.50, 0.72),
        33: (0.42, 0.42),
        263: (0.58, 0.42),
        61: (0.45, 0.61),
        291: (0.55, 0.61),
    }
    lms = {idx: SimpleNamespace(x=xy[0], y=xy[1]) for idx, xy in pts.items()}
    pose = face_detector._estimate_head_pose_from_landmarks(lms, 480, 360)
    assert abs(pose["yaw"]) < 10.0
    assert abs(pose["pitch"]) < 15.0
    assert abs(pose["roll"]) < 10.0
