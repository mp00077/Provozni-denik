from PySide6.QtWidgets import QDialog, QDialogButtonBox, QTableWidgetItem, QHeaderView, QMessageBox
from provozni_denik.domain.errors import ValidationError
from provozni_denik.ui.generated.users_dialog import Ui_UsersDialog


class UsersDialog(QDialog):
    def __init__(self, users, parent=None):
        super().__init__(parent)
        users.require_roles(("admin",))
        self.users = users
        self.ui = Ui_UsersDialog()
        self.ui.setupUi(self)
        for label, value in (("Operátor", "operator"), ("Auditor", "auditor"), ("Správce", "admin")):
            self.ui.roleCombo.addItem(label, value)
        self.ui.providerCombo.addItem("Lokální heslo", "local")
        self.ui.providerCombo.addItem("Active Directory (LDAP / LDAPS)", "ad")
        self.ui.providerCombo.currentIndexChanged.connect(self.provider_changed)
        self.ui.createButton.clicked.connect(self.create)
        self.ui.deleteButton.clicked.connect(self.remove)
        self.ui.usersTable.itemSelectionChanged.connect(self.selection_changed)
        self.ui.usersTable.verticalHeader().hide()
        self.ui.usersTable.verticalHeader().setDefaultSectionSize(38)
        self.ui.usersTable.setAlternatingRowColors(True)
        self.ui.usersTable.setShowGrid(False)
        self.ui.usersTable.horizontalHeader().setSectionResizeMode(QHeaderView.ResizeMode.ResizeToContents)
        self.ui.usersTable.horizontalHeader().setStretchLastSection(True)
        self.ui.buttonBox.button(QDialogButtonBox.StandardButton.Close).setText("Zavřít")
        self.ui.buttonBox.rejected.connect(self.reject)
        self.ui.errorLabel.hide()
        self.provider_changed()
        self.refresh()

    def provider_changed(self, *_):
        ad = self.ui.providerCombo.currentData() == "ad"
        for widget in (self.ui.upnLabel, self.ui.upnEdit):
            widget.setVisible(ad)
        for widget in (self.ui.passwordLabel, self.ui.passwordEdit, self.ui.confirmLabel, self.ui.confirmEdit):
            widget.setVisible(not ad)
        self.ui.passwordEdit.clear()
        self.ui.confirmEdit.clear()

    def refresh(self):
        self.records = self.users.list_users()
        table = self.ui.usersTable
        table.setColumnCount(5)
        table.setHorizontalHeaderLabels(["Účet", "Jméno", "Role", "Ověření", "AD UPN"])
        table.setRowCount(len(self.records))
        for row, user in enumerate(self.records):
            for column, key in enumerate(("username", "name", "role", "auth_provider", "directory_upn")):
                value = user[key] or "—"
                if key == "role":
                    value = {"admin": "Správce", "operator": "Operátor", "auditor": "Auditor"}[value]
                elif key == "auth_provider":
                    value = "Active Directory" if value == "ad" else "Lokální"
                table.setItem(row, column, QTableWidgetItem(str(value)))
        self.selection_changed()

    def selection_changed(self):
        row = self.ui.usersTable.currentRow()
        self.ui.deleteButton.setEnabled(row >= 0 and row < len(getattr(self, "records", []))
                                        and self.records[row]["username"] != self.users.current_actor())

    def create(self):
        try:
            if self.ui.providerCombo.currentData() == "local" and self.ui.passwordEdit.text() != self.ui.confirmEdit.text():
                raise ValidationError("Zadaná hesla se neshodují.")
            self.users.create(self.ui.usernameEdit.text(), self.ui.nameEdit.text(), self.ui.roleCombo.currentData(),
                              self.ui.passwordEdit.text(), self.ui.providerCombo.currentData(), self.ui.upnEdit.text())
            for field in (self.ui.usernameEdit, self.ui.nameEdit, self.ui.passwordEdit, self.ui.confirmEdit, self.ui.upnEdit):
                field.clear()
            self.ui.errorLabel.hide()
            self.refresh()
        except ValidationError as error:
            self.ui.errorLabel.setText(str(error))
            self.ui.errorLabel.show()

    def remove(self):
        row = self.ui.usersTable.currentRow()
        if row < 0:
            return
        username = self.records[row]["username"]
        if QMessageBox.question(self, "Smazat uživatele", f"Smazat účet {username}? Historie návštěv zůstane zachovaná.") != QMessageBox.StandardButton.Yes:
            return
        try:
            self.users.remove(username)
            self.ui.errorLabel.hide()
            self.refresh()
        except ValidationError as error:
            self.ui.errorLabel.setText(str(error))
            self.ui.errorLabel.show()
