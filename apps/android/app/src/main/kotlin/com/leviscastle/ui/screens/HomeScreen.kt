package com.leviscastle.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.leviscastle.ui.components.ChessBoard2D
import com.leviscastle.ui.components.RaisedChromePanel
import com.leviscastle.ui.components.RecessedWell
import com.leviscastle.ui.components.TactileButton
import com.leviscastle.ui.theme.LocalParlorColors
import com.leviscastle.ui.viewmodel.AppRoute
import com.leviscastle.ui.viewmodel.AppUiState

@Composable
fun HomeBoardPreviewPane(
    state: AppUiState,
    onCoordinateInputChange: (String) -> Unit,
    onSubmitCoordinate: () -> Unit,
    onSquareTap: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = LocalParlorColors.current
    RaisedChromePanel(modifier = modifier.fillMaxWidth()) {
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text(
                text = "Levi's Castle Parlor",
                style = MaterialTheme.typography.titleLarge,
                color = colors.fgPrimary,
            )
            ChessBoard2D(
                pieces = state.activeMatch.pieces,
                flipped = state.boardFlipped,
                selectedSquare = state.activeMatch.selectedSquare,
                lastMove = state.activeMatch.lastMove,
                legalTargets = state.activeMatch.legalDestByOrigin[state.activeMatch.selectedSquare].orEmpty().toSet(),
                premove = state.activeMatch.premove,
                kingSquare = state.activeMatch.kingSquare,
                kingCue = state.activeMatch.kingCue(),
                motion = state.motionPreferences(),
                coordinateInput = state.coordinateInput,
                onCoordinateInputChange = onCoordinateInputChange,
                onSubmitCoordinate = onSubmitCoordinate,
                onSquareTap = onSquareTap,
                talkBackAnnouncement = state.talkBackAnnouncement,
                showCoordinateInput = false,
            )
        }
    }
}

@Composable
fun HomeDashboardPanel(
    state: AppUiState,
    onResumeOngoing: () -> Unit,
    onNavigate: (AppRoute) -> Unit,
    onOpenQuickActions: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = LocalParlorColors.current
    Column(modifier = modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        RaisedChromePanel(modifier = Modifier.fillMaxWidth()) {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                val ongoing = state.resumeCandidate
                if (ongoing != null) {
                    Text(
                        text = "Resume Active Game",
                        style = MaterialTheme.typography.titleMedium,
                        color = colors.fgPrimary,
                    )
                    Text(
                        text = "${ongoing.whiteLabel} vs ${ongoing.blackLabel} (${ongoing.timeControl})",
                        style = MaterialTheme.typography.bodyMedium,
                        color = colors.fgSecondary,
                    )
                    TactileButton(
                        label = "Resume Match",
                        primary = true,
                        onClick = onResumeOngoing,
                        modifier = Modifier.fillMaxWidth(),
                    )
                } else {
                    Text(
                        text = "No unfinished local games",
                        style = MaterialTheme.typography.titleMedium,
                        color = colors.fgPrimary,
                    )
                    Text(
                        text = "Start a game against Maia-3, Stockfish 19, a Parlor Bot, or Pass & Play.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = colors.fgSecondary,
                    )
                    TactileButton(
                        label = "Open Match Setup",
                        primary = true,
                        onClick = { onNavigate(AppRoute.Play) },
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
            }
        }

        RaisedChromePanel(modifier = Modifier.fillMaxWidth()) {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("Quick Workspace Links", style = MaterialTheme.typography.titleMedium, color = colors.fgPrimary)
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    TactileButton(
                        label = "Play",
                        onClick = { onNavigate(AppRoute.Play) },
                        modifier = Modifier.weight(1f),
                    )
                    TactileButton(
                        label = "Review",
                        onClick = { onNavigate(AppRoute.Review) },
                        modifier = Modifier.weight(1f),
                    )
                }
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    TactileButton(
                        label = "Puzzles",
                        onClick = { onNavigate(AppRoute.Puzzles) },
                        modifier = Modifier.weight(1f),
                    )
                    TactileButton(
                        label = "Openings",
                        onClick = { onNavigate(AppRoute.Openings) },
                        modifier = Modifier.weight(1f),
                    )
                }
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    TactileButton(
                        label = "Board Editor",
                        onClick = { onNavigate(AppRoute.Editor) },
                        modifier = Modifier.weight(1f),
                    )
                    TactileButton(
                        label = "Quick Actions",
                        onClick = onOpenQuickActions,
                        modifier = Modifier.weight(1f),
                    )
                }
            }
        }

        RecessedWell(modifier = Modifier.fillMaxWidth()) {
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text("Local Parlor Snapshot", style = MaterialTheme.typography.labelMedium, color = colors.fgSecondary)
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                    Text("Saved Games: ${state.stats.totalGames}", style = MaterialTheme.typography.bodyMedium, color = colors.fgPrimary)
                    Text("Puzzle Elo: ${state.stats.puzzleRating.toInt()}", style = MaterialTheme.typography.bodyMedium, color = colors.fgPrimary)
                    Text("Streak: ${state.stats.currentStreak}d", style = MaterialTheme.typography.bodyMedium, color = colors.fgPrimary)
                }
            }
        }
    }
}
