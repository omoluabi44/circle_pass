'use client';

import { useEffect, useState, useRef, useCallback } from 'react';
import { Html5Qrcode, CameraDevice, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import {
  CheckCircle2, XCircle, AlertCircle, RefreshCw, Camera, ChevronDown, Scan,
  Download, CloudOff, CloudUpload, Wifi, WifiOff,
} from 'lucide-react';

import { useSession } from "@/context/AuthContext";
import { API_URL } from "@/lib/api/config";
import { formatLagosTime } from "@/lib/time";

interface QRScannerProps {
  /** Event to check the ticket against. Admins may omit it to accept any event. */
  eventId?: string;
  onSuccess: () => void;
}

interface OfflineTicket {
  qr_token: string;
  attendee_name: string;
  attendee_email: string;
  ticket_type: string;
  status: string;
  checked_in_at: string | null;
  checked_in_by: string;
}

interface OfflineList {
  event_id: number;
  event_title: string;
  generated_at: string;
  count: number;
  tickets: OfflineTicket[];
}

interface QueuedScan {
  qr_token: string;
  event_id?: string;
  scanned_at: string;
}

const RESULT_HOLD_MS = 1800;
const FAILURE_HOLD_MS = 2400;
const SAME_TOKEN_COOLDOWN_MS = 2500;

function cacheKey(eventId?: string) {
  return `cp_passcontrol_offline_${eventId || 'admin'}`;
}
function queueKey(eventId?: string) {
  return `cp_passcontrol_queue_${eventId || 'admin'}`;
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
function writeJson(key: string, value: any) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // storage full or unavailable
  }
}

function extractToken(raw: string): string {
  const text = (raw || '').trim();
  const match = text.match(/\/t\/([^/?#]+)/);
  return match ? decodeURIComponent(match[1]) : text;
}

function failureStatusFromTicket(status: string): string {
  switch (status) {
    case 'EXPIRED':
      return 'Expired';
    case 'INVALIDATED':
      return 'Invalidated';
    case 'USED':
      return 'Already Used';
    case 'PENDING':
      return 'Invalid';
    default:
      return 'Invalid';
  }
}

export function QRScanner({ eventId, onSuccess }: QRScannerProps) {
  const { data: session } = useSession();
  const [scanResult, setScanResult] = useState<any>(null);
  const [scanning, setScanning] = useState(false);
  const [cameras, setCameras] = useState<CameraDevice[]>([]);
  const [selectedCamera, setSelectedCamera] = useState<string>('');
  const [cameraError, setCameraError] = useState<string>('');
  const [offlineInfo, setOfflineInfo] = useState<{ count: number; updatedAt: string; title?: string } | null>(null);
  const [pendingCount, setPendingCount] = useState(0);
  const [downloadingList, setDownloadingList] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [isOnline, setIsOnline] = useState(true);
  const [offlineMessage, setOfflineMessage] = useState('');

  const scannerRef = useRef<Html5Qrcode | null>(null);
  const isProcessingRef = useRef(false);
  const lastScanRef = useRef<{ token: string; at: number } | null>(null);
  const resultTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sessionRef = useRef<any>(session);
  sessionRef.current = session;
  const handleDecodedRef = useRef<((text: string) => void) | null>(null);

  const refreshOfflineMeta = useCallback(() => {
    const cached = readJson<OfflineList | null>(cacheKey(eventId), null);
    if (cached && Array.isArray(cached.tickets)) {
      setOfflineInfo({
        count: cached.tickets.length,
        updatedAt: cached.generated_at,
        title: cached.event_title,
      });
    } else {
      setOfflineInfo(null);
    }
    const queue = readJson<QueuedScan[]>(queueKey(eventId), []);
    setPendingCount(Array.isArray(queue) ? queue.length : 0);
  }, [eventId]);

  const submitScanOnline = async (token: string) => {
    const accessToken = sessionRef.current?.accessToken;
    const response = await fetch(`${API_URL}/check-in/scan/`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        qr_token: token,
        ...(eventId ? { event_id: eventId } : {}),
      }),
    });
    const data = await response.json().catch(() => ({}));
    return { ok: response.ok, status: response.status, data };
  };

  const markCachedUsed = (token: string, scannedAt: string, usher: string) => {
    const cached = readJson<OfflineList | null>(cacheKey(eventId), null);
    if (!cached) return;
    const ticket = cached.tickets.find((t) => t.qr_token === token);
    if (ticket) {
      ticket.status = 'USED';
      ticket.checked_in_at = scannedAt;
      ticket.checked_in_by = usher;
      writeJson(cacheKey(eventId), cached);
    }
  };

  const scanOffline = (token: string): { success: boolean; data: any } => {
    const cached = readJson<OfflineList | null>(cacheKey(eventId), null);
    if (!cached) {
      const queued = readJson<QueuedScan[]>(queueKey(eventId), []);
      const alreadyQueued = queued.find((q) => q.qr_token === token);
      if (alreadyQueued) {
        return {
          success: false,
          data: {
            status: 'Already Used',
            detail: `Already checked in at ${formatLagosTime(alreadyQueued.scanned_at)} (offline, waiting to sync)`,
          },
        };
      }
      return {
        success: false,
        data: {
          status: 'Offline',
          detail: "No offline ticket list is saved on this device. Download the list before the event or reconnect to check this pass.",
        },
      };
    }

    const ticket = cached.tickets.find((t) => t.qr_token === token);
    if (!ticket) {
      return {
        success: false,
        data: {
          status: 'Not Found',
          detail: "This ticket is not on this event's ticket list.",
          event_title: cached.event_title,
        },
      };
    }

    const queue = readJson<QueuedScan[]>(queueKey(eventId), []);
    const queuedMatch = Array.isArray(queue) ? queue.find((q) => q.qr_token === token) : undefined;

    if (ticket.status === 'USED' || queuedMatch) {
      const when = ticket.checked_in_at || queuedMatch?.scanned_at;
      const by = ticket.checked_in_by || 'Offline queue';
      return {
        success: false,
        data: {
          status: 'Already Used',
          detail: when
            ? `Already checked in at ${formatLagosTime(when)} by ${by}`
            : 'This ticket has already been used.',
          attendee_name: ticket.attendee_name,
          ticket_tier: ticket.ticket_type,
          event_title: cached.event_title,
        },
      };
    }

    if (ticket.status === 'ACTIVE' || ticket.status === 'ISSUED') {
      const scannedAt = new Date().toISOString();
      ticket.status = 'USED';
      ticket.checked_in_at = scannedAt;
      ticket.checked_in_by = 'Offline queue';
      writeJson(cacheKey(eventId), cached);
      const nextQueue: QueuedScan[] = [
        ...(Array.isArray(queue) ? queue : []),
        { qr_token: token, event_id: eventId, scanned_at: scannedAt },
      ];
      writeJson(queueKey(eventId), nextQueue);
      setPendingCount(nextQueue.length);
      return {
        success: true,
        data: {
          status: 'Valid',
          detail: 'Checked in offline. This scan will sync when the connection returns.',
          attendee_name: ticket.attendee_name || 'Guest',
          ticket_tier: ticket.ticket_type,
          event_title: cached.event_title,
          checked_in_at: scannedAt,
        },
      };
    }

    return {
      success: false,
      data: {
        status: failureStatusFromTicket(ticket.status),
        detail:
          ticket.status === 'EXPIRED'
            ? 'This ticket has expired.'
            : ticket.status === 'INVALIDATED'
              ? 'This ticket is invalidated.'
              : ticket.status === 'PENDING'
                ? 'This ticket is pending payment.'
                : 'This ticket is not valid for entry.',
        attendee_name: ticket.attendee_name,
        ticket_tier: ticket.ticket_type,
        event_title: cached.event_title,
      },
    };
  };

  const syncQueue = useCallback(async () => {
    if (syncing) return;
    const queue = readJson<QueuedScan[]>(queueKey(eventId), []);
    if (!Array.isArray(queue) || queue.length === 0) {
      setPendingCount(0);
      return;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    setSyncing(true);
    const remaining: QueuedScan[] = [];
    let syncedAny = false;
    for (const item of queue) {
      try {
        const { ok, status, data } = await submitScanOnline(item.qr_token);
        if (ok) {
          markCachedUsed(item.qr_token, data.checked_in_at || item.scanned_at, data.scanned_by_name || 'PassControl');
          syncedAny = true;
        } else if (status >= 500) {
          // Server hiccup - keep it queued and retry on the next sync.
          remaining.push(item);
        } else if (data?.status === 'Already Used' || data?.status === 'Valid') {
          // Server already recorded it (e.g. another usher scanned it first).
          syncedAny = true;
        } else {
          // Permanent rejection (refunded, invalidated, etc.) - do not retry forever.
          syncedAny = true;
        }
      } catch {
        remaining.push(item);
      }
    }
    writeJson(queueKey(eventId), remaining);
    setPendingCount(remaining.length);
    setSyncing(false);
    if (syncedAny) {
      onSuccess();
      refreshOfflineMeta();
    }
  }, [eventId, onSuccess, refreshOfflineMeta, syncing]);

  useEffect(() => {
    refreshOfflineMeta();
    const updateOnline = () => {
      const online = typeof navigator === 'undefined' ? true : navigator.onLine;
      setIsOnline(online);
      if (online) syncQueue();
    };
    updateOnline();
    window.addEventListener('online', updateOnline);
    window.addEventListener('offline', updateOnline);
    return () => {
      window.removeEventListener('online', updateOnline);
      window.removeEventListener('offline', updateOnline);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventId]);

  useEffect(() => {
    if (pendingCount === 0 || !isOnline) return;
    const id = setInterval(() => syncQueue(), 30000);
    return () => clearInterval(id);
  }, [pendingCount, isOnline, syncQueue]);

  useEffect(() => {
    const initCameras = async () => {
      try {
        const devices = await Html5Qrcode.getCameras();
        if (devices && devices.length > 0) {
          setCameras(devices);
          const backCamera = devices.find(d =>
            d.label.toLowerCase().includes('back') || d.label.toLowerCase().includes('environment')
          );
          setSelectedCamera(backCamera ? backCamera.id : devices[0].id);
        } else {
          setCameraError("No cameras found on this device.");
        }
      } catch (err) {
        console.error("Error getting cameras", err);
        setCameraError("Camera permission denied or unsupported context (use HTTPS or localhost).");
      }
    };

    initCameras();
    try {
      scannerRef.current = new Html5Qrcode("qr-reader", {
        formatsToSupport: [Html5QrcodeSupportedFormats.QR_CODE],
        experimentalFeatures: { useBarCodeDetectorIfSupported: true },
        verbose: false,
      } as any);
    } catch (e) {
      console.error(e);
    }

    return () => {
      if (resultTimerRef.current) clearTimeout(resultTimerRef.current);
      if (scannerRef.current) {
        try {
          if (scannerRef.current.getState() === 2 /* SCANNING */) {
            scannerRef.current.stop().catch(console.error);
          }
        } catch (e) {
          // ignore
        }
      }
    };
  }, []);

  const clearResult = useCallback(() => {
    if (resultTimerRef.current) {
      clearTimeout(resultTimerRef.current);
      resultTimerRef.current = null;
    }
    setScanResult(null);
    setOfflineMessage('');
    isProcessingRef.current = false;
  }, []);

  const handleDecoded = useCallback(async (decodedText: string) => {
    if (isProcessingRef.current) return;
    const token = extractToken(decodedText);
    if (!token) return;
    const now = Date.now();
    if (lastScanRef.current && lastScanRef.current.token === token && now - lastScanRef.current.at < SAME_TOKEN_COOLDOWN_MS) {
      return;
    }
    lastScanRef.current = { token, at: now };
    isProcessingRef.current = true;
    try { navigator.vibrate?.(80); } catch {}

    let result: { success: boolean; data: any };
    try {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        result = scanOffline(token);
      } else {
        const online = await submitScanOnline(token);
        result = { success: online.ok, data: online.data };
        if (online.ok) {
          markCachedUsed(
            token,
            online.data?.checked_in_at || new Date().toISOString(),
            online.data?.scanned_by_name || 'PassControl',
          );
        }
      }
    } catch {
      result = scanOffline(token);
    }

    setScanResult(result);
    if (result.success) {
      setOfflineMessage('');
      onSuccess();
    } else if (result.data?.status === 'Offline') {
      setOfflineMessage(result.data.detail);
    }

    const hold = result.success ? RESULT_HOLD_MS : FAILURE_HOLD_MS;
    resultTimerRef.current = setTimeout(() => {
      setScanResult(null);
      isProcessingRef.current = false;
      resultTimerRef.current = null;
    }, hold);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventId, onSuccess]);

  handleDecodedRef.current = handleDecoded;

  const onScanFailure = () => {
    // Called for every frame with no QR code - normal during scanning.
  };

  const startScanner = async () => {
    if (!scannerRef.current) return;
    if (!selectedCamera) {
      setCameraError(cameraError || "Please select a camera or ensure permissions are granted.");
      return;
    }
    setCameraError('');
    setScanning(true);
    // Wait a tick for React to flush the removal of the hidden class.
    setTimeout(async () => {
      try {
        await scannerRef.current?.start(
          selectedCamera,
          {
            fps: 15,
            qrbox: (viewfinderWidth: number, viewfinderHeight: number) => {
              const edge = Math.floor(Math.min(viewfinderWidth, viewfinderHeight) * 0.72);
              const size = Math.max(180, Math.min(340, edge));
              return { width: size, height: size };
            },
            aspectRatio: 1.0,
            disableFlip: false,
          } as any,
          (decodedText: string) => {
            handleDecodedRef.current?.(decodedText);
          },
          onScanFailure,
        );
        if (typeof navigator !== 'undefined' && navigator.onLine && pendingCount > 0) {
          syncQueue();
        }
      } catch (err) {
        console.error("Failed to start scanner", err);
        setScanning(false);
        setCameraError("Failed to start camera. Please ensure permissions are granted.");
      }
    }, 120);
  };

  const stopScanner = async () => {
    if (!scannerRef.current) return;
    try {
      if (scannerRef.current.getState() === 2) {
        await scannerRef.current.stop();
      }
    } catch (e) {
      console.error(e);
    }
    if (resultTimerRef.current) {
      clearTimeout(resultTimerRef.current);
      resultTimerRef.current = null;
    }
    isProcessingRef.current = false;
    setScanResult(null);
    setScanning(false);
  };

  const toggleScanning = async () => {
    if (scanning) {
      await stopScanner();
    } else {
      await startScanner();
    }
  };

  const downloadOfflineList = async () => {
    if (!eventId) {
      setOfflineMessage("Select a specific event to download its ticket list.");
      return;
    }
    if (downloadingList) return;
    setDownloadingList(true);
    setOfflineMessage('');
    try {
      const token = sessionRef.current?.accessToken;
      const res = await fetch(`${API_URL}/check-in/tickets/?event_id=${encodeURIComponent(eventId)}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setOfflineMessage(data.detail || "Couldn't download the ticket list. Try again.");
        return;
      }
      const data: OfflineList = await res.json();
      writeJson(cacheKey(eventId), data);
      setOfflineInfo({
        count: data.tickets?.length || 0,
        updatedAt: data.generated_at || new Date().toISOString(),
        title: data.event_title,
      });
      setOfflineMessage('');
    } catch {
      setOfflineMessage("Can't reach CirclePass right now. Check your connection and try again.");
    } finally {
      setDownloadingList(false);
    }
  };

  const getCameraLabel = (label: string) => {
    if (!label) return "Camera";
    if (label.toLowerCase().includes('back') || label.toLowerCase().includes('environment')) return "Back Camera";
    if (label.toLowerCase().includes('front') || label.toLowerCase().includes('user')) return "Front Camera";
    return label.replace(/\([0-9a-f]{4}:[0-9a-f]{4}\)/g, '').trim();
  };

  const resultData = scanResult?.data || {};

  return (
    <div className="flex flex-col w-full">
      <div className="flex items-center border border-gray-200 rounded-xl p-3 mb-3 bg-gray-50/50">
        <div className="flex items-center gap-2 pr-4 border-r border-gray-200 text-gray-900 font-semibold text-sm whitespace-nowrap">
          <Camera className="w-5 h-5 text-[#6366f1]" />
          Select Camera
        </div>
        <div className="flex-1 pl-4 relative">
          <select
            value={selectedCamera}
            onChange={(e) => setSelectedCamera(e.target.value)}
            className="w-full bg-transparent appearance-none text-gray-700 font-medium text-sm outline-none pr-8 cursor-pointer"
            disabled={scanning}
          >
            {cameras.length === 0 && <option value="">No cameras found</option>}
            {cameras.map(c => (
              <option key={c.id} value={c.id}>
                {getCameraLabel(c.label) || `Camera ${c.id.substring(0, 5)}`}
              </option>
            ))}
          </select>
          <ChevronDown className="w-4 h-4 text-gray-500 absolute right-0 top-1/2 -translate-y-1/2 pointer-events-none" />
        </div>
      </div>

      {/* Offline readiness panel */}
      <div className="mb-4 rounded-xl border border-border bg-secondary/30 p-3 text-xs space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-muted-foreground font-medium">
            {isOnline ? <Wifi className="w-4 h-4 text-green-600" /> : <WifiOff className="w-4 h-4 text-amber-600" />}
            {isOnline ? 'Online' : 'Offline scanning active'}
            <span className="text-border">|</span>
            {offlineInfo ? (
              <span>
                Offline list: <strong className="text-foreground">{offlineInfo.count}</strong> tickets
                {offlineInfo.updatedAt ? ` · saved ${formatLagosTime(offlineInfo.updatedAt)}` : ''}
              </span>
            ) : (
              <span className="flex items-center gap-1"><CloudOff className="w-3.5 h-3.5" /> No offline list saved</span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={downloadOfflineList}
              disabled={downloadingList || !eventId}
              title={eventId ? 'Save this event\'s ticket list on this device' : 'Select an event first'}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border bg-background font-bold text-foreground hover:bg-secondary disabled:opacity-50"
            >
              {downloadingList
                ? <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                : <Download className="w-3.5 h-3.5" />}
              Download for offline
            </button>
            {pendingCount > 0 && (
              <button
                type="button"
                onClick={() => syncQueue()}
                disabled={syncing || !isOnline}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/15 text-amber-700 border border-amber-500/30 font-bold hover:bg-amber-500/25 disabled:opacity-50"
              >
                {syncing
                  ? <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  : <CloudUpload className="w-3.5 h-3.5" />}
                {pendingCount} waiting to sync
              </button>
            )}
          </div>
        </div>
        {offlineMessage && <p className="text-amber-700 font-medium">{offlineMessage}</p>}
      </div>

      {cameraError && !scanning && (
        <p className="text-center text-sm text-red-500 mb-3 font-medium">{cameraError}</p>
      )}

      <div className="relative w-full">
        <div
          id="qr-reader"
          className={`w-full rounded-xl overflow-hidden [&_video]:rounded-xl [&_video]:object-cover [&_#qr-shaded-region]:rounded-xl ${scanning ? 'block' : 'hidden'}`}
        ></div>

        {scanResult && (
          <div className="absolute inset-x-0 top-3 px-3 z-20 pointer-events-none">
            <div
              className={`mx-auto max-w-md rounded-2xl shadow-xl border-2 px-4 py-3 pointer-events-auto ${
                scanResult.success
                  ? 'bg-green-600 text-white border-green-700'
                  : resultData.status === 'Already Used'
                    ? 'bg-amber-500 text-white border-amber-600'
                    : 'bg-red-600 text-white border-red-700'
              }`}
              role="status"
              aria-live="assertive"
            >
              <div className="flex items-start gap-3">
                {scanResult.success ? (
                  <CheckCircle2 className="w-8 h-8 shrink-0" />
                ) : resultData.status === 'Already Used' ? (
                  <AlertCircle className="w-8 h-8 shrink-0" />
                ) : (
                  <XCircle className="w-8 h-8 shrink-0" />
                )}
                <div className="min-w-0 flex-1">
                  <p className="font-extrabold text-lg leading-tight">
                    {scanResult.success
                      ? 'Valid Ticket'
                      : resultData.status || 'Invalid Ticket'}
                  </p>
                  <p className="text-sm opacity-95 leading-snug">{resultData.detail}</p>
                  {resultData.attendee_name && (
                    <p className="text-sm font-semibold mt-1 truncate">{resultData.attendee_name}</p>
                  )}
                  {resultData.ticket_tier && (
                    <p className="text-xs opacity-90 uppercase tracking-wide">{resultData.ticket_tier}</p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={clearResult}
                  className="text-xs font-bold underline underline-offset-2 opacity-90 hover:opacity-100 shrink-0"
                >
                  Dismiss
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      <button
        onClick={toggleScanning}
        className={`w-full mt-4 rounded-xl py-3.5 flex items-center justify-center gap-2 font-semibold text-base transition-colors shadow-sm ${
          scanning
            ? 'bg-secondary text-foreground border border-border hover:bg-secondary/80'
            : 'bg-[#6366f1] text-white hover:bg-[#5046e5]'
        }`}
      >
        {scanning ? <RefreshCw className="w-5 h-5" /> : <Scan className="w-5 h-5" />}
        {scanning ? 'Stop Scanning' : 'Start Scanning'}
      </button>

      <p className="text-center text-sm text-gray-500 mt-4">
        {scanning
          ? 'Hold the QR code steady. The camera stays on for the next ticket.'
          : "Point camera at the attendee's ticket QR code. Keep the screen brightness up."}
      </p>
    </div>
  );
}
