"use client";

import { useState } from "react";
import { approveEvent, rejectEvent, deleteAdminEvent } from "@/lib/api/admin";
import { CheckCircle, XCircle, Trash2, Loader2, ArrowRightLeft, EyeOff, Eye, Download, QrCode } from "lucide-react";
import { QRCodeCanvas } from "qrcode.react";
import { API_URL } from "@/lib/api/config";
import { useRouter } from "next/navigation";
import TransferEventModal from "@/components/admin/TransferEventModal";

export default function ClientEventButtons({ 
  id, 
  token, 
  status,
  title,
  organizerName,
  isHidden = false,
  slug = "",
  coverImage = "",
}: { 
  id: number; 
  token: string; 
  status?: string;
  title?: string;
  organizerName?: string;
  isHidden?: boolean;
  slug?: string;
  coverImage?: string;
}) {
  const [loading, setLoading] = useState(false);
  const [transferOpen, setTransferOpen] = useState(false);
  const router = useRouter();

  const handleApprove = async () => {
    if (!confirm("Are you sure you want to approve and publish this event?")) return;
    setLoading(true);
    try {
      await approveEvent(token, id);
      router.refresh();
    } catch (err) {
      alert("Failed to approve event");
    } finally {
      setLoading(false);
    }
  };

  const handleReject = async () => {
    if (!confirm("Are you sure you want to reject this event?")) return;
    setLoading(true);
    try {
      await rejectEvent(token, id);
      router.refresh();
    } catch (err) {
      alert("Failed to reject event");
    } finally {
      setLoading(false);
    }
  };

  const handleToggleHidden = async () => {
    const next = !isHidden;
    if (!confirm(next ? "Hide this event from the public site?" : "Show this event on the public site again?")) return;
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/admin/events/${id}/toggle_hidden/`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error("Failed to update visibility");
      router.refresh();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to update visibility");
    } finally {
      setLoading(false);
    }
  };

  const downloadGuestList = async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/admin/tickets/export/?event_id=${id}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error("Could not export guest list");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `guest-list-${slug || id}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      alert(err instanceof Error ? err.message : "Could not export guest list");
    } finally {
      setLoading(false);
    }
  };

  const downloadImageFile = async (url: string, filename: string) => {
    if (!url) return;
    try {
      const res = await fetch(url);
      const blob = await res.blob();
      const objectUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = objectUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(objectUrl);
    } catch {
      window.open(url, "_blank", "noopener,noreferrer");
    }
  };

  const downloadQrCode = () => {
    const canvas = document.getElementById(`admin-event-qr-${id}`) as HTMLCanvasElement | null;
    if (!canvas) return;
    const link = document.createElement("a");
    link.href = canvas.toDataURL("image/png");
    link.download = `event-${slug || id}-qr.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleDelete = async () => {
    if (!confirm("Are you sure you want to permanently delete this event? This action cannot be undone.")) return;
    setLoading(true);
    try {
      await deleteAdminEvent(token, id);
      router.refresh();
    } catch (err) {
      alert("Failed to delete event");
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return <Loader2 className="w-5 h-5 animate-spin text-primary" />;
  }

  return (
    <>
      <div className="flex items-center gap-1.5">
        <span className="hidden" aria-hidden="true">
          <QRCodeCanvas id={`admin-event-qr-${id}`} value={`https://thecirclepass.com/e/${slug || id}?src=admin-qr`} size={240} level="H" />
        </span>
        {coverImage && (
          <>
            <button
              type="button"
              onClick={() => downloadImageFile(coverImage, `event-${slug || id}-flyer`)}
              title="Download flyer"
              className="p-1.5 bg-secondary hover:bg-secondary/80 text-foreground rounded-lg transition-colors text-[10px] font-bold px-2"
            >
              Flyer
            </button>
            <button
              type="button"
              onClick={() => downloadImageFile(coverImage, `event-${slug || id}-banner`)}
              title="Download banner"
              className="p-1.5 bg-secondary hover:bg-secondary/80 text-foreground rounded-lg transition-colors text-[10px] font-bold px-2"
            >
              Banner
            </button>
          </>
        )}
        <button
          type="button"
          onClick={downloadGuestList}
          title="Download guest list CSV"
          className="p-1.5 bg-secondary hover:bg-secondary/80 text-foreground rounded-lg transition-colors"
        >
          <Download className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={downloadQrCode}
          title="Download event QR code"
          className="p-1.5 bg-secondary hover:bg-secondary/80 text-foreground rounded-lg transition-colors"
        >
          <QrCode className="w-4 h-4" />
        </button>
        {/* Hide / Unhide */}
        <button
          type="button"
          onClick={handleToggleHidden}
          title={isHidden ? "Show event publicly" : "Hide event from public site"}
          className="p-1.5 bg-secondary hover:bg-secondary/80 text-foreground rounded-lg transition-colors"
        >
          {isHidden ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
        </button>
        {/* Transfer Button */}
        <button
          type="button"
          onClick={() => setTransferOpen(true)}
          title="Transfer Event to another organizer"
          className="px-2 py-1.5 bg-secondary hover:bg-secondary/80 text-foreground border border-border text-xs font-semibold rounded-lg transition-colors flex items-center gap-1"
        >
          <ArrowRightLeft className="w-3.5 h-3.5 text-primary" />
          <span className="hidden sm:inline">Transfer</span>
        </button>

        {status === 'UNDER_REVIEW' && (
          <>
            <button 
              onClick={handleApprove}
              title="Approve Event"
              className="p-1.5 bg-success/10 text-success rounded-lg hover:bg-success/20 transition-colors"
            >
              <CheckCircle className="w-4 h-4" />
            </button>
            <button 
              onClick={handleReject}
              title="Reject Event"
              className="p-1.5 bg-destructive/10 text-destructive rounded-lg hover:bg-destructive/20 transition-colors"
            >
              <XCircle className="w-4 h-4" />
            </button>
          </>
        )}

        <button 
          onClick={handleDelete}
          title="Delete Event"
          className="p-1.5 bg-destructive/10 text-destructive rounded-lg hover:bg-destructive/20 transition-colors"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>

      {transferOpen && (
        <TransferEventModal
          eventId={id}
          eventTitle={title || `Event #${id}`}
          currentOrganizerName={organizerName}
          token={token}
          onClose={() => setTransferOpen(false)}
          onTransferred={() => {
            setTransferOpen(false);
            router.refresh();
          }}
        />
      )}
    </>
  );
}
