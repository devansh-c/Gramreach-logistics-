export const GRAMREACH_LOGO_URL = '/assets/aistudio/WA_1795885522008_61f55a18.jpeg';

export function BrandMark({
  size = 40,
  inverted = false,
}: {
  size?: number;
  inverted?: boolean;
}) {
  return (
    <div
      style={{ width: size, height: size }}
      className={`flex shrink-0 items-center justify-center overflow-hidden rounded-xl border p-1 ${
        inverted
          ? 'border-white/25 bg-white shadow-xs'
          : 'border-[#D4E0D9] bg-white shadow-2xs'
      }`}
    >
      <img
        src={GRAMREACH_LOGO_URL}
        alt="GramReach Logistics logo"
        className="h-full w-full object-contain"
      />
    </div>
  );
}

export function GramReachFullLogo({
  className = 'h-14',
  framed = false,
}: {
  className?: string;
  framed?: boolean;
}) {
  if (framed) {
    return (
      <div className="inline-flex items-center justify-center rounded-3xl border border-white/20 bg-white px-6 py-4 shadow-lg">
        <img
          src={GRAMREACH_LOGO_URL}
          alt="GramReach Logistics — Connecting Roots to Reach"
          className={`${className} w-auto object-contain`}
        />
      </div>
    );
  }
  return (
    <img
      src={GRAMREACH_LOGO_URL}
      alt="GramReach Logistics — Connecting Roots to Reach"
      className={`${className} w-auto object-contain mix-blend-multiply`}
    />
  );
}

export function ResilientImage({
  src,
  alt,
  className = '',
  fallbackTitle,
}: {
  src: string;
  alt: string;
  className?: string;
  fallbackTitle?: string;
}) {
  return (
    <div className={`relative overflow-hidden bg-[#EEF3F0] ${className}`}>
      <img
        src={src}
        alt={alt}
        referrerPolicy="no-referrer"
        className="h-full w-full object-cover"
        onError={(e) => {
          const img = e.currentTarget;
          img.style.display = 'none';
          const fallback = img.nextElementSibling as HTMLElement | null;
          if (fallback) fallback.style.display = 'flex';
        }}
      />
      <div
        style={{ display: 'none' }}
        className="absolute inset-0 flex-col items-center justify-center gap-2 bg-gradient-to-br from-[#064E3B] to-[#16A34A] p-4 text-center text-white"
      >
        <BrandMark size={44} inverted />
        {fallbackTitle && (
          <span className="font-display text-sm font-bold">{fallbackTitle}</span>
        )}
      </div>
    </div>
  );
}
