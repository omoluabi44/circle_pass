"use client";

import React, { useState, useMemo, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { X, Ticket, Minus, Plus, AlertCircle, CheckCircle2, ArrowLeft, Users, Mail, Loader2 } from "lucide-react";
import Link from "next/link";
import { useSession, signOut } from "@/context/AuthContext";
import { useParams, useRouter } from "next/navigation";
import { checkout } from "@/lib/api/checkout";
import { API_URL } from "@/lib/api/config";
import { usePaystack } from "@/hooks/usePaystack";
import { useCart } from "@/context/CartContext";
import { emailSuggestion } from "@/lib/email";
import { EventImage } from "@/components/ui/EventImage";
import { trackEvent, getTrackingAttribution } from "@/lib/tracking";
import { toggleFollowOrganizer } from "@/lib/api/engagement";

type AttendeeFormState = {
  first_name: string;
  last_name: string;
  email: string;
  use_default_name: boolean;
};

const EMPTY_ATTENDEE: AttendeeFormState = {
  first_name: '',
  last_name: '',
  email: '',
  use_default_name: false,
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export default function CheckoutPage() {
  const params = useParams();
  const slug = params.slug as string;
  const router = useRouter();
  const { data: session } = useSession();
  const { removeFromCart } = useCart();

  const [event, setEvent] = useState<any>(null);
  const [loadingEvent, setLoadingEvent] = useState(true);
  const [eventError, setEventError] = useState<string | null>(null);

  useEffect(() => {
    const fetchEvent = async () => {
      try {
        const headers: Record<string, string> = {};
        if ((session as any)?.accessToken) headers.Authorization = `Bearer ${(session as any).accessToken}`;
        const sp = new URLSearchParams(window.location.search);
        const accessParam = sp.get("access") || "";
        const inviteParam = sp.get("invite") || "";
        const url = `${API_URL}/events/?slug=${encodeURIComponent(slug)}&public=true${accessParam ? `&private_code=${encodeURIComponent(accessParam)}` : ""}${inviteParam ? `&invite_token=${encodeURIComponent(inviteParam)}` : ""}`;
        let res = await fetch(url, { cache: 'no-store', headers });
        // A stale or invalid Bearer token must never hide a public event from checkout.
        if (res.status === 401 && headers.Authorization) {
          const retryHeaders: Record<string, string> = {};
          res = await fetch(url, { cache: 'no-store', headers: retryHeaders });
        }
        if (!res.ok) throw new Error("Event not found");
        const data = await res.json();
        const eventData = Array.isArray(data) ? data[0] : (data.results ? data.results[0] : data);
        if (!eventData) throw new Error("Event not found");
        setEvent(eventData);
        setCheckoutFollowing(Boolean(eventData.is_followed));
      } catch (err: any) {
        setEventError(err.message);
      } finally {
        setLoadingEvent(false);
      }
    };
    fetchEvent();
  }, [slug, (session as any)?.accessToken]);

  // Fetch event custom fields (public endpoint)
  useEffect(() => {
    if (!event?.id) return;
    fetch(`${API_URL}/events/${event.id}/custom-fields/public/`)
      .then(r => r.ok ? r.json() : [])
      .then(data => { if (Array.isArray(data)) setCustomFields(data); })
      .catch(() => {});
  }, [event?.id]);

  const [selections, setSelections] = useState<Record<number, number>>({});
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [resendState, setResendState] = useState<'idle' | 'sending' | 'sent' | 'failed'>('idle');
  const [resendMessage, setResendMessage] = useState<string>("");
  const [success, setSuccess] = useState<boolean>(false);
  const [successData, setSuccessData] = useState<any>(null);
  const [circleLink, setCircleLink] = useState("");
  const [circleReward, setCircleReward] = useState<any>(null);
  const [circleCopied, setCircleCopied] = useState(false);
  const [checkoutFollowing, setCheckoutFollowing] = useState<boolean>(false);
  const [checkoutFollowBusy, setCheckoutFollowBusy] = useState<boolean>(false);

  const handleCheckoutFollow = async () => {
    const orgId = event?.organizer || event?.organizer_id;
    const token = (session as any)?.accessToken;
    if (!orgId || !token) return;
    setCheckoutFollowBusy(true);
    try {
      const res: any = await toggleFollowOrganizer(Number(orgId), token);
      const following = res?.following !== undefined ? Boolean(res.following) : !checkoutFollowing;
      setCheckoutFollowing(following);
    } catch {
      // keep silent; the follow prompt is optional
    } finally {
      setCheckoutFollowBusy(false);
    }
  };

  const [guestStep, setGuestStep] = useState(false);
  const [guestData, setGuestData] = useState({ name: '', email: '', phone: '', password: '' });

  // Per-ticket attendee details ("Send Tickets to different email addresses?")
  const [sendToAttendees, setSendToAttendees] = useState(false);
  const [attendeeForms, setAttendeeForms] = useState<Record<string, AttendeeFormState>>({});
  const [attendeeErrors, setAttendeeErrors] = useState<Record<string, string>>({});

  // Waitlist Claim State (When user clicks link in acceptance email)
  const [waitlistToken, setWaitlistToken] = useState<string | null>(null);
  // Referral code: pre-filled from a shared ?ref= link, but still editable so a
  // buyer can type one they were given verbally.
  const [referralCode, setReferralCode] = useState("");
  const [waitlistClaimData, setWaitlistClaimData] = useState<any>(null);
  const [claimLoading, setClaimLoading] = useState(false);
  const [claimError, setClaimError] = useState<string | null>(null);

  // Waitlist Registration Form State
  const [waitlistEmail, setWaitlistEmail] = useState("");
  const [waitlistName, setWaitlistName] = useState("");
  const [waitlistPhone, setWaitlistPhone] = useState("");
  const [waitlistTicketType, setWaitlistTicketType] = useState<number | string>("");
  const [waitlistQuantity, setWaitlistQuantity] = useState<number>(1);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const token = params.get("waitlist_token");
      if (token) setWaitlistToken(token);
      const urlRef = params.get("ref");
      const storageKey = `cp_ref_${slug}`;
      if (urlRef) {
        setReferralCode(urlRef);
        try {
          localStorage.setItem(storageKey, JSON.stringify({ code: urlRef.trim(), ts: Date.now() }));
        } catch {}
      } else {
        try {
          const raw = localStorage.getItem(storageKey);
          if (raw) {
            const parsed = JSON.parse(raw);
            const age = Date.now() - Number(parsed?.ts || 0);
            if (parsed?.code && age <= 30 * 24 * 60 * 60 * 1000) {
              setReferralCode(String(parsed.code));
            }
          }
        } catch {}
      }
    }
  }, [slug]);

  useEffect(() => {
    if (session?.user) {
      if (session.user.email && !waitlistEmail) setWaitlistEmail(session.user.email);
      if (session.user.name && !waitlistName) setWaitlistName(session.user.name);
    }
    if (event?.ticket_types && event.ticket_types.length > 0 && !waitlistTicketType) {
      setWaitlistTicketType(event.ticket_types[0].id);
    }
  }, [event, waitlistTicketType]);

  useEffect(() => {
    if (!event || !waitlistToken) return;
    const verifyClaim = async () => {
      setClaimLoading(true);
      try {
        const res = await fetch(`${API_URL}/events/${event.id}/waitlist/claim/?token=${encodeURIComponent(waitlistToken)}`);
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.detail || "Unable to claim sold out list reservation.");
        }
        setWaitlistClaimData(data);
        if (data.ticket_type_id && data.quantity) {
          setSelections({ [data.ticket_type_id]: data.quantity });
        }
        if (data.attendee_name || data.attendee_email) {
          setGuestData(prev => ({
            ...prev,
            name: data.attendee_name || prev.name,
            email: data.attendee_email || prev.email,
            phone: data.attendee_phone || prev.phone,
          }));
        }
      } catch (err: any) {
        setClaimError(err.message || "Failed to load reserved ticket.");
      } finally {
        setClaimLoading(false);
      }
    };
    verifyClaim();
  }, [event, waitlistToken]);

  const isSalesPaused = Boolean(event?.sales_paused);
  const totalCapacity = useMemo(() => {
    return event?.ticket_types?.reduce((acc: number, t: any) => acc + (t.quantity || 0), 0) || 0;
  }, [event?.ticket_types]);
  const totalSold = useMemo(() => {
    return event?.ticket_types?.reduce((acc: number, t: any) => acc + (t.quantity_sold || 0), 0) || 0;
  }, [event?.ticket_types]);
  const allSoldOut = useMemo(() => {
    const now = new Date();
    return Boolean(
      event?.ticket_types &&
      event?.ticket_types.length > 0 &&
      (
        (totalCapacity > 0 && totalSold >= totalCapacity) ||
        event.ticket_types.every((t: any) => {
          const isSaleEnded = Boolean(t.sale_end && now > new Date(t.sale_end));
          return t.is_sold_out || isSaleEnded || (t.quantity > 0 && (t.quantity_sold ?? 0) >= t.quantity);
        })
      )
    );
  }, [event?.ticket_types, totalCapacity, totalSold]);

  const isClaimingWaitlist = Boolean(waitlistClaimData && waitlistClaimData.status === 'ACCEPTED');
  const isPast = event ? new Date() > new Date(event.end_time) : false;
  // A waitlist exists to chase more tickets; an event that has already ended
  // is not taking requests. Sold out + still upcoming is the only case.
  const isWaitlistActive = Boolean(
    !isClaimingWaitlist && event?.waitlist_enabled && !isPast && allSoldOut
  );

  const [timeLeft, setTimeLeft] = useState(600);

  useEffect(() => {
    if (success) {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }, [success]);

  const [discountCode, setDiscountCode] = useState("");
  const [appliedDiscount, setAppliedDiscount] = useState<{
    code: string;
    type: string;
    value: number;
    ticket_type_ids?: number[];
  } | null>(null);
  const [applyingDiscount, setApplyingDiscount] = useState(false);
  const [discountError, setDiscountError] = useState("");
  const [codeBoxOpen, setCodeBoxOpen] = useState(false);

  // Custom checkout fields
  const [customFields, setCustomFields] = useState<any[]>([]);
  const [customFieldValues, setCustomFieldValues] = useState<Record<string, string>>({});

  const handleApplyDiscount = async () => {
    const raw = discountCode.trim();
    if (!raw || !event) return;
    setApplyingDiscount(true);
    setDiscountError("");
    try {
      const buyerEmail = (session?.user?.email || guestData.email || '').trim();
      const validateUrl = `${API_URL}/events/${event.id}/discounts/validate/?code=${encodeURIComponent(raw)}${buyerEmail ? `&email=${encodeURIComponent(buyerEmail)}` : ''}`;
      const res = await fetch(validateUrl);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "That code is not valid.");
      if (data.referral) {
        // Promoter/referral code: tracks who shared the event, no price change.
        setAppliedDiscount(null);
        setReferralCode(data.code);
        setDiscountCode(data.code);
      } else {
        setAppliedDiscount({
          code: data.code,
          type: data.type,
          value: data.value,
          ticket_type_ids: data.ticket_type_ids || [],
        });
        setReferralCode("");
      }
    } catch (e: any) {
      setDiscountError(e.message || "That code is not valid.");
      setAppliedDiscount(null);
    } finally {
      setApplyingDiscount(false);
    }
  };

  const { subtotal, totalQuantity } = useMemo(() => {
    let sub = 0;
    let qty = 0;
    (event?.ticket_types || []).forEach((ticket: any) => {
      const selected = selections[ticket.id] || 0;
      sub += selected * ticket.price;
      qty += selected;
    });
    return { subtotal: sub, totalQuantity: qty };
  }, [selections, event?.ticket_types]);

  useEffect(() => {
    // Start the 10-minute countdown only once the buyer has picked at least one ticket.
    if (!event || totalQuantity <= 0 || success || isWaitlistActive || (allSoldOut && !isClaimingWaitlist) || isSalesPaused) return;
    const interval = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          handleClose();
          alert("Checkout time limit reached. Please start again.");
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [event, totalQuantity, success, isWaitlistActive, allSoldOut, isClaimingWaitlist, isSalesPaused]);



  let discountAmount = 0;
  if (appliedDiscount) {
    // A code may be limited to certain ticket classes; only those count.
    const eligibleTierIds: number[] = appliedDiscount.ticket_type_ids || [];
    const eligibleSubtotal = eligibleTierIds.length === 0
      ? subtotal
      : (event?.ticket_types || []).reduce((sum: number, ticket: any) => {
          if (!eligibleTierIds.includes(ticket.id)) return sum;
          return sum + (selections[ticket.id] || 0) * ticket.price;
        }, 0);

    if (appliedDiscount.type === 'PERCENTAGE') {
      discountAmount = Math.floor(eligibleSubtotal * (appliedDiscount.value / 100));
    } else {
      discountAmount = Math.min(appliedDiscount.value, eligibleSubtotal);
    }
  }
  const discountedSubtotal = Math.max(0, subtotal - discountAmount);
  const fee = event?.absorb_fees ? 0 : Math.floor(discountedSubtotal * 0.05);
  const total = discountedSubtotal + fee;

  // ── Per-ticket attendees ("Send Tickets to different email addresses?") ──
  const buyerName = (session?.user?.name || guestData.name || '').trim();

  // One slot per ticket, in ticket-tier order, so the forms track quantities.
  const ticketSlots = useMemo(() => {
    const slots: { key: string; ticketTypeId: number; ticketName: string }[] = [];
    (event?.ticket_types || []).forEach((ticket: any) => {
      const qty = selections[ticket.id] || 0;
      for (let i = 0; i < qty; i++) {
        slots.push({
          key: `${ticket.id}-${i}`,
          ticketTypeId: ticket.id,
          ticketName: ticket.name,
        });
      }
    });
    return slots;
  }, [selections, event?.ticket_types]);

  // Turning the toggle off when nothing is selected avoids stale forms.
  useEffect(() => {
    if (totalQuantity === 0 && sendToAttendees) setSendToAttendees(false);
  }, [totalQuantity, sendToAttendees]);

  // ── Conversion tracking (Part 2 item 74) ──────────────────────────────
  const checkoutTrackedRef = useRef<string | null>(null);
  const soldOutTrackedRef = useRef<string | null>(null);
  const qtyTrackedRef = useRef<number>(0);

  useEffect(() => {
    if (!event?.id) return;
    const key = `checkout:${event.id}`;
    if (checkoutTrackedRef.current === key) return;
    checkoutTrackedRef.current = key;
    trackEvent("checkout_started", { eventId: event.id });
  }, [event?.id]);

  useEffect(() => {
    if (!event?.id) return;
    const key = String(event.id);
    if (soldOutTrackedRef.current === key) return;
    soldOutTrackedRef.current = key;
    const now = new Date();
    (event.ticket_types || []).forEach((t: any) => {
      const saleEnded = Boolean(t.sale_end && now > new Date(t.sale_end));
      const isSoldOut = Boolean(
        t.is_sold_out || saleEnded || (t.quantity > 0 && (t.quantity_sold ?? 0) >= t.quantity)
      );
      if (isSoldOut) {
        trackEvent("soldout_seen", {
          eventId: event.id,
          metadata: { tier: t.id, tier_name: t.name },
        });
      }
    });
  }, [event?.id]);

  useEffect(() => {
    if (!event?.id) return;
    if (totalQuantity > 0 && qtyTrackedRef.current === 0) {
      trackEvent("tickets_selected", {
        eventId: event.id,
        metadata: { quantity: totalQuantity },
      });
    }
    qtyTrackedRef.current = totalQuantity;
  }, [totalQuantity, event?.id]);

  const getAttendeeForm = (key: string): AttendeeFormState =>
    attendeeForms[key] || EMPTY_ATTENDEE;

  const updateAttendeeForm = (key: string, patch: Partial<AttendeeFormState>) => {
    setAttendeeForms((prev) => {
      const current = prev[key] || EMPTY_ATTENDEE;
      const next = { ...current, ...patch };
      // Checking "use default name" mirrors the buyer's name into the form.
      if (patch.use_default_name && buyerName) {
        const parts = buyerName.split(/\s+/);
        next.first_name = parts[0] || '';
        next.last_name = parts.slice(1).join(' ');
      }
      return { ...prev, [key]: next };
    });
    setAttendeeErrors((prev) => {
      if (!Object.keys(prev).length) return prev;
      const next = { ...prev };
      Object.keys(next).forEach((errKey) => {
        if (errKey.startsWith(`${key}:`)) delete next[errKey];
      });
      return next;
    });
  };

  const validateAttendees = (): boolean => {
    if (!sendToAttendees) return true;

    const errors: Record<string, string> = {};
    ticketSlots.forEach((slot) => {
      const form = getAttendeeForm(slot.key);
      // A checked "use default name" is always valid: logged-in buyers already
      // have a name, and guests supply theirs on the payment step.
      const usesDefaultName = form.use_default_name;

      if (!usesDefaultName && !form.first_name.trim()) {
        errors[`${slot.key}:first_name`] = 'First name is required';
      }

      const email = form.email.trim();
      if (!email) {
        errors[`${slot.key}:email`] = 'Email is required';
      } else if (!EMAIL_PATTERN.test(email)) {
        errors[`${slot.key}:email`] = 'Enter a valid email address';
      }
    });

    setAttendeeErrors(errors);
    if (Object.keys(errors).length > 0) {
      setError('Please complete the attendee details for every ticket.');
      return false;
    }
    return true;
  };

  const buildAttendees = () => {
    if (!sendToAttendees) return [];
    const fallbackName = (buyerName || guestData.name || '').trim();
    return ticketSlots.map((slot) => {
      const form = getAttendeeForm(slot.key);
      const useDefault = form.use_default_name && !!fallbackName;
      const parts = fallbackName.split(/\s+/);
      const first_name = useDefault ? (parts[0] || '') : form.first_name.trim();
      const last_name = useDefault
        ? parts.slice(1).join(' ')
        : form.last_name.trim();
      return {
        ticket_type_id: slot.ticketTypeId,
        first_name,
        last_name,
        email: form.email.trim(),
      };
    });
  };

  const handleJoinWaitlist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!waitlistEmail || !waitlistName || !event) return;
    setIsLoading(true);
    setError(null);
    try {
      const token = (session as any)?.accessToken;
      const res = await fetch(`${API_URL}/events/${event.id}/waitlist/`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          email: waitlistEmail,
          name: waitlistName,
          phone: waitlistPhone,
          ticket_type_id: waitlistTicketType,
          quantity: waitlistQuantity
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.detail || "Failed to join the sold out list.");
      }
      trackEvent("waitlist_join", {
        eventId: event.id,
        metadata: { tier: waitlistTicketType, quantity: waitlistQuantity },
      });
      setSuccessData({
        isWaitlist: true,
        message: data.detail || "You've been added to the sold out list! We will notify you if your request is accepted."
      });
      setSuccess(true);
    } catch (err: any) {
      setError(err.message || "Failed to join waitlist.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleQuantityChange = (ticketId: number, delta: number, max: number) => {
    setSelections((prev) => {
      const current = prev[ticketId] || 0;
      const next = Math.max(0, Math.min(current + delta, Math.min(10, max)));
      const newSelections = { ...prev, [ticketId]: next };
      if (next === 0) delete newSelections[ticketId];
      return newSelections;
    });
  };

  const handleClose = () => {
    if (!isLoading) {
      const wasSuccess = success;
      const data = successData;
      setSelections({});
      setError(null);
      setSuccess(false);
      setSuccessData(null);
      setGuestStep(false);
      setGuestData({ name: '', email: '', phone: '', password: '' });
      setSendToAttendees(false);
      setAttendeeForms({});
      setAttendeeErrors({});
      if (wasSuccess) {
        const buyerAccountEmail = (
          session?.user?.email || data?.guestEmail || ''
        ).toLowerCase();
        const tickets = data?.tickets || [];
        const ownTicket = tickets.find(
          (t: any) => (t.attendee_email || '').toLowerCase() === buyerAccountEmail
        );

        // When tickets were issued to other people, the buyer may own none of
        // them and would be blocked by pass access control.
        if (ownTicket) {
          router.push(
            data?.isGuest
              ? `/t/${ownTicket.qr_token}`
              : `/dashboard/tickets/${ownTicket.qr_token}`
          );
        } else if (data?.isGuest) {
          router.push('/find-ticket');
        } else {
          // No pass in this order belongs to the buyer (all were issued to
          // other people), so send them to their own ticket list instead of a
          // non-existent orders page.
          router.push('/dashboard/tickets');
        }
      } else {
        router.back();
      }
    }
  };

  // A buyer who purchased only for other people owns none of the passes in
  // this order, so there is no ticket of theirs to open afterwards.
  useEffect(() => {
    const token = (session as any)?.accessToken;
    if (!success || !token || !event?.id || successData?.message) return;
    let cancelled = false;
    fetch(`${API_URL}/events/${event.id}/my-referral/`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: "{}",
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data?.referral_link) return;
        setCircleLink(data.referral_link);
        setCircleReward(data);
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [success, session, event?.id, successData?.message]);

  const successOwnTicket = (() => {
    const tickets = successData?.tickets || [];
    const buyerEmail = (
      session?.user?.email || successData?.guestEmail || ''
    ).toLowerCase();
    if (!buyerEmail) return null;
    return (
      tickets.find(
        (t: any) => (t.attendee_email || '').toLowerCase() === buyerEmail
      ) || null
    );
  })();

  const { initialize: initializePaystack, isVerifying } = usePaystack();

  const handleGuestCheckout = async () => {
    const { name, email, phone } = guestData;
    if (!name || !email || !phone) {
      setError("Please fill in all fields.");
      return;
    }
    for (const f of customFields) {
      if (f.required && !customFieldValues[f.id]?.trim()) {
        setError(`Please enter ${f.label}.`);
        return;
      }
    }
    if (!validateAttendees()) return;
    setError(null);
    setIsLoading(true);
    try {
      const tickets = Object.entries(selections).map(([id, quantity]) => ({
        ticket_type_id: Number(id), quantity,
      }));
      const referral_code = referralCode.trim().toUpperCase();
      const urlParams = new URLSearchParams(window.location.search);
      const access_code = urlParams.get("access") || "";
      const invitation_token = urlParams.get("invite") || "";

      const response = await checkout({
        event_id: event.id, items: tickets, guest_name: name, guest_email: email, guest_phone: phone, referral_code, discount_code: appliedDiscount?.code || "", waitlist_token: waitlistToken || "", access_code, invitation_token,
        attendees: buildAttendees(),
        custom_field_responses: {
          ...customFieldValues,
        },
        tracking: getTrackingAttribution(),
      } as any);

      if (response.payment_required && response.gateway === 'NOMBA' && response.nomba?.checkout_link) {
        trackEvent("payment_started", { eventId: event.id, metadata: { gateway: "nomba" } });
        removeFromCart(event.id);
        window.location.href = response.nomba.checkout_link;
        return;
      }

      if (response.payment_required && (response as any).paystack?.access_code) {
        trackEvent("payment_started", { eventId: event.id, metadata: { gateway: "paystack" } });
        initializePaystack({
          accessCode: (response as any).paystack.access_code,
          reference: (response as any).paystack.reference,
          onSuccess: (verificationResult) => {
            setSuccessData({ ...verificationResult, isGuest: true, guestEmail: email });
            setSuccess(true);
            removeFromCart(event.id);
            setIsLoading(false);
          },
          onClose: () => {
            trackEvent("payment_failed", { eventId: event.id, metadata: { gateway: "paystack", reason: "cancelled" } });
            setError("Payment was cancelled. Please try again.");
            setIsLoading(false);
          },
          onError: () => {
            trackEvent("payment_failed", { eventId: event.id, metadata: { gateway: "paystack", reason: "error" } });
            setError("Payment verification failed. Please try again.");
            setIsLoading(false);
          }
        });
      } else {
        setSuccessData({ ...response, isGuest: true, guestEmail: email });
        setSuccess(true);
        removeFromCart(event.id);
        setIsLoading(false);
      }
    } catch (err: any) {
      setError(err.message || "Something went wrong. Please try again.");
      setIsLoading(false);
    }
  };

  const handleResendTicket = async () => {
    if (resendState === 'sending') return;
    setResendState('sending');
    setResendMessage('');
    try {
      const token = (session as any)?.accessToken as string | undefined;
      const orderId = successData?.order?.id ?? successData?.tickets?.[0]?.order_id;
      let res: Response;
      if (token && orderId) {
        res = await fetch(`${API_URL}/tickets/resend-order/`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ order_id: orderId }),
        });
      } else {
        const email = successData?.guestEmail || guestData.email || session?.user?.email || '';
        const reference = (successData as any)?.order?.reference || successData?.payment_reference || '';
        res = await fetch(`${API_URL}/tickets/resend/`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, reference: reference || undefined }),
        });
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setResendState('failed');
        setResendMessage(data.detail || "We couldn't resend the ticket. Please try again in a minute.");
        return;
      }
      setResendState('sent');
      setResendMessage(data.detail || "Ticket email resent.");
    } catch {
      setResendState('failed');
      setResendMessage("Can't reach CirclePass right now. Check your connection and try again.");
    }
  };

  const handleSubmit = async () => {
    if (totalQuantity === 0) return;
    setError(null);
    setErrorCode(null);
    if (!session) {
      if (!validateAttendees()) return;
      setGuestStep(true);
      return;
    }
    if ((session as any)?.user?.isEmailVerified === false) {
      setError("Verify your email address before buying tickets. We sent a 4-digit code to your inbox.");
      setErrorCode("email_unverified");
      return;
    }
    for (const f of customFields) {
      if (f.required && !customFieldValues[f.id]?.trim()) {
        setError(`Please enter ${f.label}.`);
        return;
      }
    }
    if (!validateAttendees()) return;
    setIsLoading(true);
    try {
      const token = (session as any)?.accessToken;
      const tickets = Object.entries(selections).map(([id, quantity]) => ({
        ticket_type_id: Number(id), quantity,
      }));
      const referral_code = referralCode.trim().toUpperCase();
      const urlParams = new URLSearchParams(window.location.search);
      const access_code = urlParams.get("access") || "";
      const invitation_token = urlParams.get("invite") || "";

      const response = await checkout({
        event_id: event.id, items: tickets, referral_code, discount_code: appliedDiscount?.code || "", waitlist_token: waitlistToken || "",
        access_code, invitation_token,
        attendees: buildAttendees(),
        custom_field_responses: {
          ...customFieldValues,
        },
        tracking: getTrackingAttribution(),
      } as any, token);

      if (response.payment_required && response.gateway === 'NOMBA' && response.nomba?.checkout_link) {
        trackEvent("payment_started", { eventId: event.id, metadata: { gateway: "nomba" } });
        removeFromCart(event.id);
        window.location.href = response.nomba.checkout_link;
        return;
      }

      if (response.payment_required && (response as any).paystack?.access_code) {
        trackEvent("payment_started", { eventId: event.id, metadata: { gateway: "paystack" } });
        initializePaystack({
          accessCode: (response as any).paystack.access_code,
          reference: (response as any).paystack.reference,
          onSuccess: (verificationResult) => {
            setSuccessData(verificationResult);
            setSuccess(true);
            removeFromCart(event.id);
            setIsLoading(false);
          },
          onClose: () => {
            trackEvent("payment_failed", { eventId: event.id, metadata: { gateway: "paystack", reason: "cancelled" } });
            setError("Payment was cancelled. You can resume it from your dashboard.");
            setIsLoading(false);
          },
          onError: () => {
            trackEvent("payment_failed", { eventId: event.id, metadata: { gateway: "paystack", reason: "error" } });
            setError("Payment verification failed. Please check your order history.");
            setIsLoading(false);
          }
        });
      } else {
        setSuccessData(response);
        setSuccess(true);
        removeFromCart(event.id);
        setIsLoading(false);
      }
    } catch (err: any) {
      if (err.message && err.message.includes("session has expired")) {
          setError(err.message);
          setTimeout(() => { signOut({ callbackUrl: '/login' }); }, 3000);
      } else {
          setError(err.message || "An unexpected error occurred during checkout.");
          setErrorCode(err.code || null);
      }
      setIsLoading(false);
    }
  };

  const formatNaira = (kobo: number) => {
    return new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", minimumFractionDigits: 0, maximumFractionDigits: 0 }).format(kobo / 100);
  };

  if (loadingEvent) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-secondary/30">
        <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-primary"></div>
      </div>
    );
  }

  if (eventError || !event) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-secondary/30">
        <h1 className="text-2xl font-bold text-foreground mb-4">Event Not Found</h1>
        <p className="text-muted-foreground mb-8">The event you are looking for does not exist or has been removed.</p>
        <button onClick={() => router.back()} className="px-6 py-2 bg-primary text-primary-foreground rounded-lg font-medium hover:bg-primary/90 transition">
          Go Back
        </button>
      </div>
    );
  }

  let imageUrl = event?.cover_image || '';
  if (typeof imageUrl === 'string' && imageUrl) {
    if (imageUrl.startsWith('http://localhost:')) {
      imageUrl = imageUrl.replace('http://localhost:', 'http://127.0.0.1:');
    } else if (imageUrl.startsWith('/media/')) {
      const baseUrl = API_URL.replace('/api', '');
      imageUrl = `${baseUrl}${imageUrl}`;
    } else if (!imageUrl.startsWith('http') && !imageUrl.startsWith('/')) {
      const baseUrl = API_URL.replace('/api', '');
      imageUrl = `${baseUrl}/media/${imageUrl}`;
    }
  }

  return (
    <div className="cp-public min-h-screen bg-background py-12 px-4 sm:px-6">
      <div className="max-w-3xl mx-auto">
        <button onClick={() => router.back()} className="flex items-center gap-2 text-muted-foreground hover:text-foreground transition mb-6">
          <ArrowLeft className="w-5 h-5" /> Back to Event
        </button>

        <div className="bg-card rounded-2xl shadow-xl overflow-hidden border border-border">
          {/* Header with Background Image */}
          <div className="relative h-48 sm:h-56 w-full bg-muted overflow-hidden">
            <EventImage
              src={imageUrl}
              alt={event.title}
              sizes="(max-width: 640px) 100vw, 768px"
              preload
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent"></div>

            <div className="absolute bottom-0 left-0 w-full p-6 sm:p-8">
              <h1 className="text-2xl sm:text-3xl font-bold text-white line-clamp-2 drop-shadow-md">
                {event.title}
              </h1>
              <div className="text-sm text-gray-200 mt-3 flex items-center gap-4">
                <span className="flex items-center gap-1.5 font-medium">
                  {guestStep && !session ? (
                    <><AlertCircle className="w-4 h-4" /> Your Details</>
                  ) : (
                    <><Ticket className="w-4 h-4" /> Checkout</>
                  )}
                </span>
                {!isWaitlistActive && !allSoldOut && !isSalesPaused && !success && !guestStep && totalQuantity > 0 && (
                  <span className="flex items-center gap-1.5 font-semibold bg-white/20 px-2.5 py-1 rounded-md backdrop-blur-sm">
                    Time left: {Math.floor(timeLeft / 60)}:{(timeLeft % 60).toString().padStart(2, '0')}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-4 sm:p-6">
            {error && (
              <div className="mb-6 p-4 rounded-lg bg-destructive/10 border border-destructive/20 text-destructive text-sm flex items-start gap-3">
                <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
                <div>
                  <p>{error}</p>
                  {errorCode === "email_unverified" && session?.user?.email && (
                    <Link
                      href={`/verify-email?email=${encodeURIComponent(session.user.email)}&next=${encodeURIComponent(`/events/${slug}/checkout`)}`}
                      className="inline-block mt-1.5 font-semibold underline underline-offset-2"
                    >
                      Enter verification code
                    </Link>
                  )}
                </div>
              </div>
            )}

            {success ? (
              <div className="flex flex-col items-center justify-center py-8 text-center">
                <motion.div
                  initial={{ scale: 0 }}
                  animate={{ scale: 1 }}
                  transition={{ type: "spring", bounce: 0.5 }}
                  className="w-16 h-16 bg-green-100 text-green-600 rounded-full flex items-center justify-center mb-6"
                >
                  <CheckCircle2 className="w-8 h-8" />
                </motion.div>

                {successData?.isGuest ? (
                  <>
                    <h3 className="text-2xl font-bold text-foreground mb-2">
                      You're in the Circle! 🎉
                    </h3>
                    <p className="text-muted-foreground mb-2">
                      {sendToAttendees
                        ? "Your tickets are confirmed. Each attendee has been emailed their own pass."
                        : "Your ticket is confirmed and has been sent to your email."}
                    </p>
                    <p className="text-muted-foreground mb-8">
                      See you at the experience!
                    </p>
                  </>
                ) : (
                  <>
                    <h3 className="text-2xl font-bold text-foreground mb-2">
                      {successData?.payment_required ? "Payment Required" : successData?.message ? "You're on the list!" : "You're in the Circle! 🎉"}
                    </h3>
                    <p className="text-muted-foreground mb-8 text-balance">
                      {successData?.payment_required
                        ? "Redirecting you to complete your payment..."
                        : successData?.message
                          ? "We'll notify you if tickets become available."
                          : sendToAttendees
                            ? "Your tickets are confirmed. Each attendee has been emailed their own pass."
                            : "Your ticket is confirmed and has been sent to your email. You can also access it anytime from Tickets on your dashboard. See you at the experience!"}
                    </p>
                  </>
                )}
                {!successData?.payment_required && !successData?.message && (
                  <div className="mt-1 mb-5">
                    <button
                      type="button"
                      onClick={handleResendTicket}
                      disabled={resendState === 'sending'}
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-border bg-background text-sm font-bold text-foreground hover:bg-secondary transition-colors disabled:opacity-60"
                    >
                      {resendState === 'sending' ? (
                        <><Loader2 className="w-4 h-4 animate-spin" /> Sending...</>
                      ) : (
                        <><Mail className="w-4 h-4" /> Resend ticket</>
                      )}
                    </button>
                    {resendMessage && (
                      <p className={`text-xs mt-2 ${resendState === 'failed' ? 'text-destructive' : 'text-muted-foreground'}`}>
                        {resendMessage}
                      </p>
                    )}
                  </div>
                )}
                {!successData?.payment_required && !successData?.message && session?.accessToken && event?.organizer_name && (event?.organizer || event?.organizer_id) && (
                  <div className="w-full max-w-md mb-5 rounded-2xl border border-primary/20 bg-primary/5 p-4 text-left flex items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-bold text-foreground">
                        Follow {event.organizer_name} for their next event
                      </p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {checkoutFollowing ? "You'll get an email and in-app alert when they publish." : "Get an alert when they publish a new event."}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleCheckoutFollow}
                      disabled={checkoutFollowBusy}
                      className={`shrink-0 px-4 py-2 rounded-lg text-xs font-bold transition disabled:opacity-60 ${checkoutFollowing ? "bg-secondary text-foreground border border-border" : "bg-primary text-primary-foreground hover:bg-primary/90"}`}
                    >
                      {checkoutFollowBusy ? "Saving..." : checkoutFollowing ? "Following" : "Follow"}
                    </button>
                  </div>
                )}
                {circleLink && !successData?.payment_required && !successData?.message && (
                  <div className="w-full max-w-md mb-5 rounded-2xl border border-border bg-background p-4 text-left space-y-2">
                    <p className="text-sm font-bold text-foreground">Bring your circle</p>
                    <p className="text-xs text-muted-foreground">
                      {circleReward?.reward_type === "CASH" && circleReward?.reward_value > 0
                        ? `Earn ₦${Math.round(circleReward.reward_value / 100).toLocaleString()} for every ticket sold through your link.`
                        : circleReward?.reward_type === "FREE_TICKET" && circleReward?.reward_value > 0
                          ? `Earn a free ticket after ${circleReward.reward_value} sale${circleReward.reward_value === 1 ? "" : "s"} through your link.`
                          : "Share your link with friends so they can join you at the event."}
                    </p>
                    <div className="flex items-center gap-2">
                      <input
                        readOnly
                        value={circleLink}
                        onFocus={(e) => e.currentTarget.select()}
                        className="flex-1 min-w-0 px-3 py-2 rounded-lg border border-border bg-secondary/40 text-xs text-foreground"
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(circleLink);
                            setCircleCopied(true);
                            setTimeout(() => setCircleCopied(false), 2000);
                          } catch {}
                        }}
                        className="shrink-0 px-3 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-bold hover:bg-primary/90"
                      >
                        {circleCopied ? "Copied" : "Copy link"}
                      </button>
                    </div>
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-3 justify-center">
                  {!successData?.payment_required &&
                    !successData?.message &&
                    successOwnTicket && (
                      <button
                        onClick={handleClose}
                        className="px-6 py-2.5 bg-primary text-primary-foreground font-medium rounded-lg hover:bg-primary/90 transition-colors shadow-md"
                      >
                        View My Ticket
                      </button>
                    )}
                  {!successData?.payment_required &&
                    !successData?.message &&
                    !successOwnTicket && (
                      <Link
                        href={successData?.isGuest ? "/find-ticket" : "/dashboard/tickets"}
                        className="px-6 py-2.5 bg-primary text-primary-foreground font-medium rounded-lg hover:bg-primary/90 transition-colors shadow-md"
                      >
                        {successData?.isGuest ? "Find My Ticket" : "Go to My Tickets"}
                      </Link>
                    )}
                  <button
                    onClick={() => router.push(`/e/${slug}`)}
                    className="px-6 py-2.5 bg-secondary text-foreground font-medium rounded-lg hover:bg-secondary/80 transition-colors"
                  >
                    Close
                  </button>
                </div>
              </div>
            ) : isSalesPaused ? (
              <div className="py-8 flex flex-col items-center text-center">
                <div className="w-16 h-16 bg-amber-500/10 text-amber-600 rounded-full flex items-center justify-center mb-4">
                  <AlertCircle className="w-8 h-8" />
                </div>
                <h3 className="text-xl font-bold text-foreground mb-2">Sales Paused</h3>
                <p className="text-muted-foreground mb-6 max-w-sm">
                  Ticket sales for this event are temporarily paused by the organizer. Please check back later.
                </p>
                <button
                  onClick={handleClose}
                  className="px-6 py-2.5 bg-secondary text-foreground font-medium rounded-lg hover:bg-secondary/80 transition-colors"
                >
                  Go Back
                </button>
              </div>
            ) : isWaitlistActive ? (
              <div className="py-6 flex flex-col items-center">
                <div className="w-16 h-16 bg-primary/10 text-primary rounded-full flex items-center justify-center mb-5">
                  <Ticket className="w-8 h-8" />
                </div>
                <h3 className="text-xl font-bold text-foreground mb-1.5 text-center">
                  Event Sold Out
                </h3>
                <p className="text-muted-foreground mb-6 text-center max-w-sm text-sm">
                  All tickets are currently sold out. Select your preferred tier and quantity to join the sold out list.
                </p>

                {claimError && (
                  <div className="w-full max-w-md mb-4 p-3 rounded-xl bg-destructive/10 text-destructive text-sm flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{claimError}</span>
                  </div>
                )}

                <form onSubmit={handleJoinWaitlist} className="w-full max-w-md space-y-4 text-left">
                  {/* Ticket Category Selector */}
                  <div>
                    <label className="block text-xs font-bold text-foreground uppercase tracking-wider mb-1.5">
                      Ticket Category
                    </label>
                    <select
                      value={waitlistTicketType}
                      onChange={(e) => setWaitlistTicketType(Number(e.target.value))}
                      className="w-full px-4 py-3 rounded-xl border border-border bg-background text-foreground outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-all text-sm font-medium"
                      required
                    >
                      {event?.ticket_types?.map((tt: any) => (
                        <option key={tt.id} value={tt.id}>
                          {String(tt.name || tt.tier || "TICKET").replace(/_/g, " ").trim().toUpperCase()} - {tt.price === 0 ? "Free" : `₦${(tt.price / 100).toLocaleString()}`}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Quantity Selector */}
                  <div>
                    <label className="block text-xs font-bold text-foreground uppercase tracking-wider mb-1.5">
                      Quantity
                    </label>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        aria-label="Remove one ticket"
                        onClick={() => setWaitlistQuantity((q) => Math.max(1, q - 1))}
                        disabled={waitlistQuantity <= 1}
                        className="w-11 h-11 flex items-center justify-center rounded-xl border border-border bg-secondary hover:bg-secondary/80 text-foreground disabled:opacity-40 transition"
                      >
                        <Minus className="w-4 h-4" />
                      </button>
                      <input
                        type="number"
                        min="1"
                        max="10"
                        value={waitlistQuantity}
                        onChange={(e) => setWaitlistQuantity(Math.max(1, Math.min(10, Number(e.target.value) || 1)))}
                        className="flex-1 text-center py-2.5 rounded-xl border border-border bg-background text-foreground font-bold text-base outline-none focus:border-primary focus:ring-1 focus:ring-primary"
                      />
                      <button
                        type="button"
                        aria-label="Add one ticket"
                        onClick={() => setWaitlistQuantity((q) => Math.min(10, q + 1))}
                        disabled={waitlistQuantity >= 10}
                        className="w-11 h-11 flex items-center justify-center rounded-xl border border-border bg-secondary hover:bg-secondary/80 text-foreground disabled:opacity-40 transition"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Name */}
                  <div>
                    <label className="block text-xs font-bold text-foreground uppercase tracking-wider mb-1.5">
                      Your Name
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="Jane Doe"
                      value={waitlistName}
                      onChange={(e) => setWaitlistName(e.target.value)}
                      className="w-full px-4 py-3 rounded-xl border border-border bg-background text-foreground outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-all text-sm"
                    />
                  </div>

                  {/* Email */}
                  <div>
                    <label className="block text-xs font-bold text-foreground uppercase tracking-wider mb-1.5">
                      Email Address
                    </label>
                    <input
                      type="email"
                      required
                      placeholder="jane@example.com"
                      value={waitlistEmail}
                      onChange={(e) => setWaitlistEmail(e.target.value)}
                      className="w-full px-4 py-3 rounded-xl border border-border bg-background text-foreground outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-all text-sm"
                    />
                    {emailSuggestion(waitlistEmail) && (
                      <p className="text-xs text-warning mt-1.5">
                        Did you mean{" "}
                        <button
                          type="button"
                          onClick={() => setWaitlistEmail(emailSuggestion(waitlistEmail) as string)}
                          className="font-semibold underline"
                        >
                          {emailSuggestion(waitlistEmail)}
                        </button>
                        ?
                      </p>
                    )}
                  </div>

                  {/* Phone (Optional) */}
                  <div>
                    <label className="block text-xs font-bold text-foreground uppercase tracking-wider mb-1.5">
                      Phone Number <span className="text-muted-foreground font-normal lowercase">(optional)</span>
                    </label>
                    <input
                      type="tel"
                      placeholder="+234 800 000 0000"
                      value={waitlistPhone}
                      onChange={(e) => setWaitlistPhone(e.target.value)}
                      className="w-full px-4 py-3 rounded-xl border border-border bg-background text-foreground outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-all text-sm"
                    />
                  </div>

                  {/* Explainer / Transparency Card */}
                  <div className="p-3.5 bg-secondary/60 rounded-xl border border-border/80 text-xs text-muted-foreground leading-relaxed flex items-start gap-2.5">
                    <AlertCircle className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                    <span>
                      <strong>No payment required now.</strong> You do not need to enter card details. If the organizer accepts your request and tickets become available, you will receive an email to complete payment.
                    </span>
                  </div>

                  <button
                    type="submit"
                    disabled={isLoading}
                    className="w-full py-3.5 bg-primary text-primary-foreground rounded-xl font-bold shadow-md hover:bg-primary/90 transition-colors disabled:opacity-50 text-sm"
                  >
                    {isLoading ? "Submitting Request..." : "Join the Sold Out List"}
                  </button>
                </form>
              </div>
            ) : allSoldOut ? (
              <div className="py-8 flex flex-col items-center text-center">
                <div className="w-16 h-16 bg-muted text-muted-foreground rounded-full flex items-center justify-center mb-4">
                  <AlertCircle className="w-8 h-8" />
                </div>
                <h3 className="text-xl font-bold text-foreground mb-2">Sold Out</h3>
                <p className="text-muted-foreground mb-6 max-w-sm">
                  All tickets for this event are currently sold out.
                </p>
                <button
                  onClick={handleClose}
                  className="px-6 py-2.5 bg-secondary text-foreground font-medium rounded-lg hover:bg-secondary/80 transition-colors"
                >
                  Go Back
                </button>
              </div>
            ) : guestStep && !session ? (
              <div className="space-y-4">
                <button
                  onClick={() => { setGuestStep(false); setError(null); }}
                  className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors mb-2"
                >
                  <ArrowLeft className="w-4 h-4" /> Back to tickets
                </button>

                <div className="text-center mb-4">
                  <h3 className="text-lg font-bold text-foreground">Your Details</h3>
                  <p className="text-sm text-muted-foreground mt-1">
                    Fill in your details to complete your purchase
                  </p>
                </div>

                <input type="text" placeholder="Full Name" required
                  value={guestData.name}
                  onChange={(e) => setGuestData(prev => ({ ...prev, name: e.target.value }))}
                  className="w-full px-4 py-3 rounded-xl border border-border bg-secondary/50 text-foreground placeholder-muted-foreground outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-all"
                />
                <input type="email" placeholder="Email address" required
                  value={guestData.email}
                  onChange={(e) => setGuestData(prev => ({ ...prev, email: e.target.value }))}
                  className="w-full px-4 py-3 rounded-xl border border-border bg-secondary/50 text-foreground placeholder-muted-foreground outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-all"
                />
                {emailSuggestion(guestData.email) && (
                  <p className="text-xs text-warning -mt-1">
                    Did you mean{" "}
                    <button
                      type="button"
                      onClick={() =>
                        setGuestData(prev => ({ ...prev, email: emailSuggestion(prev.email) as string }))
                      }
                      className="font-semibold underline"
                    >
                      {emailSuggestion(guestData.email)}
                    </button>
                    ? Your ticket is sent to this address.
                  </p>
                )}
                <input type="tel" placeholder="Phone number" required
                  value={guestData.phone}
                  onChange={(e) => setGuestData(prev => ({ ...prev, phone: e.target.value }))}
                  className="w-full px-4 py-3 rounded-xl border border-border bg-secondary/50 text-foreground placeholder-muted-foreground outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-all"
                />

                {customFields.map((field) => (
                  <div key={field.id}>
                    {field.field_type === 'select' ? (
                      <select
                        value={customFieldValues[field.id] || ""}
                        onChange={(e) => setCustomFieldValues(prev => ({ ...prev, [field.id]: e.target.value }))}
                        className="w-full px-4 py-3 rounded-xl border border-border bg-secondary/50 text-foreground outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-all"
                      >
                        <option value="">{field.label} ({field.required ? 'Required' : 'Optional'})</option>
                        {(field.options || []).map((opt: string, i: number) => (
                          <option key={i} value={opt}>{opt}</option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type={field.field_type === 'number' ? 'number' : 'text'}
                        placeholder={`${field.label} (${field.required ? 'Required' : 'Optional'})`}
                        value={customFieldValues[field.id] || ""}
                        onChange={(e) => setCustomFieldValues(prev => ({ ...prev, [field.id]: e.target.value }))}
                        className="w-full px-4 py-3 rounded-xl border border-border bg-secondary/50 text-foreground placeholder-muted-foreground outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-all"
                      />
                    )}
                  </div>
                ))}

                <p className="text-xs text-muted-foreground leading-relaxed">
                  You'll receive an email with your ticket details.
                </p>

                <button
                  onClick={handleGuestCheckout}
                  disabled={isLoading}
                  className="w-full py-3.5 px-4 rounded-xl font-medium text-white shadow-sm flex items-center justify-center gap-2 transition-all active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed bg-primary hover:bg-primary/90 shadow-primary/20"
                >
                  {isLoading ? (
                    <span className="flex items-center gap-2">
                      <svg className="animate-spin -ml-1 mr-2 h-4 w-4 text-white" fill="none" viewBox="0 0 24 24">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                      </svg>
                      Processing...
                    </span>
                  ) : total === 0 ? (
                    "Complete Registration"
                  ) : (
                    `Pay ${formatNaira(total)}`
                  )}
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                {isClaimingWaitlist && (
                  <div className="p-4 rounded-xl bg-primary/10 border border-primary/20 flex items-start gap-3 mb-2">
                    <CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" />
                    <div>
                      <h4 className="font-bold text-foreground text-sm">Sold Out List Reservation Confirmed!</h4>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        Your request for {waitlistClaimData.quantity}x {waitlistClaimData.ticket_type_name} ticket(s) has been accepted and reserved. Complete your checkout below.
                      </p>
                    </div>
                  </div>
                )}

                {[...(event.ticket_types || [])].sort((a: any, b: any) => {
                  const nowSort = new Date();
                  const sold = (t: any) => {
                    const saleEnd = t.sale_end ? new Date(t.sale_end) : null;
                    return (t.is_sold_out || (saleEnd && nowSort > saleEnd) || (t.quantity > 0 && (t.quantity_sold ?? 0) >= t.quantity)) ? 1 : 0;
                  };
                  return sold(a) - sold(b);
                }).map((ticket: any) => {
                  const isReservedTicket = isClaimingWaitlist && waitlistClaimData?.ticket_type_id === ticket.id;
                  const selected = selections[ticket.id] || 0;
                  const now = new Date();
                  const saleStart = ticket.sale_start ? new Date(ticket.sale_start) : null;
                  const saleEnd = ticket.sale_end ? new Date(ticket.sale_end) : null;
                  const saleEndedCheck = Boolean(saleEnd && now > saleEnd);
                  const rawSoldOut = (t: any) => {
                    const end = t.sale_end ? new Date(t.sale_end) : null;
                    return Boolean(
                      t.is_sold_out ||
                        (end && now > end) ||
                        (t.quantity > 0 && (t.quantity_sold ?? 0) >= t.quantity)
                    );
                  };
                  const sourceTiers = event.ticket_types || [];
                  const sourceIdx = sourceTiers.findIndex((t: any) => t.id === ticket.id);
                  const waitingPrev = Boolean(
                    ticket.sale_start_on_previous_sellout &&
                      sourceIdx > 0 &&
                      !rawSoldOut(sourceTiers[sourceIdx - 1])
                  );
                  const isNotStarted = Boolean((saleStart && now < saleStart) || waitingPrev);
                  const isTierSoldOut = Boolean(
                    !waitingPrev &&
                      (ticket.is_sold_out ||
                        saleEndedCheck ||
                        (ticket.quantity > 0 && (ticket.quantity_sold ?? 0) >= ticket.quantity))
                  );
                  const isDisabled = (isTierSoldOut && !isReservedTicket) || isNotStarted || !ticket.is_active;
                  const formatSaleDate = (d: Date) => {
                    const day = d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "Africa/Lagos" });
                    const time = d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Africa/Lagos" });
                    return `${day}, ${time}`;
                  };

                  return (
                    <div
                      key={ticket.id}
                      className={`p-4 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-colors ${selected > 0
                          ? "border-primary bg-primary/5"
                          : "border-border hover:border-primary/30"
                        } ${isDisabled ? "opacity-60 bg-muted/50" : ""}`}
                    >
                      <div className="flex-1">
                        <div className="flex items-center gap-2 mb-1">
                          <h4 className="font-semibold text-foreground uppercase">
                            {String(ticket.name || ticket.tier || "TICKET").replace(/_/g, " ").trim().toUpperCase()}
                          </h4>
                          {isReservedTicket && (
                            <span className="px-2 py-0.5 text-xs font-bold bg-primary/10 text-primary rounded-full">
                              Reserved for You
                            </span>
                          )}
                          {isTierSoldOut && !isReservedTicket && (
                            <span className="px-2 py-0.5 text-xs font-medium bg-secondary text-secondary-foreground rounded-full">
                              Sold Out
                            </span>
                          )}
                          {!isTierSoldOut && isNotStarted && (
                            <span className="px-2 py-0.5 text-xs font-medium bg-amber-500/10 text-amber-600 dark:text-amber-400 rounded-full">
                              Sales Not Started
                            </span>
                          )}
                          {!isTierSoldOut && ticket.quantity > 0 && (ticket.quantity_sold ?? 0) < ticket.quantity && (ticket.quantity_sold ?? 0) / ticket.quantity >= 0.8 && (
                            <span className="almost-sold-out-pill">Almost sold out</span>
                          )}
                        </div>
                        {ticket.description && (
                          <p className="text-sm text-muted-foreground mb-2 line-clamp-2">
                            {ticket.description}
                          </p>
                        )}
                        <div className="text-sm text-muted-foreground flex flex-wrap items-center gap-2">
                          <span className="font-medium text-foreground">
                            {ticket.price === 0 ? "Free" : formatNaira(ticket.price)}
                          </span>

                          {!isTierSoldOut && waitingPrev && (
                            <>
                              <span>&bull;</span>
                              <span className="tier-pill">Coming soon</span>
                            </>
                          )}
                          {!isTierSoldOut && !waitingPrev && isNotStarted && saleStart && (
                            <>
                              <span>&bull;</span>
                              <span className="tier-pill">
                                Opens {formatSaleDate(saleStart)}
                              </span>
                            </>
                          )}
                          {!isTierSoldOut && !isNotStarted && saleEnd && (
                            <>
                              <span>&bull;</span>
                              <span className="tier-pill">
                                Closes {formatSaleDate(saleEnd)}
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-4">
                        <div className="flex items-center bg-background border border-border rounded-lg h-10">
                          <button
                            type="button"
                            aria-label={`Remove one ${ticket.name}`}
                            onClick={() => handleQuantityChange(ticket.id, -1, ticket.quantity_remaining)}
                            disabled={isDisabled || selected === 0 || isLoading}
                            className="w-10 h-full flex items-center justify-center text-muted-foreground hover:text-foreground disabled:opacity-50 transition-colors"
                          >
                            <Minus className="w-4 h-4" />
                          </button>
                          <div className="w-10 text-center font-medium text-foreground flex items-center justify-center">
                            {selected}
                          </div>
                          <button
                            type="button"
                            aria-label={`Add one ${ticket.name}`}
                            onClick={() => handleQuantityChange(ticket.id, 1, ticket.quantity_remaining)}
                            disabled={isDisabled || selected >= Math.min(10, ticket.quantity_remaining) || isLoading}
                            className="w-10 h-full flex items-center justify-center text-muted-foreground hover:text-foreground disabled:opacity-50 transition-colors"
                          >
                            <Plus className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Per-ticket attendee details */}
            {!success && !isWaitlistActive && (!allSoldOut || isClaimingWaitlist) && !isSalesPaused && !(guestStep && !session) && totalQuantity > 0 && (
              <div className="mt-4 rounded-xl border border-border p-4 sm:p-5">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <h4 className="font-semibold text-foreground text-sm">
                      Send tickets to different email addresses?
                    </h4>
                    <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                      If left blank, all tickets will be sent to the email used for payment.
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={sendToAttendees}
                    aria-label="Send tickets to different email addresses"
                    onClick={() => {
                      setSendToAttendees((v) => !v);
                      setAttendeeErrors({});
                      setError(null);
                    }}
                    disabled={isLoading}
                    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors disabled:opacity-50 ${
                      sendToAttendees ? "bg-primary" : "bg-muted border border-border"
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${
                        sendToAttendees ? "translate-x-6" : "translate-x-1"
                      }`}
                    />
                  </button>
                </div>

                {sendToAttendees && (
                  <div className="mt-5 space-y-5">
                    {ticketSlots.map((slot, index) => {
                      const form = getAttendeeForm(slot.key);
                      const usesDefaultName = form.use_default_name;
                      const firstNameError = attendeeErrors[`${slot.key}:first_name`];
                      const emailError = attendeeErrors[`${slot.key}:email`];

                      return (
                        <div
                          key={slot.key}
                          className="pt-5 first:pt-0 border-t first:border-t-0 border-border/60"
                        >
                          <div className="flex items-center gap-2 mb-3">
                            <Users className="w-4 h-4 text-primary shrink-0" />
                            <h5 className="font-semibold text-foreground text-sm">
                              Attendee {index + 1} - {slot.ticketName}
                            </h5>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                              <label className="block text-xs font-medium text-muted-foreground mb-1">
                                First Name
                              </label>
                              <input
                                type="text"
                                value={form.first_name}
                                onChange={(e) =>
                                  updateAttendeeForm(slot.key, { first_name: e.target.value })
                                }
                                placeholder="Your name..."
                                disabled={usesDefaultName || isLoading}
                                className={`w-full px-4 py-2.5 text-sm rounded-xl border bg-secondary/50 text-foreground placeholder-muted-foreground outline-none focus:ring-1 focus:ring-primary transition-all disabled:opacity-60 ${
                                  firstNameError ? "border-destructive focus:border-destructive" : "border-border focus:border-primary"
                                }`}
                              />
                              {firstNameError && (
                                <p className="text-destructive text-xs mt-1">{firstNameError}</p>
                              )}
                            </div>
                            <div>
                              <label className="block text-xs font-medium text-muted-foreground mb-1">
                                Last Name
                              </label>
                              <input
                                type="text"
                                value={form.last_name}
                                onChange={(e) =>
                                  updateAttendeeForm(slot.key, { last_name: e.target.value })
                                }
                                placeholder="Last name"
                                disabled={usesDefaultName || isLoading}
                                className="w-full px-4 py-2.5 text-sm rounded-xl border border-border bg-secondary/50 text-foreground placeholder-muted-foreground outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-all disabled:opacity-60"
                              />
                            </div>
                          </div>

                          <div className="mt-3">
                            <label className="block text-xs font-medium text-muted-foreground mb-1">
                              Email
                            </label>
                            <input
                              type="email"
                              value={form.email}
                              onChange={(e) =>
                                updateAttendeeForm(slot.key, { email: e.target.value })
                              }
                              placeholder="attendee@example.com"
                              autoComplete="email"
                              disabled={isLoading}
                              className={`w-full px-4 py-2.5 text-sm rounded-xl border bg-secondary/50 text-foreground placeholder-muted-foreground outline-none focus:ring-1 focus:ring-primary transition-all ${
                                emailError ? "border-destructive focus:border-destructive" : "border-border focus:border-primary"
                              }`}
                            />
                            {emailError && (
                              <p className="text-destructive text-xs mt-1">{emailError}</p>
                            )}
                            {emailSuggestion(form.email) && (
                              <p className="text-warning text-xs mt-1">
                                Did you mean{" "}
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateAttendeeForm(slot.key, {
                                      email: emailSuggestion(form.email) as string,
                                    })
                                  }
                                  className="font-semibold underline"
                                >
                                  {emailSuggestion(form.email)}
                                </button>
                                ?
                              </p>
                            )}
                          </div>

                          <label className="mt-3 flex items-start gap-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={form.use_default_name}
                              onChange={(e) =>
                                updateAttendeeForm(slot.key, {
                                  use_default_name: e.target.checked,
                                })
                              }
                              disabled={isLoading}
                              className="mt-0.5 h-4 w-4 rounded border-border text-primary focus:ring-primary"
                            />
                            <span className="text-xs text-muted-foreground leading-relaxed">
                              Use the default name provided above for payment for this ticket
                              {form.use_default_name && !buyerName
                                ? " - we'll use the name you enter on the payment step."
                                : ""}
                            </span>
                          </label>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>

          {!success && !isWaitlistActive && (!allSoldOut || isClaimingWaitlist) && !isSalesPaused && !(guestStep && !session) && (
            <div className="p-4 sm:p-6 border-t border-border bg-card">
              <div className="mb-6 space-y-3">
                {customFields.map((field) => (
                  <div key={field.id}>
                    {field.field_type === 'select' ? (
                      <select
                        value={customFieldValues[field.id] || ""}
                        onChange={(e) => setCustomFieldValues(prev => ({ ...prev, [field.id]: e.target.value }))}
                        className="w-full px-4 py-2.5 text-sm rounded-xl border border-border bg-secondary/50 text-foreground outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-all"
                      >
                        <option value="">{field.label} ({field.required ? 'Required' : 'Optional'})</option>
                        {(field.options || []).map((opt: string, i: number) => (
                          <option key={i} value={opt}>{opt}</option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type={field.field_type === 'number' ? 'number' : 'text'}
                        placeholder={`${field.label} (${field.required ? 'Required' : 'Optional'})`}
                        value={customFieldValues[field.id] || ""}
                        onChange={(e) => setCustomFieldValues(prev => ({ ...prev, [field.id]: e.target.value }))}
                        className="w-full px-4 py-2.5 text-sm rounded-xl border border-border bg-secondary/50 text-foreground placeholder-muted-foreground outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-all"
                      />
                    )}
                  </div>
                ))}
              </div>
              <div className="mb-6">
                {appliedDiscount || referralCode ? (
                  <div className="flex items-center justify-between gap-3 rounded-xl border border-success/30 bg-success/5 px-4 py-3">
                    <div className="text-sm">
                      <p className="font-medium text-foreground">Code {appliedDiscount?.code || referralCode} applied</p>
                      {appliedDiscount && discountAmount > 0 && (
                        <p className="text-xs text-success mt-0.5">
                          {appliedDiscount.type === "PERCENTAGE"
                            ? `${appliedDiscount.value}% off`
                            : `${formatNaira(appliedDiscount.value)} off`}
                        </p>
                      )}
                      {!appliedDiscount && (
                        <p className="text-xs text-muted-foreground mt-0.5">
                          Tracks who shared this event. It does not change the price.
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setAppliedDiscount(null);
                        setReferralCode("");
                        setDiscountCode("");
                        setDiscountError("");
                      }}
                      className="text-xs font-medium text-destructive hover:underline"
                    >
                      Remove
                    </button>
                  </div>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => setCodeBoxOpen((open) => !open)}
                      className="text-sm font-medium text-primary hover:underline underline-offset-2"
                    >
                      Have a code?
                    </button>
                    {codeBoxOpen && (
                      <div className="mt-3">
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            placeholder="Discount or promoter code"
                            value={discountCode}
                            onChange={(e) => setDiscountCode(e.target.value)}
                            disabled={applyingDiscount}
                            maxLength={50}
                            className="flex-1 px-4 py-2 text-sm rounded-lg border border-border bg-background outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-all disabled:opacity-50"
                          />
                          <button
                            type="button"
                            onClick={handleApplyDiscount}
                            disabled={applyingDiscount || !discountCode.trim()}
                            className="px-4 py-2 bg-secondary text-secondary-foreground text-sm font-medium rounded-lg hover:bg-secondary/80 transition-colors disabled:opacity-50"
                          >
                            {applyingDiscount ? "..." : "Apply"}
                          </button>
                        </div>
                        {discountError && <p className="text-destructive text-xs mt-1.5">{discountError}</p>}
                      </div>
                    )}
                  </>
                )}
              </div>

              <div className="space-y-3 mb-6">
                <div className="flex justify-between text-sm text-muted-foreground">
                  <span>Subtotal ({totalQuantity} {totalQuantity === 1 ? "ticket" : "tickets"})</span>
                  <span className="font-medium text-foreground">{formatNaira(subtotal)}</span>
                </div>

                {discountAmount > 0 && (
                  <div className="flex justify-between text-sm text-success">
                    <span>Discount</span>
                    <span className="font-medium">-{formatNaira(discountAmount)}</span>
                  </div>
                )}

                {subtotal > 0 && (
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground">CirclePass Service Fee</span>
                    {event.absorb_fees ? (
                      <span className="text-green-600 font-medium">Absorbed by organiser</span>
                    ) : (
                      <span className="font-medium text-foreground">{formatNaira(fee)}</span>
                    )}
                  </div>
                )}

                <div className="flex justify-between text-lg font-bold text-foreground pt-3 border-t border-border/50">
                  <span>Total</span>
                  <span>{formatNaira(total)}</span>
                </div>
              </div>

              <button
                onClick={handleSubmit}
                disabled={totalQuantity === 0 || isLoading || isVerifying}
                className="w-full py-3.5 px-4 rounded-xl font-medium text-white shadow-sm flex items-center justify-center gap-2 transition-all active:scale-[0.98] disabled:active:scale-100 disabled:opacity-50 disabled:cursor-not-allowed bg-primary hover:bg-primary/90 shadow-primary/20"
              >
                {isLoading || isVerifying ? (
                  <span className="flex items-center gap-2">
                    <svg className="animate-spin -ml-1 mr-2 h-4 w-4 text-white" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                    </svg>
                    {isVerifying ? "Verifying Payment..." : "Processing..."}
                  </span>
                ) : total === 0 ? (
                  "Complete Registration"
                ) : (
                  `Pay ${formatNaira(total)}`
                )}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

