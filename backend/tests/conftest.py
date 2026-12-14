import os

# Never load the real speech model during tests.
os.environ.setdefault("BESIDE_YOU_WHISPER_WARM_UP", "false")
