"""Circle AI endpoints (Step 10)."""
import logging

from rest_framework import status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from core.models import CircleAIAction, CircleAIConversation, CircleAIMessage, Event, PlatformSetting
from core.utils import circle_ai as ai

logger = logging.getLogger(__name__)


def _visitor_id(request):
    raw = ''
    try:
        raw = str(request.data.get('visitor_id') or '') if hasattr(request, 'data') else ''
    except Exception:
        raw = ''
    if not raw:
        raw = str(request.query_params.get('visitor_id') or '')
    clean = ''.join(ch for ch in raw if ch.isalnum() or ch in '-_')[:64]
    if clean:
        return clean
    if not request.session.session_key:
        request.session.save()
    return request.session.session_key


def _session_key(request):
    return _visitor_id(request)


def _chat_owner_q(request):
    user = request.user if getattr(request, 'user', None) and request.user.is_authenticated else None
    if user:
        return {'user': user}
    return {'user__isnull': True, 'session_key': _visitor_id(request)}


def _get_chat(request, chat_id):
    return CircleAIConversation.objects.filter(pk=chat_id, **_chat_owner_q(request)).first()


def _action_owner_q(request):
    user = request.user if getattr(request, 'user', None) and request.user.is_authenticated else None
    if user:
        return {'user': user}
    return {'user__isnull': True, 'session_key': _visitor_id(request)}


def _chat_payload(conversation, include_messages=True):
    data = {
        'id': conversation.id,
        'context': conversation.context,
        'title': conversation.title,
        'event_id': conversation.event_id,
        'created_at': conversation.created_at,
        'updated_at': conversation.updated_at,
    }
    if include_messages:
        actions = {a.id: a for a in CircleAIAction.objects.filter(conversation=conversation)}
        messages = list(CircleAIMessage.objects.filter(conversation=conversation).order_by('created_at', 'id'))
        data['messages'] = [ai.message_public(m, actions) for m in messages]
    return data


class AIConfigView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        cfg = ai.ai_config()
        user = request.user if getattr(request, 'user', None) and request.user.is_authenticated else None
        can_org = ai.can_use_organiser_ai(user) if user else False
        return Response({
            **cfg,
            'can_organiser': can_org,
            'public_groups': ai.tool_groups('PUBLIC'),
            'organiser_groups': ai.tool_groups('ORGANISER') if can_org else [],
            'suggestions': {
                'PUBLIC': [
                    'What events are happening soon?',
                    'Show me free events this weekend',
                    'What are my tickets?',
                    'Help me find something to do',
                ],
                'ORGANISER': [
                    'What can you do for me?',
                    'How are my sales?',
                    'Create an event for me',
                    'What should I do today?',
                ],
            },
            'notice': 'Circle AI can make mistakes. Check before you approve.',
        })


class AIChatListView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        cfg = ai.ai_config()
        if not cfg['ready']:
            return Response({'detail': 'Circle AI is not available right now.', 'config': cfg}, status=503)
        context = str(request.query_params.get('context') or 'PUBLIC').upper()
        if context not in ('PUBLIC', 'ORGANISER'):
            context = 'PUBLIC'
        qs = CircleAIConversation.objects.filter(context=context, **_chat_owner_q(request))
        rows = [
            {
                'id': c.id, 'context': c.context, 'title': c.title or 'New chat',
                'event_id': c.event_id, 'updated_at': c.updated_at,
            }
            for c in qs[:30]
        ]
        return Response({'results': rows, 'config': cfg})

    def post(self, request):
        cfg = ai.ai_config()
        if not cfg['ready']:
            return Response({'detail': 'Circle AI is not switched on yet.', 'config': cfg}, status=503)
        context = str(request.data.get('context') or 'PUBLIC').upper()
        if context not in ('PUBLIC', 'ORGANISER'):
            context = 'PUBLIC'
        user = request.user if getattr(request, 'user', None) and request.user.is_authenticated else None
        event = None
        if context == 'ORGANISER':
            if not ai.can_use_organiser_ai(user):
                return Response({'detail': 'Only an organiser or co-host account can use organiser Circle AI.'}, status=403)
            event_id = request.data.get('event_id')
            if event_id not in (None, ''):
                event = ai._manageable_events(user).filter(pk=event_id).first()
                if not event:
                    return Response({'detail': 'That event is not one you can manage.'}, status=404)
        title = str(request.data.get('title') or '').strip()[:180]
        conversation = CircleAIConversation.objects.create(
            user=user,
            session_key='' if user else _session_key(request),
            context=context,
            event=event,
            title=title,
        )
        return Response(_chat_payload(conversation), status=201)


class AIChatDetailView(APIView):
    permission_classes = [AllowAny]

    def get(self, request, pk):
        conversation = _get_chat(request, pk)
        if not conversation:
            return Response({'detail': 'Chat not found.'}, status=404)
        return Response({
            'conversation': _chat_payload(conversation),
            'config': ai.ai_config(),
        })

    def patch(self, request, pk):
        conversation = _get_chat(request, pk)
        if not conversation:
            return Response({'detail': 'Chat not found.'}, status=404)
        if 'title' in request.data:
            conversation.title = str(request.data.get('title') or '').strip()[:180]
        if conversation.context == 'ORGANISER' and 'event_id' in request.data:
            user = request.user if getattr(request.user, 'is_authenticated', False) else None
            raw = request.data.get('event_id')
            if raw in (None, '', 0, '0'):
                conversation.event = None
            else:
                event = ai._manageable_events(user).filter(pk=raw).first() if user else None
                if not event:
                    return Response({'detail': 'That event is not one you can manage.'}, status=404)
                conversation.event = event
        conversation.save()
        return Response(_chat_payload(conversation))

    def delete(self, request, pk):
        conversation = _get_chat(request, pk)
        if not conversation:
            return Response({'detail': 'Chat not found.'}, status=404)
        conversation.delete()
        return Response(status=204)


class AIChatMessageView(APIView):
    permission_classes = [AllowAny]

    def post(self, request, pk):
        conversation = _get_chat(request, pk)
        if not conversation:
            return Response({'detail': 'Chat not found.'}, status=404)
        cfg = ai.ai_config()
        if not cfg['ready']:
            return Response({'detail': 'Circle AI is not switched on yet.', 'config': cfg}, status=503)
        content = str(request.data.get('content') or '').strip()
        if not content:
            return Response({'detail': 'Type a message first.'}, status=400)
        if len(content) > 4000:
            return Response({'detail': 'That message is too long. Keep it under 4000 characters.'}, status=400)

        user = request.user if getattr(request, 'user', None) and request.user.is_authenticated else None
        ctx = {'user': user, 'context': conversation.context, 'event': conversation.event}

        if conversation.context == 'ORGANISER':
            if not ai.can_use_organiser_ai(user):
                return Response({'detail': 'Only an organiser or co-host account can use organiser Circle AI.'}, status=403)
            requested_event = request.data.get('event_id')
            if requested_event not in (None, ''):
                event = ai._manageable_events(user).filter(pk=requested_event).first()
                if not event:
                    return Response({'detail': 'That event is not one you can manage.'}, status=404)
                ctx['event'] = event
                if conversation.event_id != event.id:
                    conversation.event = event

        attachment_name = str(request.data.get('attachment_name') or '').strip()[:255]
        attachment_url = str(request.data.get('attachment_url') or '').strip()[:600]
        attachment_text = str(request.data.get('attachment_text') or '').strip()
        if attachment_url:
            ctx['attachment_url'] = attachment_url
            ctx['attachment_name'] = attachment_name
        if attachment_text:
            ctx['attachment_text'] = attachment_text[:12000]

        user_msg = CircleAIMessage.objects.create(
            conversation=conversation, role='USER', content=content,
            attachment_name=attachment_name,
        )
        if not conversation.title:
            conversation.title = content[:80]
            conversation.save(update_fields=['title', 'updated_at'])
        try:
            assistant_msg = ai.run_chat(conversation, content, ctx, request)
        except ai.AIUnavailable as exc:
            assistant_msg = CircleAIMessage.objects.create(
                conversation=conversation, role='ASSISTANT', content=str(exc),
            )
        except Exception:
            logger.exception('Circle AI chat failed')
            assistant_msg = CircleAIMessage.objects.create(
                conversation=conversation, role='ASSISTANT',
                content='Something went wrong there. Try again, or use the normal screen.',
            )
        conversation.refresh_from_db()
        actions = {a.id: a for a in CircleAIAction.objects.filter(conversation=conversation)}
        return Response({
            'conversation': {'id': conversation.id, 'title': conversation.title, 'event_id': conversation.event_id},
            'user_message': ai.message_public(user_msg, actions),
            'message': ai.message_public(assistant_msg, actions),
        })


class AIActionApproveView(APIView):
    permission_classes = [AllowAny]

    def post(self, request, pk):
        action = CircleAIAction.objects.filter(pk=pk, **_action_owner_q(request)).first()
        if not action:
            return Response({'detail': 'Card not found.'}, status=404)
        payload = request.data.get('payload') if isinstance(request.data.get('payload'), dict) else {}
        try:
            ai.approve_action(action, payload, request)
        except ai.ToolError as exc:
            return Response({'detail': str(exc), 'action': ai.action_public(action)}, status=400)
        return Response({'action': ai.action_public(action)})


class AIActionRejectView(APIView):
    permission_classes = [AllowAny]

    def post(self, request, pk):
        action = CircleAIAction.objects.filter(pk=pk, **_action_owner_q(request)).first()
        if not action:
            return Response({'detail': 'Card not found.'}, status=404)
        if action.status != 'PENDING':
            return Response({'detail': 'This card was already handled.'}, status=400)
        action.status = 'REJECTED'
        action.save(update_fields=['status', 'updated_at'])
        return Response({'action': ai.action_public(action)})


class AIActionListView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        context = str(request.query_params.get('context') or '').upper()
        qs = CircleAIAction.objects.filter(user=request.user)
        if context in ('PUBLIC', 'ORGANISER'):
            qs = qs.filter(context=context)
        rows = [ai.action_public(a) for a in qs.order_by('-created_at')[:50]]
        return Response({'results': rows})


class AIAdminConfigView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        from api.permissions import is_admin_user
        if not is_admin_user(request.user):
            return Response({'detail': 'Admin access required.'}, status=403)
        setting = PlatformSetting.get_solo()
        cfg = ai.ai_config(setting)
        return Response({**cfg, 'model': ai.ai_model_name() if cfg['available'] else '', 'circle_ai_enabled': bool(setting.circle_ai_enabled)})
