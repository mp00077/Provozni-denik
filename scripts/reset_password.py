"""Lokální obnova hesla desktopové aplikace; neprovádí build."""
import argparse
import getpass
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))


def main():
    from provozni_denik.core.paths import data_directory
    from provozni_denik.infrastructure.database.connection import connect
    from provozni_denik.services.user_service import UserService
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("username")
    parser.add_argument("--database", type=Path, default=data_directory() / "denik.sqlite3")
    args = parser.parse_args()
    if not args.database.is_file():
        parser.error("Databáze neexistuje.")
    password = getpass.getpass("Nové heslo: ")
    if password != getpass.getpass("Potvrzení hesla: "):
        parser.error("Hesla se neshodují.")
    connection = connect(args.database)
    try:
        UserService(connection).reset_password(args.username, password)
    finally:
        connection.close()
    print("Heslo změněno, staré relace zneplatněny.")


if __name__ == "__main__":
    main()
