export interface User {
  id: string | number;
  email: string;
  username?: string;
  name?: string;
  role: 'ATTENDEE' | 'ORGANIZER' | 'ADMIN' | string;
  isEmailVerified?: boolean;
  phone_number?: string;
  avatar?: string | null;
  teamRole?: string;
}

// Ticket tier options
export type TicketTier = 'FREE' | 'EARLY_BIRD' | 'REGULAR' | 'VIP' | 'VVIP' | 'CUSTOM';

export interface TicketType {
  id: number;
  tier: TicketTier;
  name: string;
  description: string;
  price: number; // kobo
  quantity: number;
  quantity_sold: number;
  quantity_remaining: number;
  is_sold_out: boolean;
  sale_start: string | null;
  sale_end: string | null;
  is_active: boolean;
  sort_order: number;
}

export interface EventLineupMember {
  id?: number;
  section_name?: string;
  role?: string;
  name: string;
  bio?: string;
  photo?: string;
  x_url?: string;
  instagram_url?: string;
  linkedin_url?: string;
  facebook_url?: string;
  whatsapp_url?: string;
  website_url?: string;
  sort_order?: number;
}

export interface Event {
  lineup_members?: EventLineupMember[];
  id: number;
  organizer: number;
  organizer_name: string;
  category: number | null;
  venue: number | null;
  title: string;
  slug: string;
  description: string;
  cover_image?: string | null;
  capacity: number;
  is_online: boolean;
  status: string;
  absorb_fees: boolean;
  start_time: string;
  end_time: string;
  ticket_types: TicketType[];
}

export interface OrderItem {
  id: number;
  ticket_type: number;
  ticket_type_name: string;
  ticket_type_tier: TicketTier;
  quantity: number;
  unit_price: number;
  line_total: number;
}

export interface Order {
  id: number;
  event: number;
  subtotal: number;
  discount_amount: number;
  fee_amount: number;
  total_amount: number;
  status: string;
  items: OrderItem[];
  created_at: string;
}

export interface Ticket {
  event_meeting_link?: string;
  event_meeting_platform?: string;
  event_meeting_passcode?: string;
  event_meeting_notes?: string;
  id: number;
  ticket_type_name: string;
  ticket_type_tier: TicketTier;
  event_title: string;
  attendee_name: string;
  attendee_email: string;
  status: string;
  qr_token: string;
  issued_at: string | null;
  created_at: string;
}

export interface CheckoutItem {
  ticket_type_id: number;
  quantity: number;
}

export interface CheckoutRequest {
  event_id: number;
  items: CheckoutItem[];
  guest_name?: string;
  guest_email?: string;
  guest_phone?: string;
  discount_code?: string;
  waitlist_token?: string;
  attendees?: CheckoutAttendee[];
}

export interface CheckoutAttendee {
  ticket_type_id: number;
  first_name: string;
  last_name?: string;
  email: string;
}

export interface CheckoutResponse {
  detail: string;
  payment_required: boolean;
  gateway?: 'PAYSTACK' | 'NOMBA' | 'FREE';
  order: Order;
  tickets?: Ticket[];
  payment_url?: string;
  paystack?: {
    access_code?: string;
    authorization_url?: string;
    amount?: number;
    email?: string;
    reference: string;
  };
  nomba?: {
    checkout_link: string;
    reference: string;
  };
}

// ==========================================
// WALLET & PAYOUTS
// ==========================================
export type PayoutStatus = 'PENDING' | 'PROCESSING' | 'COMPLETED' | 'FAILED' | 'REJECTED';
export type WalletTransactionType = 'CREDIT' | 'RELEASE' | 'PAYOUT' | 'REVERSAL';

export interface OrganizerWallet {
  pending_balance: number;
  available_balance: number;
  total_earnings: number;
  total_payouts: number;
  updated_at: string;
}

export interface WalletTransaction {
  id: number;
  type: WalletTransactionType;
  amount: number;
  balance_after: number;
  reference: string;
  description: string;
  created_at: string;
}

export interface Payout {
  id: number;
  amount: number;
  status: PayoutStatus;
  reference: string;
  bank_name: string;
  account_number: string;
  account_name: string;
  rejection_reason?: string;
  requested_at: string;
  processed_at: string | null;
}

export interface PayoutRequest {
  amount: number;
  bank_code: string;
  account_number: string;
  account_name: string;
  bank_name: string;
}

// ==========================================
// FIND TICKET
// ==========================================
export interface FindTicketRequest {
  reference?: string;
  email?: string;
  phone?: string;
}

export interface FindTicketResult {
  event_title: string;
  ticket_type_name: string;
  attendee_name_masked: string;
  attendee_email_masked: string;
  status: string;
  order_reference: string;
  ticket_count: number;
}

// ==========================================
// ENGAGEMENT (Save / Follow)
// ==========================================
export interface SavedEvent {
  id: number;
  event: Event;
  saved_at: string;
}

export interface FollowedOrganizer {
  id: number;
  organizer_id: number;
  company_name: string;
  is_verified: boolean;
  follower_count: number;
  upcoming_event_count: number;
  followed_at: string;
}
