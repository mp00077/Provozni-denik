import logging
from PySide6.QtCore import QObject, QRunnable, QThreadPool, Signal, Slot, Qt
from PySide6.QtWidgets import QDialog, QDialogButtonBox
from provozni_denik.domain.errors import ValidationError
from provozni_denik.ui.generated.login_dialog import Ui_LoginDialog


class AuthSignals(QObject):
    success = Signal(object)
    failed = Signal(str)


class AuthTask(QRunnable):
    def __init__(self, config, username, password, initial_name=None):
        super().__init__()
        self.config, self.username, self.password = config, username, password
        self.initial_name = initial_name
        self.signals = AuthSignals()

    @Slot()
    def run(self):
        connection = None
        error_message = None
        try:
            from provozni_denik.infrastructure.database.connection import connect
            from provozni_denik.services.user_service import UserService
            connection = connect(self.config.database_path)
            users = UserService(connection, self.config.ad_settings())
            if self.initial_name is not None:
                users.create(self.username, self.initial_name, "admin", self.password, initial=True)
            authenticated = users.authenticate(self.username, self.password)
        except ValidationError as error:
            error_message = str(error)
        except Exception:
            logging.error("Přihlášení se nepodařilo dokončit.")
            error_message = "Přihlášení se nepodařilo dokončit. Kontaktujte správce."
        finally:
            self.password = ""
            if connection is not None:
                connection.close()
        if error_message:
            self.signals.failed.emit(error_message)
        else:
            self.signals.success.emit(authenticated)


class LoginDialog(QDialog):
    def __init__(self, users, config, parent=None):
        super().__init__(parent)
        self.ui = Ui_LoginDialog()
        self.ui.setupUi(self)
        self.ui.errorLabel.setTextFormat(Qt.TextFormat.PlainText)
        self.users, self.config = users, config
        self.initial = not users.has_users()
        self.busy = False
        self.task = None
        self.ui.progressBar.hide()
        self.ui.errorLabel.hide()
        for widget in (self.ui.nameLabel, self.ui.nameEdit, self.ui.confirmLabel, self.ui.confirmEdit):
            widget.setVisible(self.initial)
        ok = self.ui.buttonBox.button(QDialogButtonBox.StandardButton.Ok)
        ok.setText("Vytvořit prvního správce" if self.initial else "Přihlásit se")
        ok.setProperty("role", "primary")
        ok.style().unpolish(ok)
        ok.style().polish(ok)
        self.ui.buttonBox.button(QDialogButtonBox.StandardButton.Cancel).setText("Ukončit")
        if self.initial:
            self.ui.titleLabel.setText("První spuštění")
            self.ui.descriptionLabel.setText("Vytvořte lokálního správce. Zvolte heslo alespoň na 12 znaků; další účty přidáte ve Správě uživatelů.")
        self.ui.buttonBox.accepted.connect(self.submit)
        self.ui.buttonBox.rejected.connect(self.reject)

    def submit(self):
        if self.busy:
            return
        if self.initial and self.ui.passwordEdit.text() != self.ui.confirmEdit.text():
            self.failure("Zadaná hesla se neshodují.")
            return
        self.busy = True
        self.ui.errorLabel.hide()
        self.ui.progressBar.show()
        self.ui.buttonBox.setEnabled(False)
        self.task = AuthTask(self.config, self.ui.usernameEdit.text().strip(), self.ui.passwordEdit.text(),
                             self.ui.nameEdit.text() if self.initial else None)
        self.task.signals.success.connect(self.success)
        self.task.signals.failed.connect(self.failure)
        QThreadPool.globalInstance().start(self.task)

    def success(self, authenticated):
        self.busy = False
        try:
            self.users.activate(authenticated)
        except ValidationError as error:
            self.failure(str(error))
            return
        self.ui.passwordEdit.clear()
        self.ui.confirmEdit.clear()
        self.accept()

    def failure(self, message):
        self.busy = False
        self.ui.progressBar.hide()
        self.ui.buttonBox.setEnabled(True)
        self.ui.errorLabel.setText(message)
        self.ui.errorLabel.show()

    def reject(self):
        if not self.busy:
            super().reject()

    def closeEvent(self, event):
        if self.busy:
            event.ignore()
        else:
            super().closeEvent(event)
