import os
from pathlib import Path
from datetime import timedelta
from corsheaders.defaults import default_headers

BASE_DIR = Path(__file__).resolve().parent.parent

# Load environment variables from .env file if present
try:
    from dotenv import load_dotenv
    load_dotenv(BASE_DIR / '.env', override=False)
except ImportError:
    pass  # python-dotenv not installed; rely on OS environment

SECRET_KEY = os.environ.get('DJANGO_SECRET_KEY') or os.environ.get('SECRET_KEY', 'unsafe-secret')
DEBUG = os.environ.get('DEBUG', 'True') == 'True'
ALLOWED_HOSTS = ['*']

INSTALLED_APPS = [
    'django.contrib.admin',
    'django.contrib.auth',
    'django.contrib.contenttypes',
    'django.contrib.sessions',
    'django.contrib.messages',
    'django.contrib.staticfiles',
    
    # Third-party
    'rest_framework',
    'rest_framework_simplejwt',
    'djoser',
    'social_django',
    'corsheaders',

    # Local apps
    'core',
    'api',
]

MIDDLEWARE = [
    'corsheaders.middleware.CorsMiddleware',
    'django.middleware.security.SecurityMiddleware',
    'django.contrib.sessions.middleware.SessionMiddleware',
    'django.middleware.common.CommonMiddleware',
    'django.middleware.csrf.CsrfViewMiddleware',
    'django.contrib.auth.middleware.AuthenticationMiddleware',
    'django.contrib.messages.middleware.MessageMiddleware',
    'django.middleware.clickjacking.XFrameOptionsMiddleware',
]

ROOT_URLCONF = 'circlepass_backend.urls'

TEMPLATES = [
    {
        'BACKEND': 'django.template.backends.django.DjangoTemplates',
        'DIRS': [BASE_DIR / 'templates'],
        'APP_DIRS': True,
        'OPTIONS': {
            'context_processors': [
                'django.template.context_processors.debug',
                'django.template.context_processors.request',
                'django.contrib.auth.context_processors.auth',
                'django.contrib.messages.context_processors.messages',
            ],
        },
    },
]

WSGI_APPLICATION = 'circlepass_backend.wsgi.application'

DATABASES = {
    'default': {
        'ENGINE': 'django.db.backends.mysql',
        'NAME': os.environ.get('DB_NAME', 'circlepass_db'),
        'USER': os.environ.get('DB_USER', 'circlepass_user'),
        'PASSWORD': os.environ.get('DB_PASSWORD', 'Mr_engineer44'),
        'HOST': os.environ.get('DB_HOST', 'localhost'),
        'PORT': os.environ.get('DB_PORT', '3306'),
        'OPTIONS': {
            'charset': 'utf8mb4',
        },
    }
}

AUTH_USER_MODEL = 'core.User'

AUTH_PASSWORD_VALIDATORS = [
    {'NAME': 'django.contrib.auth.password_validation.UserAttributeSimilarityValidator',},
    {'NAME': 'django.contrib.auth.password_validation.MinimumLengthValidator',},
    {'NAME': 'django.contrib.auth.password_validation.CommonPasswordValidator',},
    {'NAME': 'django.contrib.auth.password_validation.NumericPasswordValidator',},
]

LANGUAGE_CODE = 'en-us'
TIME_ZONE = 'Africa/Lagos'
USE_I18N = True
USE_TZ = True
STATIC_URL = 'static/'
DEFAULT_AUTO_FIELD = 'django.db.models.BigAutoField'

REST_FRAMEWORK = {
    'DEFAULT_AUTHENTICATION_CLASSES': (
        'core.authentication.AllowInactiveJWTAuthentication',
    ),
    'DEFAULT_THROTTLE_RATES': {
        # Per IP. Shared cache keeps this consistent across gunicorn workers.
        'registration': os.environ.get('REGISTRATION_THROTTLE_RATE', '5/hour'),
    },
}

# Shared Redis cache so throttling is enforced across all backend workers
# instead of per process. Falls back to in-memory cache when REDIS_URL is not
# configured (local development).
REDIS_URL = os.environ.get('REDIS_URL', '')
if REDIS_URL:
    CACHES = {
        'default': {
            'BACKEND': 'django.core.cache.backends.redis.RedisCache',
            'LOCATION': REDIS_URL,
        }
    }
else:
    CACHES = {
        'default': {
            'BACKEND': 'django.core.cache.backends.locmem.LocMemCache',
        }
    }

SIMPLE_JWT = {
    'AUTH_HEADER_TYPES': ('Bearer',),
    'ACCESS_TOKEN_LIFETIME': timedelta(days=7),
    'REFRESH_TOKEN_LIFETIME': timedelta(days=30),
}

DJOSER = {
    'LOGIN_FIELD': 'email',
    'USER_CREATE_PASSWORD_RETYPE': False,
    'SEND_ACTIVATION_EMAIL': True,
    'SEND_CONFIRMATION_EMAIL': True,
    'PASSWORD_CHANGED_EMAIL_CONFIRMATION': True,
    'PASSWORD_RESET_CONFIRM_URL': 'reset-password/{uid}/{token}',
    'ACTIVATION_URL': 'verify-email/{uid}/{token}',
    'EMAIL': {
        'activation': 'api.email.CustomActivationEmail',
        'password_reset': 'api.email.CustomPasswordResetEmail',
        'confirmation': 'api.email.CustomConfirmationEmail',
    },
    'SERIALIZERS': {
        'user_create': 'api.serializers.UserCreateSerializer',
        'user': 'api.serializers.UserSerializer',
        'current_user': 'api.serializers.UserSerializer',
    }
}
DOMAIN = os.environ.get('FRONTEND_DOMAIN', 'thecirclepass.com')
SITE_NAME = 'CirclePass'

AUTHENTICATION_BACKENDS = (
    'social_core.backends.google.GoogleOAuth2',
    'django.contrib.auth.backends.ModelBackend',
)

SOCIAL_AUTH_GOOGLE_OAUTH2_KEY = os.environ.get('GOOGLE_CLIENT_ID', 'stub')
SOCIAL_AUTH_GOOGLE_OAUTH2_SECRET = os.environ.get('GOOGLE_CLIENT_SECRET', 'stub')

# Paystack
PAYSTACK_SECRET_KEY = os.environ.get('PAYSTACK_SECRET_KEY', '')
PAYSTACK_PUBLIC_KEY = os.environ.get('PAYSTACK_PUBLIC_KEY', '')
PAYSTACK_CALLBACK_URL = os.environ.get('PAYSTACK_CALLBACK_URL', 'https://thecirclepass.com/payment/callback')

# Nomba (hosted Checkout). Credentials come from the Nomba dashboard.
NOMBA_CLIENT_ID = os.environ.get('NOMBA_CLIENT_ID', '')
NOMBA_CLIENT_SECRET = os.environ.get('NOMBA_CLIENT_SECRET', '')
NOMBA_ACCOUNT_ID = os.environ.get('NOMBA_ACCOUNT_ID', '')
NOMBA_WEBHOOK_SECRET = os.environ.get('NOMBA_WEBHOOK_SECRET', '')
NOMBA_CALLBACK_URL = os.environ.get('NOMBA_CALLBACK_URL', 'https://thecirclepass.com/payment/callback')
NOMBA_SANDBOX = os.environ.get('NOMBA_SANDBOX', 'False').lower() in ('true', '1', 't')

EMAIL_BACKEND = os.environ.get('EMAIL_BACKEND', 'django.core.mail.backends.smtp.EmailBackend')
EMAIL_HOST = os.environ.get('EMAIL_HOST', 'smtp.sendgrid.net')
EMAIL_PORT = int(os.environ.get('EMAIL_PORT', 587))
EMAIL_USE_TLS = os.environ.get('EMAIL_USE_TLS', 'True').lower() in ('true', '1', 't')
EMAIL_USE_SSL = os.environ.get('EMAIL_USE_SSL', 'False').lower() in ('true', '1', 't')
EMAIL_HOST_USER = os.environ.get('EMAIL_HOST_USER') or os.environ.get('EMAIL_USER', 'apikey')
EMAIL_HOST_PASSWORD = os.environ.get('EMAIL_HOST_PASSWORD') or os.environ.get('EMAIL_PASSWORD') or os.environ.get('SENDGRID_API_KEY', '')
DEFAULT_FROM_EMAIL = os.environ.get('DEFAULT_FROM_EMAIL', 'noreply@thecirclepass.com')
NEWSLETTER_FROM_EMAIL = os.environ.get('NEWSLETTER_FROM_EMAIL', 'info@thecirclepass.com')
SERVER_EMAIL = os.environ.get('SERVER_EMAIL', DEFAULT_FROM_EMAIL)
EMAIL_TIMEOUT = int(os.environ.get('EMAIL_TIMEOUT', 15))
FRONTEND_URL = os.environ.get('FRONTEND_URL', 'https://thecirclepass.com')
CORS_ALLOW_ALL_ORIGINS = True
CORS_ALLOW_HEADERS = (*default_headers, 'x-device-id')

MEDIA_URL = '/media/'
MEDIA_ROOT = os.path.join(BASE_DIR, 'media')


AWS_ACCESS_KEY_ID = os.environ.get('AWS_ACCESS_KEY_ID', '')
AWS_SECRET_ACCESS_KEY = os.environ.get('AWS_SECRET_ACCESS_KEY', '')
AWS_STORAGE_BUCKET_NAME = os.environ.get('AWS_STORAGE_BUCKET_NAME', '')
AWS_S3_REGION_NAME = os.environ.get('AWS_S3_REGION_NAME', 'us-east-1')
AWS_CLOUDFRONT_DOMAIN = os.environ.get('AWS_CLOUDFRONT_DOMAIN', '')

# Celery & Redis
CELERY_BROKER_URL = os.environ.get('CELERY_BROKER_URL', 'redis://localhost:6379/0')
CELERY_RESULT_BACKEND = os.environ.get('CELERY_RESULT_BACKEND', 'redis://localhost:6379/0')
CELERY_ACCEPT_CONTENT = ['json']
CELERY_TASK_SERIALIZER = 'json'
CELERY_TIMEZONE = TIME_ZONE

# Periodic safety net: the checkout queues its reminder with a one-hour
# countdown, but beat re-runs the sweep in case a worker lost the task.
CELERY_BEAT_SCHEDULE = {
    'send-checkout-reminders': {
        'task': 'api.tasks.send_checkout_reminder_sweep',
        'schedule': 600.0,
    },
    'rollup-tracking': {
        'task': 'api.tasks.rollup_tracking_events_task',
        'schedule': 900.0,
    },
    'send-due-meeting-links': {
        'task': 'api.tasks.send_due_meeting_links',
        'schedule': 300.0,
    },
    'send-event-reminders': {
        'task': 'api.tasks.send_event_reminders',
        'schedule': 1800.0,
    },
    'send-due-marketing-campaigns': {
        'task': 'api.tasks.send_due_marketing_campaigns',
        'schedule': 300.0,
    },
    'release-promoter-commissions': {
        'task': 'api.tasks.release_promoter_commissions_task',
        'schedule': 900.0,
    },
    'process-promoter-auto-payouts': {
        'task': 'api.tasks.process_promoter_auto_payouts',
        'schedule': 3600.0,
    },
    'check-published-event-checkout': {
        'task': 'api.tasks.check_published_event_checkout',
        'schedule': 3600.0,
    },
    'send-voting-reminders': {
        'task': 'api.tasks.send_voting_reminders',
        'schedule': 1800.0,
    },
    'send-match-meeting-reminders': {
        'task': 'api.tasks.send_match_meeting_reminders',
        'schedule': 300.0,
    },
}

