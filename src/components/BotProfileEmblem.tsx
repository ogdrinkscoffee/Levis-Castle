import {useId} from 'react';
import type {BotPlaystyle, BuiltInBotId} from '../../packages/core/src/index.ts';

export interface BotProfileEmblemProps {
  readonly botId: BuiltInBotId | 'custom';
  readonly playstyle: BotPlaystyle;
  readonly className?: string;
}

export interface BotAccentTheme {
  readonly stroke: string;
  readonly glow: string;
  readonly bgTop: string;
  readonly bgBottom: string;
  readonly badgeBg: string;
  readonly glyphHighlight: string;
}

export function getBotAccentTheme(playstyle: BotPlaystyle): BotAccentTheme {
  switch (playstyle) {
    case 'aggressive':
      return {
        stroke: '#E46858',
        glow: 'rgba(228, 104, 88, 0.30)',
        bgTop: '#4A2420',
        bgBottom: '#231312',
        badgeBg: 'rgba(228, 104, 88, 0.14)',
        glyphHighlight: '#FFD6CF',
      };
    case 'defensive':
      return {
        stroke: '#44C08A',
        glow: 'rgba(68, 192, 138, 0.28)',
        bgTop: '#1E3C31',
        bgBottom: '#11211B',
        badgeBg: 'rgba(68, 192, 138, 0.14)',
        glyphHighlight: '#CCF5E2',
      };
    case 'positional':
      return {
        stroke: '#70ACE0',
        glow: 'rgba(112, 172, 224, 0.28)',
        bgTop: '#213447',
        bgBottom: '#131C26',
        badgeBg: 'rgba(112, 172, 224, 0.14)',
        glyphHighlight: '#D4E9FC',
      };
    case 'chaotic':
      return {
        stroke: '#E89652',
        glow: 'rgba(232, 150, 82, 0.30)',
        bgTop: '#472D1B',
        bgBottom: '#231710',
        badgeBg: 'rgba(232, 150, 82, 0.14)',
        glyphHighlight: '#FFE1C4',
      };
    case 'tactical':
      return {
        stroke: '#E07F9A',
        glow: 'rgba(224, 127, 154, 0.30)',
        bgTop: '#442331',
        bgBottom: '#211319',
        badgeBg: 'rgba(224, 127, 154, 0.14)',
        glyphHighlight: '#FCD5E1',
      };
    case 'endgame':
      return {
        stroke: '#E6BD6A',
        glow: 'rgba(230, 189, 106, 0.36)',
        bgTop: '#47361C',
        bgBottom: '#221B11',
        badgeBg: 'rgba(230, 189, 106, 0.16)',
        glyphHighlight: '#FFF0C8',
      };
    default:
      return {
        stroke: '#D2A657',
        glow: 'rgba(210, 166, 87, 0.26)',
        bgTop: '#3E311E',
        bgBottom: '#1E1812',
        badgeBg: 'rgba(210, 166, 87, 0.14)',
        glyphHighlight: '#F9E7C4',
      };
  }
}

function renderUniqueCrest(
  botId: BuiltInBotId | 'custom',
  accent: BotAccentTheme,
) {
  switch (botId) {
    case 'niblet':
      // Playful tumbling spark & skewed star — chaotic beginner energy
      return (
        <g>
          <path
            d="M17.4 7.5L19.1 13.1L24.5 11.4L20.4 16L23.5 21.2L17.9 19.6L15.1 24.5L13.5 18.8L8.1 20.1L11.8 15.3L8.8 10.6L14.4 12.2L17.4 7.5Z"
            fill={accent.glyphHighlight}
            fillOpacity="0.92"
            stroke={accent.stroke}
            strokeWidth="0.9"
            strokeLinejoin="round"
          />
          <circle cx="16.2" cy="16" r="2.1" fill={accent.bgBottom} />
        </g>
      );

    case 'pip':
      // Friendly classic parlor pawn silhouette
      return (
        <g>
          <circle cx="16" cy="10.8" r="3.2" fill={accent.glyphHighlight} />
          <path
            d="M13 14.5H19L20.3 20.6C21.2 21.2 21.8 22.1 21.8 23.2H10.2C10.2 22.1 10.8 21.2 11.7 20.6L13 14.5Z"
            fill={accent.glyphHighlight}
          />
          <rect x="9.5" y="23.2" width="13" height="2" rx="1" fill={accent.stroke} />
        </g>
      );

    case 'toby':
      // Aggressive twin diagonal spear-bolt
      return (
        <g>
          <path
            d="M21.5 8.5L13.2 16.8L10.6 14.2L8.4 23.6L17.8 21.4L15.2 18.8L23.5 10.5L21.5 8.5Z"
            fill={accent.glyphHighlight}
            stroke={accent.stroke}
            strokeWidth="0.7"
            strokeLinejoin="round"
          />
          <path
            d="M10.5 9.2L13.3 12M20 18.7L22.8 21.5"
            stroke={accent.stroke}
            strokeWidth="1.6"
            strokeLinecap="round"
          />
        </g>
      );

    case 'bram':
      // Solid battlement fortress rampart
      return (
        <g>
          <path
            d="M9.5 10H12.3V12.6H14.6V10H17.4V12.6H19.7V10H22.5V15.4L20.8 17V22.8H11.2V17L9.5 15.4V10Z"
            fill={accent.glyphHighlight}
          />
          <path
            d="M14.3 22.8V19.2C14.3 18.2 15.1 17.5 16 17.5C16.9 17.5 17.7 18.2 17.7 19.2V22.8H14.3Z"
            fill={accent.bgBottom}
          />
          <rect x="9" y="22.8" width="14" height="1.9" rx="0.9" fill={accent.stroke} />
        </g>
      );

    case 'rowan':
      // Compass rose — balanced center control
      return (
        <g>
          <circle cx="16" cy="16" r="7.2" stroke={accent.stroke} strokeWidth="1.2" opacity="0.7" />
          <path
            d="M16 7.4L18.2 13.8L24.6 16L18.2 18.2L16 24.6L13.8 18.2L7.4 16L13.8 13.8L16 7.4Z"
            fill={accent.glyphHighlight}
          />
          <circle cx="16" cy="16" r="2.2" fill={accent.bgBottom} stroke={accent.stroke} strokeWidth="1" />
        </g>
      );

    case 'sable':
      // Sweeping crossed saber blades
      return (
        <g>
          <path
            d="M9.2 9.4C14 11.4 18.2 15.2 21.8 21.8L23.2 20.6C20.2 14.2 15.8 9.8 10.6 8.2L9.2 9.4Z"
            fill={accent.glyphHighlight}
          />
          <path
            d="M22.8 9.4C18 11.4 13.8 15.2 10.2 21.8L8.8 20.6C11.8 14.2 16.2 9.8 21.4 8.2L22.8 9.4Z"
            fill={accent.glyphHighlight}
          />
          <circle cx="16" cy="17.2" r="2.2" fill={accent.stroke} />
          <rect x="8.8" y="21.5" width="4.4" height="1.8" rx="0.9" transform="rotate(-38 11 22.4)" fill={accent.stroke} />
          <rect x="18.8" y="21.5" width="4.4" height="1.8" rx="0.9" transform="rotate(38 21 22.4)" fill={accent.stroke} />
        </g>
      );

    case 'marlowe':
      // Classical architectural arch & diagonal eye — quiet positional harmony
      return (
        <g>
          <rect x="9.5" y="9.5" width="13" height="13" rx="2" stroke={accent.stroke} strokeWidth="1.2" opacity="0.65" />
          <line x1="9.5" y1="22.5" x2="22.5" y2="9.5" stroke={accent.stroke} strokeWidth="1.2" opacity="0.7" />
          <circle cx="16" cy="16" r="4.1" fill={accent.glyphHighlight} />
          <circle cx="16" cy="16" r="1.7" fill={accent.bgBottom} />
          <circle cx="11.8" cy="11.8" r="1.3" fill={accent.glyphHighlight} />
          <circle cx="20.2" cy="20.2" r="1.3" fill={accent.glyphHighlight} />
        </g>
      );

    case 'kestrel':
      // Soaring falcon wings — elevated positional foresight
      return (
        <g>
          <path
            d="M7.6 13.8C10.5 11.4 13.4 11.2 16 14.3C18.6 11.2 21.5 11.4 24.4 13.8C22 14.6 20 16.5 18.2 19.6L16 17.5L13.8 19.6C12 16.5 10 14.6 7.6 13.8Z"
            fill={accent.glyphHighlight}
          />
          <path
            d="M16 8.2L17.9 11.7L16 13.2L14.1 11.7L16 8.2Z"
            fill={accent.stroke}
          />
          <path
            d="M11.6 21.6C13.1 20.5 14.5 20.2 16 20.2C17.5 20.2 18.9 20.5 20.4 21.6"
            stroke={accent.stroke}
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </g>
      );

    case 'vesper':
      // Tactical crescent moon & sharp evening star
      return (
        <g>
          <path
            d="M19.2 8.8C14.8 9.2 11.5 12.8 11.8 17.2C12.1 21.5 15.8 24.7 20.1 24.2C21.2 24.1 22.2 23.7 23 23.1C21.3 23.2 19.6 22.6 18.3 21.3C15.9 18.9 15.9 14.9 18.3 12.4C19.5 11.2 21 10.6 22.6 10.5C21.6 9.5 20.5 8.9 19.2 8.8Z"
            fill={accent.glyphHighlight}
          />
          <path
            d="M11.2 8.6L12 11L14.4 11.8L12 12.6L11.2 15L10.4 12.6L8 11.8L10.4 11L11.2 8.6Z"
            fill={accent.stroke}
          />
        </g>
      );

    case 'aegis':
      // Sovereign crowned endgame shield
      return (
        <g>
          <path
            d="M16 7.6L23 10.6V16.2C23 20.5 19.8 23.6 16 25C12.2 23.6 9 20.5 9 16.2V10.6L16 7.6Z"
            fill={accent.bgBottom}
            stroke={accent.stroke}
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <path
            d="M11.8 14.2L13.7 16.1L16 12.4L18.3 16.1L20.2 14.2L19.4 19.6H12.6L11.8 14.2Z"
            fill={accent.glyphHighlight}
          />
          <rect x="12.6" y="20.4" width="6.8" height="1.4" rx="0.7" fill={accent.stroke} />
        </g>
      );

    case 'custom':
    default:
      return (
        <g>
          <line x1="8.5" y1="12" x2="23.5" y2="12" stroke={accent.glyphHighlight} strokeWidth="1.6" strokeLinecap="round" opacity="0.85" />
          <circle cx="19" cy="12" r="2.8" fill={accent.stroke} stroke={accent.glyphHighlight} strokeWidth="1.3" />
          <line x1="8.5" y1="20" x2="23.5" y2="20" stroke={accent.glyphHighlight} strokeWidth="1.6" strokeLinecap="round" opacity="0.85" />
          <circle cx="13" cy="20" r="2.8" fill={accent.stroke} stroke={accent.glyphHighlight} strokeWidth="1.3" />
        </g>
      );
  }
}

export function BotProfileEmblem({
  botId,
  playstyle,
  className = 'h-7 w-7',
}: BotProfileEmblemProps) {
  const uid = useId().replace(/:/g, '');
  const accent = getBotAccentTheme(playstyle);
  const bgId = `lr-bot-bg-${uid}`;
  const sheenId = `lr-bot-sheen-${uid}`;

  return (
    <svg
      viewBox="0 0 32 32"
      className={className}
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={bgId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={accent.bgTop} />
          <stop offset="100%" stopColor={accent.bgBottom} />
        </linearGradient>
        <radialGradient id={sheenId} cx="30%" cy="20%" r="70%">
          <stop offset="0%" stopColor={accent.stroke} stopOpacity="0.34" />
          <stop offset="100%" stopColor={accent.stroke} stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* Outer beveled medallion */}
      <rect
        x="1.5"
        y="1.5"
        width="29"
        height="29"
        rx="8"
        fill={`url(#${bgId})`}
        stroke={accent.stroke}
        strokeOpacity="0.72"
        strokeWidth="1.25"
      />
      {/* Top-left warm specular sheen */}
      <rect x="2" y="2" width="28" height="28" rx="7.5" fill={`url(#${sheenId})`} />
      {/* Inner hairline bevel highlight */}
      <rect
        x="3.2"
        y="3.2"
        width="25.6"
        height="25.6"
        rx="6.2"
        stroke="#FFF4DC"
        strokeOpacity="0.14"
        strokeWidth="0.9"
      />

      {renderUniqueCrest(botId, accent)}
    </svg>
  );
}
