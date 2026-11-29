from pathlib import Path
from django.db import migrations, models


def apply_postgres_rls(apps, schema_editor):
    if schema_editor.connection.vendor != "postgresql":
        return
    sql_path = Path(__file__).resolve().parent.parent / "sql" / "rls_policies.sql"
    sql_text = sql_path.read_text(encoding="utf-8")
    schema_editor.execute(sql_text)


def noop_reverse(apps, schema_editor):
    pass


class Migration(migrations.Migration):
    dependencies = []

    operations = [
        migrations.AddField(
            model_name="teacher",
            name="photo_url",
            field=models.TextField(blank=True, default=""),
        ),
        migrations.RunPython(apply_postgres_rls, noop_reverse),
    ]
