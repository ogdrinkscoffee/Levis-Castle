import {
  Crown,
  Dices,
  EyeOff,
  Flag,
  Flame,
  Layers,
  RefreshCw,
  Shield,
  Swords,
  Zap,
} from 'lucide-react';
import { getVariantConfig, type VariantId } from '../variants/registry';

export interface VariantBadgeProps {
  readonly variantId?: VariantId | null;
  readonly chess960Index?: number;
  readonly compact?: boolean;
  readonly className?: string;
}

export function VariantIcon({
  variantId,
  className = 'h-3 w-3 shrink-0',
}: {
  readonly variantId: VariantId;
  readonly className?: string;
}) {
  switch (variantId) {
    case 'chess960':
      return <Dices className={className} aria-hidden="true" />;
    case 'koth':
      return <Crown className={className} aria-hidden="true" />;
    case 'threeCheck':
      return <Zap className={className} aria-hidden="true" />;
    case 'atomic':
      return <Flame className={className} aria-hidden="true" />;
    case 'crazyhouse':
      return <Layers className={className} aria-hidden="true" />;
    case 'antichess':
      return <RefreshCw className={className} aria-hidden="true" />;
    case 'fogOfWar':
      return <EyeOff className={className} aria-hidden="true" />;
    case 'racingKings':
      return <Flag className={className} aria-hidden="true" />;
    case 'horde':
      return <Swords className={className} aria-hidden="true" />;
    default:
      return <Shield className={className} aria-hidden="true" />;
  }
}

/**
 * Compact theme-reactive variant badge shown on Archive, Review, and Studies
 * cards whenever a record uses a non-standard variant (or optionally Standard).
 */
export function VariantBadge({
  variantId,
  chess960Index,
  compact = false,
  className = '',
}: VariantBadgeProps) {
  const cfg = getVariantConfig(variantId);
  if (cfg.id === 'standard' && compact) return null;

  return (
    <span
      data-testid={`variant-badge-${cfg.id}`}
      className={`lr-variant-badge inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-0.5 text-[10px] font-bold leading-none ${className}`}
    >
      <VariantIcon variantId={cfg.id} className="h-3 w-3 shrink-0" />
      <span>
        {compact ? cfg.shortLabel : cfg.name}
        {cfg.id === 'chess960' && chess960Index !== undefined ? ` #${chess960Index}` : ''}
      </span>
    </span>
  );
}
