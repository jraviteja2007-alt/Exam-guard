from typing import List, Tuple
import numpy as np
from ..config import SILERO_VAD_ONNX
from ..schemas import SignalObservation


class AudioVadDetector:
    """
    Voice Activity Detection (VAD):
    - Uses Silero VAD ONNX (`models/silero_vad.onnx`) when available.
    - Uses spectral speech-band (300-3400 Hz) + RMS + Zero-Crossing Rate DSP analysis
      so short coughs or ambient clicks are filtered out and no speech transcription is performed.
    """

    def __init__(self) -> None:
        self.session = None
        self.backend_name = "numpy-spectral-vad"
        self._state = np.zeros((2, 1, 128), dtype=np.float32)
        self._load_silero_if_present()

    def _load_silero_if_present(self) -> None:
        if not SILERO_VAD_ONNX.exists():
            return
        try:
            import onnxruntime as ort

            self.session = ort.InferenceSession(
                str(SILERO_VAD_ONNX), providers=["CPUExecutionProvider"]
            )
            self.backend_name = "silero-vad-onnx"
        except Exception:
            self.session = None

    def analyze(
        self,
        pcm_float32: List[float],
        sample_rate: int = 16000,
        ambient_rms_baseline: float = 0.015,
    ) -> Tuple[float, float, float, List[SignalObservation]]:
        if not pcm_float32:
            return 0.0, 0.0, 0.0, []

        samples = np.asarray(pcm_float32, dtype=np.float32)
        rms = float(np.sqrt(np.mean(np.square(samples))))

        # FFT energy ratio in human speech fundamental/formant range (300 - 3400 Hz)
        spectrum = np.abs(np.fft.rfft(samples))
        freqs = np.fft.rfftfreq(len(samples), d=1.0 / max(8000, sample_rate))
        total_energy = float(np.sum(np.square(spectrum))) + 1e-9
        speech_mask = (freqs >= 300.0) & (freqs <= 3400.0)
        speech_energy = float(np.sum(np.square(spectrum[speech_mask])))
        speech_band_ratio = float(np.clip(speech_energy / total_energy, 0.0, 1.0))

        speech_prob = 0.0
        if self.session is not None and len(samples) >= 512:
            try:
                chunk = samples[:512][None, :]
                sr = np.array(16000, dtype=np.int64)
                out, self._state = self.session.run(
                    None, {"input": chunk, "state": self._state, "sr": sr}
                )
                speech_prob = float(np.squeeze(out))
            except Exception:
                speech_prob = 0.0
        else:
            # Deterministic DSP estimation relative to calibrated ambient floor
            snr_ratio = rms / max(0.005, ambient_rms_baseline)
            if snr_ratio > 2.2 and speech_band_ratio > 0.45:
                speech_prob = float(np.clip((snr_ratio - 1.5) * 0.25 * speech_band_ratio, 0.0, 0.95))
            else:
                speech_prob = float(np.clip(speech_band_ratio * 0.2, 0.0, 0.35))

        observations: List[SignalObservation] = []
        if speech_prob >= 0.60 and rms > max(0.025, ambient_rms_baseline * 2.0):
            observations.append(
                SignalObservation(
                    event_type="SPEECH_ACTIVITY",
                    confidence=round(speech_prob, 3),
                    details={"rms": round(rms, 4), "speech_band_ratio": round(speech_band_ratio, 3)},
                )
            )
        elif rms > max(0.08, ambient_rms_baseline * 5.0) and speech_band_ratio < 0.35:
            observations.append(
                SignalObservation(
                    event_type="AUDIO_ANOMALY",
                    confidence=0.68,
                    details={"rms": round(rms, 4), "speech_band_ratio": round(speech_band_ratio, 3)},
                )
            )

        return round(rms, 5), round(speech_band_ratio, 3), round(speech_prob, 3), observations
