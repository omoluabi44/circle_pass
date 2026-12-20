from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):
    dependencies = [
        ('core', '0066_private_events'),
    ]
    operations = [
        migrations.CreateModel(
            name='EventGalleryItem',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('uploader_name', models.CharField(blank=True, default='', max_length=150)),
                ('uploader_email', models.EmailField(blank=True, default='', max_length=254)),
                ('media_url', models.URLField(max_length=600)),
                ('thumbnail_url', models.URLField(blank=True, default='', max_length=600)),
                ('media_type', models.CharField(choices=[('IMAGE', 'Photo'), ('VIDEO', 'Video')], default='IMAGE', max_length=10)),
                ('caption', models.CharField(blank=True, default='', max_length=300)),
                ('status', models.CharField(choices=[('PENDING', 'Pending approval'), ('APPROVED', 'Approved'), ('REJECTED', 'Rejected')], default='PENDING', max_length=10)),
                ('is_reported', models.BooleanField(default=False)),
                ('report_reason', models.TextField(blank=True, default='')),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('approved_at', models.DateTimeField(blank=True, null=True)),
                ('event', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='gallery_items', to='core.event')),
                ('uploader_user', models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='gallery_uploads', to='core.user')),
            ],
            options={
                'ordering': ['-created_at', '-id'],
            },
        ),
    ]
