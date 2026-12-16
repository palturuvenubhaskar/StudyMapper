/* ============================================================
   StudyMapper Monochrome Ink & Pastel SVG Artwork
   Self-contained vector illustrations for Landing, Nav, & Home Folders
   ============================================================ */
import { useId } from 'react';

export function StudyMapperAvatarSvg({ size = 42, className = '' }) {
  const uid = useId();
  const bgId = `${uid}-bg`;
  const headId = `${uid}-head`;
  const earId = `${uid}-ear`;
  const capId = `${uid}-cap`;
  const goldId = `${uid}-gold`;
  const eyeId = `${uid}-eye`;
  const lensId = `${uid}-lens`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <defs>
        <radialGradient id={bgId} cx="35%" cy="28%" r="75%">
          <stop offset="0%" stopColor="#C7D2FE" />
          <stop offset="55%" stopColor="#A5B4FC" />
          <stop offset="100%" stopColor="#6366F1" />
        </radialGradient>
        <linearGradient id={headId} x1="24" y1="18" x2="24" y2="38" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="70%" stopColor="#F8FAFC" />
          <stop offset="100%" stopColor="#E2E8F0" />
        </linearGradient>
        <linearGradient id={earId} x1="12" y1="24" x2="12" y2="32" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="100%" stopColor="#CBD5E1" />
        </linearGradient>
        <linearGradient id={capId} x1="12" y1="9" x2="36" y2="18" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#334155" />
          <stop offset="100%" stopColor="#0F172A" />
        </linearGradient>
        <linearGradient id={goldId} x1="36" y1="13" x2="36" y2="22" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FDE68A" />
          <stop offset="100%" stopColor="#F59E0B" />
        </linearGradient>
        <linearGradient id={eyeId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#4338CA" />
          <stop offset="100%" stopColor="#6366F1" />
        </linearGradient>
        <linearGradient id={lensId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.85" />
          <stop offset="55%" stopColor="#E0E7FF" stopOpacity="0.7" />
          <stop offset="100%" stopColor="#C7D2FE" stopOpacity="0.85" />
        </linearGradient>
      </defs>
      {/* Luminous periwinkle-indigo badge */}
      <circle cx="24" cy="24" r="22.5" fill={`url(#${bgId})`} stroke="#0F172A" strokeWidth="1.5" />
      <circle cx="24" cy="24" r="21.4" stroke="#FFFFFF" strokeOpacity="0.35" strokeWidth="0.9" />
      {/* Soft ambient shadow behind head */}
      <ellipse cx="24" cy="37.8" rx="10" ry="2.2" fill="#1E1B4B" fillOpacity="0.22" />
      {/* Sculpted white ear pods */}
      <rect x="9.4" y="24.2" width="4.2" height="7.4" rx="2.1" fill={`url(#${earId})`} stroke="#0F172A" strokeWidth="1.4" />
      <rect x="34.4" y="24.2" width="4.2" height="7.4" rx="2.1" fill={`url(#${earId})`} stroke="#0F172A" strokeWidth="1.4" />
      <path d="M11.4 26.4V29.4" stroke="#94A3B8" strokeWidth="1" strokeLinecap="round" />
      <path d="M36.6 26.4V29.4" stroke="#94A3B8" strokeWidth="1" strokeLinecap="round" />
      {/* Ceramic robot head */}
      <rect x="13" y="18.6" width="22" height="18.8" rx="6.8" fill={`url(#${headId})`} stroke="#0F172A" strokeWidth="1.5" />
      <path d="M16 19.8C18.5 21.4 29.5 21.4 32 19.8" stroke="#94A3B8" strokeOpacity="0.35" strokeWidth="1.8" strokeLinecap="round" />
      {/* Beveled mortarboard cap & gold tassel */}
      <path
        d="M16.8 14.8V18.2C16.8 19.3 20 20.2 24 20.2C28 20.2 31.2 19.3 31.2 18.2V14.8"
        fill="#1E293B"
        stroke="#0F172A"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      <path
        d="M24 7.6L38 12.8L24 18L10 12.8L24 7.6Z"
        fill={`url(#${capId})`}
        stroke="#0F172A"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      <path d="M12.2 12.7L24 8.4L35.4 12.6" stroke="#94A3B8" strokeOpacity="0.45" strokeWidth="0.8" strokeLinecap="round" />
      <ellipse cx="24" cy="12.6" rx="1.4" ry="0.9" fill={`url(#${goldId})`} />
      <path d="M36 13.5V19.2" stroke="#0F172A" strokeWidth="2.5" strokeLinecap="round" />
      <path d="M36 13.5V19.2" stroke={`url(#${goldId})`} strokeWidth="1.3" strokeLinecap="round" />
      <path
        d="M34.7 19.2C34.7 18.6 37.3 18.6 37.3 19.2L37.8 21.6H34.2L34.7 19.2Z"
        fill={`url(#${goldId})`}
        stroke="#0F172A"
        strokeWidth="1.15"
        strokeLinejoin="round"
      />
      {/* Editorial glasses with crystal sheen */}
      <path d="M13.2 25.6H15.1M32.9 25.6H34.8" stroke="#0F172A" strokeWidth="1.3" strokeLinecap="round" />
      <rect x="15.1" y="23.1" width="7.6" height="6.6" rx="2.4" fill={`url(#${lensId})`} stroke="#0F172A" strokeWidth="1.35" />
      <rect x="25.3" y="23.1" width="7.6" height="6.6" rx="2.4" fill={`url(#${lensId})`} stroke="#0F172A" strokeWidth="1.35" />
      <path d="M22.7 25.6C23.5 25 24.5 25 25.3 25.6" stroke="#0F172A" strokeWidth="1.35" strokeLinecap="round" />
      {/* Luminous indigo AI pill eyes & catchlights */}
      <rect x="17.7" y="24.4" width="2.4" height="4" rx="1.2" fill={`url(#${eyeId})`} />
      <rect x="27.9" y="24.4" width="2.4" height="4" rx="1.2" fill={`url(#${eyeId})`} />
      <circle cx="18.5" cy="25.4" r="0.6" fill="#FFFFFF" fillOpacity="0.9" />
      <circle cx="28.7" cy="25.4" r="0.6" fill="#FFFFFF" fillOpacity="0.9" />
      <path d="M16.4 24.4L17.4 23.9" stroke="#FFFFFF" strokeOpacity="0.85" strokeWidth="0.9" strokeLinecap="round" />
      <path d="M26.6 24.4L27.6 23.9" stroke="#FFFFFF" strokeOpacity="0.85" strokeWidth="0.9" strokeLinecap="round" />
      {/* Warm cheek glow & friendly smile */}
      <ellipse cx="16.4" cy="31" rx="1.3" ry="0.7" fill="#FCA5A5" fillOpacity="0.45" />
      <ellipse cx="31.6" cy="31" rx="1.3" ry="0.7" fill="#FCA5A5" fillOpacity="0.45" />
      <path
        d="M21.4 32.8C22.5 33.9 25.5 33.9 26.6 32.8"
        stroke="#0F172A"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function HeroBirdsSvg({ className = '' }) {
  return (
    <svg
      viewBox="0 0 210 155"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      {/* Ground line */}
      <path
        d="M14 142H196"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      {/* Left small bird */}
      <path
        d="M35 129C34 114 45 102 58 103C66 104 71 111 71 119C71 127 64 134 55 134H37L24 139L35 129Z"
        fill="var(--background, #f6f8fb)"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      <path d="M71 112L78 109L72 116" stroke="currentColor" strokeWidth="2.1" strokeLinejoin="round" />
      <circle cx="62" cy="112" r="1.7" fill="currentColor" />
      <path d="M48 117C53 117 57 121 56 127" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <path d="M49 134V142M57 134V142" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" />

      {/* Tall center bird looking right */}
      <path
        d="M93 121C92 103 97 82 99 66C100 54 108 46 117 48C125 50 129 59 125 70C122 79 124 91 127 101C130 111 125 126 111 128L91 132L93 121Z"
        fill="var(--background, #f6f8fb)"
        stroke="currentColor"
        strokeWidth="2.3"
        strokeLinejoin="round"
      />
      <path d="M125 58L135 55L126 63" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" />
      <circle cx="117" cy="57" r="1.9" fill="currentColor" />
      <path d="M107 82C113 87 116 98 112 110" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <path d="M106 129V142M116 127V142" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />

      {/* Right plump bird looking left */}
      <path
        d="M142 114C142 100 153 91 166 93C179 95 186 108 182 122C179 131 170 136 158 135L188 138L165 135C151 134 142 125 142 114Z"
        fill="var(--background, #f6f8fb)"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      <path d="M143 106L134 103L142 110" stroke="currentColor" strokeWidth="2.1" strokeLinejoin="round" />
      <circle cx="154" cy="103" r="1.7" fill="currentColor" />
      <path d="M161 108C166 112 169 120 165 127" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <path d="M156 135V142M165 135V142" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" />
    </svg>
  );
}

export function HeroSceneSvg({ className = '' }) {
  return (
    <svg
      viewBox="0 0 514 291"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      {/* Desk / Floor baseline */}
      <path
        d="M18 278H496"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
      />
      {/* Steaming Coffee Mug on Left */}
      <path
        d="M32 222H68V266C68 272.6 62.6 278 56 278H44C37.4 278 32 272.6 32 266V222Z"
        fill="var(--background, #f6f8fb)"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinejoin="round"
      />
      <path
        d="M68 232H77C81.4 232 85 235.6 85 240V250C85 254.4 81.4 258 77 258H68"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      <path d="M40 245C45 248 55 248 60 245" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />

      {/* Student Torso + Bun */}
      <path
        d="M214 146C214 114 238 92 268 92C298 92 322 114 322 146C322 152 320 159 317 166"
        fill="var(--background, #f6f8fb)"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      {/* Hair bun */}
      <circle
        cx="278"
        cy="70"
        r="21"
        fill="currentColor"
        stroke="currentColor"
        strokeWidth="2.4"
      />
      {/* Hair silhouette & face profile */}
      <path
        d="M236 138C232 104 252 80 282 82C308 84 322 104 316 136"
        fill="currentColor"
      />
      {/* Student shoulders */}
      <path
        d="M174 278C178 216 218 176 268 176C318 176 356 214 362 278"
        fill="var(--background, #f6f8fb)"
        stroke="currentColor"
        strokeWidth="2.8"
        strokeLinejoin="round"
      />
      {/* Companion Mascot peeking beside student on right */}
      <path
        d="M352 214C352 184 374 162 402 162C430 162 452 184 452 214V278H352V214Z"
        fill="var(--background, #f6f8fb)"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinejoin="round"
      />
      {/* Floppy ears */}
      <path
        d="M353 190C336 192 328 208 334 226C338 238 348 238 353 230"
        fill="var(--background, #f6f8fb)"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
      <path
        d="M451 190C468 192 476 208 470 226C466 238 456 238 451 230"
        fill="var(--background, #f6f8fb)"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
      {/* Mascot eyes & snout */}
      <circle cx="384" cy="204" r="4" fill="currentColor" />
      <circle cx="420" cy="204" r="4" fill="currentColor" />
      <ellipse cx="402" cy="218" rx="6" ry="4" fill="currentColor" />
      <path
        d="M391 228C396 235 408 235 413 228"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      {/* Paws gripping edge */}
      <rect
        x="366"
        y="250"
        width="24"
        height="16"
        rx="8"
        fill="var(--background, #f6f8fb)"
        stroke="currentColor"
        strokeWidth="2.4"
      />
      <rect
        x="414"
        y="250"
        width="24"
        height="16"
        rx="8"
        fill="var(--background, #f6f8fb)"
        stroke="currentColor"
        strokeWidth="2.4"
      />

      {/* Open Laptop in front */}
      <path
        d="M114 278L130 184H294L312 278H114Z"
        fill="var(--background, #f6f8fb)"
        stroke="currentColor"
        strokeWidth="2.8"
        strokeLinejoin="round"
      />
      <circle cx="212" cy="229" r="9" stroke="currentColor" strokeWidth="2.2" />
    </svg>
  );
}

export function HeroPictographSvg({ type }) {
  switch (type) {
    case 'sound':
      return (
        <svg viewBox="0 0 68 60" fill="none" aria-hidden="true" className="w-full h-full">
          <circle cx="34" cy="30" r="26" fill="#FAFBFD" stroke="#0f172a" strokeWidth="2.2" />
          <path d="M22 25H29L38 18V42L29 35H22V25Z" fill="#C7D2FE" stroke="#0f172a" strokeWidth="2.1" strokeLinejoin="round" />
          <path d="M44 23C47 26.5 47 33.5 44 37" stroke="#0f172a" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M49 19C54 24.5 54 35.5 49 41" stroke="#0f172a" strokeWidth="2.2" strokeLinecap="round" />
        </svg>
      );
    case 'slides':
      return (
        <svg viewBox="0 0 94 71" fill="none" aria-hidden="true" className="w-full h-full">
          <rect x="6" y="6" width="82" height="58" rx="10" fill="#FAFBFD" stroke="#0f172a" strokeWidth="2.2" />
          <path d="M47 6V64" stroke="#0f172a" strokeWidth="2" />
          <path d="M16 20H37M16 30H37M16 40H32" stroke="#0f172a" strokeWidth="2.1" strokeLinecap="round" />
          <rect x="55" y="18" width="24" height="16" rx="4" fill="#F7D060" stroke="#0f172a" strokeWidth="1.9" />
          <path d="M55 43H78M55 51H71" stroke="#0f172a" strokeWidth="2.1" strokeLinecap="round" />
        </svg>
      );
    case 'video':
      return (
        <svg viewBox="0 0 66 61" fill="none" aria-hidden="true" className="w-full h-full">
          <rect x="5" y="8" width="56" height="45" rx="11" fill="#93C5FD" stroke="#0f172a" strokeWidth="2.2" />
          <path d="M27 22L44 30.5L27 39V22Z" fill="#0f172a" stroke="#0f172a" strokeWidth="1.8" strokeLinejoin="round" />
        </svg>
      );
    case 'flashcards':
      return (
        <svg viewBox="0 0 68 60" fill="none" aria-hidden="true" className="w-full h-full">
          <rect x="10" y="14" width="42" height="34" rx="8" fill="#6EE7B7" stroke="#0f172a" strokeWidth="2.1" transform="rotate(-6 10 14)" />
          <rect x="18" y="11" width="42" height="34" rx="8" fill="#FAFBFD" stroke="#0f172a" strokeWidth="2.1" />
          <path d="M26 24H52M26 33H44" stroke="#0f172a" strokeWidth="2.1" strokeLinecap="round" />
        </svg>
      );
    case 'star':
    default:
      return (
        <svg viewBox="0 0 66 61" fill="none" aria-hidden="true" className="w-full h-full">
          <circle cx="33" cy="30" r="25" fill="#FCA58A" stroke="#0f172a" strokeWidth="2.2" />
          <path
            d="M33 14L37.8 24.4L49.2 25.8L40.8 33.6L43 45L33 39.4L23 45L25.2 33.6L16.8 25.8L28.2 24.4L33 14Z"
            fill="#FAFBFD"
            stroke="#0f172a"
            strokeWidth="2"
            strokeLinejoin="round"
          />
        </svg>
      );
  }
}

export function DrawnArrowSvg({ className = '' }) {
  return (
    <svg viewBox="0 0 56 64" fill="none" aria-hidden="true" className={className}>
      <path
        d="M8 10C30 12 44 26 42 52"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <path
        d="M32 44L42 54L50 42"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function PerchedMascotSvg({ className = '' }) {
  return (
    <svg viewBox="0 0 178 166" fill="none" aria-hidden="true" className={className}>
      {/* Peeking companion resting paws on upper frame edge */}
      <path
        d="M36 164V112C36 74 62 46 92 46C122 46 146 74 146 112V164"
        fill="var(--background, #f6f8fb)"
        stroke="currentColor"
        strokeWidth="2.8"
        strokeLinejoin="round"
      />
      {/* Left/right floppy ears */}
      <path
        d="M38 78C18 82 10 104 18 122C24 134 34 132 38 118"
        fill="#F7D060"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      <path
        d="M144 78C164 82 172 104 164 122C158 134 148 132 144 118"
        fill="#F7D060"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      {/* Cute round glasses */}
      <circle cx="72" cy="98" r="14" stroke="currentColor" strokeWidth="2.5" fill="#fff" />
      <circle cx="112" cy="98" r="14" stroke="currentColor" strokeWidth="2.5" fill="#fff" />
      <path d="M86 98H98" stroke="currentColor" strokeWidth="2.5" />
      <circle cx="73" cy="99" r="4" fill="currentColor" />
      <circle cx="111" cy="99" r="4" fill="currentColor" />
      {/* Nose & happy smile */}
      <ellipse cx="92" cy="116" rx="7" ry="5" fill="currentColor" />
      <path d="M78 128C85 137 99 137 106 128" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
      {/* Rested paws */}
      <rect x="44" y="146" width="32" height="18" rx="9" fill="#FAFBFD" stroke="currentColor" strokeWidth="2.6" />
      <rect x="108" y="146" width="32" height="18" rx="9" fill="#FAFBFD" stroke="currentColor" strokeWidth="2.6" />
    </svg>
  );
}

export function MascotOwnerSvg({ className = '' }) {
  return (
    <svg viewBox="0 0 220 180" fill="none" aria-hidden="true" className={className}>
      <path d="M18 168H202" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
      {/* Stack of books & sitting mascot */}
      <rect x="28" y="140" width="76" height="28" rx="6" fill="#C7D2FE" stroke="currentColor" strokeWidth="2.4" />
      <rect x="34" y="114" width="66" height="26" rx="6" fill="#93C5FD" stroke="currentColor" strokeWidth="2.4" />
      {/* Companion looking up at deck */}
      <path
        d="M114 168V118C114 96 130 82 150 82C170 82 186 96 186 118V168"
        fill="var(--background, #f6f8fb)"
        stroke="currentColor"
        strokeWidth="2.5"
      />
      <circle cx="138" cy="114" r="3.5" fill="currentColor" />
      <circle cx="162" cy="114" r="3.5" fill="currentColor" />
      <ellipse cx="150" cy="126" rx="5" ry="3.5" fill="currentColor" />
      <path d="M140 135C145 141 155 141 160 135" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

export function ResearchStatIconSvg({ variant = 1, className = '' }) {
  if (variant === 1) {
    return (
      <svg viewBox="0 0 92 76" fill="none" aria-hidden="true" className={className}>
        <path d="M12 64L34 42L50 52L78 16" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M62 16H78V32" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="34" cy="42" r="4" fill="#F7D060" stroke="currentColor" strokeWidth="2" />
        <circle cx="50" cy="52" r="4" fill="#6EE7B7" stroke="currentColor" strokeWidth="2" />
      </svg>
    );
  }
  if (variant === 2) {
    return (
      <svg viewBox="0 0 48 82" fill="none" aria-hidden="true" className={className}>
        <path d="M24 70V24" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
        <path d="M24 24L10 38M24 24L38 38" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="24" cy="12" r="6" fill="#C7D2FE" stroke="currentColor" strokeWidth="2.2" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 95 76" fill="none" aria-hidden="true" className={className}>
      <circle cx="48" cy="40" r="24" stroke="currentColor" strokeWidth="2.6" />
      <path d="M48 25V40L59 48" stroke="#93C5FD" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M40 10H56" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
    </svg>
  );
}

export function FooterSceneSvg({ className = '' }) {
  return (
    <svg viewBox="0 0 528 393" fill="none" aria-hidden="true" className={className}>
      <rect x="26" y="42" width="476" height="318" rx="28" fill="#151F34" stroke="rgba(246,248,251,0.22)" strokeWidth="2" />
      {/* Stylized desk notebooks & study map constellation in Crisp Editorial Slate */}
      <rect x="64" y="86" width="180" height="220" rx="18" fill="#0B1120" stroke="rgba(246,248,251,0.28)" strokeWidth="2" />
      <rect x="86" y="112" width="68" height="24" rx="12" fill="#F7D060" />
      <path d="M86 164H214M86 186H194M86 208H206M86 230H168" stroke="rgba(246,248,251,0.65)" strokeWidth="2.5" strokeLinecap="round" />
      <rect x="86" y="256" width="128" height="24" rx="8" fill="#6EE7B7" />

      {/* Overlapping Floating Flashcard */}
      <g transform="rotate(4 355 155)">
        <rect x="278" y="76" width="196" height="148" rx="20" fill="#C7D2FE" stroke="#0F172A" strokeWidth="2.4" />
        <path d="M306 122H444M306 146H410" stroke="#0F172A" strokeWidth="2.6" strokeLinecap="round" />
        <rect x="306" y="176" width="64" height="24" rx="12" fill="#0F172A" />
      </g>

      {/* Bottom right cobalt streak / progress badge */}
      <rect x="292" y="246" width="174" height="84" rx="18" fill="#93C5FD" stroke="#0F172A" strokeWidth="2.4" />
      <circle cx="332" cy="288" r="18" fill="#0F172A" />
      <path d="M325 288L330 293L340 282" stroke="#6EE7B7" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M364 278H438M364 298H422" stroke="#0F172A" strokeWidth="2.8" strokeLinecap="round" />
    </svg>
  );
}

/**
 * Exact StudyMapper HomeFolders SVG silhouette (172 x 220 viewBox matching
 * `.HomeFolders-module__ulFXzW__shape` aspect-ratio: 172/220)
 */
export function FolderShapeSvg({ tone = 'lemon', className = '' }) {
  const fills = {
    lemon: '#F7D060',
    lime: '#6EE7B7',
    pink: '#C7D2FE',
    teal: '#93C5FD',
    peach: '#FCA58A',
    muted: 'var(--muted, #eaeff5)',
  };
  const backFills = {
    lemon: '#EAB308',
    lime: '#34D399',
    pink: '#A5B4FC',
    teal: '#60A5FA',
    peach: '#FB7155',
    muted: 'var(--border, #cbd5e1)',
  };

  const front = fills[tone] || fills.lemon;
  const tab = backFills[tone] || backFills.lemon;

  return (
    <svg
      viewBox="0 0 172 220"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      {/* Back Folder Spine & Top Tab */}
      <path
        d="M10 20C10 11.1634 17.1634 4 26 4H74C81.5 4 86.2 8.2 90 14L96 22H154C162.837 22 170 29.1634 170 38V204C170 211.732 163.732 218 156 218H24C16.268 218 10 211.732 10 204V20Z"
        fill={tab}
      />
      {/* Front Folder Pocket */}
      <rect
        x="4"
        y="30"
        width="162"
        height="186"
        rx="16"
        fill={front}
        stroke="rgba(15, 23, 42, 0.14)"
        strokeWidth="1.2"
      />
    </svg>
  );
}

/**
 * Colored square StudyMapper Modality Icon Tile for Landing Megamenu & Dashboard 2x4 Action Grid
 */
export function ModalityTileIcon({ kind, size = 36 }) {
  const palette = {
    notes: { bg: 'var(--product-notes, #F7D060)', fg: '#0f172a' },
    flashcards: { bg: 'var(--product-flashcards, #6EE7B7)', fg: '#0f172a' },
    banks: { bg: 'var(--product-tests, #93C5FD)', fg: '#0f172a' },
    exams: { bg: 'var(--brand-sf-blue-400, #B5D6FD)', fg: '#0f172a' },
    planner: { bg: 'var(--product-tutor-me, #C7D2FE)', fg: '#0f172a' },
    coach: { bg: 'var(--brand-sf-pink-600, #A5B4FC)', fg: '#0f172a' },
    roadmap: { bg: 'var(--brand-sf-peach-500, #FCA58A)', fg: '#0f172a' },
    coding: { bg: 'var(--brand-charcoal-500, #1e293b)', fg: '#F7D060' },
  };
  const { bg, fg } = palette[kind] || palette.notes;

  const glyph = {
    notes: (
      <>
        <rect x="10" y="9" width="16" height="18" rx="3" stroke={fg} strokeWidth="2" />
        <path d="M14 15H22M14 19H22M14 23H19" stroke={fg} strokeWidth="1.8" strokeLinecap="round" />
      </>
    ),
    flashcards: (
      <>
        <rect x="8" y="13" width="15" height="12" rx="2.5" stroke={fg} strokeWidth="1.8" transform="rotate(-6 8 13)" />
        <rect x="13" y="10" width="15" height="12" rx="2.5" fill={bg} stroke={fg} strokeWidth="1.8" />
        <path d="M17 15H24" stroke={fg} strokeWidth="1.8" strokeLinecap="round" />
      </>
    ),
    banks: (
      <>
        <circle cx="18" cy="18" r="8.5" stroke={fg} strokeWidth="2" />
        <path d="M14.5 18.2L17 20.7L22 15.5" stroke={fg} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </>
    ),
    exams: (
      <>
        <circle cx="18" cy="19" r="8" stroke={fg} strokeWidth="2" />
        <path d="M18 15V19L21 21M15 9H21" stroke={fg} strokeWidth="2" strokeLinecap="round" />
      </>
    ),
    planner: (
      <>
        <rect x="9" y="11" width="18" height="16" rx="3" stroke={fg} strokeWidth="2" />
        <path d="M9 16H27M14 9V12M22 9V12" stroke={fg} strokeWidth="2" strokeLinecap="round" />
      </>
    ),
    coach: (
      <>
        <path d="M18 9L20.3 15.2L26.5 17.5L20.3 19.8L18 26L15.7 19.8L9.5 17.5L15.7 15.2L18 9Z" stroke={fg} strokeWidth="1.9" strokeLinejoin="round" />
      </>
    ),
    roadmap: (
      <>
        <circle cx="12" cy="24" r="3" stroke={fg} strokeWidth="2" />
        <circle cx="24" cy="12" r="3" stroke={fg} strokeWidth="2" />
        <path d="M14.5 22C18 19 18 17 21.5 14" stroke={fg} strokeWidth="2" strokeLinecap="round" />
      </>
    ),
    coding: (
      <>
        <path d="M14 14L10 18L14 22M22 14L26 18L22 22M19.5 13L16.5 23" stroke={fg} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </>
    ),
  };

  return (
    <svg width={size} height={size} viewBox="0 0 36 36" fill="none" aria-hidden="true">
      <rect width="36" height="36" rx="9" fill={bg} />
      {glyph[kind] || glyph.notes}
    </svg>
  );
}
