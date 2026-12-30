package com.leviscastle.ui.screens

import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.leviscastle.data.core.CoreGameOutcome
import com.leviscastle.data.core.CoreTimeControlKind
import com.leviscastle.ui.LegalNotices
import com.leviscastle.ui.components.ChessBoard2D
import com.leviscastle.ui.components.MergedEnginePicker
import com.leviscastle.ui.components.RaisedChromePanel
import com.leviscastle.ui.components.RecessedWell
import com.leviscastle.ui.components.TactileButton
import com.leviscastle.ui.theme.LocalParlorColors
import com.leviscastle.ui.viewmodel.AppRoute
import com.leviscastle.ui.viewmodel.AppUiState
import com.leviscastle.ui.viewmodel.MatchMode
import com.leviscastle.ui.viewmodel.PickerTab
import com.leviscastle.ui.viewmodel.SideChoice
import java.util.Locale

fun formatClockMs(ms: Long): String {
    val totalSec = (ms / 1000L).coerceAtLeast(0L)
    val mins = totalSec / 60L
    val secs = totalSec % 60L
    return String.format(Locale.US, "%02d:%02d", mins, secs)
}

@Composable
fun PlayBoardPane(
    state: AppUiState,
    onSquareTap: (String) -> Unit,
    onChoosePromotion: (String) -> Unit,
    onCancelPromotion: () -> Unit,
    onCoordinateInputChange: (String) -> Unit,
    onSubmitCoordinate: () -> Unit,
    onToggleFlip: () -> Unit,
    onUndo: () -> Unit,
    onToggleZen: () -> Unit,
    onClaimDraw: () -> Unit,
    onResign: () -> Unit,
    onClearPremove: () -> Unit,
    onTriggerEngineReply: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = LocalParlorColors.current
    val match = state.activeMatch

    val topLabel = if (state.boardFlipped) match.whiteLabel else match.blackLabel
    val topClock = if (state.boardFlipped) match.whiteClockMs else match.blackClockMs
    val bottomLabel = if (state.boardFlipped) match.blackLabel else match.whiteLabel
    val bottomClock = if (state.boardFlipped) match.blackClockMs else match.whiteClockMs

    val statusText = match.statusOverride ?: when (val o = match.outcome) {
        CoreGameOutcome.Ongoing -> if (match.turnWhite) "White to move" else "Black to move"
        is CoreGameOutcome.Checkmate -> if (o.winnerWhite) "Checkmate: White wins" else "Checkmate: Black wins"
        is CoreGameOutcome.Draw -> "Draw (${o.reason})"
    }

    RaisedChromePanel(modifier = modifier.fillMaxWidth()) {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = if (match.timeControl == CoreTimeControlKind.UNTIMED) topLabel else "$topLabel  [${formatClockMs(topClock)}]",
                    style = MaterialTheme.typography.bodyMedium,
                    color = colors.fgPrimary,
                )
                Text(
                    text = statusText,
                    style = MaterialTheme.typography.labelMedium,
                    color = colors.accentPrimary,
                )
            }

            if (match.mode == MatchMode.Engine) {
                RecessedWell(modifier = Modifier.fillMaxWidth()) {
                    Text(
                        text = LegalNotices.EU_AI_ACT_DISCLOSURE,
                        style = MaterialTheme.typography.labelMedium,
                        color = colors.fgSecondary,
                    )
                }
            }

            ChessBoard2D(
                pieces = match.pieces,
                flipped = state.boardFlipped,
                selectedSquare = match.selectedSquare,
                lastMove = match.lastMove,
                legalTargets = match.legalDestByOrigin[match.selectedSquare].orEmpty().toSet(),
                premove = match.premove,
                kingSquare = match.kingSquare,
                kingCue = match.kingCue(),
                motion = state.motionPreferences(),
                pendingPromotion = match.pendingPromotion,
                onChoosePromotion = onChoosePromotion,
                onCancelPromotion = onCancelPromotion,
                coordinateInput = state.coordinateInput,
                onCoordinateInputChange = onCoordinateInputChange,
                onSubmitCoordinate = onSubmitCoordinate,
                onSquareTap = onSquareTap,
                talkBackAnnouncement = state.talkBackAnnouncement,
                showCoordinateInput = true,
            )

            Text(
                text = if (match.timeControl == CoreTimeControlKind.UNTIMED) bottomLabel else "$bottomLabel  [${formatClockMs(bottomClock)}]",
                style = MaterialTheme.typography.bodyMedium,
                color = colors.fgPrimary,
            )

            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                TactileButton(label = "Flip", onClick = onToggleFlip)
                TactileButton(label = "Undo", onClick = onUndo)
                TactileButton(
                    label = if (state.zenMode) "Exit Zen" else "Zen Mode",
                    primary = state.zenMode,
                    onClick = onToggleZen,
                )
                if (match.canClaimDraw) {
                    TactileButton(label = "Claim Draw", onClick = onClaimDraw)
                }
                TactileButton(label = "Resign", onClick = onResign)
                if (match.premove != null) {
                    TactileButton(label = "Clear Premove", primary = true, onClick = onClearPremove)
                }
                if (match.mode == MatchMode.Engine &&
                    match.outcome == CoreGameOutcome.Ongoing &&
                    match.turnWhite != match.humanIsWhite
                ) {
                    TactileButton(
                        label = if (match.engineBusy) "Thinking..." else "Ask AI Move",
                        primary = true,
                        enabled = !match.engineBusy,
                        onClick = onTriggerEngineReply,
                    )
                }
            }
        }
    }
}

@Composable
fun PlayInspectorPane(
    state: AppUiState,
    onSelectTab: (PickerTab) -> Unit,
    onSelectBot: (Int) -> Unit,
    onToggleHumanLike: (Boolean) -> Unit,
    onChangeElo: (Int) -> Unit,
    onToggleMaxStrength: (Boolean) -> Unit,
    onSelectSide: (SideChoice) -> Unit,
    onSelectTimeControl: (CoreTimeControlKind) -> Unit,
    onStartEngineMatch: () -> Unit,
    onStartPassAndPlay: () -> Unit,
    onNavigate: (AppRoute) -> Unit,
    onExportActivePgn: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = LocalParlorColors.current
    Column(modifier = modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        if (!state.zenMode) {
            MergedEnginePicker(
                state = state,
                onSelectTab = onSelectTab,
                onSelectBot = onSelectBot,
                onToggleHumanLike = onToggleHumanLike,
                onChangeElo = onChangeElo,
                onToggleMaxStrength = onToggleMaxStrength,
                onSelectSide = onSelectSide,
                onSelectTimeControl = onSelectTimeControl,
                onStartEngineMatch = onStartEngineMatch,
                onStartPassAndPlay = onStartPassAndPlay,
                onOpenPackManager = { onNavigate(AppRoute.Settings) },
            )
        }

        RaisedChromePanel(modifier = Modifier.fillMaxWidth()) {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(
                    text = "Move List (${state.activeMatch.moves.size} plies)",
                    style = MaterialTheme.typography.titleMedium,
                    color = colors.fgPrimary,
                )
                if (state.activeMatch.moves.isEmpty()) {
                    Text(
                        text = "No moves played yet.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = colors.fgSecondary,
                    )
                } else {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        state.activeMatch.moves.forEach { mv ->
                            val prefix = if (mv.ply % 2 == 1) "${(mv.ply + 1) / 2}." else ""
                            RecessedWell {
                                Text(
                                    text = "$prefix${mv.san}",
                                    style = MaterialTheme.typography.labelMedium,
                                    color = colors.fgPrimary,
                                )
                            }
                        }
                    }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    TactileButton(
                        label = "Review Game",
                        onClick = { onNavigate(AppRoute.Review) },
                        modifier = Modifier.weight(1f),
                    )
                    TactileButton(
                        label = "Export PGN",
                        onClick = onExportActivePgn,
                        modifier = Modifier.weight(1f),
                    )
                }
            }
        }
    }
}
