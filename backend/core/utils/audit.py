"""Audit logging helper (Part 2 items 75 and 84)."""
import json


def _json_safe(value):
    try:
        json.dumps(value)
        return value
    except Exception:
        return str(value)


def log_audit(actor, action, *, entity_type='', entity_id='', summary='', before=None, after=None, request=None):
    """Write one immutable audit row. Never raises into the calling view."""
    try:
        from core.models import AuditLog

        ip = None
        if request is not None:
            forwarded = request.META.get('HTTP_X_FORWARDED_FOR', '')
            ip = (forwarded.split(',')[0].strip() if forwarded else request.META.get('REMOTE_ADDR')) or None
            if actor is None and getattr(request, 'user', None) and request.user.is_authenticated:
                actor = request.user
        name = ''
        role = ''
        if actor is not None:
            name = (actor.get_full_name() or '').strip() or getattr(actor, 'username', '') or getattr(actor, 'email', '')
            role = 'ADMIN' if (getattr(actor, 'is_staff', False) or getattr(actor, 'is_superuser', False)) else (getattr(actor, 'role', '') or '')
        return AuditLog.objects.create(
            actor=actor if getattr(actor, 'is_authenticated', False) else None,
            actor_name=name[:255],
            actor_role=role[:40],
            action=str(action)[:100],
            entity_type=str(entity_type)[:80],
            entity_id=str(entity_id)[:80],
            summary=str(summary or ''),
            before=_json_safe(before or {}),
            after=_json_safe(after or {}),
            ip_address=ip,
        )
    except Exception:
        return None
