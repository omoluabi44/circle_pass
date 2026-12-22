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

export const formatNaira = (kobo: number) =>
  `₦${Math.round(Number(kobo || 0) / 100).toLocaleString('en-NG')}`;

// Organiser
export const getPromoterOverview = (token: string, eventId: string | number) =>
  request(token, `/organizer/events/${eventId}/promoters/overview/`);

export const getPromoterProgramme = (token: string, eventId: string | number) =>
  request(token, `/organizer/events/${eventId}/promoters/programme/`);

export const savePromoterProgramme = (token: string, eventId: string | number, payload: any) =>
  request(token, `/organizer/events/${eventId}/promoters/programme/`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });

export const getPromoterInvitations = (token: string, eventId: string | number) =>
  request(token, `/organizer/events/${eventId}/promoters/invitations/`);

export const invitePromoter = (token: string, eventId: string | number, payload: any) =>
  request(token, `/organizer/events/${eventId}/promoters/invitations/`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });

export const promoterInvitationAction = (
  token: string,
  eventId: string | number,
  invitationId: number,
  action: string,
) =>
  request(token, `/organizer/events/${eventId}/promoters/invitations/${invitationId}/`, {
    method: 'POST',
    body: JSON.stringify({ action }),
  });

export const promoterPartnershipAction = (
  token: string,
  eventId: string | number,
  partnershipId: number,
  action: string,
) =>
  request(token, `/organizer/events/${eventId}/promoters/partnerships/${partnershipId}/`, {
    method: 'POST',
    body: JSON.stringify({ action }),
  });

export const getAllPromoters = (token: string) =>
  request(token, '/organizer/promoters/');

// Public invitation
export const getPromoterInvitation = async (token: string) => {
  const res = await fetch(`${API_URL}/promoters/invitations/${token}/`);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || data.detail || 'Invitation not found');
  return data;
};

export const respondPromoterInvitation = async (
  accessToken: string,
  token: string,
  action: 'accept' | 'decline',
) => {
  const res = await fetch(`${API_URL}/promoters/invitations/${token}/respond/`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ action }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || data.detail || 'Could not respond to invitation');
  return data;
};

export const recordPromoterClick = async (code: string, eventSlug: string) => {
  try {
    await fetch(`${API_URL}/promoters/click/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, event_slug: eventSlug }),
    });
  } catch {
    // Attribution failures should never block the event page.
  }
};

// Promoter Hub
export const getPromoterHubOverview = (token: string) =>
  request(token, '/promoter/overview/');
export const getPromoterHubEvents = (token: string) =>
  request(token, '/promoter/events/');
export const getPromoterHubLinks = (token: string) =>
  request(token, '/promoter/links/');
export const getPromoterHubSales = (token: string) =>
  request(token, '/promoter/sales/');
export const getPromoterHubBank = (token: string) =>
  request(token, '/promoter/bank/');
export const savePromoterHubBank = (token: string, payload: any) =>
  request(token, '/promoter/bank/', { method: 'PUT', body: JSON.stringify(payload) });
export const resolvePromoterBank = (token: string, payload: any) =>
  request(token, '/promoter/bank/resolve/', { method: 'POST', body: JSON.stringify(payload) });
export const getPromoterHubPayouts = (token: string) =>
  request(token, '/promoter/payouts/');
export const requestPromoterPayout = (token: string, payload: any = {}) =>
  request(token, '/promoter/payouts/', { method: 'POST', body: JSON.stringify(payload) });
export const acceptPromoterTerms = (token: string, partnershipId?: number) =>
  request(token, '/promoter/terms/accept/', {
    method: 'POST',
    body: JSON.stringify(partnershipId ? { partnership_id: partnershipId } : {}),
  });

// Admin
export const getAdminPromoters = (token: string) =>
  request(token, '/admin/promoters/');
export const adminPromoterProfileAction = (token: string, profileId: number, action: string) =>
  request(token, `/admin/promoters/${profileId}/`, {
    method: 'POST',
    body: JSON.stringify({ action }),
  });
export const adminPromoterPayoutAction = (
  token: string,
  payoutId: number,
  action: string,
  note = '',
) =>
  request(token, `/admin/promoters/payouts/${payoutId}/`, {
    method: 'POST',
    body: JSON.stringify({ action, note }),
  });
