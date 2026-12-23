from typing import Dict, List, Optional, Tuple
import cv2
import numpy as np
from ..config import FACE_LANDMARKER_TASK
from ..schemas import BoundingBox, CalibrationBaselineInput, SignalObservation


class FaceHeadGazeDetector:
    """
    Hybrid Face, Head-Pose & Gaze detector:
    - Uses MediaPipe Tasks FaceLandmarker when `models/face_landmarker.task` is installed.
    - Uses OpenCV Haar Cascades (frontal + profile + eyes) + geometric head pose / pupil
      estimation as a deterministic built-in computer-vision baseline.
    """

    def __init__(self) -> None:
        self.landmarker = None
        self.backend_name = "opencv-haar-geometry"
        self._init_mediapipe_if_available()

        cascade_dir = cv2.data.haarcascades
        self.frontal_cascade = cv2.CascadeClassifier(
            cascade_dir + "haarcascade_frontalface_default.xml"
        )
        self.profile_cascade = cv2.CascadeClassifier(
            cascade_dir + "haarcascade_profileface.xml"
        )
        self.eye_cascade = cv2.CascadeClassifier(cascade_dir + "haarcascade_eye.xml")

    def _init_mediapipe_if_available(self) -> None:
        if not FACE_LANDMARKER_TASK.exists():
            return
        try:
            import mediapipe as mp
            from mediapipe.tasks import python as mp_python
            from mediapipe.tasks.python import vision

            base_options = mp_python.BaseOptions(model_asset_path=str(FACE_LANDMARKER_TASK))
            options = vision.FaceLandmarkerOptions(
                base_options=base_options,
                output_face_blendshapes=False,
                output_facial_transformation_matrixes=True,
                num_faces=4,
                min_face_detection_confidence=0.5,
                min_face_presence_confidence=0.5,
            )
            self.landmarker = vision.FaceLandmarker.create_from_options(options)
            self.mp = mp
            self.backend_name = "mediapipe-face-landmarker"
        except Exception:
            self.landmarker = None

    def _preprocess_lighting(self, frame_bgr: np.ndarray) -> np.ndarray:
        """Apply CLAHE luminance equalization in LAB space for dim/backlit frames."""
        lab = cv2.cvtColor(frame_bgr, cv2.COLOR_BGR2LAB)
        l_chan, a_chan, b_chan = cv2.split(lab)
        mean_l = float(np.mean(l_chan))
        if mean_l < 95.0:
            clahe = cv2.createCLAHE(clipLimit=2.2, tileGridSize=(8, 8))
            l_chan = clahe.apply(l_chan)
            return cv2.cvtColor(cv2.merge((l_chan, a_chan, b_chan)), cv2.COLOR_LAB2BGR)
        return frame_bgr

    def analyze(
        self,
        frame_bgr: np.ndarray,
        calibration: Optional[CalibrationBaselineInput] = None,
        gaze_accommodation: bool = False,
        is_technical_failure: bool = False,
    ) -> Tuple[int, Dict[str, float], Dict[str, float], List[BoundingBox], List[SignalObservation]]:
        h, w = frame_bgr.shape[:2]
        if is_technical_failure:
            return (
                0,
                {"yaw": 0.0, "pitch": 0.0, "roll": 0.0},
                {"x": 0.5, "y": 0.5},
                [],
                [
                    SignalObservation(
                        event_type="CAMERA_DISABLED",
                        confidence=0.95,
                        details={"reason": "Technical frame failure or camera obstruction"},
                    )
                ],
            )

        enhanced_bgr = self._preprocess_lighting(frame_bgr)
        if self.landmarker is not None:
            return self._analyze_mediapipe(enhanced_bgr, w, h, calibration, gaze_accommodation)
        return self._analyze_opencv(enhanced_bgr, w, h, calibration, gaze_accommodation)

    def _analyze_mediapipe(
        self,
        frame_bgr: np.ndarray,
        w: int,
        h: int,
        calibration: Optional[CalibrationBaselineInput],
        gaze_accommodation: bool,
    ) -> Tuple[int, Dict[str, float], Dict[str, float], List[BoundingBox], List[SignalObservation]]:
        rgb = cv2.cvtColor(frame_bgr, cv2.COLOR_BGR2RGB)
        mp_image = self.mp.Image(image_format=self.mp.ImageFormat.SRGB, data=rgb)
        result = self.landmarker.detect(mp_image)
        face_count = len(result.face_landmarks)

        boxes: List[BoundingBox] = []
        observations: List[SignalObservation] = []
        head_pose = {"yaw": 0.0, "pitch": 0.0, "roll": 0.0}
        gaze = {"x": 0.5, "y": 0.5}

        for landmarks in result.face_landmarks:
            xs = [lm.x for lm in landmarks]
            ys = [lm.y for lm in landmarks]
            min_x, max_x = max(0.0, min(xs)), min(1.0, max(xs))
            min_y, max_y = max(0.0, min(ys)), min(1.0, max(ys))
            boxes.append(
                BoundingBox(
                    label="face",
                    confidence=0.92,
                    x=round(min_x, 4),
                    y=round(min_y, 4),
                    w=round(max_x - min_x, 4),
                    h=round(max_y - min_y, 4),
                )
            )

        if face_count == 0:
            observations.append(
                SignalObservation(event_type="NO_FACE", confidence=0.88, details={"face_count": 0})
            )
            return 0, head_pose, gaze, boxes, observations

        if face_count > 1:
            observations.append(
                SignalObservation(
                    event_type="MULTIPLE_FACES",
                    confidence=0.92,
                    details={"face_count": face_count},
                )
            )

        # Primary face landmarks -> solvePnP head pose
        lms = result.face_landmarks[0]
        head_pose = self._estimate_head_pose_from_landmarks(lms, w, h)

        # Bilateral iris gaze estimation with blink/eyelid-openness guard (478 landmarks)
        blink_detected = False
        if len(lms) >= 474:
            left_span_x = max(1e-4, abs(lms[133].x - lms[33].x))
            left_gx = float(np.clip((lms[468].x - min(lms[133].x, lms[33].x)) / left_span_x, 0.0, 1.0))
            left_open = abs(lms[159].y - lms[145].y) / left_span_x

            right_span_x = max(1e-4, abs(lms[263].x - lms[362].x))
            right_gx = float(np.clip((lms[473].x - min(lms[362].x, lms[263].x)) / right_span_x, 0.0, 1.0))
            right_open = abs(lms[386].y - lms[374].y) / right_span_x

            avg_open = (left_open + right_open) / 2.0
            blink_detected = avg_open < 0.08
            gaze_x = (left_gx + right_gx) / 2.0
            gaze_y = float(np.clip((lms[468].y + lms[473].y) / 2.0, 0.0, 1.0))
            gaze = {"x": round(gaze_x, 3), "y": round(gaze_y, 3)}

        self._append_pose_and_gaze_observations(
            head_pose, gaze, calibration, gaze_accommodation or blink_detected, observations
        )
        return face_count, head_pose, gaze, boxes, observations

    def _estimate_head_pose_from_landmarks(self, lms, w: int, h: int) -> Dict[str, float]:
        # Standard 6 facial points for PnP: nose tip(1), chin(152), left eye(33), right eye(263), mouth L(61), mouth R(291)
        image_points = np.array(
            [
                (lms[1].x * w, lms[1].y * h),
                (lms[152].x * w, lms[152].y * h),
                (lms[33].x * w, lms[33].y * h),
                (lms[263].x * w, lms[263].y * h),
                (lms[61].x * w, lms[61].y * h),
                (lms[291].x * w, lms[291].y * h),
            ],
            dtype=np.float64,
        )
        model_points = np.array(
            [
                (0.0, 0.0, 0.0),         # Nose tip
                (0.0, 330.0, 65.0),      # Chin (Y-down, Z into screen)
                (-225.0, -170.0, 135.0), # Left eye outer corner
                (225.0, -170.0, 135.0),  # Right eye outer corner
                (-150.0, 150.0, 125.0),  # Left mouth corner
                (150.0, 150.0, 125.0),   # Right mouth corner
            ],
            dtype=np.float64,
        )
        focal_length = float(w)
        camera_matrix = np.array(
            [[focal_length, 0, w / 2], [0, focal_length, h / 2], [0, 0, 1]], dtype=np.float64
        )
        ok, rot_vec, _ = cv2.solvePnP(
            model_points, image_points, camera_matrix, np.zeros((4, 1)), flags=cv2.SOLVEPNP_ITERATIVE
        )
        if not ok:
            return {"yaw": 0.0, "pitch": 0.0, "roll": 0.0}
        rmat, _ = cv2.Rodrigues(rot_vec)
        sy = float(np.sqrt(rmat[0, 0] ** 2 + rmat[1, 0] ** 2))
        pitch = float(np.degrees(np.arctan2(rmat[2, 1], rmat[2, 2])))
        yaw = float(np.degrees(np.arctan2(-rmat[2, 0], sy)))
        roll = float(np.degrees(np.arctan2(rmat[1, 0], rmat[0, 0])))
        return {
            "pitch": round(pitch, 2),
            "yaw": round(yaw, 2),
            "roll": round(roll, 2),
        }

    def _analyze_opencv(
        self,
        frame_bgr: np.ndarray,
        w: int,
        h: int,
        calibration: Optional[CalibrationBaselineInput],
        gaze_accommodation: bool,
    ) -> Tuple[int, Dict[str, float], Dict[str, float], List[BoundingBox], List[SignalObservation]]:
        gray = cv2.cvtColor(frame_bgr, cv2.COLOR_BGR2GRAY)
        gray = cv2.equalizeHist(gray)

        frontal = self.frontal_cascade.detectMultiScale(
            gray, scaleFactor=1.15, minNeighbors=5, minSize=(48, 48)
        )
        boxes: List[BoundingBox] = []
        observations: List[SignalObservation] = []
        head_pose = {"yaw": 0.0, "pitch": 0.0, "roll": 0.0}
        gaze = {"x": 0.5, "y": 0.5}

        faces = list(frontal) if len(frontal) > 0 else []

        # If no frontal face, check profile faces (head turned sharply left or right)
        if len(faces) == 0:
            left_profiles = self.profile_cascade.detectMultiScale(
                gray, scaleFactor=1.15, minNeighbors=4, minSize=(48, 48)
            )
            if len(left_profiles) > 0:
                fx, fy, fw, fh = left_profiles[0]
                boxes.append(
                    BoundingBox(
                        label="face_profile_left",
                        confidence=0.76,
                        x=round(fx / w, 4),
                        y=round(fy / h, 4),
                        w=round(fw / w, 4),
                        h=round(fh / h, 4),
                    )
                )
                head_pose["yaw"] = -32.0
                observations.append(
                    SignalObservation(
                        event_type="HEAD_TURN_LEFT",
                        confidence=0.76,
                        details={"yaw": -32.0, "detector": "profile-cascade"},
                    )
                )
                return 1, head_pose, gaze, boxes, observations

            flipped = cv2.flip(gray, 1)
            right_profiles = self.profile_cascade.detectMultiScale(
                flipped, scaleFactor=1.15, minNeighbors=4, minSize=(48, 48)
            )
            if len(right_profiles) > 0:
                fx, fy, fw, fh = right_profiles[0]
                rx = w - (fx + fw)
                boxes.append(
                    BoundingBox(
                        label="face_profile_right",
                        confidence=0.76,
                        x=round(rx / w, 4),
                        y=round(fy / h, 4),
                        w=round(fw / w, 4),
                        h=round(fh / h, 4),
                    )
                )
                head_pose["yaw"] = 32.0
                observations.append(
                    SignalObservation(
                        event_type="HEAD_TURN_RIGHT",
                        confidence=0.76,
                        details={"yaw": 32.0, "detector": "profile-cascade"},
                    )
                )
                return 1, head_pose, gaze, boxes, observations

            observations.append(
                SignalObservation(event_type="NO_FACE", confidence=0.82, details={"face_count": 0})
            )
            return 0, head_pose, gaze, boxes, observations

        for (fx, fy, fw, fh) in faces:
            boxes.append(
                BoundingBox(
                    label="face",
                    confidence=0.86,
                    x=round(fx / w, 4),
                    y=round(fy / h, 4),
                    w=round(fw / w, 4),
                    h=round(fh / h, 4),
                )
            )

        if len(faces) > 1:
            observations.append(
                SignalObservation(
                    event_type="MULTIPLE_FACES",
                    confidence=0.86,
                    details={"face_count": len(faces)},
                )
            )

        # Estimate yaw/pitch/roll & gaze from primary face ROI + eye positions
        fx, fy, fw, fh = faces[0]
        roi = gray[fy : fy + int(fh * 0.6), fx : fx + fw]
        eyes = self.eye_cascade.detectMultiScale(roi, scaleFactor=1.1, minNeighbors=4, minSize=(16, 16))

        face_center_x = (fx + fw / 2) / w
        face_center_y = (fy + fh / 2) / h

        left_eyes = [e for e in eyes if (e[0] + e[2] / 2) < fw * 0.48]
        right_eyes = [e for e in eyes if (e[0] + e[2] / 2) > fw * 0.52]

        if left_eyes and right_eyes:
            e1 = max(left_eyes, key=lambda e: e[2] * e[3])
            e2 = max(right_eyes, key=lambda e: e[2] * e[3])
            c1x, c1y = e1[0] + e1[2] / 2, e1[1] + e1[3] / 2
            c2x, c2y = e2[0] + e2[2] / 2, e2[1] + e2[3] / 2
            eye_mid_x = (c1x + c2x) / (2 * fw)
            eye_mid_y = (c1y + c2y) / (2 * fh)
            yaw_deg = float(np.clip((eye_mid_x - 0.5) * 70.0, -35.0, 35.0))
            pitch_deg = float(np.clip((eye_mid_y - 0.34) * 55.0, -35.0, 35.0))
            roll_deg = float(np.degrees(np.arctan2(c2y - c1y, max(1.0, c2x - c1x))))
            head_pose = {
                "yaw": round(yaw_deg, 2),
                "pitch": round(pitch_deg, 2),
                "roll": round(roll_deg, 2),
            }
            gaze = {
                "x": round(float(np.clip(eye_mid_x, 0.0, 1.0)), 3),
                "y": round(float(np.clip(eye_mid_y, 0.0, 1.0)), 3),
            }
        else:
            # Gentle fallback from face offset relative to frame center
            head_pose = {
                "yaw": round(float((face_center_x - 0.5) * 30.0), 2),
                "pitch": round(float((face_center_y - 0.5) * 25.0), 2),
                "roll": 0.0,
            }

        self._append_pose_and_gaze_observations(
            head_pose, gaze, calibration, gaze_accommodation, observations
        )
        return len(faces), head_pose, gaze, boxes, observations

    def _append_pose_and_gaze_observations(
        self,
        head_pose: Dict[str, float],
        gaze: Dict[str, float],
        calibration: Optional[CalibrationBaselineInput],
        gaze_accommodation: bool,
        observations: List[SignalObservation],
    ) -> None:
        base_yaw = calibration.neutral_yaw if calibration else 0.0
        base_pitch = calibration.neutral_pitch if calibration else 0.0
        base_gx = calibration.gaze_center_x if calibration else 0.5
        base_gy = calibration.gaze_center_y if calibration else 0.5

        dyaw = head_pose["yaw"] - base_yaw
        dpitch = head_pose["pitch"] - base_pitch

        if dyaw <= -20.0:
            observations.append(
                SignalObservation(
                    event_type="HEAD_TURN_LEFT",
                    confidence=round(min(0.95, 0.65 + abs(dyaw) / 100.0), 3),
                    details={"delta_yaw": round(dyaw, 2)},
                )
            )
        elif dyaw >= 20.0:
            observations.append(
                SignalObservation(
                    event_type="HEAD_TURN_RIGHT",
                    confidence=round(min(0.95, 0.65 + abs(dyaw) / 100.0), 3),
                    details={"delta_yaw": round(dyaw, 2)},
                )
            )

        if dpitch <= -18.0:
            observations.append(
                SignalObservation(
                    event_type="HEAD_TURN_UP",
                    confidence=round(min(0.92, 0.62 + abs(dpitch) / 100.0), 3),
                    details={"delta_pitch": round(dpitch, 2)},
                )
            )
        elif dpitch >= 18.0:
            observations.append(
                SignalObservation(
                    event_type="HEAD_TURN_DOWN",
                    confidence=round(min(0.92, 0.62 + abs(dpitch) / 100.0), 3),
                    details={"delta_pitch": round(dpitch, 2)},
                )
            )

        if not gaze_accommodation:
            gaze_dist = float(np.hypot(gaze["x"] - base_gx, gaze["y"] - base_gy))
            if gaze_dist >= 0.24:
                observations.append(
                    SignalObservation(
                        event_type="GAZE_AWAY",
                        confidence=round(min(0.85, 0.55 + gaze_dist), 3),
                        details={"gaze_offset": round(gaze_dist, 3)},
                    )
                )
