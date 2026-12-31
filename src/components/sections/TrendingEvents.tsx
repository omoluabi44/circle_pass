"use client";

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { MapPin, Clock, Crown, ShoppingCart, Check } from 'lucide-react';
import { useCart } from '@/context/CartContext';
import { HorizontalCarousel } from '@/components/ui/HorizontalCarousel';
import { EventImage } from '@/components/ui/EventImage';

export function TrendingEvents() {
  const { cartItems, addToCart } = useCart();
  const addedItems = cartItems.map(item => item.id);
  const [trendingEvents, setTrendingEvents] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    async function fetchEvents() {
      try {
        const { getPublicEvents } = await import('@/lib/api/events');
        const data = await getPublicEvents({ ordering: 'trending', public: 'true' });
        const eventsList = Array.isArray(data) ? data : (data.results || []);
        
        // Filter out past events
        const upcomingEvents = eventsList.filter((e: any) => new Date(e.end_time) > new Date());
        upcomingEvents.sort((a: any, b: any) => {
          const aSold = a.tickets_sold_7d ?? 0;
          const bSold = b.tickets_sold_7d ?? 0;
          if (bSold !== aSold) return bSold - aSold;
          const aViews = a.page_views || 0;
          const bViews = b.page_views || 0;
          if (bViews !== aViews) return bViews - aViews;
          return (b.id || 0) - (a.id || 0);
        });
        
        // Keep the full trending ranking: most purchased first, then most
        // viewed, then newest. The carousel lets people swipe past the top 3.
        const mapped = upcomingEvents.map((e: any) => {
          const startDate = new Date(e.start_time);
          const month = startDate.toLocaleDateString('en-US', { month: 'short', timeZone: 'Africa/Lagos' }).toUpperCase();
          const day = startDate.toLocaleDateString('en-US', { day: '2-digit', timeZone: 'Africa/Lagos' });
          const time = startDate.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Africa/Lagos' });
          
          let priceStr = 'Free';
          if (e.ticket_types && e.ticket_types.length > 0) {
             const prices = e.ticket_types.map((t:any) => t.price);
             const minPrice = Math.min(...prices);
             if (minPrice > 0) priceStr = `₦${(minPrice / 100).toLocaleString()}`;
          }

          let imageUrl = e.cover_image || '';
          if (typeof imageUrl === 'string' && imageUrl) {
            if (imageUrl.startsWith('http://localhost:')) {
              imageUrl = imageUrl.replace('http://localhost:', 'http://127.0.0.1:');
            } else if (imageUrl.startsWith('/media/')) {
              const baseUrl = process.env.NEXT_PUBLIC_API_URL?.replace('/api', '') || 'http://127.0.0.1:8000';
              imageUrl = `${baseUrl}${imageUrl}`;
            } else if (!imageUrl.startsWith('http') && !imageUrl.startsWith('/')) {
              const baseUrl = process.env.NEXT_PUBLIC_API_URL?.replace('/api', '') || 'http://127.0.0.1:8000';
              imageUrl = `${baseUrl}/media/${imageUrl}`;
            }
          }

          return {
            id: e.id,
            slug: e.slug || e.id.toString(),
            title: e.title,
            image: imageUrl,
            month,
            day,
            location: e.venue?.name || (e.is_online ? 'Online' : 'Venue to be announced'),
            time,
            price: priceStr,
            isSponsored: false,
            status: new Date(e.start_time) <= new Date() && new Date(e.end_time) > new Date() ? 'live' : 'upcoming',
            almostSoldOut: (() => {
              const tiers = e.ticket_types || [];
              const cap = tiers.reduce((s: number, t: any) => s + (t.quantity || 0), 0);
              const sold = tiers.reduce((s: number, t: any) => s + (t.quantity_sold || 0), 0);
              return cap > 0 && sold > 0 && sold < cap && sold / cap >= 0.8;
            })(),
          };
        });
        
        setTrendingEvents(mapped);
      } catch (err) {
        console.error('Failed to fetch trending events:', err);
      } finally {
        setIsLoading(false);
      }
    }
    fetchEvents();
  }, []);

  return (
    <section className="w-full bg-cover bg-center bg-no-repeat pt-16 pb-24 px-4 md:px-8 border-t border-border" style={{ backgroundImage: "url('/background_A.jpg')" }}>
      <div className="container mx-auto max-w-7xl">
        {/* Header */}
        <div className="flex items-center justify-between mb-8">
          <h2 className="text-2xl md:text-3xl font-bold tracking-tight text-white">
            Trending Events
          </h2>
          <Link href="/events" className="inline-flex items-center gap-2 bg-white text-primary border border-white font-bold text-sm md:text-base px-5 py-2.5 rounded-xl transition-colors duration-200 hover:bg-[#EEEBFB] hover:text-primary hover:border-[#EEEBFB] shadow-sm">
            See More <span>&rarr;</span>
          </Link>
        </div>

        {/* Horizontal carousel - same navigation as the categories above */}
        <HorizontalCarousel>
          {trendingEvents.map((event) => (
            <Link href={`/e/${event.slug}`} key={event.id} className="shrink-0 snap-start w-[85vw] sm:w-[60vw] md:w-[340px] lg:w-[380px] group flex flex-col bg-card rounded-2xl overflow-hidden border border-border shadow-sm hover:shadow-xl transition-all duration-300">
              {/* Image Area */}
              <div className="relative w-full aspect-[4/3] bg-muted overflow-hidden">
                {event.image ? (
                  <>
                    {/* Blurred Background (optimised, low-res) */}
                    <EventImage
                      src={event.image}
                      alt=""
                      sizes="(max-width: 640px) 85vw, (max-width: 768px) 60vw, 380px"
                      className="object-cover blur-sm scale-110 opacity-80"
                    />
                    {/* Main Image */}
                    <EventImage
                      src={event.image}
                      alt={event.title}
                      sizes="(max-width: 640px) 85vw, (max-width: 768px) 60vw, 380px"
                      className="object-contain z-10"
                    />
                  </>
                ) : (
                  <EventImage src={event.image} alt={event.title} />
                )}
                {/* Status Badge */}
                <div className={`absolute z-20 top-4 left-4 text-xs font-bold px-3 py-1.5 rounded-full shadow-md flex items-center gap-1.5 ${
                  event.status === 'live' 
                    ? 'bg-success text-success-foreground' 
                    : 'bg-primary/90 text-primary-foreground'
                }`}>
                  {event.status === 'live' && (
                    <span className="relative flex h-2 w-2">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-white opacity-75"></span>
                      <span className="relative inline-flex rounded-full h-2 w-2 bg-white"></span>
                    </span>
                  )}
                  {event.status === 'live' ? 'Happening now' : 'Upcoming'}
                </div>
                {event.almostSoldOut && (
                  <div className="absolute z-20 top-4 right-4 almost-sold-out-pill shadow-md">
                    Almost sold out
                  </div>
                )}
                {event.isSponsored && (
                  <div className="absolute z-20 top-4 right-4 bg-warning text-warning-foreground text-xs font-semibold px-3 py-1.5 rounded-full shadow-md flex items-center gap-1">
                    <Crown className="w-3.5 h-3.5" />
                    Sponsored
                  </div>
                )}
              </div>
              <div className="flex p-5 flex-grow">
                {/* Date Block - Made more visible and bold */}
                <div className="flex flex-col items-center justify-center mr-5 shrink-0 self-center bg-secondary rounded-xl px-4 py-2.5">
                  <span className="text-sm font-extrabold text-primary uppercase tracking-wider">{event.month}</span>
                  <span className="text-4xl font-black text-foreground leading-none mt-1">{event.day}</span>
                </div>

                {/* Details */}
                <div className="flex flex-col flex-grow min-w-0">
                  <h3 className="font-bold text-lg text-foreground truncate mb-2 group-hover:text-primary transition-colors">
                    {event.title}
                  </h3>
                  
                  <div className="flex flex-col gap-1.5 text-sm font-bold text-muted-foreground mb-4">
                    <div className="flex items-start gap-1.5">
                      <MapPin className="w-4 h-4 text-primary/70 shrink-0 mt-0.5" />
                      <span className="line-clamp-2">{event.location}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Clock className="w-4 h-4 text-primary/70 shrink-0" />
                      <span className="font-extrabold text-foreground">{event.time}</span>
                    </div>
                  </div>

                  {/* Price and Cart */}
                  <div className="mt-auto flex justify-between items-end pt-4 border-t border-border/50">
                    <div className="flex flex-col">
                      <span className="text-xs font-medium text-muted-foreground uppercase tracking-wide mb-1">Starting at</span>
                      <span className="text-2xl font-black text-foreground leading-none">{event.price}</span>
                    </div>
                    <button 
                      className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors ${
                        addedItems.includes(event.id) 
                          ? 'bg-primary text-primary-foreground cursor-default' 
                          : 'bg-primary/10 text-primary hover:bg-primary hover:text-primary-foreground'
                      }`}
                      aria-label={addedItems.includes(event.id) ? "Added to cart" : "Add to cart"}
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        if (!addedItems.includes(event.id)) {
                          addToCart({
                            id: event.id,
                            slug: event.slug,
                            title: event.title,
                            image: event.image,
                            price: event.price,
                            date: `${event.month} ${event.day}`,
                            location: event.location,
                          });
                        }
                      }}
                    >
                      {addedItems.includes(event.id) ? (
                        <Check className="w-4 h-4" />
                      ) : (
                        <ShoppingCart className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>
              </div>
            </Link>
          ))}
        </HorizontalCarousel>
      </div>
    </section>
  );
}
