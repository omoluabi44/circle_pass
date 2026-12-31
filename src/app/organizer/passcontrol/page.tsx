'use client';

import { useState, useEffect } from 'react';
import { useSession } from "@/context/AuthContext";
import { QRScanner } from '@/components/checkin/QRScanner';
import { ManualSearch } from '@/components/checkin/ManualSearch';
import { LiveFeed } from '@/components/checkin/LiveFeed';
import { TeamManagement } from '@/components/checkin/TeamManagement';
import { API_URL } from "@/lib/api/config";

export default function PassControlPage() {
  const { data: session, status } = useSession();
  const [events, setEvents] = useState<any[]>([]);
  const [selectedEventId, setSelectedEventId] = useState<string>('');
  const [activeTab, setActiveTab] = useState<'qr' | 'manual' | 'team'>('qr');
  const [refreshTrigger, setRefreshTrigger] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchEvents = async () => {
      if (status === "loading") return;
      try {
        const token = (session as any)?.accessToken;
        if (!token) { setLoading(false); return; }
        const res = await fetch(`${API_URL}/events/`, { headers: { Authorization: `Bearer ${token}` } });
        if (res.ok) {
          const data = await res.json();
          const list = Array.isArray(data) ? data : (data.results || []);
          setEvents(list);
          if (list.length > 0) setSelectedEventId(list[0].id.toString());
        }
      } catch (e) {
        console.error('Failed to fetch events', e);
      } finally {
        setLoading(false);
      }
    };
    if (status !== "loading") fetchEvents();
  }, [session, status]);

  const onCheckInSuccess = () => setRefreshTrigger((prev) => prev + 1);

  if (loading) return <p className="mu c" style={{ padding: 50 }}>Loading PassControl…</p>;

  if (events.length === 0) {
    return (
      <div className="bx tin c" style={{ padding: 44 }}>
        <h3>No events to check in yet</h3>
        <p className="mu mt8">Create an event first, then come back here to scan tickets at the door.</p>
      </div>
    );
  }

  return (
    <>
      <div className="row sb wrap">
        <div>
          <h1>PassControl</h1>
          <p className="mu mt4">Point at the QR code. Tap the box to try it.</p>
        </div>
        <label className="f" style={{ minWidth: 240 }}>
          <select className="in" value={selectedEventId} onChange={(e) => setSelectedEventId(e.target.value)} aria-label="Event">
            {events.map((evt: any) => <option key={evt.id} value={evt.id}>{evt.title}</option>)}
          </select>
        </label>
      </div>

      <div className="tabs mt24">
        <button type="button" className={activeTab === 'qr' ? 'on' : ''} onClick={() => setActiveTab('qr')}>QR scanner</button>
        <button type="button" className={activeTab === 'manual' ? 'on' : ''} onClick={() => setActiveTab('manual')}>Find by name</button>
        <button type="button" className={activeTab === 'team' ? 'on' : ''} onClick={() => setActiveTab('team')}>Team</button>
      </div>

      <div className="two mt24" style={{ gridTemplateColumns: "minmax(0,1.6fr) minmax(300px,.9fr)" }}>
        <div className="bx">
          {activeTab === 'qr' && <QRScanner eventId={selectedEventId} onSuccess={onCheckInSuccess} />}
          {activeTab === 'manual' && <ManualSearch eventId={selectedEventId} onSuccess={onCheckInSuccess} />}
          {activeTab === 'team' && <TeamManagement eventId={selectedEventId} />}
        </div>
        <div>
          <LiveFeed eventId={selectedEventId} refreshTrigger={refreshTrigger} />
        </div>
      </div>
    </>
  );
}
