from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ('core', '0060_event_self_checkin'),
    ]
    operations = [
        migrations.AddField(
            model_name='event',
            name='is_hidden',
            field=models.BooleanField(default=False, help_text='Hidden from public lists and pages by CirclePass admin'),
        ),
    ]
