"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "@/context/AuthContext";
import { createEvent, updateEvent, submitEvent, getCategories } from "@/lib/api/events";
import { Save, Send, AlertCircle, Plus, Trash2, ArrowLeft, ArrowUp, ArrowDown } from "lucide-react";
import Link from "next/link";
import { toast } from "react-hot-toast";
import { uploadToS3 } from "@/utils/s3Upload";
import { API_URL as API } from "@/lib/api/config";





function detectMeetingPlatform(url: string): string {
  const u = (url || "").toLowerCase();
  if (u.includes("zoom.")) return "Zoom";
  if (u.includes("meet.google.")) return "Google Meet";
  if (u.includes("teams.microsoft.") || u.includes("teams.live.")) return "Microsoft Teams";
  if (u.includes("youtube.") || u.includes("youtu.be")) return "YouTube Live";
  return url.trim() ? "Online" : "";
}

function parseSafeDate(dateString: string | null | undefined): Date | null {
  if (!dateString) return null;
  let str = String(dateString).trim();
  if (/^\d{4}-\d{2}-\d{2}\s\d{2}:\d{2}(:\d{2})?/.test(str)) {
    str = str.replace(' ', 'T');
  }
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(str)) {
    str += ':00';
  }
  const d = new Date(str);
  return isNaN(d.getTime()) ? null : d;
}

function getLocalDatetimeString(dateString: string | null | undefined): string {
  const d = parseSafeDate(dateString);
  if (!d) return "";
  const pad = (n: number) => n.toString().padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

type LineupMemberDraft = {
  section_name: string;
  role: string;
  name: string;
  bio: string;
  photo: string;
  x_url: string;
  instagram_url: string;
  linkedin_url: string;
  facebook_url: string;
  whatsapp_url: string;
  website_url: string;
};

const EMPTY_LINEUP_MEMBER = (section: string): LineupMemberDraft => ({
  section_name: section,
  role: "",
  name: "",
  bio: "",
  photo: "",
  x_url: "",
  instagram_url: "",
  linkedin_url: "",
  facebook_url: "",
  whatsapp_url: "",
  website_url: "",
});

export default function EventForm({ initialData, eventId }: { initialData?: any; eventId?: string }) {
  const { data: session } = useSession();
  const [locationQuery, setLocationQuery] = useState("");
  const [isTBA, setIsTBA] = useState(false);
  const [suggestions, setSuggestions] = useState<any[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [eventStatus, setEventStatus] = useState("DRAFT");
  const [slug, setSlug] = useState("");
  const [slugEdited, setSlugEdited] = useState(false);
  const [slugState, setSlugState] = useState<{ checking: boolean; available: boolean | null; reason?: string; suggestion?: string }>({ checking: false, available: null });
  const [coverPreview, setCoverPreview] = useState<string>("");
  const [copiedCoverUrl, setCopiedCoverUrl] = useState<string>("");
  const [showPreview, setShowPreview] = useState(false);
  const [savedVenues, setSavedVenues] = useState<any[]>([]);
  const [organizerEvents, setOrganizerEvents] = useState<any[]>([]);
  const [copySourceId, setCopySourceId] = useState<string>("");
  const [copying, setCopying] = useState(false);
  const [copyParts, setCopyParts] = useState<Record<string, boolean>>({
    flyer_banner: true,
    description: true,
    tickets: true,
    lineup: true,
    event_tags: true,
    social_links: true,
    faqs: true,
    settings: true,
  });
  const [customTag, setCustomTag] = useState("");
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const [lineupMembers, setLineupMembers] = useState<LineupMemberDraft[]>([]);
  const [lineupSections, setLineupSections] = useState<string[]>([]);
  const [showSectionPicker, setShowSectionPicker] = useState(false);
  const [customSectionName, setCustomSectionName] = useState("");
  const [uploadingLineupIdx, setUploadingLineupIdx] = useState<number | null>(null);
  const [dragLineupIdx, setDragLineupIdx] = useState<number | null>(null);
  const [formData, setFormData] = useState({
    title: "",
    description: "",
    category: "",
    event_type: "PHYSICAL",
    is_online: false,
    venue: "",
    country: "",
    state: "",
    city: "",
    start_time: "",
    end_time: "",
    capacity: 0,
    absorb_fees: false,
    cover_image: null as File | null,
    organizer_contact: "",
    notification_email: "",
    emergency_contact: "",
    age_restriction: "",
    dress_code: "",
    lineup: "",
    tags: [] as string[],
    waitlist_enabled: false,
    personalized_dp_enabled: false,
    buyer_referral_reward_type: "NONE",
    buyer_referral_reward_value: 0,
    interest_list_enabled: false,
    interest_list_fields: [] as string[],
    interest_custom_questions: [] as string[],
    pre_sale_mode: "AUTOMATIC",
    pre_sale_discount_percent: 0,
    pre_sale_discount_hours: 48,
    has_onsite_services: false,
    visibility: "PUBLIC",
    private_password: "",
  instagram_handle: "",
    tiktok_handle: "",
    whatsapp_group_link: "",
    location_name: "",
    latitude: null as number | null,
    longitude: null as number | null,
    meeting_link: "",
    meeting_platform: "",
    meeting_passcode: "",
    meeting_notes: "",
    link_release: "IMMEDIATE",
    link_release_hours: 1,
    reminder_24h_enabled: true,
    reminder_3h_enabled: true,
    reminder_24h_text: "",
    reminder_3h_text: "",
  });


  useEffect(() => {
    if (!eventId && !initialData) {
      const saved = localStorage.getItem("circlepass_draft_event");
      if (saved) {
        try {
          const draft = JSON.parse(saved);
          if (draft.formData) setFormData(prev => ({ ...prev, ...draft.formData, cover_image: null }));
          if (draft.ticketTypes) setTicketTypes(draft.ticketTypes);
          if (Array.isArray(draft.lineupMembers)) setLineupMembers(draft.lineupMembers);
          if (Array.isArray(draft.lineupSections)) setLineupSections(draft.lineupSections);
          if (draft.isTBA !== undefined) setIsTBA(draft.isTBA);
          if (draft.locationQuery !== undefined) setLocationQuery(draft.locationQuery);
        } catch (e) {
          console.error("Failed to parse draft", e);
        }
      }
    }

    if (initialData) {
      setFormData(prev => ({
        ...prev,
        title: initialData.title || "",
        description: initialData.description || "",
        category: initialData.category?.id?.toString() || "",
        event_type: initialData.event_type || "PHYSICAL",
        is_online: initialData.is_online || false,
        venue: initialData.venue?.name || initialData.venue || "",
        country: initialData.country || "",
        state: initialData.state || "",
        city: initialData.city || "",
        start_time: getLocalDatetimeString(initialData.start_time),
        end_time: getLocalDatetimeString(initialData.end_time),
        capacity: initialData.capacity || 0,
        absorb_fees: initialData.absorb_fees || false,
        organizer_contact: initialData.organizer_contact || "",
        notification_email: initialData.notification_email || "",
        emergency_contact: initialData.emergency_contact || "",
        age_restriction: initialData.age_restriction || "",
        dress_code: initialData.dress_code || "",
        lineup: initialData.lineup || "",
        tags: Array.isArray(initialData.tags) ? initialData.tags : [],
        waitlist_enabled: Boolean(initialData.waitlist_enabled),
        personalized_dp_enabled: initialData.personalized_dp_enabled || false,
        buyer_referral_reward_type: initialData.buyer_referral_reward_type || "NONE",
        buyer_referral_reward_value: initialData.buyer_referral_reward_value || 0,
        interest_list_enabled: Boolean(initialData.interest_list_enabled),
        interest_list_fields: Array.isArray(initialData.interest_list_fields) ? initialData.interest_list_fields : [],
        interest_custom_questions: Array.isArray(initialData.interest_custom_questions) ? initialData.interest_custom_questions : [],
        pre_sale_mode: initialData.pre_sale_mode || "AUTOMATIC",
        pre_sale_discount_percent: Number(initialData.pre_sale_discount_percent) || 0,
        pre_sale_discount_hours: Number(initialData.pre_sale_discount_hours) || 48,
        has_onsite_services: initialData.has_onsite_services || false,
        visibility: initialData.visibility || "PUBLIC",
        private_password: initialData.private_password || "",
        instagram_handle: initialData.instagram_handle || "",
        tiktok_handle: initialData.tiktok_handle || "",
        whatsapp_group_link: initialData.whatsapp_group_link || "",
        location_name: initialData.location_name || "",
        latitude: initialData.venue?.latitude ? Number(initialData.venue.latitude) : null,
        longitude: initialData.venue?.longitude ? Number(initialData.venue.longitude) : null,
        meeting_link: initialData.meeting_link || "",
        meeting_platform: initialData.meeting_platform || "",
        meeting_passcode: initialData.meeting_passcode || "",
        meeting_notes: initialData.meeting_notes || "",
        link_release: initialData.link_release || "IMMEDIATE",
        link_release_hours: initialData.link_release_hours || 1,
        reminder_24h_enabled: initialData.reminder_24h_enabled !== false,
        reminder_3h_enabled: initialData.reminder_3h_enabled !== false,
        reminder_24h_text: initialData.reminder_24h_text || "",
        reminder_3h_text: initialData.reminder_3h_text || "",
      }));
      setSlug(initialData.slug || "");
      setSlugEdited(true);
      setEventStatus(initialData.status || "DRAFT");
      
      if (initialData.venue === "TBA") {
        setIsTBA(true);
      }
      
      if (initialData.ticket_types && initialData.ticket_types.length > 0) {
        setTicketTypes(initialData.ticket_types.map((t: any) => ({
          ...t,
          price: t.price ? (t.price / 100).toString() : "0", // Convert kobo to naira
          sale_start: getLocalDatetimeString(t.sale_start),
          sale_end: getLocalDatetimeString(t.sale_end),
          is_active: t.is_active !== false,
          is_private: Boolean(t.is_private),
        })));
      }
      const existingLineup = Array.isArray(initialData.lineup_members) ? initialData.lineup_members : [];
      if (existingLineup.length > 0) {
        setLineupMembers(existingLineup.map((m: any) => ({
          section_name: m.section_name || "Lineup",
          role: m.role || "",
          name: m.name || "",
          bio: m.bio || "",
          photo: m.photo || "",
          x_url: m.x_url || "",
          instagram_url: m.instagram_url || "",
          linkedin_url: m.linkedin_url || "",
          facebook_url: m.facebook_url || "",
          whatsapp_url: m.whatsapp_url || "",
          website_url: m.website_url || "",
        })));
        setLineupSections(Array.from(new Set(existingLineup.map((m: any) => (m.section_name || "Lineup").trim() || "Lineup"))));
      }
    }
  }, [initialData]);

  // Load previously used venues and (on Create Event) the organiser's other events.
  useEffect(() => {
    const token = (session as any)?.accessToken;
    if (!token) return;
    let cancelled = false;
    fetch(`${API}/organizer/venues/`, { headers: { Authorization: `Bearer ${token}` } })
      .then((res) => (res.ok ? res.json() : []))
      .then((data) => {
        if (!cancelled && Array.isArray(data)) setSavedVenues(data);
      })
      .catch(() => {});
    if (!eventId) {
      fetch(`${API}/events/`, { headers: { Authorization: `Bearer ${token}` } })
        .then((res) => (res.ok ? res.json() : []))
        .then((data) => {
          const list = Array.isArray(data) ? data : (data.results || []);
          if (!cancelled) setOrganizerEvents(list);
        })
        .catch(() => {});
    }
    return () => {
      cancelled = true;
    };
  }, [session, eventId]);

  const savedVenueSuggestions = (query: string) => {
    const needle = query.trim().toLowerCase();
    return savedVenues
      .filter((v) => {
        if (!needle) return true;
        return `${v.name || ""} ${v.address || ""} ${v.city || ""} ${v.state || ""}`.toLowerCase().includes(needle);
      })
      .slice(0, 5)
      .map((v) => ({
        id: `venue-${v.id}`,
        displayName: v.name,
        fullText: [v.address, v.city, v.state].filter(Boolean).join(", "),
        venue: v,
      }));
  };

  useEffect(() => {
    if (!locationQuery || locationQuery === formData.venue) {
      setSuggestions([]);
      return;
    }

    const query = locationQuery.trim();
    const savedMatches = savedVenueSuggestions(query);
    if (query.length < 3) {
      setSuggestions(savedMatches);
      setShowSuggestions(savedMatches.length > 0);
      return;
    }

    setSuggestions(savedMatches);
    setShowSuggestions(savedMatches.length > 0);

    const timer = setTimeout(async () => {
      setIsSearching(true);
      const googleKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;

      // Google Places Autocomplete when a key is configured (address + map pin).
      if (googleKey) {
        try {
          const res = await fetch("https://places.googleapis.com/v1/places:autocomplete", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "X-Goog-Api-Key": googleKey,
            },
            body: JSON.stringify({
              input: query,
              includedRegionCodes: ["ng"],
              languageCode: "en",
            }),
          });
          if (res.ok) {
            const data = await res.json();
            const list = (data.suggestions || [])
              .filter((s: any) => s.placePrediction)
              .map((s: any) => ({
                id: s.placePrediction.placeId,
                placeId: s.placePrediction.placeId,
                displayName:
                  s.placePrediction.structuredFormat?.mainText?.text ||
                  s.placePrediction.text?.text ||
                  "",
                fullText: s.placePrediction.text?.text || "",
              }));
            setSuggestions([...savedMatches, ...list]);
            setShowSuggestions(true);
            setIsSearching(false);
            return;
          }
        } catch (err) {
          console.error("Google Places search failed, falling back to OpenStreetMap", err);
        }
      }

      // OpenStreetMap fallback (works without an API key).
      try {
        const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query)}&addressdetails=1&limit=5`);
        const data = await res.json();
        const list = (Array.isArray(data) ? data : []).map((place: any) => ({
          id: String(place.place_id || place.osm_id || place.display_name),
          displayName: place.display_name.split(',')[0],
          fullText: place.display_name,
          raw: place,
        }));
        setSuggestions([...savedMatches, ...list]);
        setShowSuggestions(true);
      } catch (err) {
        console.error("Location search failed", err);
      } finally {
        setIsSearching(false);
      }
    }, 450);

    return () => clearTimeout(timer);
  }, [locationQuery, formData.venue, savedVenues]);

  const handleSelectLocation = async (place: any) => {
    setShowSuggestions(false);

    // Previously used venue picked from the organiser's saved list.
    if (place.venue) {
      const v = place.venue;
      setFormData(prev => ({
        ...prev,
        venue: v.name || "",
        location_name: prev.location_name || v.name || "",
        city: v.city || "",
        state: v.state || "",
        country: v.country || "Nigeria",
        latitude: v.latitude ?? null,
        longitude: v.longitude ?? null,
      }));
      setLocationQuery(v.name || "");
      return;
    }

    // Google Places details: name, full address, city, state, country, pin.
    if (place.placeId) {
      const googleKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
      try {
        const res = await fetch(
          `https://places.googleapis.com/v1/places/${encodeURIComponent(place.placeId)}?languageCode=en`,
          {
            headers: {
              "X-Goog-Api-Key": googleKey as string,
              "X-Goog-FieldMask": "id,displayName,formattedAddress,addressComponents,location",
            },
          },
        );
        if (res.ok) {
          const details = await res.json();
          const components: any[] = details.addressComponents || [];
          const pick = (type: string) => {
            const match =
              components.find((c) => c.types?.includes(type)) ||
              components.find((c) => c.types?.includes(`${type}_level`));
            return match?.longText || match?.shortText || "";
          };
          const city =
            pick("locality") ||
            pick("postal_town") ||
            pick("administrative_area_level_2") ||
            pick("sublocality");
          const state = pick("administrative_area_level_1");
          const country = pick("country");
          const venueName = details.displayName?.text || place.displayName || "";
          const address = details.formattedAddress || place.fullText || "";
          const fullVenue =
            venueName && address && !address.toLowerCase().startsWith(venueName.toLowerCase())
              ? `${venueName}, ${address}`
              : address || venueName;

          setFormData(prev => ({
            ...prev,
            venue: fullVenue,
            location_name: prev.location_name || venueName,
            city: city || prev.city,
            state: state || prev.state,
            country: country || prev.country,
            latitude: details.location?.latitude ?? prev.latitude,
            longitude: details.location?.longitude ?? prev.longitude,
          }));
          setLocationQuery(fullVenue);
          return;
        }
      } catch (err) {
        console.error("Google Place details failed", err);
      }
    }

    // OpenStreetMap (or cached Google suggestion) fallback.
    const raw = place.raw || place;
    const address = raw.address || {};
    const city = address.city || address.town || address.village || address.county || "";
    const state = address.state || address.region || "";
    const country = address.country || "";
    const displayName = raw.display_name || place.fullText || place.displayName || "";
    const venueName = (place.displayName || displayName).split(",")[0] || displayName;
    const fullVenue = venueName + (city && city !== venueName ? `, ${city}` : "");

    const lat = raw.lat ? Number(raw.lat) : null;
    const lng = raw.lon ? Number(raw.lon) : null;
    setFormData(prev => ({
      ...prev,
      venue: fullVenue,
      location_name: prev.location_name || venueName,
      city: city,
      state: state,
      country: country,
      latitude: Number.isFinite(lat as number) ? lat : null,
      longitude: Number.isFinite(lng as number) ? lng : null,
    }));

    setLocationQuery(fullVenue);
  };

  // Auto-fill the short event link from the title until the organiser edits it.
  useEffect(() => {
    if (!slugEdited && !eventId) {
      setSlug((formData.title || "").toLowerCase().replace(/[^a-z0-9]/g, ""));
    }
  }, [formData.title, slugEdited, eventId]);

  // Real-time availability check for the event link.
  useEffect(() => {
    const clean = (slug || "").toLowerCase().replace(/[^a-z0-9]/g, "");
    if (!clean) {
      setSlugState({ checking: false, available: null });
      return;
    }
    const timer = setTimeout(async () => {
      setSlugState(prev => ({ ...prev, checking: true }));
      try {
        const qs = `slug=${encodeURIComponent(clean)}${eventId ? `&exclude=${eventId}` : ""}`;
        const res = await fetch(`${API}/events/check-slug/?${qs}`);
        const data = await res.json();
        setSlugState({ checking: false, available: Boolean(data.available), reason: data.reason, suggestion: data.suggestion });
      } catch {
        setSlugState({ checking: false, available: null });
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [slug, eventId]);

  const [resendStatus, setResendStatus] = useState<'idle' | 'sending' | 'sent' | 'failed'>('idle');
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [categories, setCategories] = useState<any[]>([]);

  useEffect(() => {
    async function fetchCats() {
      try {
        const data = await getCategories();
        const cats = Array.isArray(data) ? data : (data.results || []);
        setCategories(cats);
      } catch (err) {
        console.error("Failed to fetch categories", err);
      }
    }
    fetchCats();
  }, []);



  const [ticketTypes, setTicketTypes] = useState<any[]>([
    { name: "GENERAL ADMISSION", price: 0, quantity: 100, tier: "FREE", description: "", sale_start: "", sale_end: "", is_active: true }
  ]);

  const handleClearAll = () => {
    localStorage.removeItem("circlepass_draft_event");
    setFormData({
      title: "",
      description: "",
      category: "",
      event_type: "PHYSICAL",
      is_online: false,
      venue: "",
      country: "",
      state: "",
      city: "",
      start_time: "",
      end_time: "",
      capacity: 0,
      absorb_fees: false,
      cover_image: null,
      organizer_contact: "",
      notification_email: "",
      emergency_contact: "",
      age_restriction: "",
      dress_code: "",
      lineup: "",
      tags: [],
      waitlist_enabled: false,
      personalized_dp_enabled: false,
      buyer_referral_reward_type: "NONE",
      buyer_referral_reward_value: 0,
      interest_list_enabled: false,
      interest_list_fields: [] as string[],
      interest_custom_questions: [] as string[],
      pre_sale_mode: "AUTOMATIC",
      pre_sale_discount_percent: 0,
      pre_sale_discount_hours: 48,
      has_onsite_services: false,
      visibility: "PUBLIC",
      private_password: "",
      instagram_handle: "",
      tiktok_handle: "",
      whatsapp_group_link: "",
      location_name: "",
      latitude: null,
      longitude: null,
      meeting_link: "",
      meeting_platform: "",
      meeting_passcode: "",
      meeting_notes: "",
      link_release: "IMMEDIATE",
      link_release_hours: 1,
      reminder_24h_enabled: true,
      reminder_3h_enabled: true,
      reminder_24h_text: "",
      reminder_3h_text: "",
    });
    setTicketTypes([
      { name: "GENERAL ADMISSION", price: 0, quantity: 100, tier: "FREE", description: "", sale_start: "", sale_end: "", is_active: true },
    ]);
    setLineupMembers([]);
    setLineupSections([]);
    setShowSectionPicker(false);
    setCustomSectionName("");
    setIsTBA(false);
    setLocationQuery("");
    setCoverPreview("");
    setCopiedCoverUrl("");
    setSlug("");
    setSlugEdited(false);
    setShowClearConfirm(false);
    setError("");
    toast.success("All fields cleared.");
  };

  // Auto-save draft on change (only for new events)
  useEffect(() => {
    if (!eventId) {
      const draft = {
        formData: { ...formData, cover_image: null },
        ticketTypes,
        lineupMembers,
        lineupSections,
        isTBA,
        locationQuery
      };
      localStorage.setItem("circlepass_draft_event", JSON.stringify(draft));
    }
  }, [formData, ticketTypes, lineupMembers, lineupSections, isTBA, locationQuery, eventId]);

  const addLineupSection = (rawName: string) => {
    const name = (rawName || '').trim().replace(/\s+/g, ' ');
    if (!name) return;
    setLineupSections(prev => (prev.some(s => s.toLowerCase() === name.toLowerCase()) ? prev : [...prev, name]));
    setShowSectionPicker(false);
    setCustomSectionName("");
  };

  const renameLineupSection = (oldName: string, newName: string) => {
    setLineupSections(prev => prev.map(s => (s === oldName ? newName : s)));
    setLineupMembers(prev => prev.map(m => (m.section_name === oldName ? { ...m, section_name: newName } : m)));
  };

  const removeLineupSection = (name: string) => {
    setLineupSections(prev => prev.filter(s => s !== name));
    setLineupMembers(prev => prev.filter(m => m.section_name !== name));
  };

  const addLineupMember = (section: string) => {
    setLineupMembers(prev => [...prev, EMPTY_LINEUP_MEMBER(section)]);
  };

  const updateLineupMember = (index: number, field: keyof LineupMemberDraft, value: string) => {
    setLineupMembers(prev => prev.map((m, i) => (i === index ? { ...m, [field]: value } : m)));
  };

  const removeLineupMember = (index: number) => {
    setLineupMembers(prev => prev.filter((_, i) => i !== index));
  };

  const moveLineupMember = (section: string, index: number, dir: -1 | 1) => {
    setLineupMembers(prev => {
      const positions = prev.map((m, i) => (m.section_name === section ? i : -1)).filter(i => i >= 0);
      const at = positions.indexOf(index);
      const swapWith = positions[at + dir];
      if (at < 0 || swapWith === undefined) return prev;
      const next = [...prev];
      [next[index], next[swapWith]] = [next[swapWith], next[index]];
      return next;
    });
  };

  const dropLineupMember = (targetIndex: number) => {
    if (dragLineupIdx === null || dragLineupIdx === targetIndex) {
      setDragLineupIdx(null);
      return;
    }
    setLineupMembers(prev => {
      const next = [...prev];
      const dragged = next[dragLineupIdx];
      const targetSection = next[targetIndex]?.section_name || dragged.section_name;
      const moved = { ...dragged, section_name: targetSection };
      next.splice(dragLineupIdx, 1);
      const insertAt = dragLineupIdx < targetIndex ? targetIndex - 1 : targetIndex;
      next.splice(insertAt, 0, moved);
      return next;
    });
    setDragLineupIdx(null);
  };

  const handleLineupPhoto = async (index: number, file: File | null) => {
    if (!file) return;
    const token = (session as any)?.accessToken;
    if (!token) {
      toast.error("Not authenticated.");
      return;
    }
    setUploadingLineupIdx(index);
    try {
      const url = await uploadToS3(file, "lineup_photos", token);
      updateLineupMember(index, "photo", url);
      toast.success("Photo uploaded.");
    } catch (err: any) {
      toast.error(err?.message || "Could not upload photo.");
    } finally {
      setUploadingLineupIdx(null);
    }
  };

  const handleTicketChange = (index: number, field: string, value: string | number | boolean) => {
    const updated = [...ticketTypes];
    updated[index] = { ...updated[index], [field]: value };
    if (field === 'tier' && value === 'FREE') {
      updated[index].price = 0;
    }
    setTicketTypes(updated);
  };

  const addTicketType = () => {
    setTicketTypes([...ticketTypes, { name: "", price: 0, quantity: 0, tier: "FREE", description: "", sale_start: "", sale_end: "", is_active: true }]);
  };

  const removeTicketType = (index: number) => {
    setTicketTypes(ticketTypes.filter((_, i) => i !== index));
  };

  // Reorder tiers. The array order is what the event page (and checkout)
  // renders, and it is persisted as sort_order on save.
  const moveTicketType = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= ticketTypes.length) return;
    const updated = [...ticketTypes];
    [updated[index], updated[target]] = [updated[target], updated[index]];
    setTicketTypes(updated);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      setCopiedCoverUrl("");
      setFormData({ ...formData, cover_image: e.target.files[0] });
      try {
        setCoverPreview(URL.createObjectURL(e.target.files[0]));
      } catch {}
    }
  };

  const handleResendVerification = async () => {
    const email = session?.user?.email;
    if (!email || resendStatus === 'sending') return;
    setResendStatus('sending');
    try {
      const res = await fetch(`${API}/auth/users/resend_activation/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      setResendStatus(res.ok ? 'sent' : 'failed');
    } catch {
      setResendStatus('failed');
    }
  };

  const validateForm = (isPublishing: boolean) => {

    if (!isPublishing) {
      if (!formData.title) {
        toast.error("You must at least provide an Event Title to save a draft.");
        return false;
      }
      if (formData.start_time && formData.end_time) {
        if (new Date(formData.end_time) <= new Date(formData.start_time)) {
          toast.error("End time must be after the start time.");
          return false;
        }
      }
      return true;
    }

    if (formData.start_time && formData.end_time) {
      const start = parseSafeDate(formData.start_time);
      const end = parseSafeDate(formData.end_time);
      if (!start || !end) {
        toast.error("Please enter valid start and end dates.");
        return false;
      }
      if (end <= start) {
        toast.error("End time must be after the start time.");
        return false;
      }
      if (!eventId && start.getTime() < Date.now() - 5 * 60 * 1000) {
        toast.error("Start time cannot be in the past.");
        return false;
      }
    }
if (!formData.title || !formData.start_time || !formData.end_time || !formData.organizer_contact || !formData.notification_email || !formData.category) {
      toast.error("Please fill out all required fields (Title, Category, Start Time, End Time, Organiser Contact, Event Notification Email).");
      return false;
    }
    if (slugState.available === false) {
      toast.error(slugState.suggestion ? `That event link is taken. Try ${slugState.suggestion}.` : "That event link is unavailable.");
      return false;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.notification_email.trim())) {
      toast.error("Please enter a valid Event Notification Email.");
      return false;
    }
    const totalTickets = ticketTypes.reduce((acc, curr) => acc + Number(curr.quantity), 0);
    if (totalTickets > formData.capacity) {
      toast.error(`Total tickets (${totalTickets}) cannot exceed event capacity (${formData.capacity}).`);
      return false;
    }
    
    // Ticket validation
    for (const ticket of ticketTypes) {
      if (!ticket.name.trim()) {
        toast.error("All ticket types must have a name.");
        return false;
      }
      const q = parseInt(ticket.quantity as any) || 0;
      const p = parseInt(ticket.price as any) || 0;
      if (q <= 0) {
        toast.error("All ticket types must have a quantity greater than 0.");
        return false;
      }
      if (ticket.tier !== 'FREE' && p <= 0) {
        toast.error(`Ticket '${ticket.name}' must have a price greater than ₦0.`);
        return false;
      }
      if (ticket.sale_start && ticket.sale_end) {
        const sStart = parseSafeDate(ticket.sale_start);
        const sEnd = parseSafeDate(ticket.sale_end);
        if (sStart && sEnd && sEnd <= sStart) {
          toast.error(`Ticket '${ticket.name}' sale end date must be after sale start date.`);
          return false;
        }
      }
    }
    
    return true;
  };

  const handleSave = async (submitAfterSave: boolean) => {
    if (!validateForm(submitAfterSave)) return;
    if (!session?.accessToken) {
      toast.error("Not authenticated.");
      return;
    }
    if ((session as any)?.user?.isEmailVerified === false) {
      const msg = "Verify your email address before creating or publishing an event. We sent a 4-digit code to your inbox.";
      setError(msg);
      toast.error(msg);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const ticketsWithKobo = ticketTypes.map((t, idx) => ({
        ...t,
        // Array position is the display order everywhere the event is shown.
        // Send it explicitly because the spread above carries the old value.
        sort_order: idx,
        quantity: parseInt(t.quantity as any) || 0,
        price: (parseInt(t.price as any) || 0) * 100,
        sale_start: t.sale_start ? (parseSafeDate(t.sale_start)?.toISOString() || null) : null,
        sale_end: t.sale_end ? (parseSafeDate(t.sale_end)?.toISOString() || null) : null,
        sale_start_on_previous_sellout: Boolean(t.sale_start_on_previous_sellout),
        is_active: t.is_active !== false,
        is_private: Boolean(t.is_private),
      }));
      
      const payload = new FormData();
      payload.append('title', formData.title);
      if (slug.trim()) payload.append('slug', slug.trim().toLowerCase().replace(/[^a-z0-9]/g, ''));
      payload.append('description', formData.description);
      if (formData.latitude !== null && formData.longitude !== null) {
        payload.append('latitude', String(formData.latitude));
        payload.append('longitude', String(formData.longitude));
      }
      payload.append('category', formData.category);
      payload.append('event_type', formData.event_type);
      payload.append('is_online', String(formData.event_type === 'ONLINE' || formData.event_type === 'HYBRID'));
      payload.append('meeting_link', formData.meeting_link || '');
      payload.append('meeting_platform', formData.meeting_platform || detectMeetingPlatform(formData.meeting_link || ''));
      payload.append('meeting_passcode', formData.meeting_passcode || '');
      payload.append('meeting_notes', formData.meeting_notes || '');
      payload.append('link_release', formData.link_release || 'IMMEDIATE');
      payload.append('link_release_hours', String(formData.link_release_hours || 1));
      payload.append('venue', formData.venue);
      payload.append('country', formData.country);
      payload.append('state', formData.state);
      payload.append('city', formData.city);
      if (formData.start_time) {
        const s = parseSafeDate(formData.start_time);
        if (s) payload.append('start_time', s.toISOString());
      }
      if (formData.end_time) {
        const e = parseSafeDate(formData.end_time);
        if (e) payload.append('end_time', e.toISOString());
      }
      payload.append('capacity', String(formData.capacity));
      payload.append('absorb_fees', String(formData.absorb_fees));
      
      payload.append('organizer_contact', formData.organizer_contact);
      payload.append('notification_email', formData.notification_email.trim());
      payload.append('emergency_contact', formData.emergency_contact);
      payload.append('age_restriction', formData.age_restriction);
      payload.append('dress_code', formData.dress_code);
      payload.append('lineup', formData.lineup);
      payload.append('lineup_members', JSON.stringify(
        lineupMembers
          .filter(m => (m.name || '').trim())
          .map(m => ({ ...m, name: m.name.trim(), section_name: (m.section_name || 'Lineup').trim() || 'Lineup' }))
      ));
      const effectiveTags = Array.from(new Set([
        ...(formData.tags || []),
        formData.age_restriction.trim(),
        formData.dress_code.trim(),
      ].filter(Boolean)));
      payload.append('tags', JSON.stringify(effectiveTags));
      payload.append('waitlist_enabled', String(Boolean(formData.waitlist_enabled)));
      payload.append('personalized_dp_enabled', String(formData.personalized_dp_enabled));
      payload.append('buyer_referral_reward_type', formData.buyer_referral_reward_type || 'NONE');
      payload.append('buyer_referral_reward_value', String(Number(formData.buyer_referral_reward_value) || 0));
      payload.append('interest_list_enabled', String(Boolean(formData.interest_list_enabled)));
      payload.append('interest_list_fields', JSON.stringify(formData.interest_list_fields || []));
      payload.append('interest_custom_questions', JSON.stringify(
        (formData.interest_custom_questions || []).map((q: string) => (q || '').trim()).filter(Boolean).slice(0, 3)
      ));
      payload.append('pre_sale_mode', formData.pre_sale_mode || 'AUTOMATIC');
      payload.append('pre_sale_discount_percent', String(Number(formData.pre_sale_discount_percent) || 0));
      payload.append('pre_sale_discount_hours', String(Number(formData.pre_sale_discount_hours) || 48));
      payload.append('has_onsite_services', String(formData.has_onsite_services));
      payload.append('visibility', formData.visibility || 'PUBLIC');
      payload.append('private_password', formData.private_password || '');
      payload.append('reminder_24h_enabled', String(formData.reminder_24h_enabled !== false));
      payload.append('reminder_3h_enabled', String(formData.reminder_3h_enabled !== false));
      payload.append('reminder_24h_text', formData.reminder_24h_text || '');
      payload.append('reminder_3h_text', formData.reminder_3h_text || '');
      payload.append('instagram_handle', formData.instagram_handle);
      payload.append('tiktok_handle', formData.tiktok_handle);
      payload.append('whatsapp_group_link', formData.whatsapp_group_link || '');
      payload.append('location_name', formData.location_name);
      
      if (formData.cover_image) {
        const coverImageUrl = await uploadToS3(formData.cover_image as File, 'event_covers', session.accessToken as string);
        payload.append('cover_image', coverImageUrl);
      } else if (copiedCoverUrl) {
        payload.append('cover_image', copiedCoverUrl);
      }
      
      payload.append('ticket_types', JSON.stringify(ticketsWithKobo));

            let event;
      if (eventId) {
        event = await updateEvent(session.accessToken as string, eventId, payload);
      } else {
        event = await createEvent(session.accessToken as string, payload);
      }
      
      const targetId = eventId || event.id;
      
      if (submitAfterSave && eventStatus !== 'PUBLISHED' && eventStatus !== 'UNDER_REVIEW') {
        await submitEvent(session.accessToken as string, targetId);
        toast.success(eventId ? "Event updated and published!" : "Event created and published successfully!");
      } else {
        toast.success(eventId ? "Event updated successfully!" : "Event saved as draft successfully!");
      }
      
      router.push(`/organizer/events/${targetId}/overview`);
      router.refresh();
    } catch (err: any) {
      toast.error(err.message || "Something went wrong.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="p-8 max-w-4xl mx-auto flex flex-col min-h-screen">
      <Link href="/organizer/events" className="text-muted-foreground hover:text-muted-foreground flex items-center gap-2 mb-6 w-fit font-medium transition">
        <ArrowLeft className="w-4 h-4" />
        Back to Events
      </Link>
      
      <header className="mb-8">
        <h1 className="text-3xl font-bold text-foreground">{eventId ? "Edit Event" : "Create Event"}</h1>
        <p className="text-muted-foreground mt-2">Fill in the details below to draft or publish your new event.</p>
      </header>

      {!eventId && organizerEvents.length > 0 && (
        <div className="bg-background border border-border rounded-xl p-4 mb-6">
          <h3 className="text-sm font-bold text-foreground mb-1">Copy from another event</h3>
          <p className="text-xs text-muted-foreground mb-3">Pick an event you ran before and tick the parts to bring in.</p>
          <select
            value={copySourceId}
            onChange={(e) => setCopySourceId(e.target.value)}
            className="w-full sm:max-w-sm border border-border rounded-lg p-2.5 text-sm bg-background mb-3"
          >
            <option value="">Select an event...</option>
            {organizerEvents.map((ev: any) => (
              <option key={ev.id} value={ev.id}>{ev.title}</option>
            ))}
          </select>
          <div className="flex flex-wrap gap-x-5 gap-y-2 mb-3">
            {[
              ["flyer_banner", "Flyer and banner"],
              ["description", "Description"],
              ["tickets", "Tickets and tiers"],
              ["lineup", "Lineup"],
              ["event_tags", "Event tags"],
              ["social_links", "Social links"],
              ["faqs", "FAQs"],
              ["settings", "Settings"],
            ].map(([key, label]) => (
              <label key={key} className="inline-flex items-center gap-2 text-xs font-medium text-foreground cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(copyParts[key])}
                  onChange={(e) => setCopyParts({ ...copyParts, [key]: e.target.checked })}
                  className="w-4 h-4 accent-primary"
                />
                {label}
              </label>
            ))}
          </div>
          <button
            type="button"
            disabled={!copySourceId || copying}
            onClick={async () => {
              if (!copySourceId || !session?.accessToken) return;
              setCopying(true);
              try {
                const parts = Object.entries(copyParts).filter(([, v]) => v).map(([k]) => k).join(",");
                if (!parts) throw new Error("Tick at least one part to copy.");
                const res = await fetch(`${API}/events/${copySourceId}/copy-data/?parts=${encodeURIComponent(parts)}`, {
                  headers: { Authorization: `Bearer ${session.accessToken}` },
                });
                const data = await res.json().catch(() => ({}));
                if (!res.ok) throw new Error(data.detail || "Could not load event data.");
                setFormData(prev => {
                  const next: any = { ...prev };
                  if ("description" in data) next.description = data.description || "";
                  if ("lineup" in data) next.lineup = data.lineup || "";
                  if ("age_restriction" in data) next.age_restriction = data.age_restriction || "";
                  if ("dress_code" in data) next.dress_code = data.dress_code || "";
                  if (Array.isArray(data.tags)) next.tags = data.tags;
                  if ("instagram_handle" in data) next.instagram_handle = data.instagram_handle || "";
                  if ("tiktok_handle" in data) next.tiktok_handle = data.tiktok_handle || "";
                  if ("whatsapp_group_link" in data) next.whatsapp_group_link = data.whatsapp_group_link || "";
                  if (data.settings) {
                    const st = data.settings;
                    if (st.category) next.category = String(st.category);
                    if (st.event_type) next.event_type = st.event_type;
                    next.is_online = Boolean(st.is_online || st.event_type === "ONLINE");
                    if (st.capacity !== undefined) next.capacity = st.capacity;
                    next.absorb_fees = Boolean(st.absorb_fees);
                    next.personalized_dp_enabled = Boolean(st.personalized_dp_enabled);
                    next.waitlist_enabled = Boolean(st.waitlist_enabled);
                    next.has_onsite_services = Boolean(st.has_onsite_services);
                    if (st.visibility) next.visibility = st.visibility;
                    if (st.private_password !== undefined) next.private_password = st.private_password || '';
                    if (st.venue) {
                      next.venue = st.venue.name || "";
                      next.country = st.country || next.country;
                      next.state = st.state || next.state;
                      next.city = st.city || next.city;
                      next.location_name = st.location_name || next.location_name;
                      next.latitude = st.venue.latitude ?? next.latitude;
                      next.longitude = st.venue.longitude ?? next.longitude;
                    }
                  }
                  return next;
                });
                if (data.cover_image) {
                  setCopiedCoverUrl(data.cover_image);
                  setCoverPreview(data.cover_image);
                }
                if (Array.isArray(data.ticket_types) && data.ticket_types.length > 0) {
                  setTicketTypes(data.ticket_types.map((t: any) => ({
                    name: t.name || "GENERAL ADMISSION",
                    tier: t.tier || "REGULAR",
                    description: t.description || "",
                    price: String(Math.round(Number(t.price || 0) / 100)),
                    quantity: t.quantity ?? 100,
                    sale_start: "",
                    sale_end: "",
                    sale_start_on_previous_sellout: Boolean(t.sale_start_on_previous_sellout),
                    is_active: t.is_active !== false,
                    is_private: Boolean(t.is_private),
                  })));
                }
                if (data.settings?.venue?.name) {
                  setLocationQuery(data.settings.venue.name);
                }
                toast.success("Selected parts copied. Review the details and save your event.");
              } catch (err: any) {
                toast.error(err.message || "Could not copy event details.");
              } finally {
                setCopying(false);
              }
            }}
            className="px-4 py-2 rounded-lg bg-primary text-primary-foreground text-sm font-bold hover:bg-primary/90 disabled:opacity-50"
          >
            {copying ? "Copying..." : "Copy selected"}
          </button>
        </div>
      )}

      {session?.user && (session.user as any).isEmailVerified === false && (
        <div className="bg-amber-500/10 text-amber-800 dark:text-amber-300 p-4 rounded-lg mb-6 flex flex-col sm:flex-row sm:items-center gap-3 border border-amber-500/30">
          <AlertCircle className="w-5 h-5 flex-shrink-0" />
          <div className="flex-1 text-sm">
            <p className="font-semibold">Verify your email address to create or publish an event.</p>
            <p className="opacity-90">
              Enter the 4-digit code sent to {session.user.email}. You can keep browsing in the meantime.
            </p>
            {resendStatus === 'sent' && <p className="mt-1 font-medium">New code sent. Check your inbox.</p>}
            {resendStatus === 'failed' && <p className="mt-1 font-medium">Couldn&apos;t resend right now. Try again in a minute.</p>}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleResendVerification}
              disabled={resendStatus === 'sending'}
              className="px-3 py-2 rounded-lg border border-amber-500/40 text-xs font-bold hover:bg-amber-500/10 disabled:opacity-60"
            >
              {resendStatus === 'sending' ? "Sending..." : "Resend email"}
            </button>
            <Link
              href={`/verify-email?email=${encodeURIComponent(session.user.email || '')}&next=${encodeURIComponent(eventId ? `/organizer/events/${eventId}` : '/organizer/events/create')}`}
              className="px-3 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-bold hover:bg-primary/90"
            >
              Enter code
            </Link>
          </div>
        </div>
      )}

      {error && (
        <div className="bg-destructive/10 text-destructive p-4 rounded-lg mb-8 flex items-center gap-3 border border-destructive/30">
          <AlertCircle className="w-5 h-5 flex-shrink-0" />
          <p className="font-medium">{error}</p>
        </div>
      )}

      {showClearConfirm && (
        <div className="fixed inset-0 z-[100] bg-black/50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="bg-background border border-border rounded-2xl max-w-sm w-full p-5 shadow-xl">
            <h3 className="text-base font-bold text-foreground">Clear everything you&apos;ve entered?</h3>
            <p className="text-sm text-muted-foreground mt-1">This can&apos;t be undone. It clears every step, uploads, ticket tiers and lineup.</p>
            <div className="flex justify-end gap-2 mt-5">
              <button type="button" onClick={() => setShowClearConfirm(false)} className="px-4 py-2 rounded-lg border border-border text-sm font-bold hover:bg-secondary">Cancel</button>
              <button type="button" onClick={handleClearAll} className="px-4 py-2 rounded-lg bg-destructive text-destructive-foreground text-sm font-bold hover:bg-destructive/90">Clear</button>
            </div>
          </div>
        </div>
      )}

      <div className="space-y-8 bg-background p-8 rounded-xl shadow-sm border border-border">
        
        {/* Basic Info */}
        <section>
          <div className="flex items-center justify-between gap-3 mb-4 border-b pb-2">
            <h2 className="text-xl font-semibold text-foreground">Basic Information</h2>
            {!eventId && !initialData && (
              <button
                type="button"
                onClick={() => setShowClearConfirm(true)}
                className="inline-flex items-center gap-2 text-xs font-bold text-destructive hover:underline"
              >
                <Trash2 className="w-3.5 h-3.5" /> Clear all fields
              </button>
            )}
          </div>
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-muted-foreground mb-1">Event Title *</label>
              <input type="text" className="w-full border border-border rounded-lg p-2.5 focus:ring-2 focus:ring-primary outline-none" 
                value={formData.title} onChange={e => setFormData({...formData, title: e.target.value})} />
            </div>
            <div>
              <label className="block text-sm font-medium text-muted-foreground mb-1">Custom Event Link</label>
              <div className="flex items-center border border-border rounded-lg overflow-hidden focus-within:ring-2 focus-within:ring-primary bg-background">
                <span className="px-3 py-2.5 text-sm text-muted-foreground bg-secondary/50 border-r border-border whitespace-nowrap">thecirclepass.com/e/</span>
                <input
                  type="text"
                  className="flex-1 p-2.5 outline-none bg-transparent text-foreground"
                  value={slug}
                  placeholder="waterwars"
                  onChange={e => {
                    setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9]/g, ""));
                    setSlugEdited(true);
                  }}
                />
                <span className="px-3 text-sm font-medium whitespace-nowrap">
                  {slugState.checking ? (
                    <span className="text-muted-foreground">Checking…</span>
                  ) : slugState.available === true ? (
                    <span className="text-green-600">✓ Available</span>
                  ) : slugState.available === false ? (
                    <span className="text-red-600">{slugState.reason === "reserved" ? "Reserved" : "Taken"}</span>
                  ) : null}
                </span>
              </div>
              {slugState.available === false && (
                <p className="text-xs text-red-600 mt-1">
                  {slugState.reason === "reserved" ? "That word is reserved." : "That link is taken."}
                  {slugState.suggestion ? (
                    <> Try <button type="button" className="underline font-semibold" onClick={() => { setSlug(slugState.suggestion || ""); setSlugEdited(true); }}>{slugState.suggestion}</button> instead.</>
                  ) : null}
                </p>
              )}
              <p className="text-xs text-muted-foreground mt-1">Leave this as it is and we&apos;ll use your event name. Lowercase letters and numbers only.</p>
            </div>
            <div>
              <label className="block text-sm font-medium text-muted-foreground mb-1">Description</label>
              <textarea rows={6} className="w-full border border-border rounded-lg p-2.5 focus:ring-2 focus:ring-primary outline-none"
                value={formData.description} onChange={e => setFormData({...formData, description: e.target.value})} />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-muted-foreground mb-1">Category *</label>
                <select className="w-full border border-border rounded-lg p-2.5 outline-none bg-background text-foreground"
                  value={formData.category} onChange={e => setFormData({...formData, category: e.target.value})}>
                  <option value="" disabled>Select category</option>
                  {categories.filter((cat: any) => ["Music", "Comedy", "Sports", "Sport", "Festivals", "Festival", "Nightlife", "Tech", "Technology", "Conference", "Seminar"].includes(cat.name)).map((cat: any) => (
                    <option key={cat.id} value={cat.id || cat.name}>{cat.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-muted-foreground mb-1">Event Type</label>
                <select className="w-full border border-border rounded-lg p-2.5 outline-none bg-background text-foreground"
                  value={formData.event_type} onChange={e => setFormData({...formData, event_type: e.target.value})}>
                  <option value="PHYSICAL">Physical</option>
                  <option value="ONLINE">Online</option>
                  <option value="HYBRID">Hybrid</option>
                </select>
              </div>
            </div>
            
            <div>
              <label className="block text-sm font-medium text-muted-foreground mb-1">Event Flyer / Cover Image *</label>
              <input type="file" accept="image/*" className="w-full border border-border rounded-lg p-2.5 outline-none"
                onChange={handleFileChange} />
              <p className="text-xs text-muted-foreground mt-1">Recommended size: 1080 x 1350 px (4:5 portrait). Required to publish.</p>
              {coverPreview && (
                <div className="mt-3 flex items-start gap-4">
                  <div className="w-28 aspect-[4/5] rounded-lg overflow-hidden border border-border bg-secondary">
                    <img src={coverPreview} alt="Flyer preview" className="w-full h-full object-cover" />
                  </div>
                  <div className="w-40">
                    <p className="text-xs text-muted-foreground mb-1">Card crop preview</p>
                    <div className="w-40 h-24 rounded-lg overflow-hidden border border-border bg-secondary">
                      <img src={coverPreview} alt="Card crop preview" className="w-full h-full object-cover" />
                    </div>
                  </div>
                </div>
              )}
            </div>
            
            {formData.event_type !== 'ONLINE' && (
              <div className="space-y-4 border border-border rounded-lg p-4 bg-secondary/20">
                <h3 className="font-medium text-sm text-foreground mb-4">Location Details</h3>
                  <div className="flex items-center gap-2 mb-4 bg-background p-3 rounded-lg border border-border">
                    <input 
                      type="checkbox" 
                      id="isTBA" 
                      checked={isTBA} 
                      onChange={(e) => {
                        setIsTBA(e.target.checked);
                        if (e.target.checked) {
                          setFormData(prev => ({ ...prev, venue: "TBA", city: "TBA", state: "TBA", country: "Nigeria", location_name: "To Be Announced" }));
                          setLocationQuery("");
                        } else {
                          setFormData(prev => ({ ...prev, venue: "", city: "", state: "", location_name: "" }));
                        }
                      }} 
                      className="w-4 h-4 text-primary rounded border-border"
                    />
                    <label htmlFor="isTBA" className="text-sm font-medium text-foreground">Venue is To Be Announced (TBA)</label>
                  </div>

                
                <div>
                  <label className="block text-sm font-medium text-muted-foreground mb-1">Venue Location *</label>
                  <div className="relative">
                    <input 
                      type="text" 
                      placeholder="Search for venue or address..." 
                      className="w-full border border-border rounded-lg p-2.5 outline-none focus:ring-2 focus:ring-primary bg-background text-foreground"
                      value={locationQuery || formData.venue} 
                      onChange={e => {
                        setLocationQuery(e.target.value);
                        setFormData({...formData, venue: e.target.value});
                        setShowSuggestions(true);
                      }} 
                      onBlur={() => setTimeout(() => setShowSuggestions(false), 200)}
                    />
                    {isSearching && (
                      <div className="absolute right-3 top-3">
                        <div className="animate-spin h-4 w-4 border-2 border-primary border-t-transparent rounded-full"></div>
                      </div>
                    )}
                    {showSuggestions && suggestions.length > 0 && (
                      <ul className="absolute z-50 w-full mt-1 bg-background border border-border rounded-lg shadow-lg overflow-hidden max-h-60 overflow-y-auto">
                        {suggestions.map((place: any) => (
                          <li 
                            key={place.id} 
                            className="p-3 hover:bg-secondary cursor-pointer border-b border-border/50 last:border-0 text-sm transition-colors"
                            onClick={() => handleSelectLocation(place)}
                          >
                            <div className="font-medium text-foreground">{place.displayName}</div>
                            <div className="text-xs text-muted-foreground truncate">{place.fullText}</div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-muted-foreground mb-1">Location Name (Optional)</label>
                  <input type="text" placeholder="e.g. Main Hall, Hall B" className="w-full border border-border rounded-lg p-2.5 outline-none focus:ring-2 focus:ring-primary"
                    value={formData.location_name} onChange={e => setFormData({...formData, location_name: e.target.value})} />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-muted-foreground mb-1">Country</label>
                    <select className="w-full border border-border rounded-lg p-2.5 outline-none bg-background text-foreground"
                      value={formData.country} onChange={e => setFormData({...formData, country: e.target.value})}>
                      <option value="">Select Country</option>
                      <option value="Nigeria">Nigeria</option>
                      <option value="Ghana">Ghana</option>
                      <option value="Kenya">Kenya</option>
                      <option value="South Africa">South Africa</option>
                      <option value="United Kingdom">United Kingdom</option>
                      <option value="United States">United States</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-muted-foreground mb-1">State/Region</label>
                    <input type="text" className="w-full border border-border rounded-lg p-2.5 outline-none"
                      value={formData.state} onChange={e => setFormData({...formData, state: e.target.value})} />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-muted-foreground mb-1">City</label>
                    <input type="text" className="w-full border border-border rounded-lg p-2.5 outline-none"
                      value={formData.city} onChange={e => setFormData({...formData, city: e.target.value})} />
                  </div>
                </div>
              </div>
            )}

            {(formData.event_type === 'ONLINE' || formData.event_type === 'HYBRID') && (
              <div className="space-y-4 border border-border rounded-lg p-4 bg-secondary/20">
                <h3 className="font-medium text-sm text-foreground">Online Access</h3>
                <p className="text-xs text-muted-foreground">
                  The joining link is never shown publicly. Only ticket holders receive it, in their ticket email and on their Digital Pass.
                </p>
                <div>
                  <label className="block text-sm font-medium text-muted-foreground mb-1">Meeting link (Zoom, Google Meet, Microsoft Teams, YouTube Live or other)</label>
                  <input
                    type="url"
                    placeholder="https://..."
                    className="w-full border border-border rounded-lg p-2.5 outline-none focus:ring-2 focus:ring-primary bg-background text-foreground"
                    value={formData.meeting_link}
                    onChange={e => {
                      const link = e.target.value;
                      setFormData(prev => ({ ...prev, meeting_link: link, meeting_platform: detectMeetingPlatform(link) }));
                    }}
                  />
                  {formData.meeting_link && (
                    <p className="text-xs text-muted-foreground mt-1">
                      Detected platform: <span className="font-bold text-foreground">{formData.meeting_platform || detectMeetingPlatform(formData.meeting_link)}</span>
                      {!/^https?:\/\//i.test(formData.meeting_link.trim()) && (
                        <span className="text-destructive"> - link must start with http:// or https://</span>
                      )}
                    </p>
                  )}
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-muted-foreground mb-1">Passcode or joining notes (optional)</label>
                    <input
                      type="text"
                      placeholder="e.g. Passcode 123456 or joining instructions"
                      className="w-full border border-border rounded-lg p-2.5 outline-none focus:ring-2 focus:ring-primary bg-background text-foreground"
                      value={formData.meeting_passcode}
                      onChange={e => setFormData(prev => ({ ...prev, meeting_passcode: e.target.value }))}
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-muted-foreground mb-1">When do attendees get the link?</label>
                    <select
                      className="w-full border border-border rounded-lg p-2.5 outline-none bg-background text-foreground"
                      value={formData.link_release}
                      onChange={e => setFormData(prev => ({ ...prev, link_release: e.target.value }))}
                    >
                      <option value="IMMEDIATE">Immediately (in ticket email and Digital Pass)</option>
                      <option value="SCHEDULED">Scheduled (emailed before the event)</option>
                      <option value="MANUAL">Manual (I send it when ready)</option>
                    </select>
                  </div>
                </div>
                {formData.link_release === 'SCHEDULED' && (
                  <div>
                    <label className="block text-sm font-medium text-muted-foreground mb-1">Send how many hours before the event?</label>
                    <select
                      className="w-full border border-border rounded-lg p-2.5 outline-none bg-background text-foreground"
                      value={String(formData.link_release_hours)}
                      onChange={e => setFormData(prev => ({ ...prev, link_release_hours: parseInt(e.target.value) || 1 }))}
                    >
                      <option value="1">1 hour</option>
                      <option value="2">2 hours</option>
                      <option value="6">6 hours</option>
                      <option value="24">24 hours</option>
                    </select>
                  </div>
                )}
                <div>
                  <label className="block text-sm font-medium text-muted-foreground mb-1">Extra joining notes (optional)</label>
                  <textarea
                    rows={2}
                    placeholder="Anything ticket holders should know before joining"
                    className="w-full border border-border rounded-lg p-2.5 outline-none focus:ring-2 focus:ring-primary bg-background text-foreground"
                    value={formData.meeting_notes}
                    onChange={e => setFormData(prev => ({ ...prev, meeting_notes: e.target.value }))}
                  />
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Date & Capacity */}
        <section>
          <h2 className="text-xl font-semibold text-foreground mb-4 border-b pb-2">Timing & Capacity</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <label className="block text-sm font-medium text-muted-foreground mb-1">Start Time *</label>
              <input type="datetime-local" className="w-full border border-border bg-background text-foreground rounded-lg p-2.5 outline-none focus:ring-2 focus:ring-primary"
                min={!eventId ? getLocalDatetimeString(new Date().toISOString()) : undefined}
                value={formData.start_time} onChange={e => setFormData({...formData, start_time: e.target.value})} />
            </div>
            <div>
              <label className="block text-sm font-medium text-muted-foreground mb-1">End Time *</label>
              <input type="datetime-local" className="w-full border border-border bg-background text-foreground rounded-lg p-2.5 outline-none focus:ring-2 focus:ring-primary"
                min={formData.start_time || (!eventId ? getLocalDatetimeString(new Date().toISOString()) : undefined)}
                value={formData.end_time} onChange={e => setFormData({...formData, end_time: e.target.value})} />
            </div>
            <div className="md:col-span-2">
              <label className="block text-sm font-medium text-muted-foreground mb-1">Maximum Capacity</label>
              <input type="number" className="w-full border border-border rounded-lg p-2.5 outline-none focus:ring-2 focus:ring-primary"
                value={formData.capacity || ""} onChange={e => setFormData({...formData, capacity: parseInt(e.target.value) || 0})} />
              <p className="text-sm text-muted-foreground mt-1">The maximum number of people that can attend across all ticket types.</p>
            </div>
          </div>
        </section>

        {/* Additional Details */}
        <section>
          <h2 className="text-xl font-semibold text-foreground mb-4 border-b pb-2">Additional Details</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="md:col-span-2">
              <label className="block text-sm font-medium text-muted-foreground mb-1">Event Notification Email <span className="text-primary">*</span></label>
              <input type="email" required placeholder="e.g. events@yourbrand.com" className="w-full border border-border rounded-lg p-2.5 outline-none"
                value={formData.notification_email} onChange={e => setFormData({...formData, notification_email: e.target.value})} />
              <p className="text-xs text-muted-foreground mt-1.5">
                This email address will receive all ticket sale notifications and other event-related notifications.
              </p>
            </div>
            <div>
              <label className="block text-sm font-medium text-muted-foreground mb-1">Organiser Contact Info <span className="text-primary">*</span></label>
              <input type="text" placeholder="Email or Phone number" className="w-full border border-border rounded-lg p-2.5 outline-none"
                value={formData.organizer_contact} onChange={e => setFormData({...formData, organizer_contact: e.target.value})} />
            </div>
            <div>
              <label className="block text-sm font-medium text-muted-foreground mb-1">Emergency Contact</label>
              <input type="text" placeholder="Where needed" className="w-full border border-border rounded-lg p-2.5 outline-none"
                value={formData.emergency_contact} onChange={e => setFormData({...formData, emergency_contact: e.target.value})} />
            </div>
            <div>
              <label className="block text-sm font-medium text-muted-foreground mb-1">Instagram Handle</label>
              <input type="text" placeholder="e.g. @circlepass" className="w-full border border-border rounded-lg p-2.5 outline-none"
                value={formData.instagram_handle} onChange={e => setFormData({...formData, instagram_handle: e.target.value})} />
            </div>
            <div>
              <label className="block text-sm font-medium text-muted-foreground mb-1">TikTok Handle</label>
              <input type="text" placeholder="e.g. @circlepass" className="w-full border border-border rounded-lg p-2.5 outline-none"
                value={formData.tiktok_handle} onChange={e => setFormData({...formData, tiktok_handle: e.target.value})} />
            </div>
            <div className="md:col-span-2">
              <label className="block text-sm font-medium text-muted-foreground mb-1">WhatsApp Group Link</label>
              <input type="url" placeholder="https://chat.whatsapp.com/..." className="w-full border border-border rounded-lg p-2.5 outline-none"
                value={formData.whatsapp_group_link} onChange={e => setFormData({...formData, whatsapp_group_link: e.target.value})} />
              <p className="text-xs text-muted-foreground mt-1.5">Shown on the event page so attendees can join your event group.</p>
            </div>
            <div>
              <label className="block text-sm font-medium text-muted-foreground mb-1">Age Restriction</label>
              <input type="text" placeholder="e.g. 18+, 21 and over, None" className="w-full border border-border rounded-lg p-2.5 outline-none"
                value={formData.age_restriction} onChange={e => setFormData({...formData, age_restriction: e.target.value})} />
            </div>
            <div>
              <label className="block text-sm font-medium text-muted-foreground mb-1">Dress Code</label>
              <input type="text" placeholder="e.g. Casual, Black Tie" className="w-full border border-border rounded-lg p-2.5 outline-none"
                value={formData.dress_code} onChange={e => setFormData({...formData, dress_code: e.target.value})} />
            </div>
            <div className="md:col-span-2 rounded-xl border border-border bg-secondary/30 p-4 space-y-3">
              <div>
                <p className="text-sm font-bold text-foreground">Bring your circle reward</p>
                <p className="text-xs text-muted-foreground">Choose what buyers earn when they bring people through their own link.</p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <select
                  value={formData.buyer_referral_reward_type}
                  onChange={e => setFormData({ ...formData, buyer_referral_reward_type: e.target.value, buyer_referral_reward_value: 0 })}
                  className="w-full border border-border rounded-lg p-2.5 outline-none bg-background"
                >
                  <option value="NONE">No reward</option>
                  <option value="CASH">Cash per ticket sold</option>
                  <option value="FREE_TICKET">Free ticket after a set number of sales</option>
                </select>
                {formData.buyer_referral_reward_type === "CASH" && (
                  <div>
                    <input
                      type="number"
                      min={0}
                      step={50}
                      placeholder="Naira per ticket (e.g. 500)"
                      value={formData.buyer_referral_reward_value ? Math.round(Number(formData.buyer_referral_reward_value) / 100) : ""}
                      onChange={e => setFormData({ ...formData, buyer_referral_reward_value: Math.max(0, Math.round(Number(e.target.value || 0) * 100)) })}
                      className="w-full border border-border rounded-lg p-2.5 outline-none bg-background"
                    />
                    <p className="text-[11px] text-muted-foreground mt-1">Stored in kobo and paid from your event proceeds.</p>
                  </div>
                )}
                {formData.buyer_referral_reward_type === "FREE_TICKET" && (
                  <div>
                    <input
                      type="number"
                      min={1}
                      step={1}
                      placeholder="Sales needed (e.g. 5)"
                      value={formData.buyer_referral_reward_value || ""}
                      onChange={e => setFormData({ ...formData, buyer_referral_reward_value: Math.max(0, Math.round(Number(e.target.value || 0))) })}
                      className="w-full border border-border rounded-lg p-2.5 outline-none bg-background"
                    />
                    <p className="text-[11px] text-muted-foreground mt-1">The buyer earns one free ticket after this many paid sales.</p>
                  </div>
                )}
              </div>
            </div>
            <div className="md:col-span-2 rounded-xl border border-border bg-secondary/30 p-4 space-y-4">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-sm font-bold text-foreground">Pre-sale / Interest list</p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    While this is on, the event page shows &ldquo;Join the interest list&rdquo; instead of Get Tickets. It is separate from the sold out list.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setFormData({ ...formData, interest_list_enabled: !formData.interest_list_enabled })}
                  className={`relative inline-flex h-6 w-11 shrink-0 rounded-full transition ${formData.interest_list_enabled ? "bg-primary" : "bg-muted"}`}
                  aria-label="Toggle interest list"
                >
                  <span className={`inline-block h-5 w-5 mt-0.5 rounded-full bg-white transition ${formData.interest_list_enabled ? "translate-x-5" : "translate-x-0.5"}`} />
                </button>
              </div>
              {formData.interest_list_enabled && (
                <div className="space-y-4 pt-3 border-t border-border">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-2">Sign-up fields</p>
                    <p className="text-xs text-muted-foreground mb-2">Email is always collected. Choose any extras to ask for.</p>
                    <div className="flex flex-wrap gap-2">
                      {[
                        { key: "name", label: "Name" },
                        { key: "phone", label: "Phone" },
                        { key: "city", label: "City" },
                      ].map((field) => {
                        const active = formData.interest_list_fields.includes(field.key);
                        return (
                          <button
                            key={field.key}
                            type="button"
                            onClick={() => setFormData({
                              ...formData,
                              interest_list_fields: active
                                ? formData.interest_list_fields.filter((f: string) => f !== field.key)
                                : [...formData.interest_list_fields, field.key],
                            })}
                            className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition ${active ? "bg-primary text-primary-foreground border-primary" : "bg-card border-border text-foreground hover:bg-secondary"}`}
                          >
                            {field.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-2">Custom questions (up to 3)</p>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                      {[0, 1, 2].map((idx) => (
                        <input
                          key={idx}
                          type="text"
                          placeholder={`Question ${idx + 1} (optional)`}
                          value={formData.interest_custom_questions?.[idx] || ""}
                          onChange={(e) => {
                            const next = [...(formData.interest_custom_questions || [])];
                            while (next.length < 3) next.push("");
                            next[idx] = e.target.value;
                            setFormData({ ...formData, interest_custom_questions: next });
                          }}
                          className="w-full border border-border rounded-lg p-2.5 text-sm outline-none bg-background"
                        />
                      ))}
                    </div>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1">When sales open</label>
                      <select
                        value={formData.pre_sale_mode}
                        onChange={(e) => setFormData({ ...formData, pre_sale_mode: e.target.value })}
                        className="w-full border border-border rounded-lg p-2.5 text-sm outline-none bg-background"
                      >
                        <option value="AUTOMATIC">Automatic: email everyone with their link</option>
                        <option value="MANUAL">Manual: I will send it myself</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1">Pre-sale discount (%)</label>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={formData.pre_sale_discount_percent || 0}
                        onChange={(e) => setFormData({ ...formData, pre_sale_discount_percent: Math.max(0, Math.min(100, Number(e.target.value || 0))) })}
                        className="w-full border border-border rounded-lg p-2.5 text-sm outline-none bg-background"
                      />
                      <p className="text-[11px] text-muted-foreground mt-1">0 means no discount.</p>
                    </div>
                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1">Discount valid for (hours)</label>
                      <input
                        type="number"
                        min={1}
                        max={720}
                        value={formData.pre_sale_discount_hours || 48}
                        onChange={(e) => setFormData({ ...formData, pre_sale_discount_hours: Math.max(1, Number(e.target.value || 48)) })}
                        className="w-full border border-border rounded-lg p-2.5 text-sm outline-none bg-background"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>
            <div className="md:col-span-2">
              <label className="block text-sm font-medium text-muted-foreground mb-1">Event Tags</label>
              <p className="text-xs text-muted-foreground mb-2">
                Age restriction and dress code are added automatically. Add extra tags so people can search and filter events.
              </p>
              <div className="flex flex-wrap gap-2">
                {["18+", "21+", "Outdoor", "Free drinks", "Parking", "Free entry", "Family friendly", "Live music", "Networking", "Food & drinks"].map((tag) => {
                  const isAge = tag === "18+" || tag === "21+";
                  const active = isAge
                    ? formData.age_restriction.trim().toLowerCase() === tag.toLowerCase()
                    : formData.tags.some((t) => t.toLowerCase() === tag.toLowerCase());
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => {
                        if (isAge) {
                          setFormData({ ...formData, age_restriction: active ? "" : tag });
                        } else {
                          const exists = formData.tags.some((t) => t.toLowerCase() === tag.toLowerCase());
                          setFormData({
                            ...formData,
                            tags: exists
                              ? formData.tags.filter((t) => t.toLowerCase() !== tag.toLowerCase())
                              : [...formData.tags, tag],
                          });
                        }
                      }}
                      className={`px-3 py-1 rounded-full text-xs font-semibold border transition-colors ${
                        active
                          ? "bg-primary text-primary-foreground border-primary"
                          : "bg-background text-muted-foreground border-border hover:border-primary/50"
                      }`}
                    >
                      {tag}
                    </button>
                  );
                })}
              </div>
              <div className="flex flex-wrap items-center gap-2 mt-3">
                {formData.tags.filter((t) => !["18+", "21+", "Outdoor", "Free drinks", "Parking", "Free entry", "Family friendly", "Live music", "Networking", "Food & drinks"].some((s) => s.toLowerCase() === t.toLowerCase())).map((tag) => (
                  <span key={tag} className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-primary/10 text-primary border border-primary/20">
                    {tag}
                    <button
                      type="button"
                      onClick={() => setFormData({ ...formData, tags: formData.tags.filter((t) => t !== tag) })}
                      className="text-primary/70 hover:text-primary"
                      aria-label={`Remove ${tag}`}
                    >
                      ×
                    </button>
                  </span>
                ))}
                <input
                  type="text"
                  value={customTag}
                  onChange={(e) => setCustomTag(e.target.value)}
                  placeholder="Add a custom tag..."
                  maxLength={40}
                  className="flex-1 min-w-[180px] border border-border rounded-lg p-2 outline-none text-sm"
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      const value = customTag.trim();
                      if (value && !formData.tags.some((t) => t.toLowerCase() === value.toLowerCase())) {
                        setFormData({ ...formData, tags: [...formData.tags, value] });
                      }
                      setCustomTag("");
                    }
                  }}
                />
                <button
                  type="button"
                  onClick={() => {
                    const value = customTag.trim();
                    if (value && !formData.tags.some((t) => t.toLowerCase() === value.toLowerCase())) {
                      setFormData({ ...formData, tags: [...formData.tags, value] });
                    }
                    setCustomTag("");
                  }}
                  className="px-3 py-2 rounded-lg bg-secondary border border-border text-xs font-bold text-foreground hover:bg-secondary/70"
                >
                  Add tag
                </button>
              </div>
            </div>
          </div>

        </section>

        {/* Structured Lineup, Speakers & Headliners */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-2">
            <div>
              <h2 className="text-xl font-semibold text-foreground">Lineup, Speakers &amp; Headliners</h2>
              <p className="text-xs text-muted-foreground mt-1">Add sections for Speakers, Artists or a Lineup. Add people with a photo, role, short bio and social links.</p>
            </div>
            <button
              type="button"
              onClick={() => setShowSectionPicker(prev => !prev)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-primary text-primary-foreground text-sm font-bold hover:bg-primary/90"
            >
              <Plus className="w-4 h-4" /> Add Section
            </button>
          </div>

          {showSectionPicker && (
            <div className="rounded-xl border border-border bg-card p-4 space-y-3">
              <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Choose a section</p>
              <div className="flex flex-wrap gap-2">
                {["Speakers", "Artists", "Lineup"].map(name => (
                  <button
                    key={name}
                    type="button"
                    onClick={() => addLineupSection(name)}
                    className="px-3 py-2 rounded-lg border border-border text-sm font-bold text-foreground hover:bg-secondary"
                  >
                    {name}
                  </button>
                ))}
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={customSectionName}
                  onChange={e => setCustomSectionName(e.target.value)}
                  placeholder="Or type a custom section name"
                  className="flex-1 border border-border rounded-lg px-3 py-2 text-sm bg-background outline-none focus:ring-2 focus:ring-primary/20"
                />
                <button
                  type="button"
                  onClick={() => addLineupSection(customSectionName)}
                  disabled={!customSectionName.trim()}
                  className="px-3 py-2 rounded-lg bg-secondary border border-border text-xs font-bold text-foreground hover:bg-secondary/70 disabled:opacity-50"
                >
                  Add
                </button>
              </div>
            </div>
          )}

          <datalist id="lineup-role-options">
            <option value="Keynote Speaker" />
            <option value="Panelist" />
            <option value="Host" />
            <option value="Headliner" />
            <option value="Performer" />
            <option value="DJ" />
          </datalist>

          {lineupSections.length === 0 && (
            <p className="text-sm text-muted-foreground">No sections yet. Use &quot;Add Section&quot; to add Speakers, Artists or a Lineup.</p>
          )}

          {lineupSections.map((section) => {
            const indexed = lineupMembers.map((m, i) => ({ m, i })).filter(x => x.m.section_name === section);
            return (
              <div key={section} className="rounded-2xl border border-border bg-background p-4 space-y-4">
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={section}
                    onChange={e => renameLineupSection(section, e.target.value)}
                    aria-label="Section name"
                    className="flex-1 font-bold text-foreground bg-transparent border-b border-transparent focus:border-primary outline-none text-base"
                  />
                  <button
                    type="button"
                    onClick={() => addLineupMember(section)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border text-xs font-bold text-primary hover:bg-secondary"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Member
                  </button>
                  <button
                    type="button"
                    onClick={() => removeLineupSection(section)}
                    aria-label={`Remove ${section} section`}
                    className="p-2 text-destructive hover:bg-destructive/10 rounded-lg"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                {indexed.length === 0 && (
                  <p className="text-xs text-muted-foreground">No people in this section yet.</p>
                )}

                <div className="space-y-3">
                  {indexed.map(({ m: member, i }, pos) => (
                    <div
                      key={i}
                      draggable
                      onDragStart={() => setDragLineupIdx(i)}
                      onDragOver={e => e.preventDefault()}
                      onDrop={() => dropLineupMember(i)}
                      className="rounded-xl border border-border bg-card p-4 space-y-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                          {member.name || "New member"}
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => moveLineupMember(section, i, -1)}
                            disabled={pos === 0}
                            aria-label="Move up"
                            className="p-1.5 rounded-lg border border-border text-muted-foreground hover:bg-secondary disabled:opacity-30"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => moveLineupMember(section, i, 1)}
                            disabled={pos === indexed.length - 1}
                            aria-label="Move down"
                            className="p-1.5 rounded-lg border border-border text-muted-foreground hover:bg-secondary disabled:opacity-30"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => removeLineupMember(i)}
                            aria-label="Remove member"
                            className="p-1.5 rounded-lg text-destructive hover:bg-destructive/10"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      <div className="flex flex-col sm:flex-row gap-4">
                        <div className="flex items-center gap-3">
                          {member.photo ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={member.photo} alt={member.name || "Headshot"} className="w-20 h-20 rounded-full object-cover aspect-square border border-border" />
                          ) : (
                            <div className="w-20 h-20 rounded-full bg-secondary border border-dashed border-border flex items-center justify-center text-[10px] text-muted-foreground text-center px-2">
                              No photo
                            </div>
                          )}
                          <label className="text-xs font-bold text-primary cursor-pointer hover:underline">
                            {uploadingLineupIdx === i ? "Uploading..." : member.photo ? "Change photo" : "Upload headshot"}
                            <input
                              type="file"
                              accept="image/*"
                              className="hidden"
                              onChange={e => handleLineupPhoto(i, e.target.files?.[0] || null)}
                            />
                          </label>
                        </div>
                        <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-xs text-muted-foreground mb-1">Name</label>
                            <input
                              type="text"
                              value={member.name}
                              onChange={e => updateLineupMember(i, "name", e.target.value)}
                              placeholder="Full name"
                              className="w-full border border-border rounded-lg p-2 text-sm bg-background outline-none"
                            />
                          </div>
                          <div>
                            <label className="block text-xs text-muted-foreground mb-1">Role</label>
                            <input
                              type="text"
                              list="lineup-role-options"
                              value={member.role}
                              onChange={e => updateLineupMember(i, "role", e.target.value)}
                              placeholder="Headliner, Speaker, DJ..."
                              className="w-full border border-border rounded-lg p-2 text-sm bg-background outline-none"
                            />
                          </div>
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs text-muted-foreground mb-1">Short bio</label>
                        <textarea
                          rows={2}
                          value={member.bio}
                          onChange={e => updateLineupMember(i, "bio", e.target.value)}
                          placeholder="A sentence or two about this person"
                          className="w-full border border-border rounded-lg p-2 text-sm bg-background outline-none"
                        />
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <input
                          type="url"
                          value={member.x_url}
                          onChange={e => updateLineupMember(i, "x_url", e.target.value)}
                          placeholder="X link"
                          className="w-full border border-border rounded-lg p-2 text-xs bg-background outline-none"
                        />
                        <input
                          type="url"
                          value={member.instagram_url}
                          onChange={e => updateLineupMember(i, "instagram_url", e.target.value)}
                          placeholder="Instagram link"
                          className="w-full border border-border rounded-lg p-2 text-xs bg-background outline-none"
                        />
                        <input
                          type="url"
                          value={member.linkedin_url}
                          onChange={e => updateLineupMember(i, "linkedin_url", e.target.value)}
                          placeholder="LinkedIn link"
                          className="w-full border border-border rounded-lg p-2 text-xs bg-background outline-none"
                        />
                        <input
                          type="url"
                          value={member.facebook_url}
                          onChange={e => updateLineupMember(i, "facebook_url", e.target.value)}
                          placeholder="Facebook link"
                          className="w-full border border-border rounded-lg p-2 text-xs bg-background outline-none"
                        />
                        <input
                          type="url"
                          value={member.whatsapp_url}
                          onChange={e => updateLineupMember(i, "whatsapp_url", e.target.value)}
                          placeholder="WhatsApp link"
                          className="w-full border border-border rounded-lg p-2 text-xs bg-background outline-none"
                        />
                        <input
                          type="url"
                          value={member.website_url}
                          onChange={e => updateLineupMember(i, "website_url", e.target.value)}
                          placeholder="Website link"
                          className="w-full border border-border rounded-lg p-2 text-xs bg-background outline-none"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </section>

        {/* Ticket Types */}
        <section>
          <div className="flex justify-between items-center mb-4 border-b pb-2">
            <h2 className="text-xl font-semibold text-foreground">Ticket Types</h2>
            <button type="button" onClick={addTicketType} className="text-sm text-primary font-medium flex items-center gap-1 hover:text-primary/80 transition-colors">
              <Plus className="w-4 h-4" /> Add Ticket Type
            </button>
          </div>
          
          <p className="text-xs text-muted-foreground -mt-2 mb-4">
            Use the ▲ ▼ arrows to reorder tiers. This is the order attendees see on your event page.
          </p>

          <div className="space-y-4">
            {ticketTypes.map((ticket, index) => (
              <div key={index} className="border border-border rounded-xl p-4 space-y-3 bg-background">
                {/* Row header */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-sm font-semibold text-foreground truncate">{ticket.name || 'Untitled Ticket'}</span>
                  </div>
                  <div className="flex items-center gap-1.5 flex-shrink-0">
                    <div className="flex items-center rounded-lg border border-border overflow-hidden">
                      <button
                        type="button"
                        onClick={() => moveTicketType(index, -1)}
                        disabled={index === 0}
                        title="Move this tier up"
                        aria-label={`Move ${ticket.name || 'ticket'} up`}
                        className="p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground transition-colors disabled:opacity-30 disabled:hover:bg-transparent disabled:cursor-not-allowed"
                      >
                        <ArrowUp className="w-4 h-4" />
                      </button>
                      <div className="w-px h-4 bg-border" />
                      <button
                        type="button"
                        onClick={() => moveTicketType(index, 1)}
                        disabled={index === ticketTypes.length - 1}
                        title="Move this tier down"
                        aria-label={`Move ${ticket.name || 'ticket'} down`}
                        className="p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground transition-colors disabled:opacity-30 disabled:hover:bg-transparent disabled:cursor-not-allowed"
                      >
                        <ArrowDown className="w-4 h-4" />
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleTicketChange(index, 'is_private', !ticket.is_private)}
                      title="Private tiers can only be bought with a private access link, code or personal invitation."
                      className={`text-xs px-2.5 py-1 rounded-lg font-medium transition-colors border ${
                        ticket.is_private ? 'bg-primary/10 text-primary border-primary/30' : 'bg-muted text-muted-foreground border-border'
                      }`}
                    >
                      {ticket.is_private ? 'Private' : 'Public'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleTicketChange(index, 'is_active', ticket.is_active === false ? true : false)}
                      className={`text-xs px-2.5 py-1 rounded-lg font-medium transition-colors border ${
                        ticket.is_active !== false ? 'bg-success/10 text-success border-success/20' : 'bg-muted text-muted-foreground border-border'
                      }`}
                    >
                      {ticket.is_active !== false ? 'Active' : 'Inactive'}
                    </button>
                    {ticketTypes.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeTicketType(index)}
                        className="p-1.5 text-destructive hover:bg-destructive/10 rounded-lg transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Fields */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  <div className="col-span-2 sm:col-span-1">
                    <label className="text-xs text-muted-foreground block mb-1">Name</label>
                    <input
                      type="text"
                      placeholder="e.g. Early Bird Pass"
                      className="w-full px-3 py-1.5 rounded-lg border border-border bg-card text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
                      value={ticket.name}
                      onChange={e => handleTicketChange(index, 'name', e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="text-xs text-muted-foreground block mb-1">Tier</label>
                    <select
                      className="w-full px-3 py-1.5 rounded-lg border border-border bg-card text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
                      value={ticket.tier}
                      onChange={e => handleTicketChange(index, 'tier', e.target.value)}
                    >
                      <option value="FREE">FREE</option>
                      <option value="EARLY_BIRD">EARLY BIRD</option>
                      <option value="REGULAR">REGULAR</option>
                      <option value="VIP">VIP</option>
                      <option value="VVIP">VVIP</option>
                      <option value="CUSTOM">CUSTOM</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-xs text-muted-foreground block mb-1">Price (₦)</label>
                    <input
                      type="number"
                      min="0"
                      className="w-full px-3 py-1.5 rounded-lg border border-border bg-card text-sm focus:outline-none focus:ring-2 focus:ring-primary/40 disabled:opacity-50 disabled:bg-muted"
                      value={ticket.price}
                      onChange={e => handleTicketChange(index, 'price', e.target.value === '' ? '' : parseInt(e.target.value))}
                      disabled={ticket.tier === 'FREE'}
                    />
                  </div>
                  <div>
                    <label className="text-xs text-muted-foreground block mb-1">Total Qty</label>
                    <input
                      type="number"
                      min="0"
                      className="w-full px-3 py-1.5 rounded-lg border border-border bg-card text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
                      value={ticket.quantity}
                      onChange={e => handleTicketChange(index, 'quantity', e.target.value === '' ? '' : parseInt(e.target.value))}
                    />
                  </div>
                  <div>
                    <label className="text-xs text-muted-foreground block mb-1">Sale Start</label>
                    <input
                      type="datetime-local"
                      className="w-full px-3 py-1.5 rounded-lg border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
                      value={ticket.sale_start || ''}
                      onChange={e => handleTicketChange(index, 'sale_start', e.target.value)}
                    />
                    <p className="text-[10px] text-muted-foreground mt-1">Leave blank to start selling immediately</p>
                  </div>
                  <div>
                    <label className="text-xs text-muted-foreground block mb-1">Sale End</label>
                    <input
                      type="datetime-local"
                      className="w-full px-3 py-1.5 rounded-lg border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
                      min={ticket.sale_start || undefined}
                      value={ticket.sale_end || ''}
                      onChange={e => handleTicketChange(index, 'sale_end', e.target.value)}
                    />
                    <p className="text-[10px] text-muted-foreground mt-1">Leave blank to sell until the event ends</p>
                  </div>
                  {index > 0 && (
                    <div className="col-span-2 sm:col-span-3">
                      <label className="flex items-center gap-2 text-xs text-foreground cursor-pointer">
                        <input
                          type="checkbox"
                          className="w-4 h-4 text-primary rounded"
                          checked={Boolean(ticket.sale_start_on_previous_sellout)}
                          onChange={e => handleTicketChange(index, 'sale_start_on_previous_sellout', e.target.checked)}
                        />
                        Start selling after the previous tier ends
                      </label>
                    </div>
                  )}
                  <div className="col-span-2 sm:col-span-3">
                    <label className="text-xs text-muted-foreground block mb-1">Description (optional)</label>
                    <input
                      type="text"
                      placeholder="Brief ticket description"
                      className="w-full px-3 py-1.5 rounded-lg border border-border bg-card text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
                      value={ticket.description}
                      onChange={e => handleTicketChange(index, 'description', e.target.value)}
                    />
                  </div>
                  {ticket.is_private && (
                    <div className="col-span-2 sm:col-span-3 text-xs text-primary bg-primary/5 border border-primary/20 rounded-lg px-3 py-2">
                      Private tier: only attendees with a private link, access code or personal invitation for this category can buy it. Ticket designs are chosen automatically from the category name (VIP, VVIP, Special Guest, Complimentary or General Admission).
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
        {/* Event Settings & Features */}
        <section>
          <h2 className="text-xl font-semibold text-foreground mb-4 border-b pb-2">Event Settings & Features</h2>
          <div className="space-y-4">
            <div className="rounded-xl border border-border bg-background p-4 space-y-3">
              <div>
                <h3 className="text-sm font-bold text-foreground">Event visibility</h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Private events never show on Explore, search, the homepage, your branded page, Google or the sitemap. Share them with the private link only.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {(["PUBLIC", "PRIVATE"] as const).map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setFormData({ ...formData, visibility: v })}
                    className={`px-4 py-2 rounded-lg text-xs font-bold border transition ${formData.visibility === v ? "bg-primary text-primary-foreground border-primary" : "bg-card border-border text-foreground hover:bg-secondary"}`}
                  >
                    {v === "PUBLIC" ? "Public" : "Private"}
                  </button>
                ))}
              </div>
              {formData.visibility === "PRIVATE" && (
                <div className="space-y-2">
                  <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">Optional password</label>
                  <input
                    type="text"
                    value={formData.private_password}
                    onChange={(e) => setFormData({ ...formData, private_password: e.target.value })}
                    placeholder="Leave blank for private link only"
                    className="w-full max-w-sm border border-border rounded-lg px-3 py-2 text-sm bg-background outline-none"
                  />
                  {eventId && (initialData?.private_code || "") && (
                    <div className="text-xs">
                      <p className="text-muted-foreground mb-1">Private link (share only with your guests):</p>
                      <div className="flex flex-wrap items-center gap-2">
                        <code className="px-2 py-1 rounded bg-secondary text-foreground break-all">
                          {typeof window !== "undefined" ? `${window.location.origin}/e/${slug}?access=${initialData?.private_code}` : `/e/${slug}?access=${initialData?.private_code}`}
                        </code>
                        <button
                          type="button"
                          onClick={() => {
                            const url = `${window.location.origin}/e/${slug}?access=${initialData?.private_code}`;
                            navigator.clipboard?.writeText(url);
                            toast.success("Private link copied.");
                          }}
                          className="px-2.5 py-1 rounded-lg border border-border text-[11px] font-bold hover:bg-secondary"
                        >
                          Copy link
                        </button>
                      </div>
                    </div>
                  )}
                  {!eventId && (
                    <p className="text-xs text-muted-foreground">Save the event once, then come back to copy the private link.</p>
                  )}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-border bg-background p-4 space-y-3">
              <div>
                <h3 className="text-sm font-bold text-foreground">Attendee reminders</h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Every ticket holder gets a reminder 24 hours before by email and 3 hours before (WhatsApp when connected, by email otherwise). Reminders include the time, venue with a map link, their ticket QR, dress code and any notes. They are service messages, so they send even if someone opted out of marketing.
                </p>
              </div>
              <div className="space-y-2">
                <label className="flex items-center gap-2 cursor-pointer w-fit">
                  <input
                    type="checkbox"
                    className="w-4 h-4 text-primary rounded"
                    checked={formData.reminder_24h_enabled !== false}
                    onChange={(e) => setFormData({ ...formData, reminder_24h_enabled: e.target.checked })}
                  />
                  <span className="text-sm font-medium text-foreground">Send 24-hour email reminder</span>
                </label>
                {formData.reminder_24h_enabled !== false && (
                  <textarea
                    value={formData.reminder_24h_text || ""}
                    onChange={(e) => setFormData({ ...formData, reminder_24h_text: e.target.value })}
                    placeholder="Optional custom note for the 24-hour reminder (e.g. bring your ID)"
                    rows={2}
                    maxLength={600}
                    className="w-full border border-border rounded-lg p-2.5 text-sm bg-background outline-none"
                  />
                )}
                <label className="flex items-center gap-2 cursor-pointer w-fit">
                  <input
                    type="checkbox"
                    className="w-4 h-4 text-primary rounded"
                    checked={formData.reminder_3h_enabled !== false}
                    onChange={(e) => setFormData({ ...formData, reminder_3h_enabled: e.target.checked })}
                  />
                  <span className="text-sm font-medium text-foreground">Send 3-hour reminder</span>
                </label>
                {formData.reminder_3h_enabled !== false && (
                  <textarea
                    value={formData.reminder_3h_text || ""}
                    onChange={(e) => setFormData({ ...formData, reminder_3h_text: e.target.value })}
                    placeholder="Optional custom note for the 3-hour reminder (e.g. gates open at 6pm)"
                    rows={2}
                    maxLength={600}
                    className="w-full border border-border rounded-lg p-2.5 text-sm bg-background outline-none"
                  />
                )}
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <label className="flex items-center gap-2 cursor-pointer w-fit">
                <input type="checkbox" className="w-5 h-5 text-primary rounded" 
                  checked={formData.absorb_fees} onChange={e => setFormData({...formData, absorb_fees: e.target.checked})} />
                <span className="text-sm font-medium text-foreground">Absorb Service Fee</span>
              </label>
              <p className="text-sm text-muted-foreground">If checked, the 5% service fee will be deducted from your payout rather than added to the ticket price.</p>
            </div>
            
            

            <div className="flex flex-col gap-2 pt-2">
              <label className="flex items-center gap-2 cursor-pointer w-fit">
                <input type="checkbox" className="w-5 h-5 text-primary rounded" 
                  checked={formData.has_onsite_services} onChange={e => { setFormData({...formData, has_onsite_services: e.target.checked}); if (e.target.checked) { toast.success("Admin has been notified for onsite services request.", { icon: "??" }); } }} />
                <span className="text-sm font-medium text-foreground">Request on-site services</span>
              </label>
              <p className="text-sm text-muted-foreground">We'll contact you with a custom quote for on-site staff, check-in support and event management.</p>
            </div>
          </div>
        </section>


      </div>

      <div className="mt-8 rounded-xl border border-border bg-background p-4">
        <h3 className="text-sm font-bold text-foreground mb-1">Team</h3>
        <p className="text-xs text-muted-foreground mb-3">
          Add a co-host to help manage this event or a scanner for the door. You can also do this later from the event Overview.
        </p>
        <div className="flex flex-wrap gap-2">
          {eventId ? (
            <>
              <Link
                href={`/organizer/events/${eventId}/team?invite=co_host`}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-border bg-background text-sm font-bold text-foreground hover:bg-secondary"
              >
                Add co-host
              </Link>
              <Link
                href={`/organizer/events/${eventId}/team?invite=scanner`}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-border bg-background text-sm font-bold text-foreground hover:bg-secondary"
              >
                Add scanner
              </Link>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => { toast("Save this event as a draft first, then add co-hosts and scanners."); handleSave(false); }}
                disabled={loading}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-border bg-background text-sm font-bold text-foreground hover:bg-secondary disabled:opacity-60"
              >
                Add co-host
              </button>
              <button
                type="button"
                onClick={() => { toast("Save this event as a draft first, then add co-hosts and scanners."); handleSave(false); }}
                disabled={loading}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-border bg-background text-sm font-bold text-foreground hover:bg-secondary disabled:opacity-60"
              >
                Add scanner
              </button>
            </>
          )}
        </div>
      </div>

      <div className="mt-8 flex flex-wrap justify-end gap-4">
        <button
          type="button"
          onClick={() => setShowPreview(true)}
          className="px-6 py-3 border border-border text-foreground font-medium rounded-lg hover:bg-secondary transition"
        >
          Preview
        </button>
        {eventStatus !== 'PUBLISHED' && eventStatus !== 'UNDER_REVIEW' && (
          <button 
            onClick={() => handleSave(false)} 
            disabled={loading}
            className="px-6 py-3 border border-border text-muted-foreground font-medium rounded-lg hover:bg-secondary transition flex items-center gap-2"
          >
            <Save className="w-5 h-5" /> Save as Draft
          </button>
        )}
        <button 
          onClick={() => handleSave(true)} 
          disabled={loading}
          className="px-6 py-3 bg-primary text-primary-foreground font-medium rounded-lg hover:bg-primary/90 transition flex items-center gap-2 shadow-sm"
        >
          {eventStatus === 'PUBLISHED' || eventStatus === 'UNDER_REVIEW' ? (
            <><Save className="w-5 h-5" /> {loading ? "Processing..." : "Save Changes"}</>
          ) : (
            <><Send className="w-5 h-5" /> {loading ? "Processing..." : "Save & Publish"}</>
          )}
        </button>
      </div>

      {showPreview && (
        <div className="fixed inset-0 z-[100] bg-black/60 flex items-center justify-center p-4" onClick={() => setShowPreview(false)}>
          <div className="bg-background rounded-2xl max-w-lg w-full overflow-hidden shadow-2xl" onClick={e => e.stopPropagation()}>
            <div className="relative h-64 bg-secondary">
              {coverPreview ? (
                <img src={coverPreview} alt="Flyer" className="w-full h-full object-cover" />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-muted-foreground">No flyer uploaded</div>
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-black/80 to-transparent" />
              <div className="absolute bottom-4 left-4 right-4 text-white">
                <h3 className="text-2xl font-bold">{formData.title || "Untitled Event"}</h3>
              </div>
            </div>
            <div className="p-6 space-y-2 text-sm">
              <p className="text-muted-foreground">{formData.start_time ? new Date(formData.start_time).toLocaleString("en-NG", { timeZone: "Africa/Lagos", dateStyle: "medium", timeStyle: "short", hour12: true }) : "Date TBA"}</p>
              <p className="text-muted-foreground">{isTBA ? "Venue to be announced" : (formData.venue || "Venue TBA")}{formData.city ? `, ${formData.city}` : ""}</p>
              <p className="font-semibold text-foreground">
                {ticketTypes.some(t => Number(t.price) === 0) && ticketTypes.some(t => Number(t.price) > 0)
                  ? "Free and paid tickets"
                  : ticketTypes.every(t => Number(t.price) === 0)
                    ? "Free"
                    : `From ₦${Math.min(...ticketTypes.map(t => Number(t.price) || 0)).toLocaleString()}`}
              </p>
              {formData.description && <p className="text-muted-foreground line-clamp-4 whitespace-pre-line">{formData.description}</p>}
              <div className="pt-4 text-right">
                <button type="button" onClick={() => setShowPreview(false)} className="px-5 py-2 bg-primary text-primary-foreground rounded-lg font-medium">Close Preview</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
