"""Legal document acceptance records (Part 2 item 23)."""
from rest_framework import status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from core.models import LegalAcceptance
from .permissions import IsAdmin

ALLOWED_DOCUMENTS = {'terms', 'privacy', 'ambassador_terms', 'promoter_terms'}


def client_ip(request):
    forwarded = request.META.get('HTTP_X_FORWARDED_FOR', '')
    if forwarded:
        return forwarded.split(',')[0].strip()
    return request.META.get('REMOTE_ADDR') or None


class LegalAcceptView(APIView):
    """POST /api/legal/accept/ - record acceptance of a document version."""

    permission_classes = [AllowAny]

    def post(self, request):
        raw_docs = request.data.get('documents') or request.data.get('document') or ['terms', 'privacy']
        if isinstance(raw_docs, str):
            raw_docs = [raw_docs]
        if not isinstance(raw_docs, list):
            return Response({'detail': 'documents must be a list.'}, status=400)
        documents = [str(doc).strip() for doc in raw_docs if str(doc).strip() in ALLOWED_DOCUMENTS]
        if not documents:
            return Response({'detail': 'No valid legal document supplied.'}, status=400)

        user = request.user if request.user.is_authenticated else None
        email = (getattr(user, 'email', '') or request.data.get('email') or '').strip().lower()
        if not email or '@' not in email:
            return Response({'detail': 'An email address is required.'}, status=400)
        version = str(request.data.get('version') or '2026-12').strip()[:40]
        context = str(request.data.get('context') or '').strip()[:50]
        ip = client_ip(request)

        created = []
        for doc in documents:
            obj, was_created = LegalAcceptance.objects.get_or_create(
                user=user,
                email=email,
                document=doc,
                version=version,
                defaults={'context': context, 'ip_address': ip},
            )
            if was_created:
                created.append(doc)
        return Response({'accepted': documents, 'created': created}, status=201 if created else 200)


class AdminLegalAcceptancesView(APIView):
    """GET /api/admin/legal/acceptances/ - admin view of acceptance records."""

    permission_classes = [IsAdmin]

    def get(self, request):
        qs = LegalAcceptance.objects.select_related('user').all()
        document = (request.query_params.get('document') or '').strip()
        if document:
            qs = qs.filter(document=document)
        search = (request.query_params.get('search') or '').strip()
        if search:
            qs = qs.filter(email__icontains=search)
        return Response([
            {
                'id': row.id,
                'email': row.email,
                'document': row.document,
                'version': row.version,
                'context': row.context,
                'accepted_at': row.accepted_at,
                'user_id': row.user_id,
            }
            for row in qs[:1000]
        ])


def record_signup_consent(user, context='registration', version='2026-12', ip_address=None):
    """Create Terms + Privacy acceptance records for a new account."""
    if not user or not getattr(user, 'email', ''):
        return
    for doc in ('terms', 'privacy'):
        try:
            LegalAcceptance.objects.get_or_create(
                user=user,
                email=user.email.lower(),
                document=doc,
                version=version,
                defaults={'context': context, 'ip_address': ip_address},
            )
        except Exception:
            pass
