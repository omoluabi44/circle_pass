from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ('core', '0064_admin_settings'),
    ]
    operations = [
        migrations.AddField(
            model_name='user',
            name='two_factor_enabled',
            field=models.BooleanField(default=True),
        ),
        migrations.AddField(
            model_name='user',
            name='two_factor_code',
            field=models.CharField(blank=True, default='', max_length=10),
        ),
        migrations.AddField(
            model_name='user',
            name='two_factor_expires_at',
            field=models.DateTimeField(blank=True, null=True),
        ),
    ]
