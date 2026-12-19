from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):

    dependencies = [
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
        ('core', '0053_event_whatsapp_group_link'),
    ]

    operations = [
        migrations.AddField(
            model_name='order',
            name='first_source',
            field=models.CharField(blank=True, default='', max_length=50),
        ),
        migrations.AddField(
            model_name='order',
            name='last_source',
            field=models.CharField(blank=True, default='', max_length=50),
        ),
        migrations.AddField(
            model_name='order',
            name='source_campaign',
            field=models.CharField(blank=True, default='', max_length=100),
        ),
        migrations.AddField(
            model_name='order',
            name='visitor_id',
            field=models.CharField(blank=True, default='', max_length=64),
        ),
        migrations.AddField(
            model_name='checkin',
            name='method',
            field=models.CharField(choices=[('SCAN', 'QR scan'), ('MANUAL', 'Manual search'), ('SELF', 'Self check-in')], default='SCAN', max_length=20),
        ),
        migrations.CreateModel(
            name='VisitorLink',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('visitor_id', models.CharField(max_length=64, unique=True)),
                ('first_seen', models.DateTimeField(auto_now_add=True)),
                ('last_seen', models.DateTimeField(auto_now=True)),
                ('user', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='tracking_visitors', to=settings.AUTH_USER_MODEL)),
            ],
        ),
        migrations.CreateModel(
            name='TrackingEvent',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('name', models.CharField(choices=[('event_view', 'Event view'), ('get_tickets_click', 'Get tickets click'), ('tickets_selected', 'Tickets selected'), ('checkout_started', 'Checkout started'), ('payment_started', 'Payment started'), ('order_paid', 'Order paid'), ('payment_failed', 'Payment failed'), ('share_click', 'Share click'), ('save_event', 'Save event'), ('calendar_add', 'Calendar add'), ('waitlist_join', 'Waitlist join'), ('presale_join', 'Presale join'), ('soldout_seen', 'Sold out seen')], db_index=True, max_length=40)),
                ('visitor_id', models.CharField(blank=True, db_index=True, default='', max_length=64)),
                ('session_id', models.CharField(blank=True, default='', max_length=64)),
                ('device_type', models.CharField(blank=True, default='', max_length=20)),
                ('state', models.CharField(blank=True, default='', max_length=120)),
                ('city', models.CharField(blank=True, default='', max_length=120)),
                ('source', models.CharField(blank=True, default='Direct', max_length=50)),
                ('campaign', models.CharField(blank=True, default='', max_length=100)),
                ('path', models.CharField(blank=True, default='', max_length=500)),
                ('referrer', models.CharField(blank=True, default='', max_length=500)),
                ('metadata', models.JSONField(blank=True, default=dict)),
                ('created_at', models.DateTimeField(auto_now_add=True, db_index=True)),
                ('event', models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.CASCADE, related_name='tracking_events', to='core.event')),
                ('order', models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='tracking_events', to='core.order')),
                ('user', models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='tracking_events', to=settings.AUTH_USER_MODEL)),
            ],
            options={
                'ordering': ['-created_at'],
            },
        ),
        migrations.AddIndex(
            model_name='trackingevent',
            index=models.Index(fields=['event', 'created_at'], name='track_event_created_idx'),
        ),
        migrations.AddIndex(
            model_name='trackingevent',
            index=models.Index(fields=['event', 'name', 'created_at'], name='track_event_name_idx'),
        ),
        migrations.CreateModel(
            name='TrackingRollup',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('granularity', models.CharField(choices=[('HOURLY', 'Hourly'), ('DAILY', 'Daily')], max_length=10)),
                ('bucket_start', models.DateTimeField()),
                ('visits', models.PositiveIntegerField(default=0)),
                ('unique_visitors', models.PositiveIntegerField(default=0)),
                ('get_tickets_clicks', models.PositiveIntegerField(default=0)),
                ('tickets_selected', models.PositiveIntegerField(default=0)),
                ('checkout_started', models.PositiveIntegerField(default=0)),
                ('payment_started', models.PositiveIntegerField(default=0)),
                ('orders_paid', models.PositiveIntegerField(default=0)),
                ('payment_failed', models.PositiveIntegerField(default=0)),
                ('share_clicks', models.PositiveIntegerField(default=0)),
                ('save_events', models.PositiveIntegerField(default=0)),
                ('calendar_adds', models.PositiveIntegerField(default=0)),
                ('waitlist_joins', models.PositiveIntegerField(default=0)),
                ('presale_joins', models.PositiveIntegerField(default=0)),
                ('soldout_seen', models.PositiveIntegerField(default=0)),
                ('source_counts', models.JSONField(blank=True, default=dict)),
                ('updated_at', models.DateTimeField(auto_now=True)),
                ('event', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='tracking_rollups', to='core.event')),
            ],
            options={
                'ordering': ['-bucket_start'],
                'unique_together': {('event', 'granularity', 'bucket_start')},
            },
        ),
    ]
