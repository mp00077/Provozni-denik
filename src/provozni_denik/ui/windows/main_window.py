import logging
from pathlib import Path
from PySide6.QtCore import QSettings, QThreadPool, Qt
from PySide6.QtWidgets import QMainWindow, QDialog, QMessageBox, QFileDialog, QHeaderView
from provozni_denik.ui.generated.main_window import Ui_MainWindow
from provozni_denik.ui.models.visits_model import VisitsModel, VisitsFilter
from provozni_denik.domain.errors import ValidationError


class MainWindow(QMainWindow):
    def __init__(self, access, audit, exports, backups, identity, config):
        super().__init__()
        self.ui = Ui_MainWindow()
        self.ui.setupUi(self)
        self.access, self.audit, self.exports, self.backups = access, audit, exports, backups
        self.identity, self.config = identity, config
        self.settings = QSettings()
        self.pool = QThreadPool(self)
        self.tasks = []
        self.model = VisitsModel(self)
        self.proxy = VisitsFilter(self)
        self.proxy.setSourceModel(self.model)
        self.ui.visitsTable.setModel(self.proxy)
        self.ui.visitsTable.horizontalHeader().setSectionResizeMode(QHeaderView.ResizeMode.ResizeToContents)
        self.ui.visitsTable.horizontalHeader().setStretchLastSection(False)
        self.ui.visitsTable.horizontalHeader().setSectionResizeMode(3, QHeaderView.ResizeMode.Stretch)
        self.ui.visitsTable.verticalHeader().hide()
        self.ui.visitsTable.verticalHeader().setDefaultSectionSize(48)
        self.ui.visitsTable.setWordWrap(False)
        self.ui.exportButton.setToolTip("Export všech návštěv bez ohledu na aktuální filtr")
        self.ui.visitsTable.sortByColumn(0, Qt.SortOrder.DescendingOrder)
        for button, method in (("arrival", self.arrive), ("departure", self.depart),
                               ("correct", self.correct), ("history", self.history),
                               ("refresh", self.refresh), ("export", self.export),
                               ("backup", self.backup), ("settings", self.settings_dialog)):
            getattr(self.ui, button + "Button").clicked.connect(lambda checked=False, action=method: self.perform(action))
        self.ui.searchEdit.textChanged.connect(self.filter)
        self.ui.openOnlyCheck.toggled.connect(self.filter)
        self.ui.aboutAction.triggered.connect(lambda checked=False: self.perform(self.about_dialog))
        self.ui.usersAction.triggered.connect(lambda checked=False: self.perform(self.users_dialog))
        self.ui.logoutAction.triggered.connect(self.logout)
        self.ui.usersAction.setVisible(hasattr(identity, "require_roles") and self.allowed(("admin",)))
        self.ui.logoutAction.setVisible(hasattr(identity, "require_roles"))
        self.ui.arrivalButton.setEnabled(self.allowed(("admin", "operator")))
        self.ui.backupButton.setEnabled(self.allowed(("admin",)))
        self.ui.visitsTable.selectionModel().selectionChanged.connect(self.update_actions)
        self.refresh()

    def perform(self, action):
        try:
            if hasattr(self.identity, "require_roles"):
                self.identity.require_roles()
            action()
        except ValidationError as error:
            QMessageBox.warning(self, "Kontrola záznamu", str(error))
        except Exception:
            logging.exception("Operace GUI selhala")
            QMessageBox.critical(self, "Chyba", "Operace selhala. Zkontrolujte diagnostický log.")

    def refresh(self):
        visits = self.access.list_visits()
        self.model.replace(visits)
        present = sum(v.departed_at is None for v in visits)
        self.ui.presentValue.setText(str(len({v.person for v in visits if v.departed_at is None})))
        self.ui.totalValue.setText(str(len(visits)))
        self.ui.closedValue.setText(str(len(visits) - present))
        self.update_results()
        self.ui.statusbar.showMessage(f"Operátor: {self.identity.current_actor()} | Záznamů: {len(visits)} | "
                                      f"Přítomno: {sum(v.departed_at is None for v in visits)}")
        self.update_actions()

    def filter(self, *_):
        self.proxy.update_filter(self.ui.searchEdit.text(), self.ui.openOnlyCheck.isChecked())
        self.update_results()
        self.update_actions()

    def update_results(self):
        count = self.proxy.rowCount()
        self.ui.resultLabel.setText(f"Zobrazeno {count} z {len(self.model.visits)}")
        self.ui.emptyLabel.setVisible(count == 0)
        self.ui.emptyLabel.setText("Žádné návštěvy neodpovídají filtru. Změňte hledání nebo filtr přítomnosti."
                                   if self.model.visits else
                                   "Zatím nejsou evidované žádné návštěvy. Začněte tlačítkem Zapsat příchod.")

    def selected(self):
        rows = self.ui.visitsTable.selectionModel().selectedRows()
        return self.model.visits[self.proxy.mapToSource(rows[0]).row()] if rows else None

    def update_actions(self, *_):
        visit = self.selected()
        write = self.allowed(("admin", "operator"))
        self.ui.departureButton.setEnabled(write and visit is not None and visit.departed_at is None)
        self.ui.correctButton.setEnabled(write and visit is not None)
        self.ui.historyButton.setEnabled(visit is not None)

    def allowed(self, roles):
        if not hasattr(self.identity, "require_roles"):
            return True
        try:
            self.identity.require_roles(roles)
            return True
        except ValidationError:
            return False

    def arrive(self):
        from provozni_denik.ui.dialogs.access_dialog import AccessDialog
        dialog = AccessDialog(self.access, self, default_room=self.settings.value("default_room", "", type=str))
        if dialog.exec() == QDialog.DialogCode.Accepted:
            self.refresh()

    def depart(self):
        from provozni_denik.ui.dialogs.access_dialog import AccessDialog
        visit = self.selected()
        if visit and AccessDialog(self.access, self, visit=visit, departure=True).exec() == QDialog.DialogCode.Accepted:
            self.refresh()

    def correct(self):
        from provozni_denik.ui.dialogs.access_dialog import AccessDialog
        visit = self.selected()
        if visit and AccessDialog(self.access, self, visit=visit).exec() == QDialog.DialogCode.Accepted:
            self.refresh()

    def history(self):
        from provozni_denik.ui.dialogs.history_dialog import HistoryDialog
        visit = self.selected()
        if visit:
            HistoryDialog(self.audit.history(visit.id), self).exec()

    def export(self):
        path, _ = QFileDialog.getSaveFileName(self, "Export všech záznamů", "denik.csv", "CSV (*.csv)")
        if path:
            # Snapshot se čte v GUI vlákně; worker nepoužívá jeho SQLite spojení.
            visits = self.access.list_visits()
            from provozni_denik.infrastructure.exports.csv_exporter import export_csv
            self.start_task(lambda: export_csv(path, visits), "Export byl uložen.")

    def backup(self):
        if hasattr(self.identity, "require_roles"):
            self.identity.require_roles(("admin",))
        path, _ = QFileDialog.getSaveFileName(self, "Záloha databáze", "denik-zaloha.sqlite3", "SQLite (*.sqlite3)")
        if path:
            if Path(path).resolve() == self.config.database_path.resolve():
                raise ValidationError("Zvolte jinou cestu než provozní databázi.")
            source = self.config.database_path
            def operation():
                import sqlite3
                from provozni_denik.infrastructure.backups.sqlite_backup import backup
                connection = sqlite3.connect(source.as_uri() + "?mode=ro", uri=True)
                try:
                    backup(connection, source, path)
                finally:
                    connection.close()
            self.start_task(operation, "Záloha byla uložena.")

    def start_task(self, operation, message):
        from provozni_denik.ui.workers.tasks import Task
        task = Task(operation, message)
        self.tasks.append(task)
        self.ui.exportButton.setEnabled(False)
        self.ui.backupButton.setEnabled(False)
        task.signals.finished.connect(self.task_finished)
        task.signals.failed.connect(self.task_failed)
        self.pool.start(task)

    def task_finished(self, message):
        self.tasks.clear()
        self.ui.exportButton.setEnabled(True)
        self.ui.backupButton.setEnabled(self.allowed(("admin",)))
        QMessageBox.information(self, "Hotovo", message)

    def task_failed(self, message):
        self.tasks.clear()
        self.ui.exportButton.setEnabled(True)
        self.ui.backupButton.setEnabled(self.allowed(("admin",)))
        QMessageBox.critical(self, "Chyba", message)

    def settings_dialog(self):
        from provozni_denik.ui.dialogs.settings_dialog import SettingsDialog
        SettingsDialog(self.config, self.identity.current_actor(), self.settings, self).exec()

    def about_dialog(self):
        from provozni_denik.ui.dialogs.about_dialog import AboutDialog
        AboutDialog(self).exec()

    def users_dialog(self):
        from provozni_denik.ui.dialogs.users_dialog import UsersDialog
        UsersDialog(self.identity, self).exec()

    def logout(self):
        if self.tasks:
            QMessageBox.information(self, "Probíhá operace", "Počkejte na dokončení exportu nebo zálohy.")
            return
        from provozni_denik.ui.dialogs.login_dialog import LoginDialog
        from PySide6.QtWidgets import QApplication
        app = QApplication.instance()
        app.setQuitOnLastWindowClosed(False)
        self.identity.session = None
        self.hide()
        if LoginDialog(self.identity, self.config).exec() != QDialog.DialogCode.Accepted:
            self.close()
            app.quit()
            return
        self.ui.usersAction.setVisible(self.allowed(("admin",)))
        self.ui.arrivalButton.setEnabled(self.allowed(("admin", "operator")))
        self.ui.backupButton.setEnabled(self.allowed(("admin",)))
        self.refresh()
        self.show()
        app.setQuitOnLastWindowClosed(True)

    def closeEvent(self, event):
        if self.tasks:
            QMessageBox.information(self, "Probíhá operace", "Počkejte na dokončení exportu nebo zálohy.")
            event.ignore()
        else:
            event.accept()
