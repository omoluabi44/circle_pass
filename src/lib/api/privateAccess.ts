import { API_URL } from './config';
import { fetchWithAuth } from './fetchWithAuth';

async function request(token: string, path: string, options: RequestInit = {}) {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    ...(options.body ? { 'Content-Type': 'application/json' } : {}),
    ...((options.headers as Record<string, string>) || {}),
  };
  const res = await fetchWithAuth(`${API_URL}${path}`, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || data.detail || 'Request failed');
  }
  return data;
}

export type PrivateAccessOverview = {
  event: {
    id: number;
    title: string;
    slug: string;
    visibility: string;
    private_code: string;
    has_password: boolean;
    private_url: string;
  };
  ticket_types: Array<{
    id: number;
    name: string;
    tier: string;
    price: number;
    is_private: boolean;
    design_category: string;
  }>;
  links: any[];
  codes: any[];
  invitations: any[];
};

export const getPrivateAccess = (token: string, eventId: string | number): Promise<PrivateAccessOverview> =>
  request(token, `/organizer/events/${eventId}/private-access/`);

export const createPrivateLink = (token: string, eventId: string | number, payload: any) =>
  request(token, `/organizer/events/${eventId}/private-access/`, {
    method: 'POST',
    body: JSON.stringify({ kind: 'link', ...payload }),
  });

export const createPrivateCode = (token: string, eventId: string | number, payload: any) =>
  request(token, `/organizer/events/${eventId}/private-access/`, {
    method: 'POST',
    body: JSON.stringify({ kind: 'code', ...payload }),
  });

export const createPrivateInvitation = (token: string, eventId: string | number, payload: any) =>
  request(token, `/organizer/events/${eventId}/private-access/`, {
    method: 'POST',
    body: JSON.stringify({ kind: 'invitation', ...payload }),
  });

export const privateLinkAction = (token: string, eventId: string | number, linkId: number, action: string) =>
  request(token, `/organizer/events/${eventId}/private-access/links/${linkId}/`, {
    method: 'POST',
    body: JSON.stringify({ action }),
  });

export const deletePrivateLink = (token: string, eventId: string | number, linkId: number) =>
  request(token, `/organizer/events/${eventId}/private-access/links/${linkId}/`, { method: 'DELETE' });

export const privateCodeAction = (token: string, eventId: string | number, codeId: number, action: string) =>
  request(token, `/organizer/events/${eventId}/private-access/codes/${codeId}/`, {
    method: 'POST',
    body: JSON.stringify({ action }),
  });

export const deletePrivateCode = (token: string, eventId: string | number, codeId: number) =>
  request(token, `/organizer/events/${eventId}/private-access/codes/${codeId}/`, { method: 'DELETE' });

export const privateInvitationAction = (token: string, eventId: string | number, invitationId: number, action: string) =>
  request(token, `/organizer/events/${eventId}/private-access/invitations/${invitationId}/`, {
    method: 'POST',
    body: JSON.stringify({ action }),
  });

export const deletePrivateInvitation = (token: string, eventId: string | number, invitationId: number) =>
  request(token, `/organizer/events/${eventId}/private-access/invitations/${invitationId}/`, { method: 'DELETE' });
