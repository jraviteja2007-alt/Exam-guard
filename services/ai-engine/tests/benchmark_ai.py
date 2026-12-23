import statistics
import time
import numpy as np

from app.detectors.audio_vad import AudioVadDetector
from app.detectors.face_head_gaze import FaceHeadGazeDetector
from app.detectors.object_detector import PhoneObjectDetector
from app.detectors.quality import assess_frame_quality


def make_frame(brightness: int, noise_std: float = 4.0) -> np.ndarray:
    rng = np.random.default_rng(42)
    base = np.full((240, 320, 3), brightness, dtype=np.float32)
    noise = rng.normal(0.0, noise_std, size=base.shape).astype(np.float32)
    return np.clip(base + noise, 0, 255).astype(np.uint8)


def make_pcm_float32(freq_hz: float, amplitude: float, duration_s: float = 0.5, sr: int = 16000) -> list[float]:
    t = np.linspace(0, duration_s, int(sr * duration_s), endpoint=False)
    wave = amplitude * np.sin(2 * np.pi * freq_hz * t) if amplitude > 0 else np.zeros_like(t)
    return wave.astype(np.float32).tolist()


def main() -> None:
    face_det = FaceHeadGazeDetector()
    phone_det = PhoneObjectDetector()
    audio_det = AudioVadDetector()

    # 1. Camera quality & no-face benchmark (synthetic controlled dataset)
    frame_latencies_ms = []
    cam_fail_tp = cam_fail_fp = cam_fail_fn = cam_fail_tn = 0

    dark_frames = [make_frame(10, 1.5) for _ in range(10)]
    lit_frames = [make_frame(135, 8.0) for _ in range(10)]

    for f in dark_frames:
        t0 = time.perf_counter()
        q = assess_frame_quality(f)
        _ = face_det.analyze(f)
        _ = phone_det.detect(f)
        frame_latencies_ms.append((time.perf_counter() - t0) * 1000.0)
        if q.is_technical_failure or q.lighting_status == "POOR_LOW_LIGHT":
            cam_fail_tp += 1
        else:
            cam_fail_fn += 1

    for f in lit_frames:
        t0 = time.perf_counter()
        q = assess_frame_quality(f)
        face_count, _, _, _, _ = face_det.analyze(f)
        _ = phone_det.detect(f)
        frame_latencies_ms.append((time.perf_counter() - t0) * 1000.0)
        if q.is_technical_failure or q.lighting_status == "POOR_LOW_LIGHT":
            cam_fail_fp += 1
        else:
            cam_fail_tn += 1
        assert face_count == 0, "Blank lit frame must not hallucinate a face"

    # 2. Audio VAD benchmark (10 silent vs 10 speech-band voiced frames)
    audio_latencies_ms = []
    aud_tp = aud_fp = aud_fn = aud_tn = 0

    for _ in range(10):
        pcm = make_pcm_float32(0.0, 0.0)
        t0 = time.perf_counter()
        speech_detected, _, _, _ = audio_det.analyze(pcm, sample_rate=16000)
        audio_latencies_ms.append((time.perf_counter() - t0) * 1000.0)
        if speech_detected:
            aud_fp += 1
        else:
            aud_tn += 1

    for _ in range(10):
        pcm = make_pcm_float32(280.0, 0.35)
        t0 = time.perf_counter()
        speech_detected, _, _, _ = audio_det.analyze(pcm, sample_rate=16000)
        audio_latencies_ms.append((time.perf_counter() - t0) * 1000.0)
        if speech_detected:
            aud_tp += 1
        else:
            aud_fn += 1

    cam_tpr = cam_fail_tp / max(1, cam_fail_tp + cam_fail_fn)
    cam_fpr = cam_fail_fp / max(1, cam_fail_fp + cam_fail_tn)
    cam_fnr = cam_fail_fn / max(1, cam_fail_tp + cam_fail_fn)

    aud_tpr = aud_tp / max(1, aud_tp + aud_fn)
    aud_fpr = aud_fp / max(1, aud_fp + aud_tn)
    aud_fnr = aud_fn / max(1, aud_tp + aud_fn)

    print(f"[AI BENCH] Camera Quality Failure: TPR={cam_tpr:.2f} FPR={cam_fpr:.2f} FNR={cam_fnr:.2f}")
    print(f"[AI BENCH] Audio VAD:              TPR={aud_tpr:.2f} FPR={aud_fpr:.2f} FNR={aud_fnr:.2f}")
    print(
        f"[AI BENCH] Frame Pipeline Latency: mean={statistics.mean(frame_latencies_ms):.2f}ms "
        f"p95={sorted(frame_latencies_ms)[int(0.95 * len(frame_latencies_ms)) - 1]:.2f}ms"
    )
    print(
        f"[AI BENCH] Audio VAD Latency:      mean={statistics.mean(audio_latencies_ms):.2f}ms "
        f"p95={sorted(audio_latencies_ms)[int(0.95 * len(audio_latencies_ms)) - 1]:.2f}ms"
    )

    assert cam_tpr >= 0.90 and cam_fpr == 0.0
    assert aud_tpr >= 0.90 and aud_fpr == 0.0


if __name__ == "__main__":
    main()
