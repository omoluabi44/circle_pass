"""Email + password sign-in.

Djoser's stock JWT view reports every failure - unknown email, wrong password,
unverified account, Google-only account - with one generic "unable to log in"
message. That is why people whose tickets were bought as guests were told they
"do not exist": guest checkout deliberately does not create a login, so their
email is on orders but not in the user table.
"""
from rest_framework import status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.throttling import AnonRateThrottle
from rest_framework.views import APIView
from rest_framework_simplejwt.tokens import RefreshToken
from django.core.cache import cache
import hashlib
import logging

logger = logging.getLogger(__name__)

from core.models import Order, User


class LoginRateThrottle(AnonRateThrottle):
    """Wide per-IP safety net only.

    Shared campus Wi-Fi and mobile networks put hundreds of people behind one
    IP, so the real login protection is per account and per device in
    EmailLoginView. This throttle just stops a single IP flooding the endpoint.
    """

    rate = '200/minute'


# Progressive wait after repeated failed attempts (Part 2 item 2).
LOGIN_FAILURE_THRESHOLD = 5
LOGIN_WAIT_STEPS = (30, 120, 300, 900)  # seconds, capped at 15 minutes
LOGIN_FAILURE_TTL = 24 * 60 * 60


def _device_key(request):
    explicit = (request.headers.get('X-Device-ID') or '').strip()
    ua = request.META.get('HTTP_USER_AGENT', '')
    ip = (request.META.get('HTTP_X_FORWARDED_FOR') or request.META.get('REMOTE_ADDR') or '').split(',')[0].strip()
    raw = f"{explicit}|{ua}|{ip}" if explicit else f"{ua}|{ip}"
    return hashlib.sha256(raw.encode('utf-8', 'ignore')).hexdigest()[:32]


def _throttle_keys(email, device):
    return [f"login_fail_account:{email}", f"login_fail_device:{device}"]


def _lock_minutes(keys):
    now = __import__('time').time()
    longest = 0
    for key in keys:
        state = cache.get(key) or {}
        until = float(state.get('locked_until') or 0)
        if until > now:
            longest = max(longest, until - now)
    return int((longest + 59) // 60) if longest > 0 else 0


def _record_failure(keys):
    import time
    now = time.time()
    for key in keys:
        state = cache.get(key) or {'count': 0, 'locked_until': 0}
        state['count'] = int(state.get('count', 0)) + 1
        if state['count'] >= LOGIN_FAILURE_THRESHOLD:
            step = min(state['count'] - LOGIN_FAILURE_THRESHOLD, len(LOGIN_WAIT_STEPS) - 1)
            state['locked_until'] = now + LOGIN_WAIT_STEPS[step]
        cache.set(key, state, LOGIN_FAILURE_TTL)


def _clear_failures(keys):
    for key in keys:
        cache.delete(key)


def token_payload(user):
    """Access/refresh plus the same user shape as /auth/users/me/."""
    from core.models import TeamMember
    refresh = RefreshToken.for_user(user)
    role = 'ADMIN' if (user.is_superuser or user.is_staff) else (user.role or 'ATTENDEE')
    team_roles = list(
        TeamMember.objects.filter(user=user, status='ACTIVE').values_list('role', flat=True)
    )
    normalised = ['CO_HOST' if r in ('CO_HOST', 'ORGANIZER_ADMIN') else 'SCANNER' for r in team_roles]
    primary_team_role = 'CO_HOST' if 'CO_HOST' in normalised else ('SCANNER' if normalised else '')
    return {
        'access': str(refresh.access_token),
        'refresh': str(refresh),
        'user': {
            'id': user.id,
            'email': user.email,
            'username': user.username,
            'role': role,
            'team_role': primary_team_role,
            'is_email_verified': bool(user.is_active),
        },
    }


def is_admin_two_factor_required(user):
    is_admin = bool(getattr(user, 'is_staff', False) or getattr(user, 'is_superuser', False) or getattr(user, 'role', '') == 'ADMIN')
    return is_admin and bool(getattr(user, 'two_factor_enabled', True))


def issue_admin_two_factor(user):
    """Generate and email a 6-digit admin login code. Returns True when sent."""
    import secrets
    from datetime import timedelta
    from django.core.mail import send_mail
    from django.conf import settings as dj_settings
    from django.utils import timezone as dj_tz

    code = f"{secrets.randbelow(1000000):06d}"
    user.two_factor_code = code
    user.two_factor_expires_at = dj_tz.now() + timedelta(minutes=10)
    user.save(update_fields=['two_factor_code', 'two_factor_expires_at'])
    try:
        frontend = getattr(dj_settings, 'FRONTEND_URL', 'https://thecirclepass.com').rstrip('/')
        plain = (
            f"Hi {((user.first_name or '').strip() or 'there')},\n\n"
            f"Your CirclePass admin login code is {code}.\n"
            f"It expires in 10 minutes. If you did not try to sign in, change your password straight away.\n\n"
            f"CirclePass Team\n{frontend}"
        )
        html = f"""<div style="font-family:'Roboto',Arial,sans-serif;max-width:520px;margin:0 auto;padding:32px;border:1px solid #e5e7eb;border-radius:14px;">
  <h2 style="color:#111827;margin-top:0;">CirclePass admin sign-in</h2>
  <p style="color:#4b5563;">Use this code to finish signing in. It expires in 10 minutes.</p>
  <div style="font-size:34px;font-weight:800;letter-spacing:8px;color:#5046E5;background:#f5f3ff;border-radius:12px;padding:18px;text-align:center;">{code}</div>
  <p style="color:#6b7280;font-size:13px;margin-top:20px;">If you did not try to sign in, change your password straight away.</p>
</div>"""
        send_mail(
            'Your CirclePass admin login code',
            plain,
            getattr(dj_settings, 'DEFAULT_FROM_EMAIL', 'noreply@thecirclepass.com'),
            [user.email],
            html_message=html,
            fail_silently=True,
        )
        return True
    except Exception:
        logger.exception('Could not send admin 2FA email')
        return False


class AdminTwoFactorVerifyView(APIView):
    """POST /api/auth/jwt/verify-2fa/ {email, code} - finish admin sign-in."""
    permission_classes = [AllowAny]

    def post(self, request):
        from django.utils import timezone as dj_tz
        email = str(request.data.get('email') or '').strip().lower()
        code = str(request.data.get('code') or '').strip()
        if not email or not code:
            return Response({'detail': 'Enter the 6-digit code from your email.'}, status=status.HTTP_400_BAD_REQUEST)
        user = User.objects.filter(email__iexact=email).order_by('id').first()
        if not user or getattr(user, 'is_suspended', False):
            return Response({'detail': 'This code is not valid or has expired.'}, status=status.HTTP_400_BAD_REQUEST)
        if (
            not user.two_factor_code
            or not user.two_factor_expires_at
            or user.two_factor_expires_at < dj_tz.now()
            or str(user.two_factor_code) != code
        ):
            return Response({'detail': 'This code is not valid or has expired.'}, status=status.HTTP_400_BAD_REQUEST)
        user.two_factor_code = ''
        user.two_factor_expires_at = None
        user.save(update_fields=['two_factor_code', 'two_factor_expires_at'])
        return Response(token_payload(user), status=status.HTTP_200_OK)


class EmailLoginView(APIView):
    """POST /api/auth/jwt/create/ - sign in with email and password.

    Amounts of why this replaces the Djoser view are in the module docstring.
    Wording matters here: "Incorrect password" and "no account yet" are very
    different problems, and telling a paying attendee they do not exist is the
    fastest way to lose them.
    """
    permission_classes = [AllowAny]
    throttle_classes = [LoginRateThrottle]

    def post(self, request):
        email = str(request.data.get('email') or '').strip().lower()
        password = request.data.get('password') or ''

        if not email or not password:
            return Response(
                {'detail': 'Enter your email address and password.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        device = _device_key(request)
        keys = _throttle_keys(email, device)
        locked_minutes = _lock_minutes(keys)
        if locked_minutes > 0:
            return Response(
                {
                    'code': 'throttled',
                    'retry_minutes': locked_minutes,
                    'detail': (
                        f'Too many attempts. Try again in {locked_minutes} '
                        f'{"minute" if locked_minutes == 1 else "minutes"} or reset your password.'
                    ),
                },
                status=status.HTTP_429_TOO_MANY_REQUESTS,
            )

        user = User.objects.filter(email__iexact=email).order_by('id').first()

        if not user:
            # Guest checkout leaves a buyer on the order without a login. Telling
            # them to sign up with the same email recovers their tickets, because
            # ticket lists already match on the order's guest email.
            has_tickets = Order.objects.filter(
                guest_email__iexact=email
            ).exclude(status='FAILED').exists()
            details = {
                'code': 'no_account',
                'has_tickets': has_tickets,
                'detail': (
                    'You have tickets under this email, but no CirclePass login yet. '
                    'Create one with the same email and your tickets will appear.'
                    if has_tickets
                    else 'No CirclePass account uses that email. Check the spelling, '
                         'or sign up to create one.'
                ),
            }
            _record_failure(keys)
            return Response(details, status=status.HTTP_400_BAD_REQUEST)

        if getattr(user, 'is_suspended', False):
            return Response(
                {'code': 'suspended', 'detail': 'This account has been suspended. Contact support@thecirclepass.com for help.'},
                status=status.HTTP_403_FORBIDDEN,
            )

        if not user.has_usable_password():
            return Response(
                {
                    'code': 'use_google',
                    'detail': (
                        'This account signs in with Google. Continue with Google, '
                        'or use "Forgot password?" to set a password.'
                    ),
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        if not user.check_password(password):
            _record_failure(keys)
            return Response(
                {
                    'code': 'bad_password',
                    'detail': 'That password is not correct. Try again, or reset it.',
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        _clear_failures(keys)
        if is_admin_two_factor_required(user):
            sent = issue_admin_two_factor(user)
            return Response({
                'two_factor_required': True,
                'email': user.email,
                'code_sent': sent,
                'detail': 'We sent a 6-digit code to your email. Enter it to finish signing in.' if sent else 'We could not send the code email. Check the server mail settings.',
            }, status=status.HTTP_200_OK)
        return Response(token_payload(user), status=status.HTTP_200_OK)
