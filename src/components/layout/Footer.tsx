import Link from 'next/link';
import { Logo } from '@/components/ui/Logo';
import { MessageCircle } from 'lucide-react';
import { FooterNewsletter } from '@/components/layout/FooterNewsletter';

const InstagramIcon = ({ className }: { className?: string }) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
  >
    <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
    <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
    <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
  </svg>
);

const XIcon = ({ className }: { className?: string }) => (
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className={className}>
    <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231 5.45-6.231Zm-1.161 17.52h1.833L7.084 4.126H5.117L17.083 19.77Z" />
  </svg>
);

const TikTokIcon = ({ className }: { className?: string }) => (
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className={className}>
    <path d="M12.525.02c1.31-.02 2.61-.01 3.91-.04.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 2.78-1.15 5.54-3.33 7.32-1.95 1.61-4.74 2.34-7.28 1.93-2.71-.43-5.22-2.12-6.52-4.57-1.1-2.1-1.22-4.67-.47-6.87.69-2.02 2.3-3.66 4.31-4.48 1.95-.79 4.22-.88 6.22-.32v4.13c-1.32-.42-2.88-.41-4.08.31-1.26.75-1.92 2.21-1.74 3.65.17 1.34 1.08 2.5 2.31 3.03 1.33.56 2.95.42 4.13-.39 1.18-.81 1.91-2.22 1.94-3.67.04-3.13.01-6.27.02-9.4.01-4.25.01-8.5.01-12.75l.02-.02Z" />
  </svg>
);

export function Footer() {
  return (
    <footer
      className="relative border-t pt-12 pb-8 bg-cover bg-center bg-no-repeat"
      style={{ backgroundImage: "url('/background_C.jpg')" }}
    >
      <div className="relative z-10">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10">

            <div className="lg:col-span-6 flex flex-col lg:flex-row gap-6 lg:gap-8">
              <div className="lg:w-1/2 space-y-3 pr-0 lg:pr-4">
                <Logo className="flex items-center space-x-2" textClassName="text-xl tracking-tight text-white font-logo whitespace-nowrap" imageSrc="/logo_white.PNG" />
                <p className="text-white/85 text-sm max-w-xs">
                  Your Pass to the Next Experience. Discover events, activate E-Voting, get your digital pass and show up for experiences that matter.
                </p>
              </div>

              <div className="lg:w-1/2 flex flex-col gap-4">
                <FooterNewsletter />
                <div className="flex flex-wrap items-center gap-3">
                  <Link href="https://x.com/thecirclepass" target="_blank" rel="noopener noreferrer" aria-label="CirclePass on X" className="text-white/85 hover:text-white transition-colors flex items-center gap-1.5 font-medium text-sm">
                    <XIcon className="w-4 h-4" /> X
                  </Link>
                  <Link href="https://www.instagram.com/circle.pass" target="_blank" rel="noopener noreferrer" aria-label="CirclePass on Instagram" className="text-white/85 hover:text-white transition-colors flex items-center gap-1.5 font-medium text-sm">
                    <InstagramIcon className="w-4 h-4" /> Instagram
                  </Link>
                  <Link href="https://www.tiktok.com/@thecirclepass" target="_blank" rel="noopener noreferrer" aria-label="CirclePass on TikTok" className="text-white/85 hover:text-white transition-colors flex items-center gap-1.5 font-medium text-sm">
                    <TikTokIcon className="w-4 h-4" /> TikTok
                  </Link>
                </div>
                <a
                  href="https://wa.me/2349135512889"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 text-sm font-semibold text-white/90 hover:text-white transition-colors"
                >
                  <MessageCircle className="w-4 h-4" />
                  Chat with us on WhatsApp
                </a>
              </div>
            </div>

            <div className="lg:col-span-6 grid grid-cols-2 sm:grid-cols-3 gap-6 sm:gap-8">
              <div className="space-y-3">
                <h4 className="font-semibold text-base text-white">Explore</h4>
                <ul className="space-y-2 text-sm text-white/80">
                  <li><Link href="/events" className="hover:text-white transition-colors">Browse events</Link></li>
                  <li><Link href="/coming-soon" className="hover:text-white transition-colors">E-Voting</Link></li>
                  <li><Link href="/coming-soon" className="hover:text-white transition-colors">Nominations</Link></li>
                  <li><Link href="/pricing" className="hover:text-white transition-colors">Pricing</Link></li>
                </ul>
              </div>

              <div className="space-y-3">
                <h4 className="font-semibold text-base text-white">Organisers</h4>
                <ul className="space-y-2 text-sm text-white/80">
                  <li><Link href="/organizer" className="hover:text-white transition-colors">For organisers</Link></li>
                  <li><Link href="/organizer/events/create" className="hover:text-white transition-colors">Create Event</Link></li>
                  <li><Link href="/ambassador-terms" className="hover:text-white transition-colors">Ambassador Terms</Link></li>
                  <li><Link href="/promoter-terms" className="hover:text-white transition-colors">Promoter Terms</Link></li>
                </ul>
              </div>

              <div className="space-y-3">
                <h4 className="font-semibold text-base text-white">Company</h4>
                <ul className="space-y-2 text-sm text-white/80">
                  <li><Link href="/about" className="hover:text-white transition-colors">About</Link></li>
                  <li><Link href="/how-it-works" className="hover:text-white transition-colors">How It Works</Link></li>
                  <li><Link href="/#faq" className="hover:text-white transition-colors">FAQ</Link></li>
                  <li><Link href="/about#contact" className="hover:text-white transition-colors">Contact Us</Link></li>
                  <li><a href="mailto:support@thecirclepass.com" className="hover:text-white transition-colors">support@thecirclepass.com</a></li>
                </ul>
              </div>
            </div>
          </div>

          <div className="mt-10 pt-6 border-t border-white/15 text-sm text-white/75 flex flex-col md:flex-row justify-between items-center gap-4 text-center md:text-left">
            <p>&copy; {new Date().getFullYear()} CirclePass. All rights reserved.</p>
            <div className="flex flex-wrap justify-center gap-x-5 gap-y-2">
              <Link href="/terms" className="hover:text-white transition-colors">Terms of Service</Link>
              <Link href="/privacy" className="hover:text-white transition-colors">Privacy Policy</Link>
              <Link href="/ambassador-terms" className="hover:text-white transition-colors">Ambassador Terms</Link>
              <Link href="/promoter-terms" className="hover:text-white transition-colors">Promoter Terms</Link>
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
}
