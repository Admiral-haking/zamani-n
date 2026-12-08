"""Central helpers for human-facing names.

Some legacy accounts contain names made only of question marks (or Unicode
replacement characters) because of an old encoding problem.  Those strings are
truthy, so naive ``get_full_name() or username`` checks keep rendering
``????????`` in dashboards, reports and tickets.  Use these helpers wherever a
user/customer name is shown so a readable fallback is used instead.
"""

from django.utils.encoding import force_str

# ASCII question mark, Persian question mark and the Unicode replacement char.
INVALID_NAME_CHARS = frozenset(("?", "؟", "\ufffd"))


def clean_name(value):
    """Return a stripped, readable name, or an empty string when unusable."""
    if value is None:
        return ""
    text = force_str(value).strip()
    if not text:
        return ""
    if "\ufffd" in text:
        return ""
    if all(char in INVALID_NAME_CHARS or char.isspace() for char in text):
        return ""
    return text


def display_name(user=None, default="کاربر"):
    """Return a readable name for a user, falling back safely."""
    if user is None:
        return default
    get_full_name = getattr(user, "get_full_name", None)
    if callable(get_full_name):
        name = clean_name(get_full_name())
        if name:
            return name
    name = clean_name(getattr(user, "username", ""))
    if name:
        return name
    name = clean_name(getattr(user, "phone", ""))
    if name:
        return name
    return default
