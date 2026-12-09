import { Payout } from '@/types';
import { API_URL } from './config';
import { fetchWithAuth } from './fetchWithAuth';


export async function getAdminOverview(token: string) {
  const res = await fetchWithAuth(`${API_URL}/admin/overview/`, {
    headers: {
      'Authorization': `Bearer ${token}`
    },
    cache: 'no-store'
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`Failed to fetch admin overview: ${res.status} ${res.statusText} — ${body}`);
  }
  return res.json();
}

export interface AdminRevenue {
  period: string;
  label: string;
  start: string | null;
  end: string | null;
  total_fees: number;
  nomba_fees: number;
  circlepass_fees: number;
  gross_sales: number;
  paid_orders: number;
  fee_percent: number;
  nomba_percent: number;
  circlepass_percent: number;
}

export async function getAdminRevenue(
  token: string,
  period: string,
  range?: { start?: string; end?: string },
): Promise<AdminRevenue> {
  const params = new URLSearchParams({ period });
  if (range?.start) params.set('start', range.start);
  if (range?.end) params.set('end', range.end);

  const res = await fetchWithAuth(`${API_URL}/admin/revenue/?${params.toString()}`, {
    headers: {
      'Authorization': `Bearer ${token}`
    },
    cache: 'no-store'
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`Failed to fetch admin revenue: ${res.status} ${res.statusText} — ${body}`);
  }
  return res.json();
}

export async function getAdminUsers(token: string) {
  const res = await fetchWithAuth(`${API_URL}/admin/users/`, {
    headers: {
      'Authorization': `Bearer ${token}`
    },
    cache: 'no-store'
  });
  if (!res.ok) throw new Error('Failed to fetch admin users');
  const data = await res.json();
  return Array.isArray(data) ? data : (data.results || []);
}

export async function getAdminOrganizerDetail(token: string, organizerIdOrUserId: number | string) {
  const res = await fetchWithAuth(`${API_URL}/admin/organizers/${organizerIdOrUserId}/`, {
    headers: {
      'Authorization': `Bearer ${token}`
    },
    cache: 'no-store'
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Failed to fetch organizer detail: ${res.status} ${text}`);
  }
  return res.json();
}

export async function getAdminOrganizerVerifications(token: string) {
  const res = await fetchWithAuth(`${API_URL}/admin/organizer-verifications/`, {
    headers: {
      'Authorization': `Bearer ${token}`
    },
    cache: 'no-store'
  });
  if (!res.ok) throw new Error('Failed to fetch admin organizer verifications');
  const data = await res.json();
  return Array.isArray(data) ? data : (data.results || []);
}

export async function getAdminOrganizerVerification(token: string, id: number) {
  const res = await fetchWithAuth(`${API_URL}/admin/organizer-verifications/${id}/`, {
    headers: {
      'Authorization': `Bearer ${token}`
    },
    cache: 'no-store'
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Failed to fetch admin organizer verification detail. Status: ${res.status}. Body: ${text}`);
  }
  return res.json();
}

export async function approveOrganizerVerification(token: string, id: number) {
  const res = await fetchWithAuth(`${API_URL}/admin/organizer-verifications/${id}/approve/`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${token}`
    }
  });
  if (!res.ok) throw new Error('Failed to approve verification');
  return res.json();
}

export async function rejectOrganizerVerification(token: string, id: number) {
  const res = await fetchWithAuth(`${API_URL}/admin/organizer-verifications/${id}/reject/`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${token}`
    }
  });
  if (!res.ok) throw new Error('Failed to reject verification');
  return res.json();
}

export async function getAdminEvents(token: string) {
  const res = await fetchWithAuth(`${API_URL}/admin/events/`, {
    headers: {
      'Authorization': `Bearer ${token}`
    },
    cache: 'no-store'
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`Failed to fetch admin events: ${res.status} ${res.statusText} — ${body}`);
  }
  return res.json();
}

export async function getAdminEvent(token: string, id: number) {
  const res = await fetchWithAuth(`${API_URL}/admin/events/${id}/`, {
    headers: {
      'Authorization': `Bearer ${token}`
    },
    cache: 'no-store'
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Failed to fetch admin event detail. Status: ${res.status}. Body: ${text}`);
  }
  return res.json();
}

export async function approveEvent(token: string, id: number) {
  const res = await fetchWithAuth(`${API_URL}/admin/events/${id}/approve/`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${token}`
    }
  });
  if (!res.ok) throw new Error('Failed to approve event');
  return res.json();
}

export async function rejectEvent(token: string, id: number) {
  const res = await fetchWithAuth(`${API_URL}/admin/events/${id}/reject/`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${token}`
    }
  });
  if (!res.ok) throw new Error('Failed to reject event');
  return res.json();
}

export async function getAdminPayouts(token: string, statusFilter?: string): Promise<Payout[]> {
  const params = statusFilter ? `?status=${statusFilter}` : '';
  const res = await fetchWithAuth(`${API_URL}/admin/payouts/${params}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error('Failed to fetch payouts');
  return res.json();
}

export async function approvePayout(token: string, id: number): Promise<Payout> {
  const res = await fetchWithAuth(`${API_URL}/admin/payouts/${id}/approve/`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error('Failed to approve payout');
  return res.json();
}

export async function rejectPayout(token: string, id: number, reason: string): Promise<Payout> {
  const res = await fetchWithAuth(`${API_URL}/admin/payouts/${id}/reject/`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ reason }),
  });
  if (!res.ok) throw new Error('Failed to reject payout');
  return res.json();
}


export async function deleteAdminUser(token: string, userId: number) {
  const res = await fetchWithAuth(`${API_URL}/admin/users/${userId}/`, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${token}`
    }
  });
  if (!res.ok) throw new Error('Failed to delete user');
  return true;
}


export async function deleteAdminEvent(token: string, eventId: number) {
  const res = await fetchWithAuth(`${API_URL}/admin/events/${eventId}/`, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${token}`
    }
  });
  if (!res.ok) throw new Error('Failed to delete event');
  return true;
}

// ─── Admin Edit: Organizer ────────────────────────────────────────────────────

export async function adminEditOrganizer(token: string, id: number, data: Record<string, any>) {
  const res = await fetchWithAuth(`${API_URL}/admin/organizers/${id}/edit/`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Failed to update organizer: ${res.status} — ${text}`);
  }
  return res.json();
}

// ─── Admin Edit: Organizer wallet balance ─────────────────────────────────────

/**
 * Set an organizer's wallet balance. Amounts are in kobo, like every other
 * money field. The backend records a ledger entry explaining the change.
 */
export async function adminSetOrganizerWallet(
  token: string,
  organizerId: number | string,
  data: { available_balance?: number; pending_balance?: number; reason?: string },
) {
  const res = await fetchWithAuth(`${API_URL}/admin/organizers/${organizerId}/wallet/`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(data),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(body.detail || body.error || `Failed to update balance (${res.status})`);
  }
  return body as {
    success: boolean;
    message: string;
    wallet: {
      available_balance: number;
      pending_balance: number;
      total_earnings: number;
      total_payouts: number;
    };
    changes: { field: string; from: number; to: number }[];
  };
}

// ─── Admin Edit: Event ────────────────────────────────────────────────────────

export async function adminGetEventDetail(token: string, id: number) {
  const res = await fetchWithAuth(`${API_URL}/admin/events/${id}/detail/`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Failed to fetch event detail: ${res.status} — ${text}`);
  }
  return res.json();
}

export async function adminEditEvent(token: string, id: number, data: Record<string, any>) {
  const res = await fetchWithAuth(`${API_URL}/admin/events/${id}/edit/`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Failed to update event: ${res.status} — ${text}`);
  }
  return res.json();
}

// ─── Admin: Ticket Types ──────────────────────────────────────────────────────

export async function adminCreateTicketType(token: string, eventId: number, data: Record<string, any>) {
  const res = await fetchWithAuth(`${API_URL}/admin/events/${eventId}/ticket-types/`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Failed to create ticket type: ${res.status} — ${text}`);
  }
  return res.json();
}

export async function adminUpdateTicketType(token: string, ttId: number, data: Record<string, any>) {
  const res = await fetchWithAuth(`${API_URL}/admin/ticket-types/${ttId}/`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Failed to update ticket type: ${res.status} — ${text}`);
  }
  return res.json();
}

export async function adminDeleteTicketType(token: string, ttId: number) {
  const res = await fetchWithAuth(`${API_URL}/admin/ticket-types/${ttId}/`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Failed to delete ticket type: ${res.status} — ${text}`);
  }
  return true;
}


// ─── Admin: Attendee Tickets Management ──────────────────────────────────────

/**
 * Re-send the ticket email for one pass. Delivery uses the purchase flow, so
 * the mail is identical to the original and only goes to the address the
 * ticket was issued to.
 */
export async function resendAdminTicketEmail(token: string, ticketId: number) {
  const res = await fetchWithAuth(`${API_URL}/admin/tickets/${ticketId}/`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || data.detail || `Could not resend the ticket email (${res.status})`);
  }
  return data as { success: boolean, message: string, sent: number, failed: number, recipients: string[] };
}

export async function getAdminTickets(
  token: string,
  params?: { q?: string; status?: string; event_id?: string | number }
) {
  const query = new URLSearchParams();
  if (params?.q) query.set('q', params.q);
  if (params?.status) query.set('status', params.status);
  if (params?.event_id) query.set('event_id', String(params.event_id));

  const url = `${API_URL}/admin/tickets/${query.toString() ? `?${query.toString()}` : ''}`;
  const res = await fetchWithAuth(url, {
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Failed to fetch tickets: ${res.status} — ${text}`);
  }
  return res.json();
}

/**
 * Download tickets as a CSV (summary block + one row per ticket).
 * Pass `ticket_type_id` to export a single tier.
 */
export async function exportAdminTicketsCsv(
  token: string,
  params?: { q?: string; status?: string; event_id?: string | number; ticket_type_id?: string | number }
) {
  const query = new URLSearchParams();
  if (params?.q) query.set('q', params.q);
  if (params?.status && params.status !== 'ALL') query.set('status', params.status);
  if (params?.event_id) query.set('event_id', String(params.event_id));
  if (params?.ticket_type_id) query.set('ticket_type_id', String(params.ticket_type_id));

  const res = await fetchWithAuth(
    `${API_URL}/admin/tickets/export/${query.toString() ? `?${query.toString()}` : ''}`,
    {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    },
  );
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Export failed: ${res.status} — ${text}`);
  }
  return res.blob();
}

export async function getAdminTicketDetail(token: string, id: number) {
  const res = await fetchWithAuth(`${API_URL}/admin/tickets/${id}/`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Failed to fetch ticket: ${res.status} — ${text}`);
  }
  return res.json();
}

export async function adminUpdateTicket(token: string, id: number, data: Record<string, any>) {
  const res = await fetchWithAuth(`${API_URL}/admin/tickets/${id}/`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Failed to update ticket: ${res.status} — ${text}`);
  }
  return res.json();
}

export async function adminDeleteTicket(token: string, id: number) {
  const res = await fetchWithAuth(`${API_URL}/admin/tickets/${id}/`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Failed to delete ticket: ${res.status} — ${text}`);
  }
  return true;
}


export async function adminTransferEvent(
  token: string,
  eventId: number,
  payload: { organizer_id?: number | string; email?: string }
) {
  const res = await fetchWithAuth(`${API_URL}/admin/events/${eventId}/transfer/`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Failed to transfer event: ${res.status} — ${text}`);
  }
  return res.json();
}

// ==========================================
// PLATFORM SETTINGS
// ==========================================

export interface PaymentGatewayOption {
  id: 'PAYSTACK' | 'NOMBA';
  name: string;
  configured: boolean;
  active: boolean;
  sandbox?: boolean;
}

export async function getPaymentGatewaySetting(token: string): Promise<{
  gateway: 'PAYSTACK' | 'NOMBA';
  gateways: PaymentGatewayOption[];
  updated_at: string;
}> {
  const res = await fetchWithAuth(`${API_URL}/admin/settings/payment-gateway/`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Failed to load payment settings: ${res.status} ${text}`);
  }
  return res.json();
}

export async function updatePaymentGateway(
  token: string,
  gateway: 'PAYSTACK' | 'NOMBA'
) {
  const res = await fetchWithAuth(`${API_URL}/admin/settings/payment-gateway/`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ gateway }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.detail || `Failed to switch gateway: ${res.status}`);
  }
  return data;
}
