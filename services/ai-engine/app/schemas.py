from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field


class CalibrationBaselineInput(BaseModel):
    neutral_yaw: float = 0.0
    neutral_pitch: float = 0.0
    neutral_roll: float = 0.0
    gaze_center_x: float = 0.5
    gaze_center_y: float = 0.5
    ambient_audio_rms: float = 0.02
    lighting_score: float = 0.8


class FrameAnalysisRequest(BaseModel):
    session_id: str = "lab-session"
    frame_base64: str
    calibration: Optional[CalibrationBaselineInput] = None
    gaze_accommodation: bool = False


class BoundingBox(BaseModel):
    label: str
    confidence: float
    x: float
    y: float
    w: float
    h: float


class SignalObservation(BaseModel):
    event_type: str
    confidence: float = Field(ge=0.0, le=1.0)
    details: Dict[str, Any] = Field(default_factory=dict)


class FrameQualityMetrics(BaseModel):
    brightness: float
    blur_score: float
    lighting_status: str
    is_technical_failure: bool
    failure_reason: Optional[str] = None


class FrameAnalysisResponse(BaseModel):
    session_id: str
    face_count: int
    head_pose: Dict[str, float]
    gaze_estimate: Dict[str, float]
    bounding_boxes: List[BoundingBox]
    observations: List[SignalObservation]
    quality: FrameQualityMetrics
    model_version: str
    latency_ms: float


class AudioAnalysisRequest(BaseModel):
    session_id: str = "lab-session"
    pcm_float32: List[float]
    sample_rate: int = 16000
    ambient_rms_baseline: float = 0.015


class AudioAnalysisResponse(BaseModel):
    session_id: str
    rms_energy: float
    speech_band_ratio: float
    speech_probability: float
    observations: List[SignalObservation]
    model_version: str
    latency_ms: float
