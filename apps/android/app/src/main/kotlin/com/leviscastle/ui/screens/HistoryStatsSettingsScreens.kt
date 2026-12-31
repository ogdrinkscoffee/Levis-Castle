package com.leviscastle.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.unit.dp
import com.leviscastle.ui.components.CrescentChessPiece
import com.leviscastle.ui.components.RaisedChromePanel
import com.leviscastle.ui.components.RecessedWell
import com.leviscastle.ui.components.TactileButton
import com.leviscastle.ui.components.WorkspaceStateBanner
import com.leviscastle.ui.components.WorkspaceUiState
import com.leviscastle.ui.theme.BoardPaletteChoice
import com.leviscastle.ui.theme.LocalParlorColors
import com.leviscastle.ui.theme.ParlorThemeMode
import com.leviscastle.ui.theme.resolveParlorColors
import com.leviscastle.ui.viewmodel.AppUiState
import com.leviscastle.ui.viewmodel.LegalDocTab

@Composable
fun HistoryPanel(
    state: AppUiState,
    onImportPgn: () -> Unit,
    onExportBundle: () -> Unit,
    onLoadGame: (String, Boolean) -> Unit,
    onLoadMore: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = LocalParlorColors.current
    RaisedChromePanel(modifier = modifier.fillMaxWidth()) {
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text("Game History", style = MaterialTheme.typography.titleMedium, color = colors.fgPrimary)
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    TactileButton(label = "Import PGN", primary = true, onClick = onImportPgn)
                    TactileButton(label = "Export All", onClick = onExportBundle)
                }
            }

            if (state.history.loading) {
                WorkspaceStateBanner(
                    state = WorkspaceUiState.Loading(label = "Loading saved games", rows = 4, rowHeight = 40.dp),
                    staticMotion = state.motionPreferences().isStatic,
                    onRetry = {},
                    onDismiss = {},
                )
            } else if (state.history.items.isEmpty()) {
                WorkspaceStateBanner(
                    state = WorkspaceUiState.Empty(
                        title = "No saved games yet",
                        detail = "Finish a game or import a PGN to build your history.",
                    ),
                    staticMotion = state.motionPreferences().isStatic,
                    onRetry = onImportPgn,
                    onDismiss = {},
                )
            } else {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    state.history.items.forEach { game ->
                        RecessedWell(modifier = Modifier.fillMaxWidth()) {
                            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                ) {
                                    Text(
                                        text = "${game.whiteLabel} vs ${game.blackLabel}",
                                        style = MaterialTheme.typography.bodyMedium,
                                        color = colors.fgPrimary,
                                    )
                                    Text(
                                        text = game.result,
                                        style = MaterialTheme.typography.labelMedium.merge(
                                            TextStyle(fontFeatureSettings = "tnum"),
                                        ),
                                        color = colors.accentPrimary,
                                    )
                                }
                                Text(
                                    text = "${game.timeControl} | ${game.termination}",
                                    style = MaterialTheme.typography.labelMedium,
                                    color = colors.fgSecondary,
                                )
                                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    TactileButton(
                                        label = "Play / Resume",
                                        onClick = { onLoadGame(game.id, false) },
                                    )
                                    TactileButton(
                                        label = "Open in Review",
                                        primary = true,
                                        onClick = { onLoadGame(game.id, true) },
                                    )
                                }
                            }
                        }
                    }
                    if (state.history.hasMore) {
                        TactileButton(
                            label = "Load older games",
                            onClick = onLoadMore,
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                }
            }
        }
    }
}

@Composable
fun StatsPanel(
    state: AppUiState,
    onRefresh: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = LocalParlorColors.current
    val tabularStyle = MaterialTheme.typography.titleLarge.merge(
        TextStyle(fontFeatureSettings = "tnum"),
    )
    val s = state.stats

    RaisedChromePanel(modifier = modifier.fillMaxWidth()) {
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text("Statistics", style = MaterialTheme.typography.titleMedium, color = colors.fgPrimary)
                TactileButton(label = "Refresh", onClick = onRefresh)
            }

            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                StatMetricCard("Total Games", "${s.totalGames}", tabularStyle, Modifier.weight(1f))
                StatMetricCard("White Wins", "${s.whiteWins}", tabularStyle, Modifier.weight(1f))
                StatMetricCard("Black Wins", "${s.blackWins}", tabularStyle, Modifier.weight(1f))
                StatMetricCard("Draws", "${s.draws}", tabularStyle, Modifier.weight(1f))
            }

            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                StatMetricCard("Puzzle Rating", "${s.puzzleRating.toInt()}", tabularStyle, Modifier.weight(1f))
                StatMetricCard("Solved", "${s.puzzlesSolved}", tabularStyle, Modifier.weight(1f))
                StatMetricCard("Current Streak", "${s.currentStreak}d", tabularStyle, Modifier.weight(1f))
                StatMetricCard("Longest Streak", "${s.longestStreak}d", tabularStyle, Modifier.weight(1f))
            }

            RecessedWell(modifier = Modifier.fillMaxWidth()) {
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                    Text("Puzzles Loaded: ${s.puzzlesLoaded}", style = MaterialTheme.typography.bodyMedium, color = colors.fgPrimary)
                    Text("Opening Lines: ${s.openingLinesLoaded}", style = MaterialTheme.typography.bodyMedium, color = colors.fgPrimary)
                }
            }
        }
    }
}

@Composable
private fun StatMetricCard(
    label: String,
    value: String,
    valueStyle: TextStyle,
    modifier: Modifier = Modifier,
) {
    val colors = LocalParlorColors.current
    RecessedWell(modifier = modifier) {
        Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(label, style = MaterialTheme.typography.labelMedium, color = colors.fgSecondary)
            Text(value, style = valueStyle, color = colors.fgPrimary)
        }
    }
}

@Composable
fun SettingsPanel(
    state: AppUiState,
    onSelectTheme: (ParlorThemeMode) -> Unit,
    onSelectBoardPalette: (BoardPaletteChoice) -> Unit,
    onCycleSpeed: () -> Unit,
    onToggleLowBattery: () -> Unit,
    onSetResourceCaps: (Int, Int) -> Unit,
    onImportMaia3Weights: () -> Unit,
    onImportContentPack: () -> Unit,
    onExportDiagnostics: () -> Unit,
    onExportAllData: () -> Unit,
    onOpenLegal: (LegalDocTab) -> Unit,
    onOpenWipeModal: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = LocalParlorColors.current
    val motion = state.motionPreferences()

    Column(modifier = modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        RaisedChromePanel(modifier = Modifier.fillMaxWidth()) {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text("Appearance & Battery", style = MaterialTheme.typography.titleMedium, color = colors.fgPrimary)
                Text("Parlor theme (chrome, board & pieces)", style = MaterialTheme.typography.labelMedium, color = colors.fgSecondary)
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    ParlorThemeMode.entries.forEach { mode ->
                        val preview = resolveParlorColors(mode, BoardPaletteChoice.MatchTheme)
                        val selected = state.themeMode == mode
                        val shape = RoundedCornerShape(8.dp)
                        Column(
                            modifier = Modifier
                                .clip(shape)
                                .background(preview.bgSurfaceRaised)
                                .border(
                                    width = if (selected) 2.dp else 1.dp,
                                    color = if (selected) colors.focusRing else preview.borderControl,
                                    shape = shape,
                                )
                                .clickable(
                                    role = Role.Button,
                                    onClickLabel = "Select ${mode.displayName} theme",
                                    onClick = { onSelectTheme(mode) },
                                )
                                .padding(horizontal = 10.dp, vertical = 8.dp),
                            verticalArrangement = Arrangement.spacedBy(6.dp),
                            horizontalAlignment = Alignment.CenterHorizontally,
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                            ) {
                                Column(
                                    modifier = Modifier
                                        .clip(RoundedCornerShape(4.dp))
                                        .border(1.dp, preview.boardFrame, RoundedCornerShape(4.dp)),
                                ) {
                                    Row {
                                        Box(
                                            modifier = Modifier.size(18.dp).background(preview.boardLight),
                                            contentAlignment = Alignment.Center,
                                        ) {
                                            CrescentChessPiece(
                                                code = "bN",
                                                colors = preview,
                                                modifier = Modifier.size(14.dp),
                                            )
                                        }
                                        Box(modifier = Modifier.size(18.dp).background(preview.boardDark))
                                    }
                                    Row {
                                        Box(modifier = Modifier.size(18.dp).background(preview.boardDark)) {
                                            CrescentChessPiece(
                                                code = "wK",
                                                colors = preview,
                                                modifier = Modifier.size(14.dp).align(Alignment.Center),
                                            )
                                        }
                                        Box(modifier = Modifier.size(18.dp).background(preview.boardLight))
                                    }
                                }
                                Box(
                                    modifier = Modifier
                                        .size(width = 6.dp, height = 28.dp)
                                        .clip(RoundedCornerShape(3.dp))
                                        .background(preview.accentPrimary),
                                )
                            }
                            Text(
                                text = mode.displayName,
                                style = MaterialTheme.typography.labelMedium,
                                color = preview.fgPrimary,
                            )
                        }
                    }
                }

                Text("Chessboard palette", style = MaterialTheme.typography.labelMedium, color = colors.fgSecondary)
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    BoardPaletteChoice.entries.forEach { choice ->
                        TactileButton(
                            label = choice.displayName,
                            primary = state.boardPalette == choice,
                            onClick = { onSelectBoardPalette(choice) },
                        )
                    }
                }

                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    TactileButton(
                        label = "Motion: ${state.animationSpeed.name}",
                        onClick = onCycleSpeed,
                    )
                    TactileButton(
                        label = if (motion.lowBatteryMode) "Low Battery: On" else "Low Battery: Off",
                        primary = motion.lowBatteryMode,
                        onClick = onToggleLowBattery,
                    )
                }
            }
        }

        RaisedChromePanel(modifier = Modifier.fillMaxWidth()) {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text("About & Notices", style = MaterialTheme.typography.titleMedium, color = colors.fgPrimary)
                TactileButton(
                    label = "Export games",
                    onClick = onExportAllData,
                    modifier = Modifier.fillMaxWidth(),
                )
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    LegalDocTab.entries.forEach { tab ->
                        TactileButton(label = tab.label, onClick = { onOpenLegal(tab) })
                    }
                }
                TactileButton(
                    label = "Reset game data",
                    onClick = onOpenWipeModal,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        }
    }
}
