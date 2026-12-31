'use client';

import { useState } from 'react';
import { useParams } from 'next/navigation';
import { QRScanner } from '@/components/checkin/QRScanner';
import { ManualSearch } from '@/components/checkin/ManualSearch';
import { LiveFeed } from '@/components/checkin/LiveFeed';
import { AttendanceByQr } from '@/components/checkin/AttendanceByQr';

export default function PassControlPage() {
  const params = useParams();
  const eventId = params.id as string;
  const [activeTab, setActiveTab] = useState<'qr' | 'manual' | 'self'>('qr');
  const [refreshTrigger, setRefreshTrigger] = useState(0);
  const onCheckInSuccess = () => setRefreshTrigger((prev) => prev + 1);

  return (
    <>
      <div>
        <h1>PassControl</h1>
        <p className="mu mt4">Scan tickets or manually check in attendees.</p>
      </div>

      <div className="tabs mt24">
        <button type="button" className={activeTab === 'qr' ? 'on' : ''} onClick={() => setActiveTab('qr')}>QR scanner</button>
        <button type="button" className={activeTab === 'manual' ? 'on' : ''} onClick={() => setActiveTab('manual')}>Find ticket</button>
        <button type="button" className={activeTab === 'self' ? 'on' : ''} onClick={() => setActiveTab('self')}>Attendance by QR</button>
      </div>

      <div className="two mt24" style={{ gridTemplateColumns: "minmax(0,1.6fr) minmax(300px,.9fr)" }}>
        <div className="bx">
          {activeTab === 'qr' && <QRScanner eventId={eventId} onSuccess={onCheckInSuccess} />}
          {activeTab === 'manual' && <ManualSearch eventId={eventId} onSuccess={onCheckInSuccess} />}
          {activeTab === 'self' && <AttendanceByQr eventId={eventId} />}
        </div>
        <div>
          <LiveFeed eventId={eventId} refreshTrigger={refreshTrigger} />
        </div>
      </div>
    </>
  );
}
