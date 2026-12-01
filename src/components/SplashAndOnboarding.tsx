import { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ArrowRight, ChevronLeft } from 'lucide-react';
import { GramReachFullLogo, ResilientImage } from './BrandMark';

interface OnboardingSlide {
  id: number;
  title: string;
  description: string;
  image: string;
}

const SLIDES: OnboardingSlide[] = [
  {
    id: 0,
    title: 'Book your parcel from home.',
    description:
      'Enter pickup and delivery details, compare transparent courier rates with GST upfront, and confirm your shipment in minutes.',
    image: '/src/assets/images/onboarding_book_home_1795881376166.jpg',
  },
  {
    id: 1,
    title: 'Get free doorstep pickup where available.',
    description:
      'Choose a convenient pickup date and time slot. Our uniformed executive collects and seals your parcel right at your doorstep.',
    image: '/src/assets/images/onboarding_doorstep_pickup_1795881378555.jpg',
  },
  {
    id: 2,
    title: 'Track your shipment live.',
    description:
      'Follow every scan from Booking Confirmed to Out For Delivery with real-time hub milestones and live executive GPS once assigned.',
    image: '/src/assets/images/onboarding_live_tracking_1795881378256.jpg',
  },
  {
    id: 3,
    title: 'Deliver parcels anywhere in India.',
    description:
      'From metro hubs to regional towns and rural PIN codes, GramReach connects every corner of India with reliable care.',
    image: '/src/assets/images/onboarding_pan_india_1795881380791.jpg',
  },
];

export function SplashScreen({
  onFinish,
  portalSubtitle,
}: {
  onFinish: () => void;
  portalSubtitle?: string;
}) {
  useEffect(() => {
    const timer = setTimeout(onFinish, 1450);
    return () => clearTimeout(timer);
  }, [onFinish]);

  return (
    <motion.div
      initial={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.35 }}
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#064E3B] px-6 text-white"
    >
      <motion.div
        initial={{ scale: 0.84, opacity: 0, y: 12 }}
        animate={{ scale: 1, opacity: 1, y: 0 }}
        transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
        className="flex flex-col items-center text-center"
      >
        <div className="mb-5">
          <GramReachFullLogo className="h-24 sm:h-28" framed />
        </div>
        <h1 className="font-display text-2xl font-extrabold tracking-tight sm:text-3xl">
          {portalSubtitle ? `GRAMREACH ${portalSubtitle.toUpperCase()}` : 'GRAMREACH LOGISTICS'}
        </h1>
        <p className="mt-2 text-sm font-medium text-emerald-100/90 sm:text-base">
          Connecting Roots to Reach · Your Parcel, Our Responsibility.
        </p>

        <div className="mt-8 h-1 w-32 overflow-hidden rounded-full bg-white/20">
          <motion.div
            initial={{ x: '-100%' }}
            animate={{ x: '0%' }}
            transition={{ duration: 1.3, ease: 'easeInOut' }}
            className="h-full w-full bg-[#4ADE80]"
          />
        </div>
      </motion.div>

      <button
        type="button"
        onClick={onFinish}
        className="absolute bottom-10 min-h-[44px] px-4 text-xs font-medium text-emerald-100/80 transition-colors hover:text-white"
      >
        Tap to continue
      </button>
    </motion.div>
  );
}

export function OnboardingCarousel({ onComplete }: { onComplete: () => void }) {
  const [index, setIndex] = useState(0);
  const current = SLIDES[index];
  const isLast = index === SLIDES.length - 1;

  return (
    <div className="flex min-h-screen flex-col bg-[#F7F9F8]">
      {/* Compact Header */}
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between px-5 py-4">
        <div className="flex items-center gap-2.5">
          <GramReachFullLogo className="h-11" />
        </div>
        <button
          type="button"
          onClick={onComplete}
          className="min-h-[44px] px-3 text-sm font-semibold text-[#4A6156] transition-colors hover:text-[#064E3B]"
        >
          Skip
        </button>
      </header>

      {/* Main Split Content */}
      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col justify-center px-5 pb-10 pt-2 lg:grid lg:grid-cols-12 lg:items-center lg:gap-12">
        <div className="lg:col-span-7">
          <AnimatePresence mode="wait">
            <motion.div
              key={current.id}
              initial={{ opacity: 0, x: 18 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -18 }}
              transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
              className="overflow-hidden rounded-3xl border border-[#E2EAE5] bg-white shadow-sm"
            >
              <ResilientImage
                src={current.image}
                alt={current.title}
                fallbackTitle={current.title}
                className="aspect-[4/3] w-full"
              />
            </motion.div>
          </AnimatePresence>
        </div>

        <div className="mt-7 flex flex-col lg:col-span-5 lg:mt-0">
          <p className="text-xs font-semibold text-[#16A34A]">
            Step {index + 1} of {SLIDES.length}
          </p>

          <AnimatePresence mode="wait">
            <motion.div
              key={current.id}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.25 }}
            >
              <h2 className="mt-2 font-display text-2xl font-extrabold leading-tight text-[#0F1F18] sm:text-3xl">
                {current.title}
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-[#4A6156] sm:text-base">
                {current.description}
              </p>
            </motion.div>
          </AnimatePresence>

          {/* Progress Dots */}
          <div className="mt-6 flex items-center gap-2" role="tablist" aria-label="Onboarding steps">
            {SLIDES.map((s, idx) => (
              <button
                key={s.id}
                type="button"
                aria-label={`Go to slide ${idx + 1}`}
                aria-selected={idx === index}
                onClick={() => setIndex(idx)}
                className={`h-2 rounded-full transition-all ${
                  idx === index ? 'w-8 bg-[#16A34A]' : 'w-2 bg-[#CBD8D1] hover:bg-[#9FB5A9]'
                }`}
              />
            ))}
          </div>

          {/* Action Controls */}
          <div className="mt-8 flex items-center gap-3">
            {index > 0 && (
              <button
                type="button"
                onClick={() => setIndex((i) => Math.max(0, i - 1))}
                className="flex min-h-[48px] min-w-[48px] items-center justify-center rounded-xl border border-[#D4E0D9] bg-white text-[#064E3B] transition-colors hover:bg-[#EEF3F0]"
                aria-label="Previous slide"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                if (isLast) {
                  onComplete();
                } else {
                  setIndex((i) => Math.min(SLIDES.length - 1, i + 1));
                }
              }}
              className="flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#16A34A] px-6 text-sm font-bold text-white transition-colors hover:bg-[#15803D] active:scale-[0.99]"
            >
              <span>{isLast ? 'Get Started' : 'Continue'}</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </main>
    </div>
  );
}
