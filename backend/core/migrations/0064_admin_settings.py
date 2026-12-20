from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ('core', '0063_follow_preferences'),
    ]
    operations = [
        migrations.AddField(
            model_name='user',
            name='is_suspended',
            field=models.BooleanField(default=False),
        ),
        migrations.AddField(
            model_name='user',
            name='admin_role',
            field=models.CharField(choices=[('SUPER_ADMIN', 'Super admin'), ('FINANCE', 'Finance'), ('SUPPORT', 'Support'), ('CONTENT', 'Content')], default='SUPER_ADMIN', max_length=20),
        ),
        migrations.AddField(
            model_name='platformsetting',
            name='fee_percent',
            field=models.IntegerField(default=5),
        ),
        migrations.AddField(
            model_name='platformsetting',
            name='max_tickets_per_order',
            field=models.IntegerField(default=10),
        ),
        migrations.AddField(
            model_name='platformsetting',
            name='support_email',
            field=models.EmailField(default='info@thecirclepass.com'),
        ),
        migrations.AddField(
            model_name='platformsetting',
            name='support_phone_attendee',
            field=models.CharField(default='2349135512889', max_length=30),
        ),
        migrations.AddField(
            model_name='platformsetting',
            name='support_phone_organiser',
            field=models.CharField(default='2348075003645', max_length=30),
        ),
        migrations.AddField(
            model_name='platformsetting',
            name='whatsapp_support',
            field=models.CharField(default='2349135512889', max_length=30),
        ),
        migrations.AddField(
            model_name='platformsetting',
            name='x_url',
            field=models.CharField(blank=True, default='', max_length=300),
        ),
        migrations.AddField(
            model_name='platformsetting',
            name='instagram_url',
            field=models.CharField(blank=True, default='', max_length=300),
        ),
        migrations.AddField(
            model_name='platformsetting',
            name='facebook_url',
            field=models.CharField(blank=True, default='', max_length=300),
        ),
        migrations.AddField(
            model_name='platformsetting',
            name='tiktok_url',
            field=models.CharField(blank=True, default='', max_length=300),
        ),
        migrations.AddField(
            model_name='platformsetting',
            name='event_tags',
            field=models.JSONField(blank=True, default=list),
        ),
    ]
