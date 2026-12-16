from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('core', '0051_payout_admin_resolved'),
    ]

    operations = [
        migrations.AlterField(
            model_name='event',
            name='status',
            field=models.CharField(
                choices=[
                    ('DRAFT', 'Draft'),
                    ('SUBMITTED', 'Submitted'),
                    ('UNDER_REVIEW', 'Under Review'),
                    ('APPROVED', 'Approved'),
                    ('CHANGES_REQUIRED', 'Changes Required'),
                    ('REJECTED', 'Rejected'),
                    ('PUBLISHED', 'Published'),
                    ('LIVE', 'Live'),
                    ('COMPLETED', 'Completed'),
                    ('CANCELLED', 'Cancelled'),
                    ('ARCHIVED', 'Archived'),
                ],
                default='DRAFT',
                max_length=50,
            ),
        ),
    ]
