package com.leviscastle.ui.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.sizeIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import com.leviscastle.ui.theme.LocalParlorColors
import kotlin.math.roundToInt

/**
 * Tactile 3D hardware-depth **UI chrome ONLY** (`DESIGN.md` §4).
 *
 * Applies crisp raised keycap feel and recessed control wells strictly to buttons, cards,
 * and steppers — NEVER to the 2D chessboard canvas. Zero blur over the live board.
 */
@Composable
fun TactileButton(
    label: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    primary: Boolean = false,
    enabled: Boolean = true,
) {
    val colors = LocalParlorColors.current
    val interactionSource = remember { MutableInteractionSource() }
    val pressed by interactionSource.collectIsPressedAsState()
    val shape = RoundedCornerShape(6.dp)
    val pressOffsetY = if (pressed) 1.5.dp else 0.dp
    val containerColor = if (primary) colors.accentPrimary else colors.bgSurfaceRaised
    val contentColor = if (primary) colors.fgOnAccent else colors.fgPrimary
    val borderColor = if (primary) colors.accentPrimary else colors.borderControl

    Button(
        onClick = onClick,
        enabled = enabled,
        interactionSource = interactionSource,
        shape = shape,
        contentPadding = PaddingValues(horizontal = 14.dp, vertical = 10.dp),
        colors = ButtonDefaults.buttonColors(
            containerColor = containerColor,
            contentColor = contentColor,
        ),
        border = BorderStroke(1.dp, borderColor),
        elevation = ButtonDefaults.buttonElevation(
            defaultElevation = if (pressed) 0.dp else 2.dp,
            pressedElevation = 0.dp,
        ),
        modifier = modifier
            .sizeIn(minWidth = 48.dp, minHeight = 48.dp)
            .offset(y = pressOffsetY),
    ) {
        Text(
            text = label,
            style = MaterialTheme.typography.bodyMedium,
        )
    }
}

/** Raised card surface strictly for outer parlor chrome panels. */
@Composable
fun RaisedChromePanel(
    modifier: Modifier = Modifier,
    content: @Composable () -> Unit,
) {
    val colors = LocalParlorColors.current
    Surface(
        modifier = modifier,
        shape = RoundedCornerShape(10.dp),
        color = colors.bgSurface,
        contentColor = colors.fgPrimary,
        tonalElevation = 0.dp,
        shadowElevation = 2.dp,
        border = BorderStroke(1.dp, colors.borderSubtle),
    ) {
        Box(modifier = Modifier.padding(12.dp)) {
            content()
        }
    }
}

/** Recessed well trough for coordinate inputs, readouts, and compact notices. */
@Composable
fun RecessedWell(
    modifier: Modifier = Modifier,
    content: @Composable () -> Unit,
) {
    val colors = LocalParlorColors.current
    val shape = RoundedCornerShape(6.dp)
    Box(
        modifier = modifier
            .clip(shape)
            .background(colors.bgRecessed)
            .border(1.dp, colors.borderControl, shape)
            .padding(horizontal = 12.dp, vertical = 8.dp),
    ) {
        content()
    }
}

/**
 * `WCAG 2.5.7` single-tap alternative slider paired with `>= 48dp` `−` and `+` steppers.
 */
@Composable
fun SteppedEloControl(
    label: String,
    value: Int,
    min: Int,
    max: Int,
    step: Int,
    onValueChange: (Int) -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = LocalParlorColors.current
    val stepsCount = ((max - min) / step - 1).coerceAtLeast(0)

    Column(
        modifier = modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Text(
            text = "$label: $value",
            style = MaterialTheme.typography.labelMedium,
            color = colors.fgPrimary,
        )
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            TactileButton(
                label = "−",
                onClick = { onValueChange((value - step).coerceIn(min, max)) },
                modifier = Modifier.semantics { contentDescription = "Decrease $label by $step" },
            )
            Slider(
                value = value.toFloat(),
                onValueChange = { raw ->
                    val snapped = ((raw / step).roundToInt() * step).coerceIn(min, max)
                    onValueChange(snapped)
                },
                valueRange = min.toFloat()..max.toFloat(),
                steps = stepsCount,
                colors = SliderDefaults.colors(
                    thumbColor = colors.accentPrimary,
                    activeTrackColor = colors.accentPrimary,
                    inactiveTrackColor = colors.bgRecessed,
                ),
                modifier = Modifier
                    .weight(1f)
                    .heightIn(min = 48.dp)
                    .semantics { contentDescription = "$label slider" },
            )
            TactileButton(
                label = "+",
                onClick = { onValueChange((value + step).coerceIn(min, max)) },
                modifier = Modifier.semantics { contentDescription = "Increase $label by $step" },
            )
        }
    }
}
