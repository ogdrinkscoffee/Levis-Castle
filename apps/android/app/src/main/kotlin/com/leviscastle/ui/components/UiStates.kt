package com.leviscastle.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.leviscastle.ui.theme.LocalParlorColors

/** Six canonical shell states (`DESIGN.md` §6, `docs/RESPONSIVE_LAYOUT.md` §1.6). */
sealed interface WorkspaceUiState {
    data object Ready : WorkspaceUiState
    data class Empty(val title: String, val detail: String) : WorkspaceUiState
    data class Loading(val label: String, val rows: Int = 4, val rowHeight: Dp = 32.dp) : WorkspaceUiState
    data class Error(val code: String, val userMessage: String, val traceId: String) : WorkspaceUiState
    data object OfflineLocalOnly : WorkspaceUiState
    data class ModelLocked(val reason: String) : WorkspaceUiState
    data class QuarantineRecovery(val summary: String) : WorkspaceUiState
}

/** Quiet, zero-CLS placeholder bar sharing exact track heights with live list rows. */
@Composable
fun SkeletonBar(
    height: Dp = 32.dp,
    modifier: Modifier = Modifier,
) {
    val colors = LocalParlorColors.current
    val shape = RoundedCornerShape(6.dp)
    Box(
        modifier = modifier
            .fillMaxWidth()
            .height(height)
            .clip(shape)
            .background(colors.bgRecessed)
            .border(1.dp, colors.borderSubtle, shape),
    )
}

@Composable
fun WorkspaceStateBanner(
    state: WorkspaceUiState,
    staticMotion: Boolean,
    onRetry: () -> Unit,
    onDismiss: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = LocalParlorColors.current
    when (state) {
        WorkspaceUiState.Ready -> Unit
        is WorkspaceUiState.Empty -> RaisedChromePanel(modifier = modifier.fillMaxWidth()) {
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text(state.title, style = MaterialTheme.typography.titleMedium, color = colors.fgPrimary)
                Text(state.detail, style = MaterialTheme.typography.bodyMedium, color = colors.fgSecondary)
            }
        }
        is WorkspaceUiState.Loading -> RaisedChromePanel(modifier = modifier.fillMaxWidth()) {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(state.label, style = MaterialTheme.typography.titleMedium, color = colors.fgPrimary)
                Text(
                    text = if (staticMotion) "Static placeholder (reduced motion active)" else "Loading layout-matched rows",
                    style = MaterialTheme.typography.labelMedium,
                    color = colors.fgSecondary,
                )
                repeat(state.rows.coerceIn(1, 8)) {
                    SkeletonBar(height = state.rowHeight)
                }
            }
        }
        is WorkspaceUiState.Error -> RecessedWell(modifier = modifier.fillMaxWidth()) {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("Action could not be completed", style = MaterialTheme.typography.titleMedium, color = colors.statusDangerFg)
                Text(state.userMessage, style = MaterialTheme.typography.bodyMedium, color = colors.fgPrimary)
                Text(
                    text = "Code: ${state.code} | Ref: ${state.traceId}",
                    style = MaterialTheme.typography.labelMedium,
                    color = colors.fgSecondary,
                )
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    TactileButton(label = "Retry", primary = true, onClick = onRetry)
                    TactileButton(label = "Dismiss", onClick = onDismiss)
                }
            }
        }
        WorkspaceUiState.OfflineLocalOnly -> RecessedWell(modifier = modifier.fillMaxWidth()) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Text("Local-only mode", style = MaterialTheme.typography.titleMedium, color = colors.statusInfoFg)
                    Text(
                        "Games, settings, and reviews stay on this device. Zero cloud sync.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = colors.fgSecondary,
                    )
                }
                TactileButton(label = "Hide", onClick = onDismiss)
            }
        }
        is WorkspaceUiState.ModelLocked -> RecessedWell(modifier = modifier.fillMaxWidth()) {
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text("Maia-3 weights locked (fail-closed)", style = MaterialTheme.typography.titleMedium, color = colors.statusWarnFg)
                Text(state.reason, style = MaterialTheme.typography.bodyMedium, color = colors.fgSecondary)
                TactileButton(label = "Acknowledge", onClick = onDismiss)
            }
        }
        is WorkspaceUiState.QuarantineRecovery -> RaisedChromePanel(modifier = modifier.fillMaxWidth()) {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("Database quarantined for safety", style = MaterialTheme.typography.titleMedium, color = colors.statusWarnFg)
                Text(state.summary, style = MaterialTheme.typography.bodyMedium, color = colors.fgPrimary)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    TactileButton(label = "Re-check backup", primary = true, onClick = onRetry)
                    TactileButton(label = "Close notice", onClick = onDismiss)
                }
            }
        }
    }
}
