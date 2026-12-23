import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('core', '0073_private_access_and_ticket_designs'),
    ]

    operations = [
        migrations.CreateModel(
            name='EventGalleryLink',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('title', models.CharField(max_length=150)),
                ('url', models.URLField(max_length=600)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('event', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='gallery_links', to='core.event')),
            ],
            options={
                'ordering': ['created_at', 'id'],
            },
        ),
    ]
