import React from 'react';
import type { B00Subject } from '../types/b00';

/**
 * Forest-green (#2F6F4E) soft-rounded hexagon/benzene-bean B00 Mascot
 * with two cute white eyes. Distinct from IMAT Arena's slate blue (#427092).
 */
export const B00MascotSvg: React.FC<{
  variant?: 'logo' | 'peek';
  className?: string;
}> = ({ variant = 'logo', className = 'w-8 h-8' }) => {
  if (variant === 'peek') {
    return (
      <svg
        viewBox="0 0 88 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={className}
        aria-hidden="true"
      >
        {/* Soft rounded benzene-bean body peeking over top edge of card */}
        <path
          d="M16 54C13 38 18 22 30 14C38 8.5 50 8.5 58 14C70 22 75 38 72 54H16Z"
          fill="#2F6F4E"
          stroke="#1B2430"
          strokeWidth="3"
          strokeLinejoin="round"
        />
        {/* Subtle inner benzene highlight ring */}
        <path
          d="M31 20C38 15.5 50 15.5 57 20"
          stroke="#B8F0A8"
          strokeWidth="2.4"
          strokeLinecap="round"
          opacity="0.7"
        />
        {/* Two cute white eyes */}
        <circle cx="34" cy="34" r="7.5" fill="#FFFFFF" stroke="#1B2430" strokeWidth="2.4" />
        <circle cx="54" cy="34" r="7.5" fill="#FFFFFF" stroke="#1B2430" strokeWidth="2.4" />
        <circle cx="36" cy="33" r="3" fill="#1B2430" />
        <circle cx="56" cy="33" r="3" fill="#1B2430" />
        <circle cx="37.2" cy="31.5" r="1.1" fill="#FFFFFF" />
        <circle cx="57.2" cy="31.5" r="1.1" fill="#FFFFFF" />
        {/* Warm smile & rosy cheeks */}
        <path
          d="M40 43.5C42.2 46 45.8 46 48 43.5"
          stroke="#FFFFFF"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        <ellipse cx="24" cy="40" rx="3.2" ry="1.8" fill="#FFD5B8" opacity="0.85" />
        <ellipse cx="64" cy="40" rx="3.2" ry="1.8" fill="#FFD5B8" opacity="0.85" />
        {/* Little paws gripping the card border */}
        <rect x="12" y="48" width="15" height="10" rx="5" fill="#2F6F4E" stroke="#1B2430" strokeWidth="2.8" />
        <rect x="61" y="48" width="15" height="10" rx="5" fill="#2F6F4E" stroke="#1B2430" strokeWidth="2.8" />
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 44 44"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Rounded hexagonal benzene/bean silhouette */}
      <path
        d="M22 4C26 4 33.5 8.2 35.8 12.2C38.2 16.2 38.2 27.8 35.8 31.8C33.5 35.8 26 40 22 40C18 40 10.5 35.8 8.2 31.8C5.8 27.8 5.8 16.2 8.2 12.2C10.5 8.2 18 4 22 4Z"
        fill="#2F6F4E"
        stroke="#1B2430"
        strokeWidth="2.6"
        strokeLinejoin="round"
      />
      {/* Cute white eyes */}
      <circle cx="16.5" cy="20.5" r="4.4" fill="#FFFFFF" stroke="#1B2430" strokeWidth="1.8" />
      <circle cx="27.5" cy="20.5" r="4.4" fill="#FFFFFF" stroke="#1B2430" strokeWidth="1.8" />
      <circle cx="17.6" cy="20.2" r="1.9" fill="#1B2430" />
      <circle cx="28.6" cy="20.2" r="1.9" fill="#1B2430" />
      {/* Tiny happy smile */}
      <path
        d="M19 28C20.6 29.8 23.4 29.8 25 28"
        stroke="#FFFFFF"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
};

/**
 * Hand-drawn flat SVG Hero Illustrations for the 3 B00 subjects
 */
export const SubjectHeroIllustration: React.FC<{
  subject: B00Subject;
  className?: string;
}> = ({ subject, className = 'w-28 h-24 sm:w-32 sm:h-28' }) => {
  if (subject === 'Toán học') {
    return (
      <svg viewBox="0 0 140 116" fill="none" className={className} aria-hidden="true">
        {/* Pastel sky blob */}
        <rect x="18" y="16" width="104" height="84" rx="22" fill="#BDDDFB" stroke="#1B2430" strokeWidth="2.5" />
        {/* Coordinate axes */}
        <path d="M32 82H108" stroke="#1B2430" strokeWidth="2.2" strokeLinecap="round" />
        <path d="M44 90V28" stroke="#1B2430" strokeWidth="2.2" strokeLinecap="round" />
        {/* Smiling cubic graph curve */}
        <path
          d="M36 78C46 38 62 34 72 58C82 82 94 74 106 32"
          stroke="#2F6F4E"
          strokeWidth="3.5"
          strokeLinecap="round"
        />
        {/* Cute smiling polyhedron / extremum sticker */}
        <circle cx="72" cy="58" r="15" fill="#FFFFFF" stroke="#1B2430" strokeWidth="2.5" />
        <circle cx="67" cy="56" r="2.2" fill="#1B2430" />
        <circle cx="77" cy="56" r="2.2" fill="#1B2430" />
        <path d="M68 62C70 64.5 74 64.5 76 62" stroke="#1B2430" strokeWidth="2" strokeLinecap="round" />
        {/* Hand-drawn + and dots */}
        <path d="M12 34H20M16 30V38" stroke="#1B2430" strokeWidth="2.2" strokeLinecap="round" />
        <path d="M122 24H130M126 20V28" stroke="#335C81" strokeWidth="2.2" strokeLinecap="round" />
        <circle cx="128" cy="86" r="3.5" fill="#FDE46B" stroke="#1B2430" strokeWidth="1.8" />
        <circle cx="14" cy="82" r="2.8" fill="#1B2430" />
      </svg>
    );
  }

  if (subject === 'Hóa học') {
    return (
      <svg viewBox="0 0 140 116" fill="none" className={className} aria-hidden="true">
        {/* Pastel peach backdrop */}
        <circle cx="70" cy="60" r="44" fill="#FFD5B8" stroke="#1B2430" strokeWidth="2.5" />
        {/* Bubbling cute Erlenmeyer flask */}
        <path
          d="M58 26H82V42L100 84C102 89 98.4 95 93 95H47C41.6 95 38 89 40 84L58 42V26Z"
          fill="#FFFFFF"
          stroke="#1B2430"
          strokeWidth="2.6"
          strokeLinejoin="round"
        />
        {/* Liquid inside flask */}
        <path
          d="M49 68C56 64 64 72 72 68C80 64 87 68 91 68L98 84C99.5 87.5 97 92 93 92H47C43 92 40.5 87.5 42 84L49 68Z"
          fill="#B8F0A8"
          stroke="#1B2430"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
        {/* Flask rim */}
        <rect x="54" y="21" width="32" height="7" rx="3.5" fill="#FDE46B" stroke="#1B2430" strokeWidth="2.3" />
        {/* Cute face on flask */}
        <circle cx="62" cy="79" r="2.3" fill="#1B2430" />
        <circle cx="78" cy="79" r="2.3" fill="#1B2430" />
        <path d="M67 83.5C68.8 85.5 71.2 85.5 73 83.5" stroke="#1B2430" strokeWidth="2" strokeLinecap="round" />
        {/* Floating bubbles */}
        <circle cx="66" cy="48" r="4" fill="#FDE46B" stroke="#1B2430" strokeWidth="2" />
        <circle cx="76" cy="36" r="3" fill="#BDDDFB" stroke="#1B2430" strokeWidth="1.8" />
        {/* Hand-drawn + and dots */}
        <path d="M16 32H24M20 28V36" stroke="#1B2430" strokeWidth="2.2" strokeLinecap="round" />
        <path d="M118 28H126M122 24V32" stroke="#8A4B2A" strokeWidth="2.2" strokeLinecap="round" />
        <circle cx="20" cy="86" r="3.2" fill="#FDE46B" stroke="#1B2430" strokeWidth="1.8" />
        <circle cx="122" cy="78" r="2.8" fill="#1B2430" />
      </svg>
    );
  }

  // Sinh học
  return (
    <svg viewBox="0 0 140 116" fill="none" className={className} aria-hidden="true">
      {/* Pastel mint organic cell membrane */}
      <path
        d="M32 30C48 16 94 14 109 32C124 50 120 84 100 96C80 108 42 104 28 86C14 68 16 44 32 30Z"
        fill="#B8F0A8"
        stroke="#1B2430"
        strokeWidth="2.5"
      />
      {/* Smiling purple-tinted nucleus */}
      <circle cx="58" cy="60" r="22" fill="#DDD6FE" stroke="#1B2430" strokeWidth="2.5" />
      <circle cx="52" cy="57" r="2.5" fill="#1B2430" />
      <circle cx="64" cy="57" r="2.5" fill="#1B2430" />
      <path d="M54 64C56.2 66.8 59.8 66.8 62 64" stroke="#1B2430" strokeWidth="2.1" strokeLinecap="round" />
      {/* Mini DNA double helix beside nucleus */}
      <path
        d="M90 34C102 42 84 52 96 62C108 72 86 80 96 88"
        stroke="#2F6F4E"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <path
        d="M100 34C88 42 106 52 94 62C82 72 104 80 94 88"
        stroke="#1B2430"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      {/* Hand-drawn + and dots */}
      <path d="M14 28H22M18 24V32" stroke="#1B2430" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M120 82H128M124 78V86" stroke="#3F6A44" strokeWidth="2.2" strokeLinecap="round" />
      <circle cx="122" cy="26" r="3.4" fill="#FDE46B" stroke="#1B2430" strokeWidth="1.8" />
      <circle cx="22" cy="94" r="2.6" fill="#1B2430" />
    </svg>
  );
};

/**
 * Thick-ink pastel icons for the 5 core navigation tabs
 */
export const NavSunIcon: React.FC<{ className?: string }> = ({ className = 'w-6 h-6' }) => (
  <svg viewBox="0 0 28 28" fill="none" className={className} aria-hidden="true">
    <circle cx="14" cy="14" r="6" fill="#FDE46B" stroke="currentColor" strokeWidth="2.2" />
    <path
      d="M14 3.5V6M14 22V24.5M3.5 14H6M22 14H24.5M6.6 6.6L8.4 8.4M19.6 19.6L21.4 21.4M21.4 6.6L19.6 8.4M8.4 19.6L6.6 21.4"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
    />
  </svg>
);

export const NavBookIcon: React.FC<{ className?: string }> = ({ className = 'w-6 h-6' }) => (
  <svg viewBox="0 0 28 28" fill="none" className={className} aria-hidden="true">
    <path
      d="M4 7.5C4 6.4 4.9 5.5 6 5.5H11C12.7 5.5 14 6.8 14 8.5V22.5C14 21.1 12.9 20 11.5 20H6C4.9 20 4 19.1 4 18V7.5Z"
      fill="#B8F0A8"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinejoin="round"
    />
    <path
      d="M24 7.5C24 6.4 23.1 5.5 22 5.5H17C15.3 5.5 14 6.8 14 8.5V22.5C14 21.1 15.1 20 16.5 20H22C23.1 20 24 19.1 24 18V7.5Z"
      fill="#B8F0A8"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinejoin="round"
    />
    <path d="M7.5 10.5H10.8M17.2 10.5H20.5M7.5 14.5H10.8M17.2 14.5H20.5" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
  </svg>
);

export const NavArenaIcon: React.FC<{ className?: string }> = ({ className = 'w-6 h-6' }) => (
  <svg viewBox="0 0 28 28" fill="none" className={className} aria-hidden="true">
    <rect x="5" y="5.5" width="18" height="19" rx="4" fill="#2F6F4E" stroke="currentColor" strokeWidth="2.2" />
    <rect x="10" y="3" width="8" height="4.5" rx="2" fill="#FDE46B" stroke="currentColor" strokeWidth="2" />
    <path d="M9.5 13L11.5 15L15.5 11" stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M9.5 19H18.5" stroke="#B8F0A8" strokeWidth="2.2" strokeLinecap="round" />
  </svg>
);

export const NavDetectiveIcon: React.FC<{ className?: string }> = ({ className = 'w-6 h-6' }) => (
  <svg viewBox="0 0 28 28" fill="none" className={className} aria-hidden="true">
    <circle cx="12.5" cy="12.5" r="7" fill="#FFD5B8" stroke="currentColor" strokeWidth="2.2" />
    <path d="M17.8 17.8L23.5 23.5" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" />
    <circle cx="10.8" cy="10.8" r="1.8" fill="#FFFFFF" />
  </svg>
);

export const NavProgressIcon: React.FC<{ className?: string }> = ({ className = 'w-6 h-6' }) => (
  <svg viewBox="0 0 28 28" fill="none" className={className} aria-hidden="true">
    <path
      d="M3.5 23L11.5 10L16 17L19 13L24.5 23H3.5Z"
      fill="#BDDDFB"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinejoin="round"
    />
    <path d="M11.5 10V4.5" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
    <path
      d="M11.5 4.5H18.5L16.5 7.3L18.5 10H11.5V4.5Z"
      fill="#FDE46B"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinejoin="round"
    />
  </svg>
);

/**
 * Curved dotted connector (• • •) between vertical notebook steps
 */
export const DottedStepConnector: React.FC<{ flip?: boolean }> = ({ flip = false }) => (
  <div className="flex justify-center py-1 select-none" aria-hidden="true">
    <svg
      viewBox="0 0 60 34"
      fill="none"
      className={`w-14 h-8 text-[#1B2430] dark:text-[#AEB7C4] ${flip ? '-scale-x-100' : ''}`}
    >
      <circle cx="24" cy="6" r="3" fill="currentColor" />
      <circle cx="31" cy="17" r="3" fill="currentColor" />
      <circle cx="25" cy="28" r="3" fill="currentColor" />
    </svg>
  </div>
);
