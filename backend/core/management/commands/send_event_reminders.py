from django.core.management.base import BaseCommand
from api.tasks import send_event_reminders


class Command(BaseCommand):
    help = 'Sends 24-hour reminder emails to attendees and organisers.'

    def handle(self, *args, **kwargs):
        result = send_event_reminders()
        self.stdout.write(self.style.SUCCESS(str(result)))
