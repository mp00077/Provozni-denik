# -*- coding: utf-8 -*-

################################################################################
## Form generated from reading UI file 'users_dialog.ui'
##
## Created by: Qt User Interface Compiler version 6.10.2
##
## WARNING! All changes made in this file will be lost when recompiling UI file!
################################################################################

from PySide6.QtCore import (QCoreApplication, QDate, QDateTime, QLocale,
    QMetaObject, QObject, QPoint, QRect,
    QSize, QTime, QUrl, Qt)
from PySide6.QtGui import (QBrush, QColor, QConicalGradient, QCursor,
    QFont, QFontDatabase, QGradient, QIcon,
    QImage, QKeySequence, QLinearGradient, QPainter,
    QPalette, QPixmap, QRadialGradient, QTransform)
from PySide6.QtWidgets import (QAbstractButton, QAbstractItemView, QApplication, QComboBox,
    QDialog, QDialogButtonBox, QFormLayout, QHeaderView,
    QLabel, QLineEdit, QPushButton, QSizePolicy,
    QTabWidget, QTableWidget, QTableWidgetItem, QVBoxLayout,
    QWidget)

class Ui_UsersDialog(object):
    def setupUi(self, UsersDialog):
        if not UsersDialog.objectName():
            UsersDialog.setObjectName(u"UsersDialog")
        UsersDialog.setMinimumSize(QSize(840, 700))
        self.layout = QVBoxLayout(UsersDialog)
        self.layout.setSpacing(16)
        self.layout.setObjectName(u"layout")
        self.layout.setContentsMargins(28, 28, 28, 28)
        self.titleLabel = QLabel(UsersDialog)
        self.titleLabel.setObjectName(u"titleLabel")

        self.layout.addWidget(self.titleLabel)

        self.descriptionLabel = QLabel(UsersDialog)
        self.descriptionLabel.setObjectName(u"descriptionLabel")
        self.descriptionLabel.setWordWrap(True)

        self.layout.addWidget(self.descriptionLabel)

        self.tabs = QTabWidget(UsersDialog)
        self.tabs.setObjectName(u"tabs")
        self.listPage = QWidget()
        self.listPage.setObjectName(u"listPage")
        self.listPageLayout = QVBoxLayout(self.listPage)
        self.listPageLayout.setSpacing(14)
        self.listPageLayout.setObjectName(u"listPageLayout")
        self.usersTable = QTableWidget(self.listPage)
        self.usersTable.setObjectName(u"usersTable")
        self.usersTable.setMinimumHeight(165)
        self.usersTable.setSelectionBehavior(QAbstractItemView.SelectRows)
        self.usersTable.setSelectionMode(QAbstractItemView.SingleSelection)
        self.usersTable.setEditTriggers(QAbstractItemView.NoEditTriggers)

        self.listPageLayout.addWidget(self.usersTable)

        self.deleteButton = QPushButton(self.listPage)
        self.deleteButton.setObjectName(u"deleteButton")

        self.listPageLayout.addWidget(self.deleteButton)

        self.tabs.addTab(self.listPage, "")
        self.createPage = QWidget()
        self.createPage.setObjectName(u"createPage")
        self.createPageLayout = QVBoxLayout(self.createPage)
        self.createPageLayout.setSpacing(14)
        self.createPageLayout.setObjectName(u"createPageLayout")
        self.form = QFormLayout()
        self.form.setObjectName(u"form")
        self.form.setVerticalSpacing(10)
        self.usernameLabel = QLabel(self.createPage)
        self.usernameLabel.setObjectName(u"usernameLabel")

        self.form.setWidget(0, QFormLayout.ItemRole.LabelRole, self.usernameLabel)

        self.usernameEdit = QLineEdit(self.createPage)
        self.usernameEdit.setObjectName(u"usernameEdit")
        self.usernameEdit.setMaxLength(100)
        self.usernameEdit.setMinimumHeight(36)

        self.form.setWidget(0, QFormLayout.ItemRole.FieldRole, self.usernameEdit)

        self.nameLabel = QLabel(self.createPage)
        self.nameLabel.setObjectName(u"nameLabel")

        self.form.setWidget(1, QFormLayout.ItemRole.LabelRole, self.nameLabel)

        self.nameEdit = QLineEdit(self.createPage)
        self.nameEdit.setObjectName(u"nameEdit")
        self.nameEdit.setMaxLength(150)
        self.nameEdit.setMinimumHeight(36)

        self.form.setWidget(1, QFormLayout.ItemRole.FieldRole, self.nameEdit)

        self.roleLabel = QLabel(self.createPage)
        self.roleLabel.setObjectName(u"roleLabel")

        self.form.setWidget(2, QFormLayout.ItemRole.LabelRole, self.roleLabel)

        self.roleCombo = QComboBox(self.createPage)
        self.roleCombo.setObjectName(u"roleCombo")

        self.form.setWidget(2, QFormLayout.ItemRole.FieldRole, self.roleCombo)

        self.providerLabel = QLabel(self.createPage)
        self.providerLabel.setObjectName(u"providerLabel")

        self.form.setWidget(3, QFormLayout.ItemRole.LabelRole, self.providerLabel)

        self.providerCombo = QComboBox(self.createPage)
        self.providerCombo.setObjectName(u"providerCombo")

        self.form.setWidget(3, QFormLayout.ItemRole.FieldRole, self.providerCombo)

        self.upnLabel = QLabel(self.createPage)
        self.upnLabel.setObjectName(u"upnLabel")

        self.form.setWidget(4, QFormLayout.ItemRole.LabelRole, self.upnLabel)

        self.upnEdit = QLineEdit(self.createPage)
        self.upnEdit.setObjectName(u"upnEdit")
        self.upnEdit.setMaxLength(254)
        self.upnEdit.setMinimumHeight(36)

        self.form.setWidget(4, QFormLayout.ItemRole.FieldRole, self.upnEdit)

        self.passwordLabel = QLabel(self.createPage)
        self.passwordLabel.setObjectName(u"passwordLabel")

        self.form.setWidget(5, QFormLayout.ItemRole.LabelRole, self.passwordLabel)

        self.passwordEdit = QLineEdit(self.createPage)
        self.passwordEdit.setObjectName(u"passwordEdit")
        self.passwordEdit.setEchoMode(QLineEdit.Password)
        self.passwordEdit.setMaxLength(1024)
        self.passwordEdit.setMinimumHeight(36)

        self.form.setWidget(5, QFormLayout.ItemRole.FieldRole, self.passwordEdit)

        self.confirmLabel = QLabel(self.createPage)
        self.confirmLabel.setObjectName(u"confirmLabel")

        self.form.setWidget(6, QFormLayout.ItemRole.LabelRole, self.confirmLabel)

        self.confirmEdit = QLineEdit(self.createPage)
        self.confirmEdit.setObjectName(u"confirmEdit")
        self.confirmEdit.setEchoMode(QLineEdit.Password)
        self.confirmEdit.setMaxLength(1024)
        self.confirmEdit.setMinimumHeight(36)

        self.form.setWidget(6, QFormLayout.ItemRole.FieldRole, self.confirmEdit)


        self.createPageLayout.addLayout(self.form)

        self.createButton = QPushButton(self.createPage)
        self.createButton.setObjectName(u"createButton")

        self.createPageLayout.addWidget(self.createButton)

        self.tabs.addTab(self.createPage, "")

        self.layout.addWidget(self.tabs)

        self.errorLabel = QLabel(UsersDialog)
        self.errorLabel.setObjectName(u"errorLabel")
        self.errorLabel.setWordWrap(True)

        self.layout.addWidget(self.errorLabel)

        self.buttonBox = QDialogButtonBox(UsersDialog)
        self.buttonBox.setObjectName(u"buttonBox")
        self.buttonBox.setStandardButtons(QDialogButtonBox.Close)

        self.layout.addWidget(self.buttonBox)


        self.retranslateUi(UsersDialog)

        QMetaObject.connectSlotsByName(UsersDialog)
    # setupUi

    def retranslateUi(self, UsersDialog):
        UsersDialog.setWindowTitle(QCoreApplication.translate("UsersDialog", u"Spr\u00e1va u\u017eivatel\u016f", None))
        self.titleLabel.setText(QCoreApplication.translate("UsersDialog", u"Spr\u00e1va u\u017eivatel\u016f", None))
        self.titleLabel.setProperty(u"role", QCoreApplication.translate("UsersDialog", u"title", None))
        self.descriptionLabel.setText(QCoreApplication.translate("UsersDialog", u"Lok\u00e1ln\u00ed \u00fa\u010dty a propojen\u00ed s Active Directory. Historie z\u016fst\u00e1v\u00e1 zachovan\u00e1.", None))
        self.deleteButton.setText(QCoreApplication.translate("UsersDialog", u"Smazat vybran\u00fd \u00fa\u010det", None))
        self.tabs.setTabText(self.tabs.indexOf(self.listPage), QCoreApplication.translate("UsersDialog", u"U\u017eivatelsk\u00e9 \u00fa\u010dty", None))
        self.usernameLabel.setText(QCoreApplication.translate("UsersDialog", u"U\u017eivatelsk\u00e9 jm\u00e9no *", None))
        self.nameLabel.setText(QCoreApplication.translate("UsersDialog", u"Zobrazovan\u00e9 jm\u00e9no", None))
        self.roleLabel.setText(QCoreApplication.translate("UsersDialog", u"Role", None))
        self.providerLabel.setText(QCoreApplication.translate("UsersDialog", u"Ov\u011b\u0159en\u00ed", None))
        self.upnLabel.setText(QCoreApplication.translate("UsersDialog", u"AD UPN *", None))
        self.upnEdit.setPlaceholderText(QCoreApplication.translate("UsersDialog", u"novak@firma.cz", None))
        self.passwordLabel.setText(QCoreApplication.translate("UsersDialog", u"Lok\u00e1ln\u00ed heslo *", None))
        self.confirmLabel.setText(QCoreApplication.translate("UsersDialog", u"Potvrzen\u00ed hesla *", None))
        self.createButton.setText(QCoreApplication.translate("UsersDialog", u"Vytvo\u0159it u\u017eivatele", None))
        self.createButton.setProperty(u"role", QCoreApplication.translate("UsersDialog", u"primary", None))
        self.tabs.setTabText(self.tabs.indexOf(self.createPage), QCoreApplication.translate("UsersDialog", u"Nov\u00fd u\u017eivatel", None))
        self.errorLabel.setText("")
    # retranslateUi

