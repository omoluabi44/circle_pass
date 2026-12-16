from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('core', '0050_event_slug_alias_and_tier_wave'),
    ]

    operations = [
        migrations.AddField(
            model_name='payout',
            name='admin_resolved',
            field=models.BooleanField(
                default=False,
                help_text='Set by an admin once a failed payout has been checked and cleared from Needs Attention.',
            ),
        ),
    ]
