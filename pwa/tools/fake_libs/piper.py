"""Test stand-in for Piper text-to-speech: writes a short beep."""
import math
import struct


class _Config:
    sample_rate = 22050


class PiperVoice:
    config = _Config()

    @classmethod
    def load(cls, path):
        return cls()

    def synthesize_wav(self, text, wav_file):
        wav_file.setnchannels(1)
        wav_file.setsampwidth(2)
        wav_file.setframerate(22050)
        frames = b"".join(struct.pack("<h", int(6000 * math.sin(i * 0.12))) for i in range(4410))
        wav_file.writeframes(frames)
