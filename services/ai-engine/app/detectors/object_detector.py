from typing import List, Tuple
import cv2
import numpy as np
from ..config import OBJECT_DETECTOR_ONNX
from ..schemas import BoundingBox, SignalObservation


class PhoneObjectDetector:
    """
    Mobile Phone Object Detector using ONNX Runtime (YOLOv8n COCO class 67 = cell phone).
    When `models/yolov8n.onnx` is not present locally, reports `model_loaded = False`
    and never fabricates phone detections.
    """

    CELL_PHONE_COCO_ID = 67

    def __init__(self) -> None:
        self.session = None
        self.input_name = None
        self.model_loaded = False
        self.backend_name = "unloaded (install models/yolov8n.onnx)"
        self._load_onnx_if_present()

    def _load_onnx_if_present(self) -> None:
        if not OBJECT_DETECTOR_ONNX.exists():
            return
        try:
            import onnxruntime as ort

            self.session = ort.InferenceSession(
                str(OBJECT_DETECTOR_ONNX), providers=["CPUExecutionProvider"]
            )
            self.input_name = self.session.get_inputs()[0].name
            self.model_loaded = True
            self.backend_name = "onnxruntime-yolov8n"
        except Exception:
            self.session = None
            self.model_loaded = False

    def detect(
        self, frame_bgr: np.ndarray, conf_threshold: float = 0.45
    ) -> Tuple[List[BoundingBox], List[SignalObservation]]:
        if not self.model_loaded or self.session is None or self.input_name is None:
            return [], []

        h, w = frame_bgr.shape[:2]
        resized = cv2.resize(frame_bgr, (640, 640))
        rgb = cv2.cvtColor(resized, cv2.COLOR_BGR2RGB).astype(np.float32) / 255.0
        blob = np.transpose(rgb, (2, 0, 1))[None, ...]

        outputs = self.session.run(None, {self.input_name: blob})
        preds = np.squeeze(outputs[0])
        if preds.ndim == 2 and preds.shape[0] == 84:
            preds = preds.T  # (8400, 84)

        boxes: List[BoundingBox] = []
        observations: List[SignalObservation] = []

        # YOLOv8 output: [cx, cy, bw, bh, 80 class scores]
        class_scores = preds[:, 4:]
        phone_scores = class_scores[:, self.CELL_PHONE_COCO_ID]
        matches = np.where(phone_scores >= conf_threshold)[0]

        if len(matches) > 0:
            best_idx = matches[int(np.argmax(phone_scores[matches]))]
            cx, cy, bw, bh = preds[best_idx, :4]
            conf = float(phone_scores[best_idx])
            x1 = float(np.clip((cx - bw / 2) / 640.0, 0.0, 1.0))
            y1 = float(np.clip((cy - bh / 2) / 640.0, 0.0, 1.0))
            nw = float(np.clip(bw / 640.0, 0.0, 1.0))
            nh = float(np.clip(bh / 640.0, 0.0, 1.0))

            boxes.append(
                BoundingBox(
                    label="cell_phone",
                    confidence=round(conf, 3),
                    x=round(x1, 4),
                    y=round(y1, 4),
                    w=round(nw, 4),
                    h=round(nh, 4),
                )
            )
            observations.append(
                SignalObservation(
                    event_type="PHONE_DETECTED",
                    confidence=round(conf, 3),
                    details={"frame_width": w, "frame_height": h, "detector": self.backend_name},
                )
            )

        return boxes, observations
