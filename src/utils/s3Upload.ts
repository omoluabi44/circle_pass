import Cookies from 'js-cookie';

import { API_URL } from '@/lib/api/config';

const MIME_BY_EXTENSION: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  avif: 'image/avif',
  heic: 'image/heic',
  heif: 'image/heif',
  svg: 'image/svg+xml',
};

function getFileType(file: File): string {
  if (file.type) return file.type.toLowerCase();
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  return MIME_BY_EXTENSION[ext] || 'application/octet-stream';
}

async function convertImageToWebp(file: File): Promise<File> {
  // Flyers and avatars are stored as WebP so cards and phones get smaller files.
  if (typeof document === 'undefined') return file;
  const fileType = getFileType(file);
  if (!fileType.startsWith('image/')) return file;
  if (fileType === 'image/webp' || fileType === 'image/svg+xml' || fileType === 'image/gif') return file;
  try {
    const bitmap = await createImageBitmap(file);
    const maxDim = 2000;
    let { width, height } = bitmap;
    if (width > maxDim || height > maxDim) {
      const scale = Math.min(maxDim / width, maxDim / height);
      width = Math.round(width * scale);
      height = Math.round(height * scale);
    }
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    ctx.drawImage(bitmap, 0, 0, width, height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', 0.86));
    if (!blob || blob.size === 0) return file;
    const baseName = file.name.replace(/\.[^.]+$/, '') || 'upload';
    return new File([blob], `${baseName}.webp`, { type: 'image/webp' });
  } catch {
    return file;
  }
}

export async function uploadToS3(file: File, folder: string = 'uploads', token?: string): Promise<string> {
  const authToken = token || Cookies.get('accessToken');
  if (!authToken) {
    throw new Error('Authentication required for uploading.');
  }

  file = await convertImageToWebp(file);
  const fileType = getFileType(file);

  let response;
  try {
    // 1. Get Presigned URL from Backend
    response = await fetch(`${API_URL}/upload/presigned-url/`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${authToken}`
      },
      body: JSON.stringify({
        filename: file.name,
        file_type: fileType,
        folder: folder
      })
    });
  } catch (err: any) {
    console.error("Presigned URL fetch failed:", err);
    throw new Error("Could not reach the server to start the upload. Please check your internet connection or disable adblockers.");
  }

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw new Error(errorData.error || 'Failed to get secure upload link from server.');
  }

  const data = await response.json();
  const uploadUrl = data.upload_url;
  const fileUrl = data.file_url;

  let uploadResponse;
  try {
    // 2. Upload file directly to S3 via Presigned URL
    uploadResponse = await fetch(uploadUrl, {
      method: 'PUT',
      headers: {
        'Content-Type': fileType
      },
      body: file
    });
  } catch (err: any) {
    console.error("S3 Direct Upload failed:", err);
    throw new Error("Upload blocked by network/browser. If you are using an adblocker or strict privacy shield (like Brave), please temporarily disable it. Also ensure your device clock is correct.");
  }

  if (!uploadResponse.ok) {
    // If we get here, S3 rejected it but DID send CORS headers, so we can actually see the status code.
    throw new Error(`AWS S3 rejected the upload (Status: ${uploadResponse.status}). The file might be too large or unsupported.`);
  }

  // 3. Return the final public CDN/S3 URL
  return fileUrl;
}
