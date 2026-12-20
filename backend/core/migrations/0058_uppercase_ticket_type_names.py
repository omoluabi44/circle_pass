from django.db import migrations


def uppercase_ticket_names(apps, schema_editor):
    TicketType = apps.get_model('core', 'TicketType')
    for tt in TicketType.objects.all().iterator():
        if tt.name and tt.name != ' '.join(tt.name.split()).upper():
            TicketType.objects.filter(pk=tt.pk).update(name=' '.join(tt.name.split()).upper())


class Migration(migrations.Migration):
    dependencies = [
        ('core', '0057_team_roles_audit'),
    ]
    operations = [
        migrations.RunPython(uppercase_ticket_names, migrations.RunPython.noop),
    ]
