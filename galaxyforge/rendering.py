from __future__ import annotations

# Rendering stub - placeholder for future implementation
# Full rendering requires opencv-python (cv2)

from pathlib import Path
from typing import Iterable, Optional

from .models import CountryDefinition, Galaxy, ResourceDefinition


def render_galaxy(
    galaxy: Galaxy,
    resource_defs: Iterable[ResourceDefinition],
    country_defs: Iterable[CountryDefinition],
    output_dir: Path,
    distribution_path: Optional[Path] = None,
) -> dict:
    raise NotImplementedError(
        "Rendering is not yet implemented. Install opencv-python and implement render_galaxy."
    )
