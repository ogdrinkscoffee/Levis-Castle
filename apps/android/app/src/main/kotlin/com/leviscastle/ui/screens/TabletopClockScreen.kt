package com.leviscastle.ui.screens

import android.app.Activity
import android.view.WindowManager
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.leviscastle.ui.components.TactileButton
import com.leviscastle.ui.theme.LocalParlorColors
import kotlinx.coroutines.delay

/** Over-the-board pocket tabletop clock with inverted opponent pane and screen wake lock. */
@Composable
fun TabletopClockScreen(
    onExit: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = LocalParlorColors.current
    val view = LocalView.current

    BackHandler { onExit() }

    // Keep screen awake cleanly only while tabletop clock is visible.
    DisposableEffect(view) {
        val window = (view.context as? Activity)?.window
        window?.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        onDispose {
            window?.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        }
    }

    var baseMs by remember { mutableLongStateOf(5 * 60 * 1000L) }
    var incrementMs by remember { mutableLongStateOf(0L) }
    var topMs by remember { mutableLongStateOf(baseMs) }
    var bottomMs by remember { mutableLongStateOf(baseMs) }
    var activeSide by remember { mutableStateOf<String?>(null) } // "top" | "bottom" | null
    var paused by remember { mutableStateOf(false) }

    LaunchedEffect(activeSide, paused) {
        while (activeSide != null && !paused && topMs > 0L && bottomMs > 0L) {
            delay(100L)
            if (activeSide == "top") {
                topMs = (topMs - 100L).coerceAtLeast(0L)
            } else {
                bottomMs = (bottomMs - 100L).coerceAtLeast(0L)
            }
        }
    }

    fun reset(newBaseMs: Long, newIncMs: Long) {
        baseMs = newBaseMs
        incrementMs = newIncMs
        topMs = newBaseMs
        bottomMs = newBaseMs
        activeSide = null
        paused = false
    }

    Column(
        modifier = modifier
            .fillMaxSize()
            .background(colors.bgCanvas),
    ) {
        // Opponent half (rotated 180 degrees for across-the-table play)
        Box(
            contentAlignment = Alignment.Center,
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth()
                .background(if (activeSide == "top") colors.accentPrimary else colors.bgSurface)
                .clickable {
                    if (topMs > 0L && bottomMs > 0L) {
                        if (activeSide == "top") topMs += incrementMs
                        activeSide = "bottom"
                        paused = false
                    }
                }
                .rotate(180f),
        ) {
            Text(
                text = formatClock(topMs),
                fontSize = 60.sp,
                fontFamily = FontFamily.Monospace,
                fontWeight = FontWeight.Bold,
                color = if (activeSide == "top") colors.fgOnAccent else colors.fgPrimary,
            )
        }

        // Slim center control rail
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .background(colors.bgRecessed)
                .padding(horizontal = 12.dp, vertical = 8.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.CenterHorizontally),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            TactileButton(label = "3+0", primary = baseMs == 180_000L && incrementMs == 0L, onClick = { reset(180_000L, 0L) })
            TactileButton(label = "5+3", primary = baseMs == 300_000L && incrementMs == 3_000L, onClick = { reset(300_000L, 3_000L) })
            TactileButton(label = if (paused) "Resume" else "Pause", primary = paused, onClick = { paused = !paused })
            TactileButton(label = "Reset", primary = false, onClick = { reset(baseMs, incrementMs) })
            TactileButton(label = "Done", primary = false, onClick = onExit)
        }

        // Player half
        Box(
            contentAlignment = Alignment.Center,
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth()
                .background(if (activeSide == "bottom") colors.accentPrimary else colors.bgSurface)
                .clickable {
                    if (topMs > 0L && bottomMs > 0L) {
                        if (activeSide == "bottom") bottomMs += incrementMs
                        activeSide = "top"
                        paused = false
                    }
                },
        ) {
            Text(
                text = formatClock(bottomMs),
                style = MaterialTheme.typography.titleLarge.copy(
                    fontSize = 60.sp,
                    fontFamily = FontFamily.Monospace,
                    fontWeight = FontWeight.Bold,
                ),
                color = if (activeSide == "bottom") colors.fgOnAccent else colors.fgPrimary,
            )
        }
    }
}

private fun formatClock(ms: Long): String {
    val totalSecs = (ms / 1000L).coerceAtLeast(0L)
    val mins = totalSecs / 60L
    val secs = totalSecs % 60L
    return "%02d:%02d".format(mins, secs)
}
