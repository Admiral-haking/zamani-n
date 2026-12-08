from django.db import migrations

INVALID_NAME_CHARS = frozenset(("?", "؟", "\ufffd"))


def _is_corrupted(value):
    if not value:
        return False
    return (
        "\ufffd" in value
        or all(char in INVALID_NAME_CHARS or char.isspace() for char in value)
    )


def clean_corrupted_names(apps, schema_editor):
    User = apps.get_model("accounts", "User")
    users = []
    for user in User.objects.all().only("id", "first_name", "last_name"):
        changed = False
        if _is_corrupted(user.first_name):
            user.first_name = ""
            changed = True
        if _is_corrupted(user.last_name):
            user.last_name = ""
            changed = True
        if changed:
            users.append(user)
    if users:
        User.objects.bulk_update(users, ["first_name", "last_name"])


def noop(apps, schema_editor):
    pass


class Migration(migrations.Migration):

    dependencies = [
        ("accounts", "0006_phoneotp"),
    ]

    operations = [
        migrations.RunPython(clean_corrupted_names, noop),
    ]
