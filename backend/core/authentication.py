from rest_framework_simplejwt.authentication import JWTAuthentication
from rest_framework_simplejwt.exceptions import AuthenticationFailed, InvalidToken


class AllowInactiveJWTAuthentication(JWTAuthentication):
    """Accept tokens for accounts that have not verified their email yet.

    Part 2 item 1: people can log in and browse while unverified; verification
    is only required before buying tickets or creating an event.
    """

    def get_user(self, validated_token):
        try:
            user_id = validated_token[self.user_id_claim]
        except KeyError:
            raise InvalidToken("Token contained no recognizable user identification")

        try:
            user = self.user_model.objects.get(**{self.user_id_field: user_id})
        except self.user_model.DoesNotExist:
            raise AuthenticationFailed("User not found", code="user_not_found")

        # Deliberately do not reject inactive (unverified) users here.
        return user
