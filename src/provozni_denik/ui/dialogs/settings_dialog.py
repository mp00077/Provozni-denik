from PySide6.QtWidgets import QDialog, QDialogButtonBox
from provozni_denik.core.version import VERSION
from provozni_denik.ui.generated.settings_dialog import Ui_SettingsDialog


class SettingsDialog(QDialog):
    def __init__(self, config, actor, settings, parent=None):
        super().__init__(parent)
        self.ui = Ui_SettingsDialog()
        self.ui.setupUi(self)
        from provozni_denik.ui.theme import style_dialog
        style_dialog(self)
        self.settings = settings
        self.ui.infoLabel.setText(f"Provozní deník {VERSION}\nPřihlášený uživatel: {actor}\n"
                                  f"Databáze: {config.database_path}\n"
                                  "Časy se zobrazují v časovém pásmu tohoto počítače.\n"
                                  "Přihlášení: lokální účet nebo Active Directory. Role spravuje správce aplikace.")
        self.ui.roomEdit.setText(settings.value("default_room", "", type=str))
        self.ui.buttonBox.button(QDialogButtonBox.StandardButton.Save).setText("Uložit")
        self.ui.buttonBox.button(QDialogButtonBox.StandardButton.Cancel).setText("Zrušit")
        self.ui.buttonBox.accepted.connect(self.save)
        self.ui.buttonBox.rejected.connect(self.reject)

    def save(self):
        self.settings.setValue("default_room", self.ui.roomEdit.text().strip())
        self.accept()
