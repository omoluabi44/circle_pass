from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ('core', '0067_event_gallery'),
    ]
    operations = [
        migrations.AddField(
            model_name='event',
            name='organizer_reminder_sent_at',
            field=models.DateTimeField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name='order',
            name='event_reminder_sent_at',
            field=models.DateTimeField(blank=True, help_text='When the 24-hour attendee event reminder was sent for this order.', null=True),
        ),
    ]
