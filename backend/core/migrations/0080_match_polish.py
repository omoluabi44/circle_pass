from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):

    dependencies = [
        ('core', '0079_match_score'),
    ]

    operations = [
        migrations.AddField(
            model_name='circlematchconnection',
            name='did_not_meet',
            field=models.BooleanField(default=False),
        ),
        migrations.CreateModel(
            name='CircleMatchSkip',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('event', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='match_skips', to='core.event')),
                ('skipped', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='match_skips_received', to=settings.AUTH_USER_MODEL)),
                ('user', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='match_skips_made', to=settings.AUTH_USER_MODEL)),
            ],
            options={
                'ordering': ['-created_at'],
                'unique_together': {('event', 'user', 'skipped')},
            },
        ),
        migrations.CreateModel(
            name='CircleScoreReward',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('regular_reward', models.TextField(blank=True, default='')),
                ('insider_reward', models.TextField(blank=True, default='')),
                ('icon_reward', models.TextField(blank=True, default='')),
                ('updated_at', models.DateTimeField(auto_now=True)),
                ('event', models.OneToOneField(on_delete=django.db.models.deletion.CASCADE, related_name='circle_score_reward', to='core.event')),
            ],
        ),
    ]
