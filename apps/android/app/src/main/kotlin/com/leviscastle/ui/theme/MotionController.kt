package com.leviscastle.ui.theme

import android.content.Context
import android.provider.Settings

/** User-selectable animation pace (`DESIGN.md` §5). */
enum class AnimationSpeed {
    Normal,
    Fast,
    Instant,
}

/** Named strictly-2D board choreography effects. */
enum class ChoreographyEffect(val baseDurationMs: Int) {
    MoveFlight(200),
    CastlingGlide(260),
    EnPassantSweep(220),
    SelectionAura(120),
    CaptureBurst(180),
    PromotionHalo(320),
    CheckTremor(240),
    DefeatedKingTilt(320),
    WarmupShimmer(1200),
}

/** Combined user + OS motion snapshot; collapses to `0ms` static when reduced or on Low Battery. */
data class MotionPreferences(
    val speed: AnimationSpeed = AnimationSpeed.Normal,
    val osReducedMotion: Boolean = false,
    val lowBatteryMode: Boolean = false,
) {
    val isStatic: Boolean
        get() = osReducedMotion || lowBatteryMode || speed == AnimationSpeed.Instant

    fun durationMsFor(effect: ChoreographyEffect): Int {
        if (isStatic) return 0
        return when (speed) {
            AnimationSpeed.Normal -> effect.baseDurationMs
            AnimationSpeed.Fast -> effect.baseDurationMs / 2
            AnimationSpeed.Instant -> 0
        }
    }

    companion object {
        /** Reads Android animator duration scale safely without crashing on restricted profiles. */
        fun readsReducedFromSystem(context: Context): Boolean = try {
            val scale = Settings.Global.getFloat(
                context.contentResolver,
                Settings.Global.ANIMATOR_DURATION_SCALE,
                1f,
            )
            scale == 0f
        } catch (_: SecurityException) {
            false
        }
    }
}

/** Ensures defeated King tilt always takes precedence over check tremor on checkmate. */
data class KingCueState(
    val inCheck: Boolean = false,
    val checkmated: Boolean = false,
) {
    fun activeEffect(): ChoreographyEffect? = when {
        checkmated -> ChoreographyEffect.DefeatedKingTilt
        inCheck -> ChoreographyEffect.CheckTremor
        else -> null
    }
}
