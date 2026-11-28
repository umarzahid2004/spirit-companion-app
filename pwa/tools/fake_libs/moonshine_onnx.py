"""Test stand-in for Moonshine speech-to-text."""


def transcribe(audio, model_name):
    return ["my name is Sam and I am 8"] if len(audio) >= 8000 else [""]
