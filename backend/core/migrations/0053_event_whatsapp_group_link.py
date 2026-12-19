from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("core", "0052_event_cancelled_status"),
    ]

    operations = [
        migrations.AddField(
            model_name="event",
            name="whatsapp_group_link",
            field=models.URLField(blank=True, default="", help_text="WhatsApp group invite link for the event", max_length=500),
        ),
    ]
