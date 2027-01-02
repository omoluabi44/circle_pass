"""Event gallery endpoints (Part 3 item 50)."""
import io
import urllib.request
import zipfile
from datetime import timedelta

from django.http import HttpResponse
from django.utils import timezone
from rest_framework import status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from core.models import Event, EventGalleryItem, EventGalleryLink, Notification, Order, TeamMember, Ticket
from .permissions import IsAdmin, is_admin_user


def _can_manage_event(user, event):
    if not user or not getattr(user, 'is_authenticated', False):
        return False
    if is_admin_user(user):
        return True
    if event.organizer_id and event.organizer.user_id == user.id:
        return True
    return TeamMember.objects.filter(
        user=user, organizer=event.organizer, status='ACTIVE'
    ).filter(
        __import__('django.db.models', fromlist=['Q']).Q(event=event) |
        __import__('django.db.models', fromlist=['Q']).Q(event__isnull=True)
    ).exists()


def _serialize(item, include_private=False):
    data = {
        'id': item.id,
        'event_id': item.event_id,
        'uploader_name': item.uploader_name,
        'media_url': item.media_url,
        'thumbnail_url': item.thumbnail_url,
        'media_type': item.media_type,
        'caption': item.caption,
        'status': item.status,
        'is_reported': item.is_reported,
        'created_at': item.created_at,
        'approved_at': item.approved_at,
    }
    if include_private:
        data['uploader_email'] = item.uploader_email
        data['report_reason'] = item.report_reason
    return data


def _serialize_link(link):
    return {
        'id': link.id,
        'title': link.title,
        'url': link.url,
        'created_at': link.created_at,
    }


def _gallery_deadline(event):
    base = event.end_time or event.start_time
    if base:
        deadline = base + timedelta(days=7)
    else:
        deadline = timezone.now() + timedelta(days=7)
    if event.gallery_extends_until and event.gallery_extends_until > deadline:
        deadline = event.gallery_extends_until
    return deadline


def _is_attendee(event, email, user=None):
    email = (email or '').strip().lower()
    if not email and user is not None and getattr(user, 'email', ''):
        email = user.email.strip().lower()
    if not email:
        return False
    if Ticket.objects.filter(ticket_type__event=event, attendee_email__iexact=email).exclude(status='INVALIDATED').exists():
        return True
    if Ticket.objects.filter(ticket_type__event=event, order__attendee__user__email__iexact=email).exists():
        return True
    if Order.objects.filter(event=event, guest_email__iexact=email).exclude(status__in=['FAILED', 'CANCELLED']).exists():
        return True
    if user is not None and getattr(user, 'is_authenticated', False):
        if Ticket.objects.filter(ticket_type__event=event, order__attendee__user=user).exists():
            return True
        if Order.objects.filter(event=event, attendee__user=user).exclude(status__in=['FAILED', 'CANCELLED']).exists():
            return True
    return False


class EventGalleryView(APIView):
    """GET approved gallery for an event; POST upload a photo/video for approval."""
    permission_classes = [AllowAny]

    def get(self, request, event_id):
        event = Event.objects.filter(pk=event_id).first()
        if not event:
            return Response({'detail': 'Event not found.'}, status=404)
        qs = EventGalleryItem.objects.filter(event=event, status='APPROVED').order_by('-approved_at', '-id')
        items = [_serialize(i) for i in qs]
        links = [_serialize_link(l) for l in EventGalleryLink.objects.filter(event=event)]
        return Response({
            'event_id': event.id,
            'event_slug': event.slug,
            'event_title': event.title,
            'is_open': timezone.now() <= _gallery_deadline(event),
            'deadline': _gallery_deadline(event),
            'can_upload': timezone.now() <= _gallery_deadline(event),
            'count': len(items),
            'items': items,
            'external_links': links,
        })

    def post(self, request, event_id):
        event = Event.objects.select_related('organizer__user').filter(pk=event_id).first()
        user = request.user if getattr(request.user, 'is_authenticated', False) else None
        is_admin = bool(user and is_admin_user(user))
        if not event or (not is_admin and event.status not in ('PUBLISHED', 'LIVE', 'COMPLETED')):
            return Response({'detail': 'Event not found.'}, status=404)
        if not is_admin:
            if timezone.now() > _gallery_deadline(event):
                return Response({'detail': 'The gallery for this event is closed.'}, status=400)
            if event.start_time and timezone.now() < event.start_time - timedelta(days=1):
                return Response({'detail': 'The gallery opens when the event starts.'}, status=400)

        email = (request.data.get('uploader_email') or (user.email if user else '') or '').strip().lower()
        name = ' '.join((request.data.get('uploader_name') or (user.get_full_name() if user else '') or '').split()).strip()
        if not is_admin:
            if not email or '@' not in email:
                return Response({'detail': 'Enter the email you used for your ticket.'}, status=400)
            if not _is_attendee(event, email, user) and not _can_manage_event(user, event):
                return Response({'detail': 'Only attendees with a ticket for this event can add to the gallery.'}, status=403)
        else:
            email = email or (getattr(user, 'email', '') or '') or 'admin@thecirclepass.com'
            name = name or (user.get_full_name() or 'CirclePass Team')

        media_url = str(request.data.get('media_url') or '').strip()
        if not media_url.startswith(('http://', 'https://')):
            return Response({'detail': 'Upload a valid photo or video first.'}, status=400)
        media_type = str(request.data.get('media_type') or 'IMAGE').upper()
        if media_type not in ('IMAGE', 'VIDEO'):
            media_type = 'IMAGE'
        caption = ' '.join(str(request.data.get('caption') or '').split()).strip()[:300]
        item = EventGalleryItem.objects.create(
            event=event,
            uploader_user=user,
            uploader_name=(name or email.split('@')[0])[:150],
            uploader_email=email[:254],
            media_url=media_url[:600],
            thumbnail_url=str(request.data.get('thumbnail_url') or '').strip()[:600],
            media_type=media_type,
            caption=caption,
            status='APPROVED' if is_admin else 'PENDING',
            approved_at=timezone.now() if is_admin else None,
        )
        if is_admin:
            try:
                from core.utils.score import award_gallery_points
                award_gallery_points(item)
            except Exception:
                pass
            try:
                if event.organizer_id and event.organizer.user_id:
                    Notification.objects.create(
                        user=event.organizer.user,
                        type='EVENT',
                        title=f'CirclePass added media to {event.title} gallery',
                        message=(
                            f'The CirclePass team added a new {"video" if media_type == "VIDEO" else "photo"} '
                            f'to the gallery for {event.title}. It is live on the event page now.'
                        ),
                    )
            except Exception:
                pass
            try:
                from core.utils.audit import log_audit
                log_audit(user, action='gallery.admin_upload', entity_type='EventGalleryItem', entity_id=item.id,
                          summary=f'Admin added {media_type.lower()} to gallery for event {event.id}', request=request)
            except Exception:
                pass
        return Response({
            'detail': 'Added to the gallery and published.' if is_admin else 'Thanks! Your upload will appear once the organiser approves it.',
            'item': _serialize(item),
        }, status=201)


class EventGalleryQueueView(APIView):
    """GET all gallery uploads for managers; POST {action: approve_all}."""
    permission_classes = [AllowAny]

    def _event(self, request, event_id):
        event = Event.objects.select_related('organizer__user').filter(pk=event_id).first()
        if not event:
            return None, Response({'detail': 'Event not found.'}, status=404)
        if not _can_manage_event(request.user, event):
            return None, Response({'detail': 'You do not have permission for this event.'}, status=403)
        return event, None

    def get(self, request, event_id):
        event, err = self._event(request, event_id)
        if err:
            return err
        qs = EventGalleryItem.objects.filter(event=event).order_by('-created_at', '-id')
        counts = {
            'pending': qs.filter(status='PENDING').count(),
            'approved': qs.filter(status='APPROVED').count(),
            'rejected': qs.filter(status='REJECTED').count(),
            'reported': qs.filter(is_reported=True).count(),
        }
        links = [_serialize_link(l) for l in EventGalleryLink.objects.filter(event=event)]
        return Response({
            'event': {'id': event.id, 'title': event.title, 'slug': event.slug},
            'deadline': _gallery_deadline(event),
            'gallery_extends_until': event.gallery_extends_until,
            'counts': counts,
            'items': [_serialize(i, include_private=True) for i in qs],
            'external_links': links,
        })

    def post(self, request, event_id):
        event, err = self._event(request, event_id)
        if err:
            return err
        action = str(request.data.get('action') or '').lower()
        if action == 'approve_all':
            updated = EventGalleryItem.objects.filter(event=event, status='PENDING').update(
                status='APPROVED', approved_at=timezone.now()
            )
            return Response({'detail': f'Approved {updated} upload(s).', 'updated': updated})
        if action == 'extend':
            try:
                days = max(1, min(30, int(request.data.get('days') or 7)))
            except Exception:
                days = 7
            current = _gallery_deadline(event)
            base = current if current > timezone.now() else timezone.now()
            event.gallery_extends_until = base + timedelta(days=days)
            event.save(update_fields=['gallery_extends_until'])
            return Response({'detail': f'Gallery extended by {days} day(s).', 'deadline': event.gallery_extends_until})
        return Response({'detail': 'Unknown action.'}, status=400)


class EventGalleryModerateView(APIView):
    """POST approve/reject, DELETE remove one gallery item (managers)."""
    permission_classes = [AllowAny]

    def _get(self, request, event_id, pk):
        event = Event.objects.select_related('organizer__user').filter(pk=event_id).first()
        if not event:
            return None, None, Response({'detail': 'Event not found.'}, status=404)
        if not _can_manage_event(request.user, event):
            return None, None, Response({'detail': 'You do not have permission for this event.'}, status=403)
        item = EventGalleryItem.objects.filter(pk=pk, event=event).first()
        if not item:
            return None, None, Response({'detail': 'Upload not found.'}, status=404)
        return event, item, None

    def post(self, request, event_id, pk):
        event, item, err = self._get(request, event_id, pk)
        if err:
            return err
        action = str(request.data.get('action') or '').lower()
        if action == 'approve':
            item.status = 'APPROVED'
            item.approved_at = timezone.now()
            item.save(update_fields=['status', 'approved_at'])
            try:
                from core.utils.score import award_gallery_points
                award_gallery_points(item)
            except Exception:
                pass
            return Response({'detail': 'Upload approved.', 'item': _serialize(item, True)})
        if action == 'reject':
            item.status = 'REJECTED'
            item.save(update_fields=['status'])
            return Response({'detail': 'Upload rejected.', 'item': _serialize(item, True)})
        return Response({'detail': 'Unknown action.'}, status=400)

    def delete(self, request, event_id, pk):
        event, item, err = self._get(request, event_id, pk)
        if err:
            return err
        item.delete()
        return Response({'detail': 'Upload removed.', 'deleted': True})


class EventGalleryReportView(APIView):
    """POST /api/gallery/<pk>/report/ {reason} - anyone can report an upload."""
    permission_classes = [AllowAny]

    def post(self, request, pk):
        item = EventGalleryItem.objects.filter(pk=pk, status='APPROVED').first()
        if not item:
            return Response({'detail': 'Upload not found.'}, status=404)
        reason = ' '.join(str(request.data.get('reason') or '').split()).strip()[:500]
        item.is_reported = True
        item.report_reason = reason or 'Reported by a visitor'
        item.save(update_fields=['is_reported', 'report_reason'])
        return Response({'detail': 'Thanks. We will review this upload.'})


class EventGalleryDownloadView(APIView):
    """GET /api/events/<id>/gallery/download/ - zip all approved media (public gallery download)."""
    permission_classes = [AllowAny]

    def get(self, request, event_id):
        event = Event.objects.select_related('organizer__user').filter(pk=event_id).first()
        if not event:
            return Response({'detail': 'Event not found.'}, status=404)
        if (event.visibility or 'PUBLIC').upper() == 'PRIVATE':
            # Private events are only downloadable by managers or guests with the private code.
            code = (request.query_params.get('access') or request.headers.get('X-Event-Access') or '').strip()
            if not _can_manage_event(request.user, event) and not (code and code == (event.private_code or '')):
                return Response({'detail': 'You do not have permission for this event.'}, status=403)
        items = list(EventGalleryItem.objects.filter(event=event, status='APPROVED').order_by('id'))
        if not items:
            return Response({'detail': 'No approved uploads to download yet.'}, status=400)
        buffer = io.BytesIO()
        with zipfile.ZipFile(buffer, 'w', zipfile.ZIP_DEFLATED) as zf:
            for idx, item in enumerate(items, start=1):
                try:
                    req = urllib.request.Request(item.media_url, headers={'User-Agent': 'CirclePassGallery/1.0'})
                    with urllib.request.urlopen(req, timeout=20) as resp:
                        content = resp.read()
                    ext = '.mp4' if item.media_type == 'VIDEO' else '.jpg'
                    url_path = item.media_url.split('?')[0]
                    if '.' in url_path.split('/')[-1]:
                        ext = '.' + url_path.split('.')[-1][:5]
                    safe_name = (item.uploader_name or f'guest-{idx}').replace(' ', '-').lower()
                    zf.writestr(f'{idx:03d}-{safe_name}{ext}', content)
                except Exception:
                    continue
        buffer.seek(0)
        response = HttpResponse(buffer.getvalue(), content_type='application/zip')
        filename = f"{(event.slug or 'event')}-gallery.zip"
        response['Content-Disposition'] = f'attachment; filename="{filename}"'
        return response


class AdminReportedGalleryView(APIView):
    """GET reported gallery items across all events; POST {id} to remove one."""
    permission_classes = [IsAdmin]

    def get(self, request):
        items = EventGalleryItem.objects.filter(is_reported=True).select_related('event').order_by('-created_at')[:200]
        return Response([
            {
                **_serialize(i, include_private=True),
                'event_title': i.event.title if i.event_id else '',
            }
            for i in items
        ])

    def post(self, request):
        role = getattr(request.user, 'admin_role', 'SUPER_ADMIN') or 'SUPER_ADMIN'
        if role not in ('SUPER_ADMIN', 'CONTENT'):
            return Response({'detail': 'Your admin role cannot moderate the gallery.'}, status=403)
        item_id = request.data.get('id')
        item = EventGalleryItem.objects.filter(pk=item_id).first()
        if not item:
            return Response({'detail': 'Upload not found.'}, status=404)
        from core.utils.audit import log_audit
        log_audit(request.user, action='gallery.remove', entity_type='EventGalleryItem', entity_id=item.id,
                  summary=f'Removed reported gallery upload from event {item.event_id}', request=request)
        item.delete()
        return Response({'deleted': True})


class EventGalleryLinksView(APIView):
    """GET/POST/DELETE outside album links for an event gallery (managers)."""

    permission_classes = [AllowAny]

    def _event(self, request, event_id):
        event = Event.objects.select_related('organizer__user').filter(pk=event_id).first()
        if not event:
            return None, Response({'detail': 'Event not found.'}, status=404)
        if not _can_manage_event(request.user, event):
            return None, Response({'detail': 'You do not have permission for this event.'}, status=403)
        return event, None

    def get(self, request, event_id):
        event, err = self._event(request, event_id)
        if err:
            return err
        return Response([_serialize_link(l) for l in EventGalleryLink.objects.filter(event=event)])

    def post(self, request, event_id):
        event, err = self._event(request, event_id)
        if err:
            return err
        title = ' '.join(str(request.data.get('title') or '').split()).strip()[:150]
        url = str(request.data.get('url') or '').strip()
        if not title:
            return Response({'detail': 'Enter a title for this album.'}, status=400)
        if not url.startswith(('http://', 'https://')):
            return Response({'detail': 'Enter a valid album link starting with http:// or https://.'}, status=400)
        if EventGalleryLink.objects.filter(event=event).count() >= 20:
            return Response({'detail': 'You can add up to 20 album links.'}, status=400)
        link = EventGalleryLink.objects.create(event=event, title=title, url=url[:600])
        try:
            from core.utils.audit import log_audit
            log_audit(request.user, action='gallery.link_added', entity_type='EventGalleryLink', entity_id=link.id,
                      summary=f'Added outside album link "{title}" for event {event.id}', request=request)
        except Exception:
            pass
        return Response(_serialize_link(link), status=201)

    def delete(self, request, event_id):
        event, err = self._event(request, event_id)
        if err:
            return err
        link_id = request.data.get('id') or request.query_params.get('id')
        link = EventGalleryLink.objects.filter(event=event, pk=link_id).first()
        if not link:
            return Response({'detail': 'Album link not found.'}, status=404)
        link.delete()
        return Response({'deleted': True})


class AdminGalleryEventsView(APIView):
    """GET /api/admin/gallery/events/ - event choices for admin gallery uploads."""

    permission_classes = [IsAdmin]

    def get(self, request):
        role = getattr(request.user, 'admin_role', 'SUPER_ADMIN') or 'SUPER_ADMIN'
        if role not in ('SUPER_ADMIN', 'CONTENT'):
            return Response({'detail': 'Your admin role cannot add gallery media.'}, status=403)
        events = Event.objects.all().order_by('-created_at')[:300]
        return Response([
            {'id': e.id, 'title': e.title, 'slug': e.slug, 'status': e.status}
            for e in events
        ])
