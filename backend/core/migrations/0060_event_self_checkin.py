from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ('core', '0059_online_event_meeting_link'),
    ]
    operations = [
        migrations.AddField(
            model_name='event',
            name='self_checkin_enabled',
            field=models.BooleanField(default=False),
        ),
    ]
