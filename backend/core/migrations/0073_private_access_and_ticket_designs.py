from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion


def fill_design_categories(apps, schema_editor):
    TicketType = apps.get_model('core', 'TicketType')
    for tt in TicketType.objects.all().iterator():
        name = ' '.join(str(tt.name or '').split()).upper()
        tier = (tt.tier or '').upper()
        if 'SPECIAL GUEST' in name or 'SPECIALGUEST' in name or tier == 'SPECIAL_GUEST':
            category = 'SPECIAL_GUEST'
        elif 'COMPLIMENTARY' in name or 'COMP' in name.split() or tier == 'COMPLIMENTARY':
            category = 'COMPLIMENTARY'
        elif 'VVIP' in name or tier == 'VVIP':
            category = 'VVIP'
        elif 'VIP' in name or tier == 'VIP':
            category = 'VIP'
        else:
            category = 'GENERAL_ADMISSION'
        TicketType.objects.filter(pk=tt.pk).update(design_category=category)


def noop(apps, schema_editor):
    pass


class Migration(migrations.Migration):

    dependencies = [
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
        ('core', '0072_promoters_system'),
    ]

    operations = [
        migrations.AddField(
            model_name='tickettype',
            name='is_private',
            field=models.BooleanField(default=False, help_text='Requires a private access link, code or personal invitation to buy.'),
        ),
        migrations.AddField(
            model_name='tickettype',
            name='design_category',
            field=models.CharField(choices=[('GENERAL_ADMISSION', 'General Admission'), ('VIP', 'VIP'), ('VVIP', 'VVIP'), ('SPECIAL_GUEST', 'Special Guest'), ('COMPLIMENTARY', 'Complimentary')], default='GENERAL_ADMISSION', help_text='Automatic ticket design selected from the ticket category.', max_length=30),
        ),
        migrations.AddField(
            model_name='order',
            name='private_access_type',
            field=models.CharField(blank=True, default='', max_length=20),
        ),
        migrations.AddField(
            model_name='order',
            name='private_access_id',
            field=models.IntegerField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name='order',
            name='private_access_label',
            field=models.CharField(blank=True, default='', max_length=255),
        ),
        migrations.CreateModel(
            name='PrivateAccessLink',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('token', models.CharField(max_length=64, unique=True)),
                ('label', models.CharField(blank=True, default='', max_length=120)),
                ('is_active', models.BooleanField(default=True)),
                ('max_redemptions', models.PositiveIntegerField(default=0, help_text='0 = unlimited tickets.')),
                ('redemption_count', models.PositiveIntegerField(default=0)),
                ('expires_at', models.DateTimeField(blank=True, null=True)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('event', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='private_access_links', to='core.event')),
                ('ticket_types', models.ManyToManyField(blank=True, related_name='private_links', to='core.tickettype')),
            ],
            options={
                'ordering': ['-created_at'],
            },
        ),
        migrations.CreateModel(
            name='PrivateAccessCode',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('code', models.CharField(max_length=40)),
                ('label', models.CharField(blank=True, default='', help_text='Guest group or purpose.', max_length=120)),
                ('is_active', models.BooleanField(default=True)),
                ('max_redemptions', models.PositiveIntegerField(default=0, help_text='0 = unlimited tickets.')),
                ('redemption_count', models.PositiveIntegerField(default=0)),
                ('expires_at', models.DateTimeField(blank=True, null=True)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('event', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='private_access_codes', to='core.event')),
                ('ticket_types', models.ManyToManyField(blank=True, related_name='private_codes', to='core.tickettype')),
            ],
            options={
                'ordering': ['-created_at'],
                'unique_together': {('event', 'code')},
            },
        ),
        migrations.CreateModel(
            name='PrivateInvitation',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('name', models.CharField(max_length=255)),
                ('email', models.EmailField(max_length=254)),
                ('token', models.CharField(max_length=64, unique=True)),
                ('allowance', models.PositiveIntegerField(default=1, help_text='Maximum tickets redeemable with this invitation.')),
                ('redemption_count', models.PositiveIntegerField(default=0)),
                ('status', models.CharField(choices=[('PENDING', 'Pending'), ('ACCEPTED', 'Accepted'), ('REVOKED', 'Revoked'), ('EXPIRED', 'Expired')], default='PENDING', max_length=20)),
                ('expires_at', models.DateTimeField(blank=True, null=True)),
                ('accepted_at', models.DateTimeField(blank=True, null=True)),
                ('revoked_at', models.DateTimeField(blank=True, null=True)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('event', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='private_invitations', to='core.event')),
                ('ticket_types', models.ManyToManyField(blank=True, related_name='private_invitations', to='core.tickettype')),
            ],
            options={
                'ordering': ['-created_at'],
            },
        ),
        migrations.RunPython(fill_design_categories, noop),
    ]
