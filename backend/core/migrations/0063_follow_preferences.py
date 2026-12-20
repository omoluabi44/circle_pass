from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ('core', '0062_event_lineup_members'),
    ]
    operations = [
        migrations.AddField(
            model_name='followedorganizer',
            name='notify_email',
            field=models.BooleanField(default=True),
        ),
        migrations.AddField(
            model_name='followedorganizer',
            name='notify_in_app',
            field=models.BooleanField(default=True),
        ),
        migrations.AddField(
            model_name='followedorganizer',
            name='notify_whatsapp',
            field=models.BooleanField(default=False),
        ),
    ]
