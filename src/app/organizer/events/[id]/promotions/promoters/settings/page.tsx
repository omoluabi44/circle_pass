"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { toast } from "react-hot-toast";
import { Save } from "lucide-react";
import { useSession } from "@/context/AuthContext";
import {
  getPromoterProgramme,
  savePromoterProgramme,
} from "@/lib/api/promoters";

type TierRow = {
  id: number;
  name: string;
  price: number;
  enabled: boolean;
  type: string;
  value: string;
};

export default function PromoterCommissionSettingsPage() {
  const params = useParams();
  const id = params?.id as string;
  const { data: session, status } = useSession();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [defaultType, setDefaultType] = useState("PERCENTAGE");
  const [defaultValue, setDefaultValue] = useState("10");
  const [allowComplimentary, setAllowComplimentary] = useState(false);
  const [campaignStart, setCampaignStart] = useState("");
  const [campaignEnd, setCampaignEnd] = useState("");
  const [maxBudget, setMaxBudget] = useState("");
  const [termsText, setTermsText] = useState("");
  const [tiers, setTiers] = useState<TierRow[]>([]);

  const token = session?.accessToken as string;

  useEffect(() => {
    if (status === "loading" || !token || !id) return;
    (async () => {
      setLoading(true);
      try {
        const p = await getPromoterProgramme(token, id);
        setEnabled(!!p.enabled);
        setDefaultType(p.default_type || "PERCENTAGE");
        setDefaultValue(
          p.default_type === "FIXED"
            ? String(Math.round((p.default_value || 0) / 100))
            : String(p.default_value ?? 0),
        );
        setAllowComplimentary(!!p.allow_complimentary);
        setCampaignStart(p.campaign_start ? String(p.campaign_start).slice(0, 16) : "");
        setCampaignEnd(p.campaign_end ? String(p.campaign_end).slice(0, 16) : "");
        setMaxBudget(p.max_budget_kobo ? String(Math.round(p.max_budget_kobo / 100)) : "");
        setTermsText(p.terms_text || "");
        const config = p.tier_config || {};
        setTiers(
          (p.tiers || []).map((t: any) => {
            const cfg = config[String(t.id)] || {};
            const type = cfg.type || p.default_type || "PERCENTAGE";
            const rawValue = cfg.value ?? p.default_value ?? 0;
            return {
              id: t.id,
              name: t.name,
              price: t.price,
              enabled: cfg.enabled !== false,
              type,
              value: type === "FIXED" ? String(Math.round(rawValue / 100)) : String(rawValue),
            };
          }),
        );
      } catch (err: any) {
        toast.error(err.message || "Could not load commission settings");
      } finally {
        setLoading(false);
      }
    })();
  }, [id, token, status]);

  const updateTier = (tierId: number, patch: Partial<TierRow>) => {
    setTiers((prev) => prev.map((t) => (t.id === tierId ? { ...t, ...patch } : t)));
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setSaving(true);
    try {
      const tierConfig: Record<string, any> = {};
      for (const tier of tiers) {
        tierConfig[String(tier.id)] = {
          enabled: tier.enabled,
          type: tier.type,
          value:
            tier.type === "FIXED"
              ? Math.max(0, Math.round(Number(tier.value || 0) * 100))
              : Math.max(0, Math.min(100, Math.round(Number(tier.value || 0)))),
        };
      }
      await savePromoterProgramme(token, id, {
        enabled,
        default_type: defaultType,
        default_value:
          defaultType === "FIXED"
            ? Math.max(0, Math.round(Number(defaultValue || 0) * 100))
            : Math.max(0, Math.min(100, Math.round(Number(defaultValue || 0)))),
        allow_complimentary: allowComplimentary,
        campaign_start: campaignStart ? new Date(campaignStart).toISOString() : null,
        campaign_end: campaignEnd ? new Date(campaignEnd).toISOString() : null,
        max_budget_kobo: Math.max(0, Math.round(Number(maxBudget || 0) * 100)),
        terms_text: termsText,
        tier_config: tierConfig,
      });
      toast.success("Commission settings saved");
    } catch (err: any) {
      toast.error(err.message || "Could not save settings");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <p className="mu sm">Loading commission settings...</p>;
  }

  return (
    <form onSubmit={save} className="col g16">
      <section className="bx col g16">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold">Programme status</h2>
            <p className="mu sm">
              Turn the promoter programme on or pause new commission activity.
            </p>
          </div>
          <label className="inline-flex items-center gap-2 text-sm font-semibold">
            <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
            {enabled ? "Enabled" : "Disabled"}
          </label>
        </div>
      </section>

      <section className="bx col g16">
        <h2 className="text-lg font-bold">Default commission</h2>
        <div className="g2">
          <div>
            <label className="block text-xs font-semibold text-muted-foreground mb-1">Commission type</label>
            <select
              value={defaultType}
              onChange={(e) => setDefaultType(e.target.value)}
              className="ip"
            >
              <option value="PERCENTAGE">Percentage of ticket price</option>
              <option value="FIXED">Fixed amount per ticket</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-muted-foreground mb-1">
              {defaultType === "PERCENTAGE" ? "Percentage (%)" : "Amount per ticket (₦)"}
            </label>
            <input
              type="number"
              min="0"
              max={defaultType === "PERCENTAGE" ? 100 : undefined}
              step="1"
              value={defaultValue}
              onChange={(e) => setDefaultValue(e.target.value)}
              className="ip"
            />
          </div>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={allowComplimentary}
            onChange={(e) => setAllowComplimentary(e.target.checked)}
          />
          Allow commission on complimentary (₦0) tickets
        </label>
        <div className="g3">
          <div>
            <label className="block text-xs font-semibold text-muted-foreground mb-1">Campaign start</label>
            <input
              type="datetime-local"
              value={campaignStart}
              onChange={(e) => setCampaignStart(e.target.value)}
              className="ip"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-muted-foreground mb-1">Campaign end</label>
            <input
              type="datetime-local"
              value={campaignEnd}
              onChange={(e) => setCampaignEnd(e.target.value)}
              className="ip"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-muted-foreground mb-1">
              Maximum commission budget (₦, 0 = unlimited)
            </label>
            <input
              type="number"
              min="0"
              step="1"
              value={maxBudget}
              onChange={(e) => setMaxBudget(e.target.value)}
              className="ip"
            />
          </div>
        </div>
        <div>
          <label className="block text-xs font-semibold text-muted-foreground mb-1">
            Commission terms shown to promoters
          </label>
          <textarea
            rows={4}
            value={termsText}
            onChange={(e) => setTermsText(e.target.value)}
            placeholder="Describe how commission is earned, when it becomes available and any exclusions."
            className="ip"
          />
        </div>
      </section>

      <section className="bx col g16">
        <div>
          <h2 className="text-lg font-bold">Per ticket category</h2>
          <p className="mu sm">
            Override the default rate or exclude specific ticket categories.
          </p>
        </div>
        {tiers.length === 0 ? (
          <p className="mu sm">Add ticket types to this event first.</p>
        ) : (
          <div className="space-y-3">
            {tiers.map((tier) => (
              <div key={tier.id} className="bx row wrap g12" style={{ alignItems: "flex-end" }}>
                <div>
                  <div className="font-semibold text-sm">{tier.name}</div>
                  <div className="mu sm">
                    ₦{Math.round((tier.price || 0) / 100).toLocaleString("en-NG")}
                  </div>
                </div>
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={tier.enabled}
                    onChange={(e) => updateTier(tier.id, { enabled: e.target.checked })}
                  />
                  Eligible
                </label>
                <select
                  value={tier.type}
                  onChange={(e) => updateTier(tier.id, { type: e.target.value })}
                  className="ip"
                >
                  <option value="PERCENTAGE">Percentage</option>
                  <option value="FIXED">Fixed amount</option>
                </select>
                <input
                  type="number"
                  min="0"
                  max={tier.type === "PERCENTAGE" ? 100 : undefined}
                  step="1"
                  value={tier.value}
                  onChange={(e) => updateTier(tier.id, { value: e.target.value })}
                  placeholder={tier.type === "PERCENTAGE" ? "Percent" : "Naira"}
                  className="ip"
                />
              </div>
            ))}
          </div>
        )}
      </section>

      <div className="row" style={{ justifyContent: "flex-end" }}>
        <button
          type="submit"
          disabled={saving}
          className="bt"
        >
          <Save className="w-4 h-4" /> {saving ? "Saving..." : "Save commission settings"}
        </button>
      </div>
    </form>
  );
}
