from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ('core', '0058_uppercase_ticket_type_names'),
    ]
    operations = [
        migrations.AddField(
            model_name='event',
            name='meeting_link',
            field=models.URLField(blank=True, default='', max_length=500),
        ),
        migrations.AddField(
            model_name='event',
            name='meeting_platform',
            field=models.CharField(blank=True, default='', max_length=40),
        ),
        migrations.AddField(
            model_name='event',
            name='meeting_passcode',
            field=models.CharField(blank=True, default='', max_length=100),
        ),
        migrations.AddField(
            model_name='event',
            name='meeting_notes',
            field=models.TextField(blank=True, default=''),
        ),
        migrations.AddField(
            model_name='event',
            name='link_release',
            field=models.CharField(choices=[('IMMEDIATE', 'Immediately'), ('SCHEDULED', 'Scheduled'), ('MANUAL', 'Manual')], default='IMMEDIATE', max_length=20),
        ),
        migrations.AddField(
            model_name='event',
            name='link_release_hours',
            field=models.PositiveIntegerField(default=1),
        ),
        migrations.AddField(
            model_name='event',
            name='meeting_link_sent_at',
            field=models.DateTimeField(blank=True, null=True),
        ),
    ]
