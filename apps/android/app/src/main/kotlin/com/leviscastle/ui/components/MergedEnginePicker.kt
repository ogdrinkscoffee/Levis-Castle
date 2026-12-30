package com.leviscastle.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import com.leviscastle.data.core.CoreConstants
import com.leviscastle.data.core.CoreEngineKind
import com.leviscastle.data.core.CoreTimeControlKind
import com.leviscastle.data.core.PARLOR_BOTS
import com.leviscastle.data.core.formatEngineBadge
import com.leviscastle.engine.Maia3PackState
import com.leviscastle.ui.LegalNotices
import com.leviscastle.ui.theme.LocalParlorColors
import com.leviscastle.ui.viewmodel.AppUiState
import com.leviscastle.ui.viewmodel.PickerTab
import com.leviscastle.ui.viewmodel.SideChoice

/**
 * Merged Engine Picker (`ACT-066`): `Bot Roster | Custom Elo`, `250-3190 + Max`,
 * `Human-like (Maia-3)`, dynamic presets, single engine-only pill badge, Pack Manager shortcut,
 * and mandatory EU AI Act Art. 50 disclosure. Zero `.onnx` upload clutter inside match setup.
 */
@Composable
fun MergedEnginePicker(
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
    onOpenPackManager: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = LocalParlorColors.current

    RaisedChromePanel(modifier = modifier.fillMaxWidth()) {
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text(
                text = "Match Setup",
                style = MaterialTheme.typography.titleMedium,
                color = colors.fgPrimary,
            )

            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                PickerTab.entries.forEach { tab ->
                    TactileButton(
                        label = tab.label,
                        primary = state.pickerTab == tab,
                        onClick = { onSelectTab(tab) },
                    )
                }
            }

            if (state.pickerTab == PickerTab.BotRoster) {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text(
                        text = "Original Parlor Bots (12)",
                        style = MaterialTheme.typography.labelMedium,
                        color = colors.fgSecondary,
                    )
                    PARLOR_BOTS.forEachIndexed { idx, bot ->
                        val selected = idx == state.selectedBotIndex
                        val badge = formatEngineBadge(bot.engine)
                        val shape = RoundedCornerShape(8.dp)
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(shape)
                                .background(if (selected) colors.bgSurfaceRaised else colors.bgRecessed)
                                .border(
                                    1.dp,
                                    if (selected) colors.accentPrimary else colors.borderSubtle,
                                    shape,
                                )
                                .clickable(
                                    role = Role.Button,
                                    onClickLabel = "Select ${bot.name}",
                                    onClick = { onSelectBot(idx) },
                                )
                                .padding(horizontal = 10.dp, vertical = 8.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = "${bot.name} (${bot.elo})",
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = colors.fgPrimary,
                                )
                                Text(
                                    text = bot.style,
                                    style = MaterialTheme.typography.labelMedium,
                                    color = colors.fgSecondary,
                                )
                            }
                            Text(
                                text = badge.label,
                                style = MaterialTheme.typography.labelMedium,
                                color = colors.accentPrimary,
                                modifier = Modifier
                                    .clip(RoundedCornerShape(6.dp))
                                    .background(colors.bgSurface)
                                    .border(1.dp, colors.borderControl, RoundedCornerShape(6.dp))
                                    .padding(horizontal = 8.dp, vertical = 4.dp),
                            )
                        }
                    }
                }
            } else {
                val engine = if (state.humanLikeMaia3) CoreEngineKind.MAIA3 else CoreEngineKind.STOCKFISH19
                val badge = formatEngineBadge(engine)
                val minElo = if (state.humanLikeMaia3) CoreConstants.MAIA3_ELO_MIN else CoreConstants.STOCKFISH_ELO_MIN
                val maxElo = if (state.humanLikeMaia3) CoreConstants.MAIA3_ELO_MAX else CoreConstants.STOCKFISH_ELO_MAX

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Row(
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            text = "Human-like (Maia-3)",
                            style = MaterialTheme.typography.bodyMedium,
                            color = colors.fgPrimary,
                        )
                        Switch(
                            checked = state.humanLikeMaia3,
                            onCheckedChange = onToggleHumanLike,
                        )
                    }
                    // Single engine-only pill (never duplicates numeric Elo string).
                    Text(
                        text = badge.label,
                        style = MaterialTheme.typography.labelMedium,
                        color = colors.statusInfoFg,
                        modifier = Modifier
                            .clip(RoundedCornerShape(6.dp))
                            .background(colors.bgRecessed)
                            .border(1.dp, colors.borderControl, RoundedCornerShape(6.dp))
                            .padding(horizontal = 8.dp, vertical = 4.dp),
                    )
                }

                SteppedEloControl(
                    label = if (!state.humanLikeMaia3 && state.customMaxStrength) {
                        "Target strength (Max)"
                    } else {
                        "Target Elo"
                    },
                    value = state.customEloSlider.coerceIn(minElo, maxElo),
                    min = minElo,
                    max = maxElo,
                    step = 50,
                    onValueChange = onChangeElo,
                )

                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    CoreConstants.eloPresets(state.humanLikeMaia3).forEach { preset ->
                        TactileButton(
                            label = "$preset",
                            primary = !state.customMaxStrength && state.customEloSlider == preset,
                            onClick = { onChangeElo(preset) },
                        )
                    }
                    if (!state.humanLikeMaia3) {
                        TactileButton(
                            label = "Max",
                            primary = state.customMaxStrength,
                            onClick = { onToggleMaxStrength(!state.customMaxStrength) },
                        )
                    }
                }
            }

            if (state.maia3State !is Maia3PackState.VerifiedReady) {
                RecessedWell(modifier = Modifier.fillMaxWidth()) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            text = "Maia-3 weights locked fail-closed until verified.",
                            style = MaterialTheme.typography.labelMedium,
                            color = colors.statusWarnFg,
                            modifier = Modifier.weight(1f),
                        )
                        TactileButton(
                            label = "Pack Manager",
                            onClick = onOpenPackManager,
                        )
                    }
                }
            }

            Text("Play as", style = MaterialTheme.typography.labelMedium, color = colors.fgSecondary)
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                SideChoice.entries.forEach { side ->
                    TactileButton(
                        label = side.label,
                        primary = state.sideChoice == side,
                        onClick = { onSelectSide(side) },
                    )
                }
            }

            Text("Time control", style = MaterialTheme.typography.labelMedium, color = colors.fgSecondary)
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                CoreTimeControlKind.entries.forEach { tc ->
                    TactileButton(
                        label = tc.label,
                        primary = state.timeControl == tc,
                        onClick = { onSelectTimeControl(tc) },
                    )
                }
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                val ctaLabel = when (state.pickerTab) {
                    PickerTab.BotRoster -> "Play ${state.selectedBot().name}"
                    PickerTab.CustomElo -> {
                        val b = formatEngineBadge(
                            if (state.humanLikeMaia3) CoreEngineKind.MAIA3 else CoreEngineKind.STOCKFISH19,
                        )
                        if (!state.humanLikeMaia3 && state.customMaxStrength) {
                            "Play ${b.label} Max"
                        } else {
                            "Play ${b.label} ${state.customEloSlider}"
                        }
                    }
                }
                TactileButton(
                    label = ctaLabel,
                    primary = true,
                    onClick = onStartEngineMatch,
                    modifier = Modifier.weight(1f),
                )
                TactileButton(
                    label = "Pass & Play",
                    onClick = onStartPassAndPlay,
                )
            }

            RecessedWell(modifier = Modifier.fillMaxWidth()) {
                Text(
                    text = LegalNotices.EU_AI_ACT_DISCLOSURE,
                    style = MaterialTheme.typography.labelMedium,
                    color = colors.fgSecondary,
                )
            }
        }
    }
}
