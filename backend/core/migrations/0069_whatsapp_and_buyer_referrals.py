from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):
    dependencies = [
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
        ('core', '0068_event_reminders'),
    ]
    operations = [
        migrations.AddField(
            model_name='attendeeProfile',
            name='whatsapp_number',
            field=models.CharField(blank=True, default='', max_length=30),
        ),
        migrations.AddField(
            model_name='attendeeProfile',
            name='whatsapp_opt_in',
            field=models.BooleanField(default=False),
        ),
        migrations.AddField(
            model_name='attendeeProfile',
            name='whatsapp_opt_in_at',
            field=models.DateTimeField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name='event',
            name='buyer_referral_reward_type',
            field=models.CharField(blank=True, choices=[('NONE', 'No reward'), ('CASH', 'Cash per ticket'), ('FREE_TICKET', 'Free ticket after set sales')], default='NONE', max_length=20),
        ),
        migrations.AddField(
            model_name='event',
            name='buyer_referral_reward_value',
            field=models.PositiveIntegerField(default=0, help_text='Kobo per ticket for CASH, or number of sales for FREE_TICKET.'),
        ),
        migrations.AddField(
            model_name='referral',
            name='role',
            field=models.CharField(blank=True, default='PROMOTER', max_length=20),
        ),
        migrations.AddField(
            model_name='referral',
            name='user',
            field=models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='referral_codes', to=settings.AUTH_USER_MODEL),
        ),
        migrations.AddField(
            model_name='referral',
            name='reward_type',
            field=models.CharField(blank=True, default='NONE', max_length=20),
        ),
        migrations.AddField(
            model_name='referral',
            name='reward_value',
            field=models.PositiveIntegerField(default=0),
        ),
    ]
