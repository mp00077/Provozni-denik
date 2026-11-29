class ApplicationSession:
    """Inicializace po krocích v GUI vlákně; import modulu nenačítá Qt ani služby."""

    def __init__(self, config):
        self.config = config
        self.connection = None
        self.window = None
        self.users = None
        self.access = self.audit = self.exports = self.backups = None

    def initialize(self):
        try:
            yield "Připravuji databázi…"
            from provozni_denik.infrastructure.database.connection import connect
            self.connection = connect(self.config.database_path)

            yield "Načítám služby evidence…"
            from provozni_denik.infrastructure.database.repositories import SqliteVisitRepository
            from provozni_denik.services.user_service import UserService
            from provozni_denik.services.access_service import AccessService
            from provozni_denik.services.audit_service import AuditService
            from provozni_denik.services.export_service import ExportService
            from provozni_denik.services.backup_service import BackupService
            repository = SqliteVisitRepository(self.connection)
            self.users = UserService(self.connection, self.config.ad_settings())
            self.access = AccessService(repository, self.users)
            self.audit = AuditService(repository)
            self.exports = ExportService(self.access)
            self.backups = BackupService(self.connection, self.config.database_path)

            yield "Připravuji přihlášení…"
        except Exception:
            self.close()
            raise

    def login(self):
        from PySide6.QtWidgets import QDialog
        from provozni_denik.ui.dialogs.login_dialog import LoginDialog
        return LoginDialog(self.users, self.config).exec() == QDialog.DialogCode.Accepted

    def open_window(self):
        try:
            from provozni_denik.ui.windows.main_window import MainWindow
            self.users.require_roles()
            self.window = MainWindow(self.access, self.audit, self.exports, self.backups, self.users, self.config)
        except Exception:
            self.close()
            raise

    def close(self):
        if self.connection is not None:
            self.connection.close()
            self.connection = None
