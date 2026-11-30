from datetime import datetime, timezone

from provozni_denik.domain.errors import ValidationError


def visit_time(value=None):
    if value is None:
        return datetime.now(timezone.utc).isoformat(timespec="microseconds")
    try:
        parsed = datetime.fromisoformat(value)
        if parsed.tzinfo is None or parsed.utcoffset() is None:
            raise ValueError()
        return parsed.astimezone(timezone.utc).isoformat(timespec="microseconds")
    except (ValueError, TypeError, OverflowError) as error:
        raise ValidationError("Zadejte platné datum a čas včetně časového pásma.") from error
