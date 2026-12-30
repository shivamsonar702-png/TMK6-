import { getEmployeeMascot } from '../lib/workforce';

interface EmployeeMascotProps {
  employeeId: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  showLabel?: boolean;
  className?: string;
}

const SIZE_CLASSES = {
  sm: 'w-9 h-9 rounded-xl',
  md: 'w-11 h-11 rounded-xl',
  lg: 'w-14 h-14 rounded-2xl',
  xl: 'w-20 h-20 rounded-2xl',
} as const;

export function EmployeeMascot({
  employeeId,
  size = 'sm',
  showLabel = false,
  className = '',
}: EmployeeMascotProps) {
  const mascot = getEmployeeMascot(employeeId);

  return (
    <div className={`inline-flex items-center gap-2 shrink-0 ${className}`}>
      <div
        title={`${mascot.name} — ${mascot.tagline}`}
        aria-label={`Mascot ${mascot.name}`}
        className={`${SIZE_CLASSES[size]} ${mascot.bgClass} border ${mascot.borderClass} flex items-center justify-center overflow-hidden shrink-0 shadow-xs`}
      >
        <MascotSvg index={mascot.index} />
      </div>
      {showLabel && (
        <div className="min-w-0 leading-tight">
          <p className={`text-xs font-bold truncate ${mascot.textClass}`}>{mascot.name}</p>
          <p className="text-[11px] text-slate-500 truncate">{mascot.tagline}</p>
        </div>
      )}
    </div>
  );
}

function MascotSvg({ index }: { index: number }) {
  switch (index) {
    // 0: Turbo Box (cardboard box with sunglasses & orange headband)
    case 0:
      return (
        <svg viewBox="0 0 48 48" className="w-[88%] h-[88%]" aria-hidden="true">
          <rect x="9" y="13" width="30" height="27" rx="5" fill="#D99B52" stroke="#6B421A" strokeWidth="2.2" />
          <path d="M9 19H39" stroke="#FF7A00" strokeWidth="4.2" />
          <path d="M39 17C43 15 44 19 41 21" fill="none" stroke="#FF7A00" strokeWidth="2.5" strokeLinecap="round" />
          <rect x="13" y="23" width="9" height="6" rx="2.5" fill="#131921" />
          <rect x="26" y="23" width="9" height="6" rx="2.5" fill="#131921" />
          <path d="M22 25.5H26" stroke="#131921" strokeWidth="2.2" />
          <line x1="15" y1="25" x2="17" y2="27" stroke="#fff" strokeWidth="1.2" strokeLinecap="round" />
          <line x1="28" y1="25" x2="30" y2="27" stroke="#fff" strokeWidth="1.2" strokeLinecap="round" />
          <path d="M18 33Q24 38 30 33" fill="none" stroke="#6B421A" strokeWidth="2.4" strokeLinecap="round" />
        </svg>
      );
    // 1: Captain Scan (goofy blue robot with antenna)
    case 1:
      return (
        <svg viewBox="0 0 48 48" className="w-[88%] h-[88%]" aria-hidden="true">
          <line x1="24" y1="7" x2="24" y2="14" stroke="#1E3A8A" strokeWidth="2.5" strokeLinecap="round" />
          <circle cx="24" cy="6" r="3" fill="#FF9900" stroke="#1E3A8A" strokeWidth="1.8" />
          <rect x="10" y="14" width="28" height="26" rx="8" fill="#60A5FA" stroke="#1E3A8A" strokeWidth="2.2" />
          <circle cx="18" cy="25" r="4.5" fill="#fff" stroke="#1E3A8A" strokeWidth="1.8" />
          <circle cx="30" cy="25" r="4.5" fill="#fff" stroke="#1E3A8A" strokeWidth="1.8" />
          <circle cx="19" cy="25" r="2" fill="#1E3A8A" />
          <circle cx="29" cy="24" r="2" fill="#1E3A8A" />
          <rect x="16" y="32" width="16" height="4.5" rx="2" fill="#fff" stroke="#1E3A8A" strokeWidth="1.6" />
          <line x1="20" y1="32" x2="20" y2="36.5" stroke="#1E3A8A" strokeWidth="1.4" />
          <line x1="24" y1="32" x2="24" y2="36.5" stroke="#1E3A8A" strokeWidth="1.4" />
          <line x1="28" y1="32" x2="28" y2="36.5" stroke="#1E3A8A" strokeWidth="1.4" />
        </svg>
      );
    // 2: Chai Ninja (steaming chai cup with determined goofy eyebrows)
    case 2:
      return (
        <svg viewBox="0 0 48 48" className="w-[88%] h-[88%]" aria-hidden="true">
          <path d="M18 11C16 8 20 7 19 4" fill="none" stroke="#EA580C" strokeWidth="2" strokeLinecap="round" />
          <path d="M25 11C23 8 27 7 26 4" fill="none" stroke="#EA580C" strokeWidth="2" strokeLinecap="round" />
          <path d="M32 11C30 8 34 7 33 4" fill="none" stroke="#EA580C" strokeWidth="2" strokeLinecap="round" />
          <path d="M11 16H33L30 39H14Z" fill="#FFF7ED" stroke="#9A3412" strokeWidth="2.2" strokeLinejoin="round" />
          <path d="M32 21C38 21 38 30 31 30" fill="none" stroke="#9A3412" strokeWidth="2.5" strokeLinecap="round" />
          <ellipse cx="22" cy="16" rx="11" ry="2.8" fill="#B45309" stroke="#9A3412" strokeWidth="1.8" />
          <path d="M15 24L20 25.5" stroke="#9A3412" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M29 24L24 25.5" stroke="#9A3412" strokeWidth="2.2" strokeLinecap="round" />
          <circle cx="17.5" cy="27.5" r="2" fill="#131921" />
          <circle cx="26.5" cy="27.5" r="2" fill="#131921" />
          <path d="M18 33Q22 36 26 33" fill="none" stroke="#9A3412" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );
    // 3: Helmet Duck (happy duck wearing orange hard hat)
    case 3:
      return (
        <svg viewBox="0 0 48 48" className="w-[88%] h-[88%]" aria-hidden="true">
          <circle cx="24" cy="28" r="13" fill="#FDE047" stroke="#854D0E" strokeWidth="2.2" />
          <path d="M11 21C11 11 37 11 37 21Z" fill="#FF9900" stroke="#7C2D12" strokeWidth="2.2" />
          <path d="M9 21H39" stroke="#7C2D12" strokeWidth="2.5" strokeLinecap="round" />
          <circle cx="19" cy="27" r="2.2" fill="#131921" />
          <circle cx="29" cy="27" r="2.2" fill="#131921" />
          <ellipse cx="24" cy="33" rx="6.5" ry="3.5" fill="#F97316" stroke="#7C2D12" strokeWidth="1.8" />
          <circle cx="16" cy="31" r="1.8" fill="#FCA5A5" />
          <circle cx="32" cy="31" r="1.8" fill="#FCA5A5" />
        </svg>
      );
    // 4: Winky Tape (grinning packing tape roll)
    case 4:
      return (
        <svg viewBox="0 0 48 48" className="w-[88%] h-[88%]" aria-hidden="true">
          <circle cx="24" cy="25" r="15" fill="#34D399" stroke="#065F46" strokeWidth="2.2" />
          <circle cx="24" cy="25" r="6" fill="#fff" stroke="#065F46" strokeWidth="2" />
          <rect x="24" y="34" width="16" height="6" rx="2" fill="#34D399" stroke="#065F46" strokeWidth="2" />
          <circle cx="17" cy="18" r="2.2" fill="#065F46" />
          <path d="M28 18Q31 15 33 18" fill="none" stroke="#065F46" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M18 33Q24 37 30 33" fill="none" stroke="#065F46" strokeWidth="2.2" strokeLinecap="round" />
        </svg>
      );
    // 5: Zoomy Bot (indigo speedy visor bot)
    case 5:
      return (
        <svg viewBox="0 0 48 48" className="w-[88%] h-[88%]" aria-hidden="true">
          <rect x="11" y="12" width="26" height="27" rx="9" fill="#818CF8" stroke="#312E81" strokeWidth="2.2" />
          <rect x="13" y="19" width="22" height="9" rx="4.5" fill="#131921" />
          <circle cx="19.5" cy="23.5" r="2.3" fill="#FF9900" />
          <circle cx="28.5" cy="23.5" r="2.3" fill="#FF9900" />
          <path d="M19 33Q24 37 29 33" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" />
          <circle cx="8" cy="25" r="3" fill="#FF9900" stroke="#312E81" strokeWidth="1.8" />
          <circle cx="40" cy="25" r="3" fill="#FF9900" stroke="#312E81" strokeWidth="1.8" />
        </svg>
      );
    // 6: Samosa Boss (golden triangle samosa wearing tiny shades)
    case 6:
      return (
        <svg viewBox="0 0 48 48" className="w-[88%] h-[88%]" aria-hidden="true">
          <path d="M24 8L40 37Q24 41 8 37Z" fill="#FBBF24" stroke="#92400E" strokeWidth="2.3" strokeLinejoin="round" />
          <rect x="15" y="23" width="8" height="5" rx="2" fill="#131921" />
          <rect x="25" y="23" width="8" height="5" rx="2" fill="#131921" />
          <path d="M23 25H25" stroke="#131921" strokeWidth="2" />
          <path d="M18 32Q24 36 30 32" fill="none" stroke="#92400E" strokeWidth="2.2" strokeLinecap="round" />
          <circle cx="14" cy="30" r="1.7" fill="#FB7185" />
          <circle cx="34" cy="30" r="1.7" fill="#FB7185" />
        </svg>
      );
    // 7: Night Owl (wide-eyed purple owl)
    case 7:
      return (
        <svg viewBox="0 0 48 48" className="w-[88%] h-[88%]" aria-hidden="true">
          <path d="M13 18L10 9L20 14Z" fill="#7C3AED" stroke="#4C1D95" strokeWidth="2" strokeLinejoin="round" />
          <path d="M35 18L38 9L28 14Z" fill="#7C3AED" stroke="#4C1D95" strokeWidth="2" strokeLinejoin="round" />
          <ellipse cx="24" cy="27" rx="14" ry="13" fill="#A78BFA" stroke="#4C1D95" strokeWidth="2.2" />
          <circle cx="18.5" cy="24" r="5" fill="#fff" stroke="#4C1D95" strokeWidth="1.8" />
          <circle cx="29.5" cy="24" r="5" fill="#fff" stroke="#4C1D95" strokeWidth="1.8" />
          <circle cx="18.5" cy="24" r="2.3" fill="#131921" />
          <circle cx="29.5" cy="24" r="2.3" fill="#131921" />
          <path d="M21.5 29L24 33L26.5 29Z" fill="#FF9900" stroke="#92400E" strokeWidth="1.5" strokeLinejoin="round" />
        </svg>
      );
    // 8: Happy Cone (safety cone with goofy grin)
    case 8:
      return (
        <svg viewBox="0 0 48 48" className="w-[88%] h-[88%]" aria-hidden="true">
          <path d="M20 9H28L35 35H13Z" fill="#F97316" stroke="#7C2D12" strokeWidth="2.2" strokeLinejoin="round" />
          <rect x="17" y="17" width="14" height="4" fill="#fff" />
          <rect x="8" y="35" width="32" height="5" rx="2.5" fill="#EA580C" stroke="#7C2D12" strokeWidth="2" />
          <circle cx="20" cy="26" r="2" fill="#131921" />
          <circle cx="28" cy="26" r="2" fill="#131921" />
          <path d="M19 30Q24 34 29 30" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" />
        </svg>
      );
    // 9: Chill Panda (cute panda with orange TMK6 bandana)
    case 9:
      return (
        <svg viewBox="0 0 48 48" className="w-[88%] h-[88%]" aria-hidden="true">
          <circle cx="13" cy="14" r="5" fill="#1E293B" />
          <circle cx="35" cy="14" r="5" fill="#1E293B" />
          <circle cx="24" cy="26" r="14" fill="#fff" stroke="#1E293B" strokeWidth="2.2" />
          <path d="M11 20Q24 16 37 20" fill="none" stroke="#FF9900" strokeWidth="4.2" strokeLinecap="round" />
          <ellipse cx="18" cy="26" rx="3.8" ry="4.5" fill="#1E293B" />
          <ellipse cx="30" cy="26" rx="3.8" ry="4.5" fill="#1E293B" />
          <circle cx="18" cy="25" r="1.4" fill="#fff" />
          <circle cx="30" cy="25" r="1.4" fill="#fff" />
          <ellipse cx="24" cy="31" rx="2.5" ry="1.8" fill="#1E293B" />
          <path d="M20 34Q24 37 28 34" fill="none" stroke="#1E293B" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );
    // 10: Bolt Buddy (cyan lightning hero)
    case 10:
      return (
        <svg viewBox="0 0 48 48" className="w-[88%] h-[88%]" aria-hidden="true">
          <circle cx="24" cy="25" r="14" fill="#22D3EE" stroke="#155E75" strokeWidth="2.2" />
          <path d="M26 7L17 20H24L21 29L31 15H24Z" fill="#FDE047" stroke="#854D0E" strokeWidth="1.6" strokeLinejoin="round" opacity="0.92" />
          <circle cx="18" cy="31" r="2" fill="#131921" />
          <circle cx="30" cy="31" r="2" fill="#131921" />
          <path d="M20 34Q24 38 28 34" fill="none" stroke="#155E75" strokeWidth="2.2" strokeLinecap="round" />
        </svg>
      );
    // 11: Smiley Crate (bright lime happy box buddy)
    default:
      return (
        <svg viewBox="0 0 48 48" className="w-[88%] h-[88%]" aria-hidden="true">
          <rect x="9" y="11" width="30" height="28" rx="7" fill="#A3E635" stroke="#365314" strokeWidth="2.2" />
          <rect x="13" y="15" width="22" height="5" rx="2" fill="#84CC16" />
          <circle cx="18.5" cy="26.5" r="2.8" fill="#131921" />
          <circle cx="29.5" cy="26.5" r="2.8" fill="#131921" />
          <circle cx="19.3" cy="25.5" r="1" fill="#fff" />
          <circle cx="30.3" cy="25.5" r="1" fill="#fff" />
          <path d="M17 32Q24 38 31 32" fill="none" stroke="#365314" strokeWidth="2.4" strokeLinecap="round" />
        </svg>
      );
  }
}
