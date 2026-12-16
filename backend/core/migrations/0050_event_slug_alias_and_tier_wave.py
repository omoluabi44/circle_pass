from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):

    dependencies = [
        ('core', '0049_order_organizer_sale_notified_at'),
    ]

    operations = [
        migrations.CreateModel(
            name='EventSlugAlias',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('old_slug', models.CharField(max_length=255, unique=True)),
                ('event', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='slug_aliases', to='core.event')),
            ],
        ),
        migrations.AddField(
            model_name='tickettype',
            name='sale_start_on_previous_sellout',
            field=models.BooleanField(default=False, help_text='Start selling automatically when the ticket tier above sells out.'),
        ),
    ]
