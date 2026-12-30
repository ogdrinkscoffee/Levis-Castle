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
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.unit.dp
import com.leviscastle.engine.Maia3PackState
import com.leviscastle.ui.LegalNotices
import com.leviscastle.ui.components.RaisedChromePanel
import com.leviscastle.ui.components.RecessedWell
import com.leviscastle.ui.components.TactileButton
import com.leviscastle.ui.components.WorkspaceStateBanner
import com.leviscastle.ui.components.WorkspaceUiState
import com.leviscastle.ui.theme.LocalParlorColors
import com.leviscastle.ui.theme.ParlorThemeMode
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
                        detail = "Finish a game or import a PGN via SAF to build local history.",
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
                            label = "Load Older Games (50/page)",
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
                Text("Local Parlor Statistics", style = MaterialTheme.typography.titleMedium, color = colors.fgPrimary)
                TactileButton(label = "Refresh", onClick = onRefresh)
            }

            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                StatMetricCard("Total Games", "${s.totalGames}", tabularStyle, Modifier.weight(1f))
                StatMetricCard("White Wins", "${s.whiteWins}", tabularStyle, Modifier.weight(1f))
                StatMetricCard("Black Wins", "${s.blackWins}", tabularStyle, Modifier.weight(1f))
                StatMetricCard("Draws", "${s.draws}", tabularStyle, Modifier.weight(1f))
            }

            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                StatMetricCard("Puzzle Glicko-2", "${s.puzzleRating.toInt()}", tabularStyle, Modifier.weight(1f))
                StatMetricCard("Rating RD", "${s.puzzleRd.toInt()}", tabularStyle, Modifier.weight(1f))
                StatMetricCard("Current Streak", "${s.currentStreak}d", tabularStyle, Modifier.weight(1f))
                StatMetricCard("Longest Streak", "${s.longestStreak}d", tabularStyle, Modifier.weight(1f))
            }

            RecessedWell(modifier = Modifier.fillMaxWidth()) {
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                    Text("Puzzles Loaded: ${s.puzzlesLoaded}", style = MaterialTheme.typography.bodyMedium, color = colors.fgPrimary)
                    Text("Solved: ${s.puzzlesSolved}", style = MaterialTheme.typography.bodyMedium, color = colors.fgPrimary)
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
    onToggleTheme: () -> Unit,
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
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    TactileButton(
                        label = if (state.themeMode == ParlorThemeMode.Dark) "Switch to Light" else "Switch to Dark",
                        onClick = onToggleTheme,
                    )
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
                Text(
                    text = "OS Reduced Motion: ${state.osReducedMotion} | Power Save: ${state.systemPowerSave}",
                    style = MaterialTheme.typography.labelMedium,
                    color = colors.fgSecondary,
                )
            }
        }

        RaisedChromePanel(modifier = Modifier.fillMaxWidth()) {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text("Engine Resource Caps (Mobile)", style = MaterialTheme.typography.titleMedium, color = colors.fgPrimary)
                Text(
                    text = "Hash: ${state.hashMb} MiB (cap 16-256 MiB) | Threads: ${state.threads} (cap 1-4)",
                    style = MaterialTheme.typography.bodyMedium,
                    color = colors.fgSecondary,
                )
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    listOf(16, 64, 128, 256).forEach { mb ->
                        TactileButton(
                            label = "$mb MiB",
                            primary = state.hashMb == mb,
                            onClick = { onSetResourceCaps(mb, state.threads) },
                        )
                    }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    (1..4).forEach { t ->
                        TactileButton(
                            label = "$t Thread${if (t == 1) "" else "s"}",
                            primary = state.threads == t,
                            onClick = { onSetResourceCaps(state.hashMb, t) },
                        )
                    }
                }
            }
        }

        RaisedChromePanel(modifier = Modifier.fillMaxWidth()) {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text("Fail-Closed Pack Manager", style = MaterialTheme.typography.titleMedium, color = colors.fgPrimary)
                val maiaDesc = when (val ms = state.maia3State) {
                    is Maia3PackState.LockedManifest -> "Maia-3 Locked (${ms.statusCode}): ${ms.reason}"
                    is Maia3PackState.MissingWeights -> "Maia-3 Manifest verified (${ms.expectedBytes} B). Import verified .onnx file."
                    is Maia3PackState.VerifiedReady -> "Maia-3 Verified Ready (SHA-256: ${ms.sha256.take(12)}...)"
                    is Maia3PackState.VerificationFailed -> "Verification Failed (quarantined): ${ms.reason}"
                }
                RecessedWell(modifier = Modifier.fillMaxWidth()) {
                    Text(maiaDesc, style = MaterialTheme.typography.bodyMedium, color = colors.fgPrimary)
                }
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    TactileButton(label = "Import Maia-3 ONNX", onClick = onImportMaia3Weights)
                    TactileButton(label = "Import CC0 Pack", primary = true, onClick = onImportContentPack)
                }
                if (state.installedPacks.isNotEmpty()) {
                    Text(
                        text = "Installed packs (${state.installedPacks.size}): ${state.installedPacks.joinToString { "${it.packId} (${it.status})" }}",
                        style = MaterialTheme.typography.labelMedium,
                        color = colors.fgSecondary,
                    )
                }
            }
        }

        RaisedChromePanel(modifier = Modifier.fillMaxWidth()) {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text("Data, Diagnostics & Legal", style = MaterialTheme.typography.titleMedium, color = colors.fgPrimary)
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    TactileButton(label = "Export Diagnostics", onClick = onExportDiagnostics)
                    TactileButton(label = "Export Backup JSON", onClick = onExportAllData)
                }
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
                RecessedWell(modifier = Modifier.fillMaxWidth()) {
                    Text(
                        text = LegalNotices.EU_AI_ACT_DISCLOSURE,
                        style = MaterialTheme.typography.labelMedium,
                        color = colors.fgSecondary,
                    )
                }
                TactileButton(
                    label = "Erase All Local Data",
                    onClick = onOpenWipeModal,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        }
    }
}
