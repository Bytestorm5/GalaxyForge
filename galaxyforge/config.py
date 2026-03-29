from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT_DIR / "data"
DEFAULT_DISTRIBUTION = ROOT_DIR / "Distribution.png"
DEFAULT_RESOURCES = ROOT_DIR / "resources.json"

# Rendering defaults
SCALE = 10
STAR_SIZE = 3
GALAXY_MASK_THRESHOLD = 12
GALAXY_MASK_BLUR = 29
