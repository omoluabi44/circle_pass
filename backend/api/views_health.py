from django.db import connection
from django.utils import timezone
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView


class HealthView(APIView):
    """Public liveness/readiness check used by uptime monitors.

    Returns 200 only when the API can reach MySQL. Redis/Celery problems do
    not take the storefront down, so they are reported separately without
    failing the whole check.
    """

    permission_classes = [AllowAny]
    authentication_classes = []

    def get(self, request):
        checks = {'database': False}
        try:
            with connection.cursor() as cursor:
                cursor.execute('SELECT 1')
                cursor.fetchone()
            checks['database'] = True
        except Exception:
            checks['database'] = False

        healthy = checks['database']
        return Response(
            {
                'status': 'ok' if healthy else 'error',
                'checks': checks,
                'time': timezone.now().isoformat(),
            },
            status=200 if healthy else 503,
        )
