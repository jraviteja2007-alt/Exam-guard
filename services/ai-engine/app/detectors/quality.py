import base64
import cv2
import numpy as np
from ..schemas import FrameQualityMetrics


def decode_base64_image(frame_base64: str) -> np.ndarray:
    if "," in frame_base64 and frame_base64.startswith("data:"):
        frame_base64 = frame_base64.split(",", 1)[1]
    img_bytes = base64.b64decode(frame_base64)
    np_arr = np.frombuffer(img_bytes, dtype=np.uint8)
    frame = cv2.imdecode(np_arr, cv2.IMREAD_COLOR)
    if frame is None:
        raise ValueError("Unable to decode image frame")
    return frame


def assess_frame_quality(frame_bgr: np.ndarray) -> FrameQualityMetrics:
    gray = cv2.cvtColor(frame_bgr, cv2.COLOR_BGR2GRAY)
    brightness = float(np.mean(gray))
    std_dev = float(np.std(gray))
    blur_score = float(cv2.Laplacian(gray, cv2.CV_64F).var())

    # Separate camera obstruction/failure from normal or dim lighting
    if std_dev < 3.5 and (brightness < 12.0 or brightness > 245.0):
        return FrameQualityMetrics(
            brightness=round(brightness, 2),
            blur_score=round(blur_score, 2),
            lighting_status="OBSTRUCTED_OR_BLANK",
            is_technical_failure=True,
            failure_reason="Camera frame appears covered, blank, or disconnected.",
        )

    if brightness < 35.0:
        return FrameQualityMetrics(
            brightness=round(brightness, 2),
            blur_score=round(blur_score, 2),
            lighting_status="POOR_LOW_LIGHT",
            is_technical_failure=False,
            failure_reason="Low ambient lighting detected; please improve front lighting.",
        )

    if brightness > 230.0:
        return FrameQualityMetrics(
            brightness=round(brightness, 2),
            blur_score=round(blur_score, 2),
            lighting_status="OVEREXPOSED",
            is_technical_failure=False,
        )

    return FrameQualityMetrics(
        brightness=round(brightness, 2),
        blur_score=round(blur_score, 2),
        lighting_status="ADEQUATE",
        is_technical_failure=False,
    )
