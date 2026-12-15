import os

# Never load the real speech model during tests.
os.environ.setdefault("HALO_WHISPER_WARM_UP", "false")
