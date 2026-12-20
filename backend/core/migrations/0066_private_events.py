from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ('core', '0065_admin_two_factor'),
    ]
    operations = [
        migrations.AddField(
            model_name='event',
            name='visibility',
            field=models.CharField(choices=[('PUBLIC', 'Public'), ('PRIVATE', 'Private')], default='PUBLIC', max_length=10),
        ),
        migrations.AddField(
            model_name='event',
            name='private_code',
            field=models.CharField(blank=True, db_index=True, default='', max_length=64),
        ),
        migrations.AddField(
            model_name='event',
            name='private_password',
            field=models.CharField(blank=True, default='', max_length=128),
        ),
        migrations.AddField(
            model_name='event',
            name='gallery_extends_until',
            field=models.DateTimeField(blank=True, null=True),
        ),
    ]
