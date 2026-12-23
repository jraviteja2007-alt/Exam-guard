from typing import List, Tuple
import numpy as np
from ..config import SILERO_VAD_ONNX
from ..schemas import SignalObservation


class AudioVadDetector:
    """
    Voice Activity Detection (VAD) with transient-noise rejection:
    - Uses Silero VAD ONNX (`models/silero_vad.onnx`) when available.
    - Filters out impulsive transients (coughs, sneezes, desk knocks) using crest factor
      (peak / RMS) and spectral flatness so ordinary background noises are not flagged.
    - Never performs continuous speech transcription.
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
        peak = float(np.max(np.abs(samples)))
        crest_factor = peak / max(1e-6, rms)

        # FFT energy ratio in human speech band (300 - 3400 Hz) + spectral flatness
        spectrum = np.abs(np.fft.rfft(samples)) + 1e-12
        freqs = np.fft.rfftfreq(len(samples), d=1.0 / max(8000, sample_rate))
        power = np.square(spectrum)
        total_energy = float(np.sum(power)) + 1e-9
        speech_mask = (freqs >= 300.0) & (freqs <= 3400.0)
        speech_energy = float(np.sum(power[speech_mask]))
        speech_band_ratio = float(np.clip(speech_energy / total_energy, 0.0, 1.0))

        # Geometric mean / arithmetic mean of power spectrum (spectral flatness 0..1)
        geom_mean = float(np.exp(np.mean(np.log(power))))
        arith_mean = float(np.mean(power)) + 1e-12
        spectral_flatness = float(np.clip(geom_mean / arith_mean, 0.0, 1.0))

        # Impulsive transient check (cough/knock/clap has sharp peak & high crest factor)
        is_transient_impulse = crest_factor > 5.5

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
            snr_ratio = rms / max(0.005, ambient_rms_baseline)
            if not is_transient_impulse and snr_ratio > 2.2 and speech_band_ratio > 0.45 and spectral_flatness < 0.65:
                speech_prob = float(np.clip((snr_ratio - 1.5) * 0.25 * speech_band_ratio, 0.0, 0.95))
            else:
                speech_prob = float(np.clip(speech_band_ratio * 0.15, 0.0, 0.30))

        observations: List[SignalObservation] = []
        if is_transient_impulse:
            # Suppress coughs/knocks/sneezes from being flagged as malpractice
            return round(rms, 5), round(speech_band_ratio, 3), round(min(speech_prob, 0.25), 3), []

        if speech_prob >= 0.60 and rms > max(0.025, ambient_rms_baseline * 2.0):
            observations.append(
                SignalObservation(
                    event_type="SPEECH_ACTIVITY",
                    confidence=round(speech_prob, 3),
                    details={
                        "rms": round(rms, 4),
                        "speech_band_ratio": round(speech_band_ratio, 3),
                        "spectral_flatness": round(spectral_flatness, 3),
                    },
                )
            )
        elif rms > max(0.08, ambient_rms_baseline * 5.0) and speech_band_ratio < 0.35 and spectral_flatness < 0.7:
            observations.append(
                SignalObservation(
                    event_type="AUDIO_ANOMALY",
                    confidence=0.68,
                    details={"rms": round(rms, 4), "speech_band_ratio": round(speech_band_ratio, 3)},
                )
            )

        return round(rms, 5), round(speech_band_ratio, 3), round(speech_prob, 3), observations
