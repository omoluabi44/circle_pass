"use client";

import { useMemo, useState } from "react";
import { WHATSAPP_URL } from "@/lib/constants";

type Mode = "tickets" | "votes";
type Payer = "you" | "buyers";

function naira(value: number) {
  return `₦${Math.round(value).toLocaleString("en-NG")}`;
}

const INCLUDED = [
  "Unlimited events",
  "Card, transfer & USSD",
  "Instant withdrawals",
  "Pre-sale list & waitlist",
  "Private events",
  "Promoters & discount codes",
  "QR check-in without internet",
  "Your own organiser page",
  "Event Insights & reports",
  "Event gallery",
  "Email marketing",
];

export function PricingClient() {
  const [mode, setMode] = useState<Mode>("tickets");
  const [price, setPrice] = useState(10000);
  const [sold, setSold] = useState(200);
  const [payer, setPayer] = useState<Payer>("you");

  const rate = mode === "tickets" ? 0.05 : 0.07;
  const rateLabel = mode === "tickets" ? "5%" : "7%";

  const { fee, receive, buyersPay } = useMemo(() => {
    const gross = Math.max(0, price || 0) * Math.max(0, sold || 0);
    const feeAmount = Math.round(gross * rate);
    return {
      fee: feeAmount,
      receive: payer === "you" ? gross - feeAmount : gross,
      buyersPay: gross + feeAmount,
    };
  }, [price, sold, rate, payer]);

  return (
    <main tabIndex={-1} className="pgin">
      <div className="w" style={{ paddingBlock: "clamp(40px,5vw,72px) 100px" }}>
        <h1 className="c">Simple pricing. No surprises.</h1>
        <p className="lead c mt12">
          You pay only when you sell. Payment processing is included.
        </p>

        <div className="mt32">
          <div className="g3 fee">
            <div className="rv vi" style={{ transition: "none" }}>
              <p>5%</p>
              <span>on tickets</span>
            </div>
            <div className="rv vi" style={{ transition: "none" }}>
              <p>7%</p>
              <span>on votes &amp; nominations</span>
            </div>
            <div className="rv vi" style={{ transition: "none" }}>
              <p>Free</p>
              <span>when it is free</span>
            </div>
          </div>
        </div>

        <div className="pcal mt48">
          <div className="pl">
            <h2>What you keep</h2>
            <div className="row wrap mt16">
              <div className="sg">
                <button
                  type="button"
                  className={mode === "tickets" ? "on" : ""}
                  aria-pressed={mode === "tickets"}
                  onClick={() => setMode("tickets")}
                >
                  Tickets
                </button>
                <button
                  type="button"
                  className={mode === "votes" ? "on" : ""}
                  aria-pressed={mode === "votes"}
                  onClick={() => setMode("votes")}
                >
                  Votes
                </button>
              </div>
            </div>

            <div className="mt24">
              <label className="f">
                <span>{mode === "tickets" ? "Ticket price (₦)" : "Vote price (₦)"}</span>
                <input
                  className="in"
                  value={price}
                  placeholder=""
                  type="number"
                  min="0"
                  inputMode="numeric"
                  onChange={(event) => setPrice(Math.max(0, Number(event.target.value) || 0))}
                />
              </label>
            </div>

            <label className="f mt24" style={{ display: "block" }}>
              <span className="row sb">
                <span>{mode === "tickets" ? "Tickets sold" : "Votes cast"}</span>
                <b className="b num">{sold.toLocaleString("en-NG")}</b>
              </span>
              <input
                type="range"
                min={10}
                max={2000}
                step={10}
                value={sold}
                className="rg"
                onChange={(event) => setSold(Number(event.target.value))}
              />
            </label>

            <p className="b sm mt16" style={{ marginBottom: 8 }}>
              Who pays the fee?
            </p>
            <div className="sg">
              <button
                type="button"
                className={payer === "you" ? "on" : ""}
                aria-pressed={payer === "you"}
                onClick={() => setPayer("you")}
              >
                You
              </button>
              <button
                type="button"
                className={payer === "buyers" ? "on" : ""}
                aria-pressed={payer === "buyers"}
                onClick={() => setPayer("buyers")}
              >
                Buyers
              </button>
            </div>
          </div>

          <div className="pr2">
            <svg
              className="rings"
              viewBox="0 0 1200 600"
              preserveAspectRatio="xMidYMid slice"
              fill="none"
              stroke="#fff"
              strokeWidth="54"
              opacity="0.1"
              aria-hidden="true"
            >
              <circle cx="600" cy="300" r="170" />
              <circle cx="600" cy="300" r="300" />
              <circle cx="600" cy="300" r="430" />
              <circle cx="600" cy="300" r="560" />
              <circle cx="600" cy="300" r="690" />
            </svg>
            <div style={{ position: "relative" }}>
              <p className="mu">You receive</p>
              <p className="num" id="cg">
                {naira(receive)}
              </p>
              <p className="mu" id="cf">
                {payer === "you"
                  ? `${naira(price * sold)} in sales, less our ${rateLabel} (${naira(fee)})`
                  : `${naira(price * sold)} in sales. Buyers pay ${rateLabel} on top (${naira(fee)}), so they pay ${naira(buyersPay)} in total.`}
              </p>
            </div>
          </div>
        </div>

        <h2 className="c" style={{ margin: "clamp(56px,7vw,100px) 0 28px" }}>
          Everything is included
        </h2>
        <div className="inc">
          {INCLUDED.map((item) => (
            <div key={item}>
              <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M5 12.500l4.500 4.500L19 7.500" />
              </svg>
              <span>{item}</span>
            </div>
          ))}
        </div>

        <div
          className="bx tin row sb wrap mt48"
          style={{ borderRadius: 30, padding: "clamp(24px,3.4vw,44px)" }}
        >
          <div style={{ maxWidth: 560 }}>
            <h2 style={{ fontSize: 30 }}>Need support on the day?</h2>
            <p className="mu mt8">
              Wristbands, printing, registration and staff at the door. The price depends on the size of your event.
            </p>
          </div>
          <a
            className="bt lg"
            href={WHATSAPP_URL}
            target="_blank"
            rel="noopener noreferrer"
          >
            <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="currentColor"
                stroke="none"
                transform="translate(1.700 1.700) scale(.858)"
                d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z"
              />
            </svg>
            Request a quote
          </a>
        </div>
      </div>
    </main>
  );
}
