"""Admin audit log API (Part 2 item 84)."""
from rest_framework.response import Response
from rest_framework.views import APIView

from core.models import AuditLog
from .permissions import IsAdmin


class AdminAuditLogView(APIView):
    permission_classes = [IsAdmin]

    def get(self, request):
        qs = AuditLog.objects.select_related('actor').all()
        search = (request.query_params.get('search') or '').strip()
        if search:
            from django.db.models import Q
            qs = qs.filter(
                Q(actor_name__icontains=search) |
                Q(action__icontains=search) |
                Q(summary__icontains=search) |
                Q(entity_type__icontains=search) |
                Q(entity_id__icontains=search)
            )
        action = (request.query_params.get('action') or '').strip()
        if action:
            qs = qs.filter(action=action)
        entity = (request.query_params.get('entity_type') or '').strip()
        if entity:
            qs = qs.filter(entity_type=entity)
        return Response({
            'count': qs.count(),
            'actions': list(qs.order_by().values_list('action', flat=True).distinct()[:100]),
            'results': [{
                'id': row.id,
                'actor_name': row.actor_name,
                'actor_role': row.actor_role,
                'action': row.action,
                'entity_type': row.entity_type,
                'entity_id': row.entity_id,
                'summary': row.summary,
                'before': row.before,
                'after': row.after,
                'ip_address': row.ip_address,
                'created_at': row.created_at,
            } for row in qs[:300]],
        })
