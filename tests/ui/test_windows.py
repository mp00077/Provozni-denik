import os
os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")

import tempfile
import unittest
from pathlib import Path
from PySide6.QtCore import QSettings
from PySide6.QtCore import QEventLoop, QTimer
from unittest.mock import patch
from PySide6.QtWidgets import QApplication
from provozni_denik.core.config import Config
from provozni_denik.infrastructure.database.connection import connect
from provozni_denik.infrastructure.database.repositories import SqliteVisitRepository
from provozni_denik.services.access_service import AccessService
from provozni_denik.services.audit_service import AuditService
from provozni_denik.services.export_service import ExportService
from provozni_denik.services.backup_service import BackupService
from provozni_denik.ui.windows.main_window import MainWindow
from provozni_denik.ui.dialogs.access_dialog import AccessDialog
from provozni_denik.ui.dialogs.history_dialog import HistoryDialog
from provozni_denik.ui.dialogs.settings_dialog import SettingsDialog
from provozni_denik.ui.dialogs.login_dialog import LoginDialog
from provozni_denik.ui.dialogs.users_dialog import UsersDialog
from provozni_denik.services.user_service import UserService
from provozni_denik.ui.dialogs.about_dialog import AboutDialog
from provozni_denik.application import ApplicationSession
from provozni_denik.ui.windows.startup_window import StartupWindow


class Identity:
    def current_actor(self):
        return "ui-test"


class WindowTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.app = QApplication.instance() or QApplication([])
        from provozni_denik.ui.theme import apply_theme
        apply_theme(cls.app)

    def test_visit_time_fields_are_prefilled_and_editable(self):
        from datetime import datetime
        from types import SimpleNamespace
        from unittest.mock import Mock
        from PySide6.QtCore import QDateTime, Qt
        access = Mock()
        arrival = AccessDialog(access)
        self.assertLess(abs(arrival.ui.timeEdit.dateTime().secsTo(QDateTime.currentDateTime())), 5)
        chosen = QDateTime.fromString("2026-11-29T09:12:34+01:00", Qt.DateFormat.ISODate)
        arrival.ui.timeEdit.setDateTime(chosen)
        arrival.save()
        saved = access.arrive.call_args.kwargs["arrived_at"]
        self.assertEqual(datetime.fromisoformat(saved).timestamp(), chosen.toSecsSinceEpoch())
        visit = SimpleNamespace(id=1, person="Jan", room="S1", purpose="Kontrola", escort="")
        departure = AccessDialog(access, visit=visit, departure=True)
        self.assertFalse(departure.ui.timeEdit.isHidden())
        self.assertTrue(departure.ui.personEdit.isHidden())
        departure.ui.timeEdit.setDateTime(chosen)
        departure.save()
        self.assertEqual(access.depart.call_args.args, (1,))
        self.assertEqual(access.depart.call_args.kwargs["departed_at"], saved)

    def test_startup_window_and_staged_initialization(self):
        splash = StartupWindow()
        splash.show()
        self.app.processEvents()
        self.assertTrue(splash.isVisible())
        with tempfile.TemporaryDirectory() as directory:
            session = ApplicationSession(Config(Path(directory)))
            steps = session.initialize()
            self.assertIsNone(session.connection)
            splash.set_status(next(steps))
            self.assertIsNone(session.connection)
            splash.set_status(next(steps))
            self.assertIsNotNone(session.connection)
            self.assertIsNone(session.window)
            splash.set_status(next(steps))
            with self.assertRaises(StopIteration):
                next(steps)
            self.assertIsNone(session.window)
            session.users.create("admin", "Správce", "admin", "test-admin-password", initial=True)
            session.users.activate(session.users.authenticate("admin", "test-admin-password"))
            session.open_window()
            self.assertFalse(session.window.isVisible())
            session.window.show()
            splash.finish()
            self.assertFalse(splash.isVisible())
            session.window.close()
            session.close()
            self.assertIsNone(session.connection)

    def test_failed_startup_closes_database_connection(self):
        with tempfile.TemporaryDirectory() as directory:
            session = ApplicationSession(Config(Path(directory)))
            list(session.initialize())
            session.users.create("admin", "Správce", "admin", "test-admin-password", initial=True)
            session.users.activate(session.users.authenticate("admin", "test-admin-password"))
            with patch("provozni_denik.ui.windows.main_window.MainWindow", side_effect=RuntimeError("init failed")):
                with self.assertRaisesRegex(RuntimeError, "init failed"):
                    session.open_window()
            self.assertIsNone(session.connection)
            self.assertIsNone(session.window)

    def test_login_worker_and_desktop_user_management(self):
        with tempfile.TemporaryDirectory() as directory:
            config = Config(Path(directory))
            connection = connect(config.database_path)
            try:
                users = UserService(connection)
                login = LoginDialog(users, config)
                login.ui.usernameEdit.setText("admin")
                login.ui.passwordEdit.setText("admin-password-long")
                login.ui.confirmEdit.setText("admin-password-long")
                loop = QEventLoop()
                timer = QTimer()
                timer.setSingleShot(True)
                timer.timeout.connect(loop.quit)
                login.finished.connect(loop.quit)
                login.submit()
                timer.start(5000)
                loop.exec()
                timer.stop()
                self.assertEqual(login.result(), login.DialogCode.Accepted)
                self.assertEqual(users.current_actor(), "admin")
                dialog = UsersDialog(users)
                dialog.ui.usernameEdit.setText("operator")
                dialog.ui.passwordEdit.setText("operator-password-long")
                dialog.ui.confirmEdit.setText("operator-password-long")
                dialog.create()
                self.assertEqual(len(users.list_users()), 2)
                dialog.ui.providerCombo.setCurrentIndex(1)
                dialog.ui.usernameEdit.setText("novak")
                dialog.ui.upnEdit.setText("novak@firma.cz")
                dialog.create()
                self.assertEqual(len(users.list_users()), 3)
                self.assertEqual(users._get("novak")["auth_provider"], "ad")
                row = next(index for index, user in enumerate(dialog.records) if user["username"] == "operator")
                dialog.ui.usersTable.selectRow(row)
                from PySide6.QtWidgets import QMessageBox
                with patch("provozni_denik.ui.dialogs.users_dialog.QMessageBox.question", return_value=QMessageBox.StandardButton.Yes):
                    dialog.remove()
                self.assertEqual(len(users.list_users()), 2)
                dialog.close()
                login.close()
                users.create("auditor", "Auditor", "auditor", "auditor-password-long")
                auditor = UserService(connection)
                auditor.activate(auditor.authenticate("auditor", "auditor-password-long"))
                access = AccessService(SqliteVisitRepository(connection), auditor)
                readonly = MainWindow(access, AuditService(SqliteVisitRepository(connection)), ExportService(access),
                                      BackupService(connection, config.database_path), auditor, config)
                self.assertFalse(readonly.ui.arrivalButton.isEnabled())
                self.assertFalse(readonly.ui.backupButton.isEnabled())
                self.assertFalse(readonly.ui.usersAction.isVisible())
                readonly.close()
            finally:
                connection.close()

    def test_forms_save_filter_and_show_history(self):
        with tempfile.TemporaryDirectory() as directory:
            config = Config(Path(directory))
            connection = connect(config.database_path)
            try:
                repository = SqliteVisitRepository(connection)
                identity = Identity()
                service = AccessService(repository, identity)
                window = MainWindow(service, AuditService(repository), ExportService(service),
                                    BackupService(connection, config.database_path), identity, config)
                with patch.object(window, "about_dialog") as about:
                    window.ui.aboutAction.trigger()
                    about.assert_called_once()
                dialog = AccessDialog(service, default_room="S1")
                dialog.ui.personEdit.setText("Testovací osoba")
                dialog.ui.purposeEdit.setText("Kontrola")
                dialog.save()
                self.assertEqual(dialog.result(), dialog.DialogCode.Accepted)
                window.refresh()
                self.assertEqual(window.proxy.rowCount(), 1)
                window.ui.visitsTable.selectRow(0)
                self.assertTrue(window.ui.departureButton.isEnabled())
                window.ui.searchEdit.setText("nenalezeno")
                self.assertEqual(window.proxy.rowCount(), 0)
                window.ui.searchEdit.clear()
                visit = service.list_visits()[0]
                correction = AccessDialog(service, visit=visit)
                correction.ui.purposeEdit.setText("Oprava")
                correction.ui.reasonEdit.setText("Upřesnění")
                correction.save()
                history = HistoryDialog(repository.audit(visit.id))
                self.assertEqual(history.ui.eventsTable.rowCount(), 2)
                self.assertIn("Kontrola", history.ui.detailsEdit.toPlainText())
                settings = QSettings(str(Path(directory) / "settings.ini"), QSettings.Format.IniFormat)
                settings_dialog = SettingsDialog(config, identity.current_actor(), settings)
                settings_dialog.ui.roomEdit.setText("S2")
                settings_dialog.save()
                self.assertEqual(settings.value("default_room"), "S2")
                service.depart(visit.id)
                window.refresh()
                window.ui.openOnlyCheck.setChecked(True)
                self.assertEqual(window.proxy.rowCount(), 0)
                for widget in (dialog, correction, history, settings_dialog, window):
                    widget.close()
            finally:
                connection.close()

    def test_about_shows_build_metadata_and_arbitrary_tag_as_plain_text(self):
        info = {"author": "Miroslav Pospíšil", "built_at": "2026-10-06T10:00:00+00:00",
                "git_tag": "release_<b>test</b>", "git_commit": "a" * 40, "python_version": "3.14.0"}
        with patch("provozni_denik.ui.dialogs.about_dialog.load_build_info", return_value=info):
            dialog = AboutDialog()
        self.assertIn("Miroslav Pospíšil", dialog.ui.authorValue.text())
        self.assertIn('href="https://mp00077.github.io"', dialog.ui.authorValue.text())
        self.assertTrue(dialog.ui.authorValue.openExternalLinks())
        self.assertIn("06.10.2026", dialog.ui.dateValue.text())
        self.assertEqual(dialog.ui.tagValue.text(), info["git_tag"])
        self.assertEqual(dialog.ui.commitValue.text(), info["git_commit"][:7])
        self.assertEqual(dialog.ui.commitValue.toolTip(), info["git_commit"])
        self.assertEqual(dialog.ui.pythonValue.text(), "3.14.0")
        dialog.close()

    def test_about_handles_development_without_git(self):
        with patch("provozni_denik.ui.dialogs.about_dialog.load_build_info", return_value={"built_at": None}):
            dialog = AboutDialog()
        self.assertIn("Nesestaveno", dialog.ui.dateValue.text())
        self.assertEqual(dialog.ui.tagValue.text(), "Není dostupný")
        self.assertEqual(dialog.ui.commitValue.text(), "Není dostupný")
        dialog.close()

    def test_background_export_and_backup(self):
        with tempfile.TemporaryDirectory() as directory:
            config = Config(Path(directory))
            connection = connect(config.database_path)
            try:
                repository = SqliteVisitRepository(connection)
                identity = Identity()
                service = AccessService(repository, identity)
                service.arrive("Osoba", "S1", "Kontrola")
                window = MainWindow(service, AuditService(repository), ExportService(service),
                                    BackupService(connection, config.database_path), identity, config)
                for method, filename in ((window.export, "data.csv"), (window.backup, "backup.sqlite3")):
                    destination = Path(directory) / filename
                    loop = QEventLoop()
                    timer = QTimer()
                    timer.setSingleShot(True)
                    timer.timeout.connect(loop.quit)
                    with patch("provozni_denik.ui.windows.main_window.QFileDialog.getSaveFileName",
                               return_value=(str(destination), "")), \
                         patch("provozni_denik.ui.windows.main_window.QMessageBox.information",
                               side_effect=lambda *args: loop.quit()) as success, \
                         patch("provozni_denik.ui.windows.main_window.QMessageBox.critical",
                               side_effect=lambda *args: loop.quit()) as failure:
                        method()
                        self.assertFalse(window.ui.backupButton.isEnabled())
                        timer.start(5000)
                        loop.exec()
                        timer.stop()
                        self.assertEqual(failure.call_count, 0)
                        self.assertEqual(success.call_count, 1)
                        self.assertTrue(destination.is_file())
                        self.assertTrue(window.ui.backupButton.isEnabled())
                other = connect(Path(directory) / "backup.sqlite3")
                try:
                    self.assertEqual(other.execute("SELECT COUNT(*) FROM audit_events").fetchone()[0], 1)
                finally:
                    other.close()
                window.close()
            finally:
                connection.close()


if __name__ == "__main__":
    unittest.main()
