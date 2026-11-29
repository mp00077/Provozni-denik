from dataclasses import dataclass
from pathlib import Path
import json


@dataclass(frozen=True)
class Config:
    data_dir: Path

    @property
    def database_path(self) -> Path:
        return self.data_dir / "denik.sqlite3"

    def ad_settings(self):
        path = self.data_dir.parent / "config.json"
        if not path.is_file():
            return {}
        return json.loads(path.read_text(encoding="utf-8")).get("active_directory", {})
