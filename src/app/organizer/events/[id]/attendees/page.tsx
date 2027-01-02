"use client";

import React, { useState, useEffect, useMemo } from 'react';
import { Search, Download } from 'lucide-react';
import { getEventAttendees } from '@/lib/api/events';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { useSession } from "@/context/AuthContext";
import { toast } from 'react-hot-toast';
import { API_URL } from '@/lib/api/config';
import { formatLagosDateTime } from '@/lib/time';

interface Attendee {
  id: number;
  name: string;
  email: string;
  phone: string;
  ticket_type: string;
  purchase_date: string;
  status: string;
  custom_field_responses: Record<string, any>;
  circle_level?: string;
  circle_points?: number | null;
  circle_hidden?: boolean;
}

const BASE_HEADERS = ["Name", "Email", "Phone", "Ticket Type", "Purchase Date", "Status", "Circle Score"];
const LEVELS = ["Everybody", "Icon", "Insider", "Regular", "New"];

// Removed checkout box; filtered out so legacy answers never resurface.
const LEGACY_ADDITIONAL_INFO = "Additional Information";

export default function AttendeesPage() {
  const params = useParams();
  const id = params?.id as string;
  const { data: session, status } = useSession();

  const [attendees, setAttendees] = useState<Attendee[]>([]);
  const [customFields, setCustomFields] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [levelFilter, setLevelFilter] = useState("Everybody");

  useEffect(() => {
    async function fetchData() {
      if (status === "loading") return;
      if (!session?.accessToken || !id || id === "undefined") {
        setLoading(false);
        return;
      }
      try {
        const [attendeeData, fieldsRes] = await Promise.all([
          getEventAttendees(session.accessToken as string, id),
          fetch(`${API_URL}/events/${id}/custom-fields/`, {
            headers: { Authorization: `Bearer ${session.accessToken}` },
          }).catch(() => null),
        ]);
        const results = Array.isArray(attendeeData?.results)
          ? attendeeData.results
          : Array.isArray(attendeeData)
          ? attendeeData
          : [];
        setAttendees(results);

        if (fieldsRes && fieldsRes.ok) {
          const fields = await fieldsRes.json();
          setCustomFields(Array.isArray(fields) ? fields : []);
        }
      } catch (err) {
        toast.error("Failed to fetch attendees");
      } finally {
        setLoading(false);
      }
    }
    fetchData();
  }, [id, session?.accessToken, status]);

  const filteredAttendees = attendees.filter((a) => {
    const matchesSearch =
      (a.name || "").toLowerCase().includes(search.toLowerCase()) ||
      (a.email || "").toLowerCase().includes(search.toLowerCase()) ||
      (a.phone || "").toLowerCase().includes(search.toLowerCase());
    const matchesLevel = levelFilter === "Everybody" || (a.circle_level || "New") === levelFilter;
    return matchesSearch && matchesLevel;
  });

  /**
   * Custom columns: every question configured for the event (in order), then
   * any extra keys captured at checkout for a field that has since been
   * deleted. The old free-text "Additional Information" box is gone for good,
   * so its column is never shown even if an older order still carries a value.
   */
  const customColumns = useMemo(() => {
    const ordered: string[] = [];
    customFields.forEach((f) => {
      const label = f.label || String(f.id);
      if (label !== LEGACY_ADDITIONAL_INFO && !ordered.includes(label)) ordered.push(label);
    });
    filteredAttendees.forEach((a) => {
      Object.keys(a.custom_field_responses || {}).forEach((key) => {
        if (key !== LEGACY_ADDITIONAL_INFO && !ordered.includes(key)) ordered.push(key);
      });
    });
    return ordered;
  }, [customFields, filteredAttendees]);

  const cellValue = (attendee: Attendee, column: string) => {
    const value = attendee.custom_field_responses?.[column];
    if (value === undefined || value === null || value === "") return "-";
    return Array.isArray(value) ? value.join(", ") : String(value);
  };

  const displayStatus = (status: string) => (status === 'USED' ? 'Checked In' : status || 'Unknown');

  const exportRows = () =>
    filteredAttendees.map((a) => [
      a.name || "-",
      a.email || "-",
      a.phone || "-",
      a.ticket_type || "Unknown",
      a.purchase_date ? formatLagosDateTime(a.purchase_date) : "-",
      displayStatus(a.status),
      a.circle_level || "New",
      ...customColumns.map((column) => cellValue(a, column)),
    ]);

  const exportCSV = () => {
    if (filteredAttendees.length === 0) { toast.error("No data to export"); return; }
    const headers = [...BASE_HEADERS, ...customColumns];
    const rows = exportRows();

    const csvContent = [
      headers.join(","),
      ...rows.map(e => e.map(field => `"${String(field).replace(/"/g, '""')}"`).join(","))
    ].join("\n");

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", `attendees_${id}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const exportPDF = () => {
    if (filteredAttendees.length === 0) { toast.error("No data to export"); return; }
    const printWindow = window.open('', '_blank');
    if (!printWindow) { toast.error("Please allow popups to generate PDF"); return; }
    const headers = [...BASE_HEADERS, ...customColumns];
    const rows = exportRows();
    const htmlContent = `
      <html><head><title>Attendees Export</title>
      <style>body{font-family:sans-serif;padding:20px}table{width:100%;border-collapse:collapse;margin-top:20px}th,td{border:1px solid #ddd;padding:8px;text-align:left}th{background:#f2f2f2}h1{font-size:24px;color:#333}</style>
      </head><body><h1>Event Attendees</h1><table>
      <thead><tr>${headers.map(h => `<th>${h}</th>`).join('')}</tr></thead>
      <tbody>${rows.map(row => `<tr>${row.map(cell => `<td>${cell}</td>`).join('')}</tr>`).join('')}</tbody>
      </table><script>window.onload=function(){window.print();window.close()}<\/script></body></html>
    `;
    printWindow.document.write(htmlContent);
    printWindow.document.close();
  };

  const totalColumns = BASE_HEADERS.length + customColumns.length;

  const emailLevel = () => {
    const target = levelFilter === "Everybody" ? "Insider" : levelFilter;
    const emails = attendees
      .filter((a) => (a.circle_level || "New") === target && a.email)
      .map((a) => a.email);
    if (!emails.length) { toast.error("No emails for that level yet."); return; }
    window.location.href = `mailto:?bcc=${encodeURIComponent(emails.join(","))}&subject=${encodeURIComponent("A thank you from CirclePass")}`;
  };

  return (
    <div>
      <div className="row sb wrap" style={{ marginBottom: 20, gap: 16 }}>
        <div>
          <h1>Attendees</h1>
          <p className="mu mt4">Everyone who bought a ticket for this event.</p>
        </div>

        <div className="row wrap" style={{ gap: 8 }}>
          <div className="relative flex-grow md:w-64">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search attendees..."
              className="in"
              style={{ paddingLeft: 36, minHeight: 44, width: "100%" }}
            />
          </div>
          <button onClick={exportCSV} className="bt w2 s">
            <Download className="w-4 h-4" /> CSV
          </button>
          <button onClick={exportPDF} className="bt w2 s">
            <Download className="w-4 h-4" /> PDF
          </button>
        </div>
      </div>

      <div className="row sb wrap" style={{ gap: 12, marginBottom: 14 }}>
        <div className="row wrap" style={{ gap: 8 }}>
          {LEVELS.map((level) => (
            <button
              key={level}
              type="button"
              className={`ch ${levelFilter === level ? "on" : ""}`}
              onClick={() => setLevelFilter(level)}
            >
              {level}
            </button>
          ))}
        </div>
        <div className="row wrap" style={{ gap: 8 }}>
          <Link href={`/organizer/events/${id}/settings#circle-score-rewards`} className="bt w2 s">
            Give rewards
          </Link>
          <button type="button" onClick={emailLevel} className="bt w2 s">
            Email {levelFilter === "Everybody" ? "Insiders" : levelFilter}
          </button>
        </div>
      </div>

      <div className="bg-card border border-border rounded-2xl overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[700px]">
            <thead>
              <tr className="bg-secondary/50 border-b border-border">
                {BASE_HEADERS.map((header) => (
                  <th key={header} className="p-4 text-sm font-semibold text-muted-foreground whitespace-nowrap">
                    {header}
                  </th>
                ))}
                {customColumns.map((column) => (
                  <th key={column} className="p-4 text-sm font-semibold text-muted-foreground whitespace-nowrap">
                    {column}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={totalColumns} className="p-8 text-center text-muted-foreground">Loading attendees...</td>
                </tr>
              ) : filteredAttendees.length > 0 ? (
                filteredAttendees.map((attendee, idx) => (
                  <tr key={attendee.id ?? idx} className="border-b border-border hover:bg-secondary/30 transition-colors">
                    <td className="p-4 text-sm font-medium text-foreground whitespace-nowrap">{attendee.name || '-'}</td>
                    <td className="p-4 text-sm text-muted-foreground">{attendee.email || '-'}</td>
                    <td className="p-4 text-sm text-foreground whitespace-nowrap">{attendee.phone || '-'}</td>
                    <td className="p-4 text-sm text-foreground">{attendee.ticket_type || 'Unknown'}</td>
                    <td className="p-4 text-sm text-muted-foreground whitespace-nowrap">
                      {attendee.purchase_date ? formatLagosDateTime(attendee.purchase_date) : '-'}
                    </td>
                    <td className="p-4 text-sm">
                      <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium whitespace-nowrap ${
                        attendee.status === 'USED'
                          ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400'
                          : 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-400'
                      }`}>
                        {displayStatus(attendee.status)}
                      </span>
                    </td>
                    <td className="p-4 text-sm text-foreground whitespace-nowrap">
                      <span className="tag grey">{attendee.circle_level || "New"}</span>
                      {typeof attendee.circle_points === "number" && (
                        <span className="text-xs text-muted-foreground" style={{ marginLeft: 6 }}>{attendee.circle_points} pts</span>
                      )}
                    </td>
                    {customColumns.map((column) => (
                      <td key={column} className="p-4 text-sm text-foreground">
                        {cellValue(attendee, column)}
                      </td>
                    ))}
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={totalColumns} className="p-8 text-center text-muted-foreground">No attendees found.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
