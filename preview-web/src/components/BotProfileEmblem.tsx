import { useId } from 'react';

export type BotEmblemStyle =
  | 'chaotic'
  | 'aggressive'
  | 'defensive'
  | 'positional'
  | 'tactical'
  | 'endgame'
  | 'balanced';

export interface BotProfileEmblemProps {
  readonly botId: string;
  readonly playstyle?: BotEmblemStyle;
  readonly className?: string;
}

export interface BotAccentTheme {
  readonly stroke: string;
  readonly bgTop: string;
  readonly bgBottom: string;
  readonly glyphHighlight: string;
}

const BOT_PLAYSTYLE_MAP: Record<string, BotEmblemStyle> = {
  bot_pip: 'chaotic',
  bot_bramble: 'chaotic',
  bot_elias: 'positional',
  bot_clara: 'balanced',
  bot_tomas: 'aggressive',
  bot_maren: 'defensive',
  bot_rowan: 'balanced',
  bot_juno: 'aggressive',
  bot_nadia: 'positional',
  bot_gideon: 'defensive',
  bot_sora: 'tactical',
  bot_corvus: 'endgame',
  bot_harlow: 'aggressive',
  bot_verona: 'tactical',
  bot_archivist: 'endgame',
  custom: 'balanced',
};

export function resolveBotStyle(botId: string, override?: BotEmblemStyle): BotEmblemStyle {
  return override ?? BOT_PLAYSTYLE_MAP[botId] ?? 'balanced';
}

export function getBotAccentTheme(playstyle: BotEmblemStyle): BotAccentTheme {
  switch (playstyle) {
    case 'aggressive':
      return { stroke: '#E46858', bgTop: '#4A2420', bgBottom: '#231312', glyphHighlight: '#FFD6CF' };
    case 'defensive':
      return { stroke: '#44C08A', bgTop: '#1E3C31', bgBottom: '#11211B', glyphHighlight: '#CCF5E2' };
    case 'positional':
      return { stroke: '#70ACE0', bgTop: '#213447', bgBottom: '#131C26', glyphHighlight: '#D4E9FC' };
    case 'chaotic':
      return { stroke: '#E89652', bgTop: '#472D1B', bgBottom: '#231710', glyphHighlight: '#FFE1C4' };
    case 'tactical':
      return { stroke: '#E07F9A', bgTop: '#442331', bgBottom: '#211319', glyphHighlight: '#FCD5E1' };
    case 'endgame':
      return { stroke: '#E6BD6A', bgTop: '#47361C', bgBottom: '#221B11', glyphHighlight: '#FFF0C8' };
    default:
      return { stroke: '#D2A657', bgTop: '#3E311E', bgBottom: '#1E1812', glyphHighlight: '#F9E7C4' };
  }
}

function renderCrest(botId: string, accent: BotAccentTheme) {
  switch (botId) {
    case 'bot_pip':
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
    case 'bot_bramble':
      return (
        <g>
          <path
            d="M17.4 7.5L19.1 13.1L24.5 11.4L20.4 16L23.5 21.2L17.9 19.6L15.1 24.5L13.5 18.8L8.1 20.1L11.8 15.3L8.8 10.6L14.4 12.2L17.4 7.5Z"
            fill={accent.glyphHighlight}
            stroke={accent.stroke}
            strokeWidth="0.9"
            strokeLinejoin="round"
          />
          <circle cx="16.2" cy="16" r="2.1" fill={accent.bgBottom} />
        </g>
      );
    case 'bot_clara':
      return (
        <g>
          <circle cx="16" cy="16" r="7.2" stroke={accent.stroke} strokeWidth="1.2" opacity="0.7" />
          <path d="M16 7.4L18.2 13.8L24.6 16L18.2 18.2L16 24.6L13.8 18.2L7.4 16L13.8 13.8L16 7.4Z" fill={accent.glyphHighlight} />
          <circle cx="16" cy="16" r="2.2" fill={accent.bgBottom} stroke={accent.stroke} strokeWidth="1" />
        </g>
      );
    case 'bot_tomas':
    case 'bot_harlow':
      return (
        <g>
          <path
            d="M21.5 8.5L13.2 16.8L10.6 14.2L8.4 23.6L17.8 21.4L15.2 18.8L23.5 10.5L21.5 8.5Z"
            fill={accent.glyphHighlight}
            stroke={accent.stroke}
            strokeWidth="0.7"
            strokeLinejoin="round"
          />
        </g>
      );
    case 'bot_maren':
    case 'bot_gideon':
      return (
        <g>
          <path
            d="M9.5 10H12.3V12.6H14.6V10H17.4V12.6H19.7V10H22.5V15.4L20.8 17V22.8H11.2V17L9.5 15.4V10Z"
            fill={accent.glyphHighlight}
          />
          <rect x="9" y="22.8" width="14" height="1.9" rx="0.9" fill={accent.stroke} />
        </g>
      );
    case 'bot_rowan':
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
        </g>
      );
    case 'bot_nadia':
      return (
        <g>
          <rect x="9.5" y="9.5" width="13" height="13" rx="2" stroke={accent.stroke} strokeWidth="1.2" opacity="0.65" />
          <line x1="9.5" y1="22.5" x2="22.5" y2="9.5" stroke={accent.stroke} strokeWidth="1.2" opacity="0.7" />
          <circle cx="16" cy="16" r="4.1" fill={accent.glyphHighlight} />
          <circle cx="16" cy="16" r="1.7" fill={accent.bgBottom} />
        </g>
      );
    case 'bot_sora':
    case 'bot_verona':
      return (
        <g>
          <path
            d="M19.2 8.8C14.8 9.2 11.5 12.8 11.8 17.2C12.1 21.5 15.8 24.7 20.1 24.2C21.2 24.1 22.2 23.7 23 23.1C21.3 23.2 19.6 22.6 18.3 21.3C15.9 18.9 15.9 14.9 18.3 12.4C19.5 11.2 21 10.6 22.6 10.5C21.6 9.5 20.5 8.9 19.2 8.8Z"
            fill={accent.glyphHighlight}
          />
          <path d="M11.2 8.6L12 11L14.4 11.8L12 12.6L11.2 15L10.4 12.6L8 11.8L10.4 11L11.2 8.6Z" fill={accent.stroke} />
        </g>
      );
    case 'bot_archivist':
      return (
        <g>
          <path
            d="M16 7.6L23 10.6V16.2C23 20.5 19.8 23.6 16 25C12.2 23.6 9 20.5 9 16.2V10.6L16 7.6Z"
            fill={accent.bgBottom}
            stroke={accent.stroke}
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <path d="M11.8 14.2L13.7 16.1L16 12.4L18.3 16.1L20.2 14.2L19.4 19.6H12.6L11.8 14.2Z" fill={accent.glyphHighlight} />
          <rect x="12.6" y="20.4" width="6.8" height="1.4" rx="0.7" fill={accent.stroke} />
        </g>
      );
    case 'bot_elias':
      return (
        <g>
          <path
            d="M16 8.2L22.6 16L16 23.8L9.4 16L16 8.2Z"
            fill={accent.bgBottom}
            stroke={accent.stroke}
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <circle cx="16" cy="16" r="2.7" fill={accent.glyphHighlight} />
        </g>
      );
    case 'bot_juno':
      return (
        <g>
          <path
            d="M16 7.5L18.4 12.6L24 12.2L20.1 16.4L22.4 21.8L16 19.2L9.6 21.8L11.9 16.4L8 12.2L13.6 12.6L16 7.5Z"
            fill={accent.glyphHighlight}
            stroke={accent.stroke}
            strokeWidth="0.9"
            strokeLinejoin="round"
          />
          <circle cx="16" cy="15.6" r="2" fill={accent.bgBottom} />
        </g>
      );
    case 'bot_corvus':
      return (
        <g>
          <path
            d="M10.5 9.2H21.5L17.2 16L21.5 22.8H10.5L14.8 16L10.5 9.2Z"
            fill={accent.glyphHighlight}
            stroke={accent.stroke}
            strokeWidth="1.1"
            strokeLinejoin="round"
          />
          <line x1="9.5" y1="9.2" x2="22.5" y2="9.2" stroke={accent.stroke} strokeWidth="1.6" strokeLinecap="round" />
          <line x1="9.5" y1="22.8" x2="22.5" y2="22.8" stroke={accent.stroke} strokeWidth="1.6" strokeLinecap="round" />
        </g>
      );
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
  const style = resolveBotStyle(botId, playstyle);
  const accent = getBotAccentTheme(style);
  const bgId = `lc-bot-bg-${uid}`;
  const sheenId = `lc-bot-sheen-${uid}`;

  return (
    <svg viewBox="0 0 32 32" className={className} fill="none" aria-hidden="true">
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
      <rect x="2" y="2" width="28" height="28" rx="7.5" fill={`url(#${sheenId})`} />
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

      {renderCrest(botId, accent)}
    </svg>
  );
}
