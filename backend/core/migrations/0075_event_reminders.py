from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('core', '0074_event_gallery_links'),
    ]

    operations = [
        migrations.AddField(
            model_name='event',
            name='reminder_24h_enabled',
            field=models.BooleanField(default=True, help_text='Send the 24-hour attendee reminder email.'),
        ),
        migrations.AddField(
            model_name='event',
            name='reminder_3h_enabled',
            field=models.BooleanField(default=True, help_text='Send the 3-hour attendee reminder.'),
        ),
        migrations.AddField(
            model_name='event',
            name='reminder_24h_text',
            field=models.TextField(blank=True, default='', help_text='Optional custom note for the 24-hour reminder.'),
        ),
        migrations.AddField(
            model_name='event',
            name='reminder_3h_text',
            field=models.TextField(blank=True, default='', help_text='Optional custom note for the 3-hour reminder.'),
        ),
        migrations.AddField(
            model_name='order',
            name='event_reminder_3h_sent_at',
            field=models.DateTimeField(blank=True, help_text='When the 3-hour attendee event reminder was sent for this order.', null=True),
        ),
    ]
