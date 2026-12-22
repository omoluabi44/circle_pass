from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):
    dependencies = [
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
        ('core', '0069_whatsapp_and_buyer_referrals'),
    ]
    operations = [
        migrations.AddField(
            model_name='event',
            name='interest_list_enabled',
            field=models.BooleanField(default=False, help_text='Show the interest list instead of Get Tickets until sales open.'),
        ),
        migrations.AddField(
            model_name='event',
            name='interest_list_fields',
            field=models.JSONField(blank=True, default=list, help_text='Extra sign-up fields beyond email: name, phone, city.'),
        ),
        migrations.AddField(
            model_name='event',
            name='interest_custom_questions',
            field=models.JSONField(blank=True, default=list, help_text='Up to three custom questions asked on the interest form.'),
        ),
        migrations.AddField(
            model_name='event',
            name='pre_sale_mode',
            field=models.CharField(choices=[('AUTOMATIC', 'Automatic'), ('MANUAL', 'Manual')], default='AUTOMATIC', max_length=20),
        ),
        migrations.AddField(
            model_name='event',
            name='pre_sale_discount_percent',
            field=models.PositiveIntegerField(default=0, help_text='Optional pre-sale discount percentage for everyone on the list. 0 = no discount.'),
        ),
        migrations.AddField(
            model_name='event',
            name='pre_sale_discount_hours',
            field=models.PositiveIntegerField(default=48, help_text='How long the pre-sale discount stays valid after sales open.'),
        ),
        migrations.AddField(
            model_name='event',
            name='pre_sale_discount',
            field=models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='+', to='core.discount'),
        ),
        migrations.AddField(
            model_name='event',
            name='pre_sale_opened_at',
            field=models.DateTimeField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name='event',
            name='pre_sale_notified_at',
            field=models.DateTimeField(blank=True, null=True),
        ),
        migrations.CreateModel(
            name='EventInterestSignup',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('name', models.CharField(blank=True, default='', max_length=255)),
                ('email', models.EmailField(max_length=254)),
                ('phone', models.CharField(blank=True, default='', max_length=30)),
                ('city', models.CharField(blank=True, default='', max_length=120)),
                ('answers', models.JSONField(blank=True, default=list, help_text='Answers to the organiser custom questions: [{question, answer}].')),
                ('source', models.CharField(choices=[('EVENT_PAGE', 'Event page'), ('MANUAL', 'Added by organiser'), ('IMPORT', 'CSV import')], default='EVENT_PAGE', max_length=20)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('event', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='interest_signups', to='core.event')),
                ('user', models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='interest_signups', to=settings.AUTH_USER_MODEL)),
            ],
            options={
                'ordering': ['-created_at'],
                'unique_together': {('event', 'email')},
            },
        ),
    ]
