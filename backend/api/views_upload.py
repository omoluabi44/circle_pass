import mimetypes
import os
import uuid
import boto3
from botocore.config import Config
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework.permissions import IsAuthenticated, AllowAny
from rest_framework import status
from rest_framework.parsers import MultiPartParser, FormParser
from django.conf import settings
from django.core.files.storage import default_storage
from django.core.files.base import ContentFile

UPLOAD_MIME_BY_EXTENSION = {
    'jpg': 'image/jpeg',
    'jpeg': 'image/jpeg',
    'png': 'image/png',
    'webp': 'image/webp',
    'gif': 'image/gif',
    'avif': 'image/avif',
    'heic': 'image/heic',
    'heif': 'image/heif',
    'svg': 'image/svg+xml',
    'mp4': 'video/mp4',
    'mov': 'video/quicktime',
    'webm': 'video/webm',
}


class PresignedUrlView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        filename = str(request.data.get('filename') or '').strip()
        file_type = str(request.data.get('file_type') or '').strip().lower()

        if not filename:
            return Response({'error': 'filename and file_type are required'}, status=status.HTTP_400_BAD_REQUEST)

        # Some mobile/Windows browsers leave File.type empty (e.g. HEIC/AVIF
        # files without a registered MIME type). Infer it from the filename so
        # the presigned PUT and S3 Content-Type still work.
        if not file_type:
            ext = filename.rsplit('.', 1)[-1].lower() if '.' in filename else ''
            file_type = (
                UPLOAD_MIME_BY_EXTENSION.get(ext)
                or mimetypes.guess_type(filename)[0]
                or 'application/octet-stream'
            )

        bucket_name = getattr(settings, 'AWS_STORAGE_BUCKET_NAME', '')
        region = getattr(settings, 'AWS_S3_REGION_NAME', 'us-east-1')
        
        if not bucket_name:
            return Response({'error': 'AWS_STORAGE_BUCKET_NAME is not configured'}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

        # Generate a unique key for the file
        ext = filename.split('.')[-1] if '.' in filename else ''
        unique_filename = f"{uuid.uuid4().hex}.{ext}" if ext else uuid.uuid4().hex
        
        # Determine a prefix based on the user's role or request data if needed, defaulting to uploads
        # E.g. event_covers/ or organizer_logos/
        folder = request.data.get('folder', 'uploads')
        if folder not in ['event_covers', 'organizer_logos', 'lineup_photos', 'gallery_media', 'newsletter']:
            folder = 'uploads'
            
        object_key = f"{folder}/{unique_filename}"

        s3_client = boto3.client(
            's3',
            aws_access_key_id=getattr(settings, 'AWS_ACCESS_KEY_ID', ''),
            aws_secret_access_key=getattr(settings, 'AWS_SECRET_ACCESS_KEY', ''),
            region_name=region,
            config=Config(signature_version='s3v4')
        )

        try:
            # Generate the presigned URL for PUT requests
            upload_url = s3_client.generate_presigned_url(
                'put_object',
                Params={
                    'Bucket': bucket_name,
                    'Key': object_key,
                    'ContentType': file_type
                },
                ExpiresIn=3600 # 1 hour
            )
            
            # Construct the final public URL to be saved in DB
            cloudfront_domain = getattr(settings, 'AWS_CLOUDFRONT_DOMAIN', '')
            if cloudfront_domain:
                # Remove trailing slash if present in settings
                cloudfront_domain = cloudfront_domain.rstrip('/')
                # Check if scheme is included
                if not cloudfront_domain.startswith('http'):
                    cloudfront_domain = f"https://{cloudfront_domain}"
                file_url = f"{cloudfront_domain}/{object_key}"
            else:
                file_url = f"https://{bucket_name}.s3.{region}.amazonaws.com/{object_key}"

            return Response({
                'upload_url': upload_url,
                'file_url': file_url,
                'object_key': object_key
            })
            
        except Exception as e:
            return Response({'error': str(e)}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)


class GalleryUploadUrlView(APIView):
    """POST /api/gallery/upload-url/ - presigned S3 upload for event gallery media.

    Open to attendees without an account (they enter their ticket email when
    submitting to the gallery). Only images and short videos are accepted.
    """
    permission_classes = [AllowAny]

    def post(self, request):
        file_type = str(request.data.get('file_type') or '').lower().strip()
        filename = str(request.data.get('filename') or '').strip()
        if not file_type or not (file_type.startswith('image/') or file_type.startswith('video/')):
            return Response({'error': 'Only photos and videos can be uploaded.'}, status=status.HTTP_400_BAD_REQUEST)
        if file_type not in (
            'image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic',
            'video/mp4', 'video/quicktime', 'video/webm',
        ):
            return Response({'error': 'That file type is not supported.'}, status=status.HTTP_400_BAD_REQUEST)
        bucket_name = getattr(settings, 'AWS_STORAGE_BUCKET_NAME', '')
        region = getattr(settings, 'AWS_S3_REGION_NAME', 'us-east-1')
        if not bucket_name:
            return Response({'error': 'Storage is not configured.'}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)
        ext = filename.split('.')[-1] if '.' in filename else ('mp4' if file_type.startswith('video/') else 'jpg')
        ext = ''.join(ch for ch in ext if ch.isalnum())[:8] or 'bin'
        object_key = f"gallery_media/{uuid.uuid4().hex}.{ext}"
        s3_client = boto3.client(
            's3',
            aws_access_key_id=getattr(settings, 'AWS_ACCESS_KEY_ID', ''),
            aws_secret_access_key=getattr(settings, 'AWS_SECRET_ACCESS_KEY', ''),
            region_name=region,
            config=Config(signature_version='s3v4')
        )
        try:
            upload_url = s3_client.generate_presigned_url(
                'put_object',
                Params={'Bucket': bucket_name, 'Key': object_key, 'ContentType': file_type},
                ExpiresIn=3600,
            )
            cloudfront_domain = getattr(settings, 'AWS_CLOUDFRONT_DOMAIN', '')
            if cloudfront_domain:
                cloudfront_domain = cloudfront_domain.rstrip('/')
                if not cloudfront_domain.startswith('http'):
                    cloudfront_domain = f"https://{cloudfront_domain}"
                file_url = f"{cloudfront_domain}/{object_key}"
            else:
                file_url = f"https://{bucket_name}.s3.{region}.amazonaws.com/{object_key}"
            return Response({'upload_url': upload_url, 'file_url': file_url})
        except Exception:
            return Response({'error': 'Could not prepare the upload.'}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)
