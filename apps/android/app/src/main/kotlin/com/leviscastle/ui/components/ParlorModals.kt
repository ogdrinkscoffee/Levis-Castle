package com.leviscastle.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Checkbox
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import com.leviscastle.data.repository.LevisCastleRepository
import com.leviscastle.ui.LegalNotices
import com.leviscastle.ui.theme.LocalParlorColors
import com.leviscastle.ui.viewmodel.AppRoute
import com.leviscastle.ui.viewmodel.AppUiState
import com.leviscastle.ui.viewmodel.LegalDocTab

private data class QuickActionEntry(
    val title: String,
    val detail: String,
    val onRun: () -> Unit,
)

@Composable
fun QuickActionSheetDialog(
    state: AppUiState,
    onQueryChange: (String) -> Unit,
    onDismiss: () -> Unit,
    onNavigate: (AppRoute) -> Unit,
    onToggleTheme: () -> Unit,
    onToggleFlip: () -> Unit,
    onToggleZen: () -> Unit,
    onToggleLowBattery: () -> Unit,
    onStartPassAndPlay: () -> Unit,
    onRunReview: () -> Unit,
    onImportPgn: () -> Unit,
    onExportBundle: () -> Unit,
    onOpenWipe: () -> Unit,
) {
    if (!state.quickAction.visible) return
    val colors = LocalParlorColors.current

    val actions = listOf(
        QuickActionEntry("Go to Home", "Resume games and overview") { onNavigate(AppRoute.Home) },
        QuickActionEntry("Open Play", "Choose an opponent and start playing") { onNavigate(AppRoute.Play) },
        QuickActionEntry("Start Pass & Play", "Two-player game on one screen") { onStartPassAndPlay() },
        QuickActionEntry("Open Game Review", "Move-by-move accuracy and evaluation") { onNavigate(AppRoute.Review) },
        QuickActionEntry("Review game", "Analyze current match moves") { onRunReview() },
        QuickActionEntry("Open Puzzles", "Practice tactics") { onNavigate(AppRoute.Puzzles) },
        QuickActionEntry("Open Openings", "Spaced repetition repertoire") { onNavigate(AppRoute.Openings) },
        QuickActionEntry("Open Board Editor", "Set up and check custom positions") { onNavigate(AppRoute.Editor) },
        QuickActionEntry("Open History", "Browse saved games") { onNavigate(AppRoute.History) },
        QuickActionEntry("Open Stats", "Ratings, streaks, and outcomes") { onNavigate(AppRoute.Stats) },
        QuickActionEntry("Open Settings", "Appearance, sound, notices, and data") { onNavigate(AppRoute.Settings) },
        QuickActionEntry("Flip Board", "Swap White and Black orientation") { onToggleFlip() },
        QuickActionEntry("Cycle Parlor theme", "Active: ${state.themeMode.displayName}") { onToggleTheme() },
        QuickActionEntry("Toggle Zen Mode", "Hide distractions during play") { onToggleZen() },
        QuickActionEntry("Toggle Low Battery Mode", "Pause non-essential animations") { onToggleLowBattery() },
        QuickActionEntry("Import PGN", "Add a PGN game to History") { onImportPgn() },
        QuickActionEntry("Export games", "Save your game archive") { onExportBundle() },
        QuickActionEntry("Reset game data", "Remove all saved games and settings") { onOpenWipe() },
    )

    val q = state.quickAction.query.trim().lowercase()
    val filtered = if (q.isEmpty()) actions else actions.filter {
        it.title.lowercase().contains(q) || it.detail.lowercase().contains(q)
    }

    Dialog(onDismissRequest = onDismiss) {
        RaisedChromePanel(modifier = Modifier.fillMaxWidth()) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(max = 520.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text("Quick Actions", style = MaterialTheme.typography.titleMedium, color = colors.fgPrimary)
                    TactileButton(label = "Close", onClick = onDismiss)
                }
                OutlinedTextField(
                    value = state.quickAction.query,
                    onValueChange = onQueryChange,
                    singleLine = true,
                    label = { Text("Search actions, routes, or tools") },
                    modifier = Modifier.fillMaxWidth(),
                )
                Column(
                    modifier = Modifier
                        .weight(1f, fill = false)
                        .verticalScroll(rememberScrollState()),
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    filtered.forEach { entry ->
                        TactileButton(
                            label = "${entry.title}: ${entry.detail}",
                            onClick = {
                                onDismiss()
                                entry.onRun()
                            },
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                    if (filtered.isEmpty()) {
                        Text(
                            text = "No matching parlor command.",
                            style = MaterialTheme.typography.bodyMedium,
                            color = colors.fgSecondary,
                        )
                    }
                }
            }
        }
    }
}

@Composable
fun WipeConfirmationDialog(
    state: AppUiState,
    onAckChange: (Boolean) -> Unit,
    onPhraseChange: (String) -> Unit,
    onConfirm: () -> Unit,
    onDismiss: () -> Unit,
) {
    if (!state.wipeModal.visible) return
    val colors = LocalParlorColors.current
    val ready = state.wipeModal.acknowledged &&
        state.wipeModal.phraseInput.trim() == LevisCastleRepository.REQUIRED_WIPE_PHRASE

    Dialog(onDismissRequest = onDismiss) {
        RaisedChromePanel(modifier = Modifier.fillMaxWidth()) {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(
                    text = "Reset game data",
                    style = MaterialTheme.typography.titleMedium,
                    color = colors.statusDangerFg,
                )
                Text(
                    text = "This permanently removes your saved games, reviews, puzzles, opening progress, and settings on this device.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = colors.fgPrimary,
                )
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Checkbox(
                        checked = state.wipeModal.acknowledged,
                        onCheckedChange = onAckChange,
                    )
                    Text(
                        text = "I understand this cannot be undone.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = colors.fgPrimary,
                    )
                }
                OutlinedTextField(
                    value = state.wipeModal.phraseInput,
                    onValueChange = onPhraseChange,
                    singleLine = true,
                    label = { Text("Type ${LevisCastleRepository.REQUIRED_WIPE_PHRASE}") },
                    modifier = Modifier.fillMaxWidth(),
                )
                if (state.wipeModal.error != null) {
                    Text(
                        text = state.wipeModal.error,
                        style = MaterialTheme.typography.labelMedium,
                        color = colors.statusDangerFg,
                    )
                }
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    TactileButton(label = "Cancel", onClick = onDismiss)
                    TactileButton(
                        label = "Reset game data",
                        primary = ready,
                        enabled = ready,
                        onClick = onConfirm,
                        modifier = Modifier.weight(1f),
                    )
                }
            }
        }
    }
}

@Composable
fun QuarantineRecoveryDialog(
    state: AppUiState,
    onRestoreBackup: () -> Unit,
    onStartFresh: () -> Unit,
) {
    if (!state.quarantineRecoveryVisible) return
    val colors = LocalParlorColors.current

    Dialog(onDismissRequest = {}) {
        RaisedChromePanel(modifier = Modifier.fillMaxWidth()) {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(
                    text = "Saved game data needs attention",
                    style = MaterialTheme.typography.titleMedium,
                    color = colors.statusWarnFg,
                )
                Text(
                    text = state.quarantineSummary ?: "Your previous saved game data could not be read safely.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = colors.fgPrimary,
                )
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    if (state.quarantineHasBackup) {
                        TactileButton(
                            label = "Restore Backup",
                            primary = true,
                            onClick = onRestoreBackup,
                            modifier = Modifier.weight(1f),
                        )
                    }
                    TactileButton(
                        label = "Start Fresh",
                        primary = !state.quarantineHasBackup,
                        onClick = onStartFresh,
                        modifier = Modifier.weight(1f),
                    )
                }
            }
        }
    }
}

@Composable
fun LegalNoticesDialog(
    state: AppUiState,
    onSelectTab: (LegalDocTab) -> Unit,
    onOpenSourceRepo: () -> Unit,
    onDismiss: () -> Unit,
) {
    if (!state.legalModalVisible) return
    val colors = LocalParlorColors.current
    val body = when (state.legalDocTab) {
        LegalDocTab.Privacy -> LegalNotices.PRIVACY_POLICY_TEXT
        LegalDocTab.Terms -> LegalNotices.TERMS_OF_SERVICE_TEXT
        LegalDocTab.License -> LegalNotices.LICENSE_SUMMARY
        LegalDocTab.ThirdParty -> LegalNotices.THIRD_PARTY_NOTICES_SUMMARY
    }

    Dialog(onDismissRequest = onDismiss) {
        RaisedChromePanel(modifier = Modifier.fillMaxWidth()) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(max = 520.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text("About & Notices", style = MaterialTheme.typography.titleMedium, color = colors.fgPrimary)
                    TactileButton(label = "Close", onClick = onDismiss)
                }
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    LegalDocTab.entries.forEach { tab ->
                        TactileButton(
                            label = tab.label,
                            primary = state.legalDocTab == tab,
                            onClick = { onSelectTab(tab) },
                        )
                    }
                }
                RecessedWell(
                    modifier = Modifier
                        .weight(1f, fill = false)
                        .fillMaxWidth()
                        .verticalScroll(rememberScrollState()),
                ) {
                    Text(
                        text = body,
                        style = MaterialTheme.typography.bodyMedium,
                        color = colors.fgPrimary,
                    )
                }
                TactileButton(
                    label = "Source code (AGPL-3.0-or-later)",
                    primary = true,
                    onClick = onOpenSourceRepo,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        }
    }
}
