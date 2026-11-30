from PySide6.QtWidgets import QDialog, QDialogButtonBox
from PySide6.QtCore import QDateTime
from datetime import datetime, timezone
from provozni_denik.domain.errors import ValidationError
from provozni_denik.ui.generated.access_dialog import Ui_AccessDialog


class AccessDialog(QDialog):
    def __init__(self, access, parent=None, visit=None, default_room="", departure=False):
        super().__init__(parent)
        self.ui = Ui_AccessDialog()
        self.ui.setupUi(self)
        from provozni_denik.ui.theme import style_dialog
        style_dialog(self)
        self.ui.errorLabel.hide()
        self.access = access
        self.visit = visit
        self.departure = departure
        self.ui.timeEdit.setDateTime(QDateTime.currentDateTime())
        self.ui.timeLabel.setVisible(visit is None or departure)
        self.ui.timeEdit.setVisible(visit is None or departure)
        self.ui.roomEdit.setText(default_room)
        self.ui.reasonLabel.setVisible(visit is not None)
        self.ui.reasonEdit.setVisible(visit is not None)
        if visit:
            self.setWindowTitle(f"Opravit záznam č. {visit.id}")
            self.ui.dialogTitle.setText("Opravit záznam")
            self.ui.dialogSubtitle.setText(f"Návštěva č. {visit.id} • Každá oprava zůstává v auditní historii.")
            for name, value in (("person", visit.person), ("room", visit.room),
                                ("purpose", visit.purpose), ("escort", visit.escort)):
                getattr(self.ui, name + "Edit").setText(value)
        if departure:
            self.setWindowTitle("Zapsat odchod")
            self.ui.dialogTitle.setText("Zapsat odchod")
            self.ui.dialogSubtitle.setText(f"Ukončit návštěvu osoby {visit.person}. Čas lze upravit.")
            self.ui.timeLabel.setText("Datum a čas odchodu *")
            for name in ("person", "room", "purpose", "escort", "reason"):
                getattr(self.ui, name + "Label").hide()
                getattr(self.ui, name + "Edit").hide()
        self.ui.buttonBox.button(QDialogButtonBox.StandardButton.Save).setText("Uložit")
        self.ui.buttonBox.button(QDialogButtonBox.StandardButton.Cancel).setText("Zrušit")
        self.ui.buttonBox.accepted.connect(self.save)
        self.ui.buttonBox.rejected.connect(self.reject)

    def save(self):
        values = [getattr(self.ui, field + "Edit").text() for field in ("person", "room", "purpose", "escort")]
        try:
            timestamp = datetime.fromtimestamp(
                self.ui.timeEdit.dateTime().toSecsSinceEpoch(), timezone.utc).isoformat()
            if self.departure:
                self.access.depart(self.visit.id, departed_at=timestamp)
            elif self.visit:
                self.access.correct(self.visit.id, *values, self.ui.reasonEdit.text())
            else:
                self.access.arrive(*values, arrived_at=timestamp)
        except ValidationError as error:
            self.ui.errorLabel.setText(str(error))
            self.ui.errorLabel.show()
        except Exception:
            import logging
            logging.exception("Zápis návštěvy selhal")
            self.ui.errorLabel.setText("Záznam nebyl uložen. Zkontrolujte diagnostický log.")
            self.ui.errorLabel.show()
        else:
            self.accept()
