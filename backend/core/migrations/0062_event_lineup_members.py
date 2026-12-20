from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):
    dependencies = [
        ('core', '0061_event_is_hidden'),
    ]
    operations = [
        migrations.CreateModel(
            name='EventLineupMember',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('section_name', models.CharField(default='Lineup', max_length=80)),
                ('role', models.CharField(blank=True, default='', max_length=80)),
                ('name', models.CharField(max_length=150)),
                ('bio', models.TextField(blank=True, default='')),
                ('photo', models.URLField(blank=True, default='', max_length=500)),
                ('x_url', models.URLField(blank=True, default='', max_length=500)),
                ('instagram_url', models.URLField(blank=True, default='', max_length=500)),
                ('linkedin_url', models.URLField(blank=True, default='', max_length=500)),
                ('facebook_url', models.URLField(blank=True, default='', max_length=500)),
                ('whatsapp_url', models.URLField(blank=True, default='', max_length=500)),
                ('website_url', models.URLField(blank=True, default='', max_length=500)),
                ('sort_order', models.PositiveIntegerField(default=0)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('event', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='lineup_members', to='core.event')),
            ],
            options={
                'ordering': ['sort_order', 'id'],
            },
        ),
    ]
