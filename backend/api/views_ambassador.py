"""Ambassador programme applications, dashboard and admin review."""
import re
import secrets

from django.conf import settings
from django.utils import timezone
from rest_framework import status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from api.permissions import is_admin_user
from core.models import AmbassadorApplication
from core.utils.audit import log_audit


def _frontend_url():
    return getattr(settings, 'FRONTEND_URL', 'https://thecirclepass.com').rstrip('/')


def _clean(value):
    return str(value or '').strip()


def _make_code(app):
    base = re.sub(r'[^A-Z0-9]', '', (app.full_name or 'AMB').upper())[:5] or 'AMB'
    for _ in range(20):
        code = f'{base}{secrets.randbelow(9000) + 1000}'
        if not AmbassadorApplication.objects.filter(code=code).exclude(pk=app.pk).exists():
            return code
    return f'AMB{secrets.token_hex(3).upper()}'


def _serialize(app):
    link = f'{_frontend_url()}/ambassadors?ref={app.code}' if app.code else ''
    return {
        'id': app.id,
        'full_name': app.full_name,
        'email': app.email,
        'phone': app.phone,
        'school_or_work': app.school_or_work,
        'state': app.state,
        'code': app.code,
        'status': app.status,
        'status_label': app.get_status_display(),
        'link': link,
        'created_at': app.created_at,
        'updated_at': app.updated_at,
        'reviewed_at': app.reviewed_at,
    }


class AmbassadorApplyView(APIView):
    permission_classes = [AllowAny]

    def post(self, request):
        full_name = _clean(request.data.get('full_name'))
        email = _clean(request.data.get('email')).lower()
        phone = _clean(request.data.get('phone'))
        school_or_work = _clean(request.data.get('school_or_work'))[:200]
        state = _clean(request.data.get('state'))[:80]
        if not full_name or not email or not phone:
            return Response({'error': 'Full name, email and phone number are required.'}, status=400)
        if '@' not in email or '.' not in email.split('@')[-1]:
            return Response({'error': 'Enter a valid email address.'}, status=400)
        if not re.match(r'^[0-9+()\-\s]{7,20}$', phone):
            return Response({'error': 'Enter a valid phone number.'}, status=400)
        if request.data.get('age_confirmed') is False:
            return Response({'error': 'You must confirm that you are 18 or older.'}, status=400)

        app = AmbassadorApplication.objects.filter(email__iexact=email).first()
        if app and app.status == 'APPROVED':
            return Response({
                'message': 'This email is already approved. Sign in to open your ambassador page.',
                'status': 'APPROVED',
                'application': _serialize(app),
            })
        if app:
            app.full_name = full_name
            app.phone = phone
            app.school_or_work = school_or_work
            app.state = state
            if app.status == 'DECLINED':
                app.status = 'PENDING'
                app.reviewed_at = None
                app.reviewed_by = None
            app.save()
        else:
            app = AmbassadorApplication.objects.create(
                full_name=full_name,
                email=email,
                phone=phone,
                school_or_work=school_or_work,
                state=state,
                status='PENDING',
            )
        return Response({
            'message': 'Application received. The CirclePass team will review it and email you the next step.',
            'application': _serialize(app),
        }, status=status.HTTP_201_CREATED if app.status == 'PENDING' else status.HTTP_200_OK)


class AmbassadorMeView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        email = _clean(getattr(request.user, 'email', '')).lower()
        app = AmbassadorApplication.objects.filter(email__iexact=email).first()
        if not app:
            return Response({'status': 'NONE', 'application': None}, status=200)
        return Response({
            'status': app.status,
            'application': _serialize(app),
            'totals': {
                'available_kobo': 0,
                'waiting_kobo': 0,
                'sent_kobo': 0,
                'organisers_count': 0,
                'silver_progress_percent': 0,
            },
            'organisers': [],
            'history': [],
        })


class AdminAmbassadorListView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        if not is_admin_user(request.user):
            return Response({'error': 'Admin access required.'}, status=403)
        qs = AmbassadorApplication.objects.all()
        status_filter = _clean(request.query_params.get('status')).upper()
        if status_filter in ('PENDING', 'APPROVED', 'DECLINED'):
            qs = qs.filter(status=status_filter)
        rows = [_serialize(a) for a in qs[:500]]
        counts = {
            'pending': AmbassadorApplication.objects.filter(status='PENDING').count(),
            'approved': AmbassadorApplication.objects.filter(status='APPROVED').count(),
            'declined': AmbassadorApplication.objects.filter(status='DECLINED').count(),
        }
        return Response({'applications': rows, 'counts': counts})


class AdminAmbassadorActionView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, application_id):
        if not is_admin_user(request.user):
            return Response({'error': 'Admin access required.'}, status=403)
        app = AmbassadorApplication.objects.filter(pk=application_id).first()
        if not app:
            return Response({'error': 'Application not found.'}, status=404)
        action = _clean(request.data.get('action')).lower()
        if action not in ('approve', 'decline'):
            return Response({'error': 'Unknown action.'}, status=400)
        before = {'status': app.status, 'code': app.code}
        if action == 'approve':
            if not app.code:
                app.code = _make_code(app)
            app.status = 'APPROVED'
        else:
            app.status = 'DECLINED'
        app.reviewed_at = timezone.now()
        app.reviewed_by = request.user
        app.save()
        try:
            log_audit(
                request.user,
                f'ambassador_{action}',
                entity_type='AmbassadorApplication',
                entity_id=app.id,
                summary=f'{action.title()} ambassador application for {app.email}',
                before=before,
                after={'status': app.status, 'code': app.code},
                request=request,
            )
        except Exception:
            pass
        return Response({'application': _serialize(app)})
