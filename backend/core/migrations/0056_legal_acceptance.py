from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):

    dependencies = [
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
        ('core', '0055_event_tags_newsletter'),
    ]

    operations = [
        migrations.CreateModel(
            name='LegalAcceptance',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('email', models.EmailField(max_length=254)),
                ('document', models.CharField(choices=[('terms', 'Terms of Service'), ('privacy', 'Privacy Policy'), ('ambassador_terms', 'Ambassador Terms'), ('promoter_terms', 'Promoter Terms')], max_length=40)),
                ('version', models.CharField(default='2026-12', max_length=40)),
                ('context', models.CharField(blank=True, default='', max_length=50)),
                ('ip_address', models.GenericIPAddressField(blank=True, null=True)),
                ('accepted_at', models.DateTimeField(auto_now_add=True)),
                ('user', models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='legal_acceptances', to=settings.AUTH_USER_MODEL)),
            ],
            options={
                'ordering': ['-accepted_at'],
            },
        ),
        migrations.AddIndex(
            model_name='legalacceptance',
            index=models.Index(fields=['email', 'document'], name='legal_email_doc_idx'),
        ),
    ]
