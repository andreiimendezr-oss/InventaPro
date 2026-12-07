import { Store as StoreIcon } from 'lucide-react';

export function InventaProLogo({ dark = false, size = 'md' }: { dark?: boolean; size?: 'sm' | 'md' | 'lg' }) {
  const iconDim = size === 'sm' ? 'w-7 h-7' : size === 'lg' ? 'w-10 h-10' : 'w-8 h-8';
  const textClass =
    size === 'sm'
      ? 'text-base'
      : size === 'lg'
        ? 'text-2xl'
        : 'text-xl';

  return (
    <div className="inline-flex items-center gap-2.5 shrink-0">
      <div
        className={`${iconDim} rounded-lg bg-gradient-to-br from-blue-600 via-blue-700 to-violet-700 flex items-center justify-center shadow-sm shrink-0`}
      >
        <svg viewBox="0 0 24 24" className="w-4 h-4 text-white" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
          <path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" />
          <path d="m3.3 7 8.7 5 8.7-5" />
          <path d="M12 22V12" />
        </svg>
      </div>
      <span
        className={`font-display font-bold tracking-tight whitespace-nowrap ${textClass} ${
          dark ? 'text-white' : 'text-slate-900'
        }`}
      >
        Inventa<span className={dark ? 'text-blue-400' : 'text-blue-600'}>Pro</span>
      </span>
    </div>
  );
}

export function StoreLogoBadge({
  logoUrl,
  storeName,
  size = 'md',
}: {
  logoUrl?: string;
  storeName: string;
  size?: 'sm' | 'md' | 'lg';
}) {
  const sizeClass =
    size === 'sm'
      ? 'w-8 h-8 rounded-lg'
      : size === 'lg'
        ? 'w-14 h-14 rounded-xl'
        : 'w-10 h-10 rounded-lg';

  if (logoUrl) {
    return (
      <img
        src={logoUrl}
        alt={`Logotipo de ${storeName}`}
        referrerPolicy="no-referrer"
        className={`${sizeClass} object-cover border border-slate-200 bg-white shrink-0`}
      />
    );
  }

  return (
    <div
      className={`${sizeClass} bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-600 shrink-0`}
    >
      <StoreIcon className={size === 'lg' ? 'w-6 h-6' : 'w-4 h-4'} />
    </div>
  );
}
