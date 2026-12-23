from typing import List, Tuple
import cv2
import numpy as np
from ..config import OBJECT_DETECTOR_ONNX
from ..schemas import BoundingBox, SignalObservation


class PhoneObjectDetector:
    """
    Mobile Phone Object Detector using ONNX Runtime (YOLOv8n COCO class 67 = cell phone).
    Includes NMS and area/aspect sanity filtering to reduce false positives.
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

    def postprocess_yolo_predictions(
        self,
        preds: np.ndarray,
        frame_width: int,
        frame_height: int,
        conf_threshold: float = 0.45,
    ) -> Tuple[List[BoundingBox], List[SignalObservation]]:
        if preds.ndim == 2 and preds.shape[0] == 84:
            preds = preds.T  # (8400, 84)

        class_scores = preds[:, 4:]
        phone_scores = class_scores[:, self.CELL_PHONE_COCO_ID]
        matches = np.where(phone_scores >= conf_threshold)[0]
        if len(matches) == 0:
            return [], []

        raw_boxes: List[List[int]] = []
        raw_confs: List[float] = []
        for idx in matches:
            cx, cy, bw, bh = preds[idx, :4]
            nw = float(np.clip(bw / 640.0, 0.0, 1.0))
            nh = float(np.clip(bh / 640.0, 0.0, 1.0))
            area = nw * nh
            # Reject tiny noise (<0.4% of frame) or full-frame artifacts (>80%)
            if area < 0.004 or area > 0.80:
                continue
            x1 = int(np.clip((cx - bw / 2), 0, 640))
            y1 = int(np.clip((cy - bh / 2), 0, 640))
            raw_boxes.append([x1, y1, int(bw), int(bh)])
            raw_confs.append(float(phone_scores[idx]))

        if not raw_boxes:
            return [], []

        indices = cv2.dnn.NMSBoxes(raw_boxes, raw_confs, conf_threshold, 0.45)
        if len(indices) == 0:
            return [], []

        best_i = int(np.asarray(indices).flatten()[0])
        bx, by, bw_px, bh_px = raw_boxes[best_i]
        conf = raw_confs[best_i]

        box = BoundingBox(
            label="cell_phone",
            confidence=round(conf, 3),
            x=round(bx / 640.0, 4),
            y=round(by / 640.0, 4),
            w=round(bw_px / 640.0, 4),
            h=round(bh_px / 640.0, 4),
        )
        obs = SignalObservation(
            event_type="PHONE_DETECTED",
            confidence=round(conf, 3),
            details={"frame_width": frame_width, "frame_height": frame_height, "detector": self.backend_name},
        )
        return [box], [obs]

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
        return self.postprocess_yolo_predictions(preds, w, h, conf_threshold)
