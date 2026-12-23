import hmac
import os
import threading
import time
import cv2
from fastapi import Depends, FastAPI, Header, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware

from .config import AI_FRAME_TARGET_WIDTH, AI_INTERNAL_API_KEY, AI_MAX_CONCURRENT_FRAMES
from .detectors.audio_vad import AudioVadDetector
from .detectors.face_head_gaze import FaceHeadGazeDetector
from .detectors.object_detector import PhoneObjectDetector
from .detectors.quality import assess_frame_quality, decode_base64_image
from .schemas import (
    AudioAnalysisRequest,
    AudioAnalysisResponse,
    FrameAnalysisRequest,
    FrameAnalysisResponse,
)

app = FastAPI(
    title="ExamGuard AI Proctoring Engine",
    version="1.0.0",
    description="Modular Computer Vision & Audio VAD Service for ExamGuard AI",
)

cors_origins = os.getenv("CORS_ORIGIN", "http://localhost:5173,http://localhost:4000").split(",")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in cors_origins],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

face_detector = FaceHeadGazeDetector()
phone_detector = PhoneObjectDetector()
audio_detector = AudioVadDetector()
_frame_semaphore = threading.BoundedSemaphore(max(1, AI_MAX_CONCURRENT_FRAMES))


def verify_internal_key(
    x_internal_key: str = Header(default="", alias="X-ExamGuard-Internal-Key"),
) -> None:
    if not AI_INTERNAL_API_KEY:
        raise HTTPException(status_code=503, detail="AI service internal key is not configured")
    if not x_internal_key or not hmac.compare_digest(x_internal_key, AI_INTERNAL_API_KEY):
        raise HTTPException(status_code=403, detail="Unauthorized: invalid or missing internal API key")


def _resize_frame(frame_bgr):
    h, w = frame_bgr.shape[:2]
    if w <= AI_FRAME_TARGET_WIDTH:
        return frame_bgr
    scale = AI_FRAME_TARGET_WIDTH / float(w)
    return cv2.resize(frame_bgr, (AI_FRAME_TARGET_WIDTH, int(h * scale)))


@app.get("/health")
def health():
    return {
        "status": "ok",
        "service": "examguard-ai-engine",
        "models": {
            "face_head_gaze": face_detector.backend_name,
            "object_detector": phone_detector.backend_name,
            "object_detector_ready": phone_detector.model_loaded,
            "audio_vad": audio_detector.backend_name,
        },
    }


@app.get("/api/v1/models", dependencies=[Depends(verify_internal_key)])
def list_models():
    return {
        "face_head_gaze": {
            "backend": face_detector.backend_name,
            "active": True,
        },
        "phone_detection": {
            "backend": phone_detector.backend_name,
            "active": phone_detector.model_loaded,
            "note": "Install models/yolov8n.onnx for YOLO phone detection.",
        },
        "audio_vad": {
            "backend": audio_detector.backend_name,
            "active": True,
        },
    }


@app.post("/api/v1/calibrate", dependencies=[Depends(verify_internal_key)])
def calibrate(req: FrameAnalysisRequest):
    t0 = time.perf_counter()
    try:
        frame = _resize_frame(decode_base64_image(req.frame_base64))
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Invalid frame: {exc}")

    quality = assess_frame_quality(frame)
    face_count, head_pose, gaze, boxes, _ = face_detector.analyze(
        frame, is_technical_failure=quality.is_technical_failure
    )

    ready = (
        not quality.is_technical_failure
        and quality.lighting_status != "POOR_LOW_LIGHT"
        and face_count == 1
        and abs(head_pose["yaw"]) < 42
        and abs(head_pose["pitch"]) < 42
    )

    failure_reasons = []
    if quality.is_technical_failure:
        failure_reasons.append(quality.failure_reason or "Camera feed unavailable.")
    if quality.lighting_status == "POOR_LOW_LIGHT":
        failure_reasons.append("Lighting is too dim; increase front lighting.")
    if face_count == 0:
        failure_reasons.append("No face detected; center your face in front of the camera.")
    elif face_count > 1:
        failure_reasons.append("Multiple faces detected; ensure only the candidate is in frame.")
    elif abs(head_pose["yaw"]) >= 42 or abs(head_pose["pitch"]) >= 42:
        failure_reasons.append("Look directly at the screen to capture neutral calibration.")

    return {
        "ready": ready,
        "face_count": face_count,
        "quality": quality.model_dump(),
        "baseline": {
            "neutralYaw": head_pose["yaw"],
            "neutralPitch": head_pose["pitch"],
            "neutralRoll": head_pose["roll"],
            "gazeCenterX": gaze["x"],
            "gazeCenterY": gaze["y"],
            "lightingScore": round(min(1.0, quality.brightness / 160.0), 2),
            "faceConfidence": boxes[0].confidence if boxes else 0.0,
        },
        "failure_reasons": failure_reasons,
        "latency_ms": round((time.perf_counter() - t0) * 1000.0, 2),
    }


@app.post(
    "/api/v1/analyze/frame",
    response_model=FrameAnalysisResponse,
    dependencies=[Depends(verify_internal_key)],
)
def analyze_frame(req: FrameAnalysisRequest):
    with _frame_semaphore:
        t0 = time.perf_counter()
        try:
            frame = _resize_frame(decode_base64_image(req.frame_base64))
        except Exception as exc:
            raise HTTPException(status_code=400, detail=f"Invalid image frame: {exc}")

        quality = assess_frame_quality(frame)
        face_count, head_pose, gaze, face_boxes, observations = face_detector.analyze(
            frame,
            calibration=req.calibration,
            gaze_accommodation=req.gaze_accommodation,
            is_technical_failure=quality.is_technical_failure,
        )

        phone_boxes, phone_obs = phone_detector.detect(frame)
        all_boxes = face_boxes + phone_boxes
        all_obs = observations + phone_obs

        return FrameAnalysisResponse(
            session_id=req.session_id,
            face_count=face_count,
            head_pose=head_pose,
            gaze_estimate=gaze,
            bounding_boxes=all_boxes,
            observations=all_obs,
            quality=quality,
            model_version=f"{face_detector.backend_name}+{phone_detector.backend_name}",
            latency_ms=round((time.perf_counter() - t0) * 1000.0, 2),
        )


@app.post(
    "/api/v1/analyze/audio",
    response_model=AudioAnalysisResponse,
    dependencies=[Depends(verify_internal_key)],
)
def analyze_audio(req: AudioAnalysisRequest):
    t0 = time.perf_counter()
    rms, ratio, prob, observations = audio_detector.analyze(
        req.pcm_float32,
        sample_rate=req.sample_rate,
        ambient_rms_baseline=req.ambient_rms_baseline,
    )
    return AudioAnalysisResponse(
        session_id=req.session_id,
        rms_energy=rms,
        speech_band_ratio=ratio,
        speech_probability=prob,
        observations=observations,
        model_version=audio_detector.backend_name,
        latency_ms=round((time.perf_counter() - t0) * 1000.0, 2),
    )


@app.websocket("/ws/stream")
async def websocket_stream(ws: WebSocket):
    key = ws.headers.get("x-examguard-internal-key", "") or ws.query_params.get("key", "")
    if not AI_INTERNAL_API_KEY or not key or not hmac.compare_digest(key, AI_INTERNAL_API_KEY):
        await ws.close(code=1008)
        return
    await ws.accept()
    try:
        while True:
            payload = await ws.receive_json()
            frame_b64 = payload.get("frame_base64")
            if not frame_b64:
                await ws.send_json({"error": "Missing frame_base64"})
                continue
            req = FrameAnalysisRequest(**payload)
            res = analyze_frame(req)
            await ws.send_json(res.model_dump())
    except WebSocketDisconnect:
        return
