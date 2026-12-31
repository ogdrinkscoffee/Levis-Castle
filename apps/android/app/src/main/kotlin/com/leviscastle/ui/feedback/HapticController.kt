package com.leviscastle.ui.feedback

import android.content.Context
import android.os.Build
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager

/** User-selectable tactile feedback profile for board interactions. */
enum class HapticProfile(val label: String) {
    Off("Off"),
    Subtle("Subtle"),
    Strong("Strong"),
}

/** Semantic chess event mapped to distinct tactile feel. */
enum class BoardHapticEvent {
    Move,
    Capture,
    Check,
    Castle,
    InvalidMove,
    PuzzleSolved,
}

/** Zero-allocation wrapper dispatching device haptics safely across API levels. */
class HapticController(context: Context) {
    private val vibrator: Vibrator? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        context.getSystemService(VibratorManager::class.java)?.defaultVibrator
    } else {
        @Suppress("DEPRECATION")
        context.getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
    }

    @Volatile
    var profile: HapticProfile = HapticProfile.Subtle

    fun perform(event: BoardHapticEvent) {
        val vib = vibrator ?: return
        if (profile == HapticProfile.Off || !vib.hasVibrator()) return

        val baseAmp = if (profile == HapticProfile.Strong) 200 else 95
        val effect = when (event) {
            BoardHapticEvent.Move -> VibrationEffect.createOneShot(18L, baseAmp)
            BoardHapticEvent.Capture -> VibrationEffect.createOneShot(32L, (baseAmp + 40).coerceAtMost(255))
            BoardHapticEvent.Castle -> VibrationEffect.createWaveform(
                longArrayOf(0L, 18L, 38L, 24L),
                intArrayOf(0, baseAmp, 0, baseAmp),
                -1,
            )
            BoardHapticEvent.Check -> VibrationEffect.createWaveform(
                longArrayOf(0L, 28L, 45L, 28L),
                intArrayOf(0, (baseAmp + 45).coerceAtMost(255), 0, (baseAmp + 45).coerceAtMost(255)),
                -1,
            )
            BoardHapticEvent.InvalidMove -> VibrationEffect.createOneShot(45L, 65)
            BoardHapticEvent.PuzzleSolved -> VibrationEffect.createWaveform(
                longArrayOf(0L, 20L, 35L, 35L),
                intArrayOf(0, baseAmp, 0, (baseAmp + 50).coerceAtMost(255)),
                -1,
            )
        }
        vib.vibrate(effect)
    }
}
