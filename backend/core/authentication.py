from django.contrib.auth import get_user_model
from rest_framework_simplejwt.authentication import JWTAuthentication
from rest_framework_simplejwt.exceptions import AuthenticationFailed, InvalidToken
from rest_framework_simplejwt.settings import api_settings


class AllowInactiveJWTAuthentication(JWTAuthentication):
    """Accept tokens for accounts that have not verified their email yet.

    Part 2 item 1: people can log in and browse while unverified; verification
    is only required before buying tickets or creating an event.
    """

    def get_user(self, validated_token):
        user_model = get_user_model()
        try:
            user_id = validated_token[api_settings.USER_ID_CLAIM]
        except KeyError:
            raise InvalidToken("Token contained no recognizable user identification")

        try:
            user = user_model.objects.get(**{api_settings.USER_ID_FIELD: user_id})
        except user_model.DoesNotExist:
            raise AuthenticationFailed("User not found", code="user_not_found")

        # Deliberately do not reject inactive (unverified) users here.
        return user
