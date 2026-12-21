from rest_framework import permissions

class IsAdmin(permissions.BasePermission):
    def has_permission(self, request, view):
        if not request.user or not request.user.is_authenticated:
            return False
        return request.user.role == 'ADMIN' or request.user.is_staff or request.user.is_superuser

class IsOrganizer(permissions.BasePermission):
    def has_permission(self, request, view):
        return request.user and request.user.is_authenticated and request.user.role in ['ORGANIZER', 'ADMIN']

class IsAttendee(permissions.BasePermission):
    def has_permission(self, request, view):
        return request.user and request.user.is_authenticated and request.user.role == 'ATTENDEE'

class IsOrganizerOrAdmin(permissions.BasePermission):
    def has_permission(self, request, view):
        if not request.user or not request.user.is_authenticated:
            return False
        if request.user.role in ['ORGANIZER', 'ADMIN']:
            return True
        from core.models import TeamMember
        return TeamMember.objects.filter(
            user=request.user, status='ACTIVE',
            role__in=['CO_HOST', 'ORGANIZER_ADMIN'],
        ).exists()


class IsOrganizerOwnerOrAdmin(permissions.BasePermission):
    """Account owner or admin only: wallet, payouts and bank details."""
    def has_permission(self, request, view):
        return request.user and request.user.is_authenticated and request.user.role in ['ORGANIZER', 'ADMIN']

class IsOrganizerOrTeamMember(permissions.BasePermission):
    def has_permission(self, request, view):
        if not request.user or not request.user.is_authenticated:
            return False
        if request.user.role in ['ORGANIZER', 'ADMIN']:
            return True
        # Check if the user is a team member for any organizer
        from core.models import TeamMember
        return TeamMember.objects.filter(user=request.user, status='ACTIVE').exists()


def is_admin_user(user):
    """True for super admins (role ADMIN or Django staff/superuser)."""
    return bool(
        user
        and user.is_authenticated
        and (
            getattr(user, 'role', '') == 'ADMIN'
            or getattr(user, 'is_staff', False)
            or getattr(user, 'is_superuser', False)
        )
    )


def user_can_manage_event(user, event):
    """
    True if user has permission to manage an organizer event:
      - Event owner (event.organizer.user_id == user.id)
      - Active Team Member with management privileges

    Admin status does NOT grant organizer-side management. Super admins run the
    platform from the admin area (/api/admin/*), which has its own access
    checks, and must not be able to edit another organizer's event details,
    discounts, referrals, announcements, waitlist or analytics from the
    organizer workspace.
    """
    if not user or not user.is_authenticated:
        return False
    organizer = getattr(event, 'organizer', None)
    if organizer is not None and getattr(organizer, 'user_id', None) == user.id:
        return True
    try:
        from core.models import TeamMember
        from django.db.models import Q
        return TeamMember.objects.filter(
            organizer=organizer,
            user=user,
            status='ACTIVE',
            role__in=['CO_HOST', 'ORGANIZER_ADMIN'],
        ).filter(Q(event=event) | Q(event__isnull=True)).exists()
    except Exception:
        return False


def user_is_event_owner(user, event):
    """The account holder is the only Owner; co-hosts are not owners."""
    if not user or not user.is_authenticated or event is None:
        return False
    organizer = getattr(event, 'organizer', None)
    return bool(organizer is not None and organizer.user_id == user.id)


def user_can_scan_event(user, event):
    """Owner, co-host or an active scanner assigned to the event (or all events)."""
    if not user or not user.is_authenticated or event is None:
        return False
    organizer = getattr(event, 'organizer', None)
    if organizer is not None and organizer.user_id == user.id:
        return True
    try:
        from core.models import TeamMember
        from django.db.models import Q
        return TeamMember.objects.filter(
            organizer=organizer,
            user=user,
            status='ACTIVE',
            role__in=['CO_HOST', 'SCANNER', 'ORGANIZER_ADMIN', 'SCANNER_STAFF'],
        ).filter(Q(event=event) | Q(event__isnull=True)).exists()
    except Exception:
        return False


def user_can_view_ticket(user, ticket):
    """
    A digital pass may be read by:
      - an admin (any ticket)
      - the organizer who owns the event
      - the buyer: the account behind the order's attendee, or the account
        whose email matches the guest email the order was placed with
      - the attendee the ticket was issued to (its own attendee email)

    Everyone else, including anyone who merely has the shareable link, is
    denied.
    """
    if not user or not user.is_authenticated:
        return False

    if is_admin_user(user):
        return True

    order = getattr(ticket, 'order', None)
    if order is None:
        return False

    # Organizer of the event this ticket belongs to.
    organizer = getattr(getattr(order, 'event', None), 'organizer', None)
    if organizer is not None and organizer.user_id == user.id:
        return True

    # Buyer with an account.
    attendee = getattr(order, 'attendee', None)
    if attendee is not None and attendee.user_id and attendee.user_id == user.id:
        return True

    # Guest checkout: the buyer is identified by the email on the order.
    user_email = (getattr(user, 'email', '') or '').strip().lower()
    if user_email:
        guest_email = (getattr(order, 'guest_email', '') or '').strip().lower()
        if guest_email and guest_email == user_email:
            return True
        attendee_user = getattr(attendee, 'user', None) if attendee is not None else None
        attendee_email = (getattr(attendee_user, 'email', '') or '').strip().lower()
        if attendee_email and attendee_email == user_email:
            return True

        # The person the ticket was issued to (buying for someone else).
        ticket_email = (getattr(ticket, 'attendee_email', '') or '').strip().lower()
        if ticket_email and ticket_email == user_email:
            return True

    return False


