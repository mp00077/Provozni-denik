import sqlite3
from pathlib import Path


def connect(path: Path) -> sqlite3.Connection:
    path.parent.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(path, timeout=10)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")
    connection.execute("PRAGMA journal_mode = WAL")
    version = connection.execute("PRAGMA user_version").fetchone()[0]
    if version > 2:
        connection.close()
        raise RuntimeError("Databáze pochází z novější verze aplikace.")
    migrations = [(1, "001_initial.sql"), (2, "002_users.sql")]
    for number, filename in migrations:
        if version >= number:
            continue
        migration = Path(__file__).parent / "migrations" / filename
        try:
            connection.executescript("BEGIN IMMEDIATE;\n" + migration.read_text(encoding="utf-8")
                                     + f"\nPRAGMA user_version = {number};\nCOMMIT;")
        except Exception:
            connection.rollback()
            connection.close()
            raise
    return connection
