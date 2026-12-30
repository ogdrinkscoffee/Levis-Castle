package com.leviscastle.ui.screens

import androidx.compose.foundation.Image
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
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import com.leviscastle.ui.components.RaisedChromePanel
import com.leviscastle.ui.components.RecessedWell
import com.leviscastle.ui.components.TactileButton
import com.leviscastle.ui.components.WorkspaceStateBanner
import com.leviscastle.ui.components.WorkspaceUiState
import com.leviscastle.ui.components.pieceDrawableRes
import com.leviscastle.ui.theme.LocalParlorColors
import com.leviscastle.ui.viewmodel.AppUiState

@Composable
fun PuzzlesPanel(
    state: AppUiState,
    onSubmitAttempt: (String) -> Unit,
    onImportPack: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = LocalParlorColors.current
    var moveInput by remember { mutableStateOf("") }
    val puzzle = state.puzzles.activePuzzle

    RaisedChromePanel(modifier = modifier.fillMaxWidth()) {
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text("Puzzle Trainer (Glicko-2)", style = MaterialTheme.typography.titleMedium, color = colors.fgPrimary)
                TactileButton(label = "Import CC0 Pack", primary = true, onClick = onImportPack)
            }

            RecessedWell(modifier = Modifier.fillMaxWidth()) {
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                    Text(
                        text = "Rating: ${state.stats.puzzleRating.toInt()} (RD ${state.stats.puzzleRd.toInt()})",
                        style = MaterialTheme.typography.bodyMedium,
                        color = colors.fgPrimary,
                    )
                    Text(
                        text = "Streak: ${state.stats.currentStreak}d (Best ${state.stats.longestStreak}d)",
                        style = MaterialTheme.typography.bodyMedium,
                        color = colors.accentPrimary,
                    )
                }
            }

            if (puzzle == null) {
                WorkspaceStateBanner(
                    state = WorkspaceUiState.Empty(
                        title = "No puzzles installed yet",
                        detail = "Import a CC0 puzzle pack via the document picker to begin rated tactics training.",
                    ),
                    staticMotion = state.motionPreferences().isStatic,
                    onRetry = onImportPack,
                    onDismiss = {},
                )
            } else {
                Text(
                    text = "Puzzle #${puzzle.id} (${puzzle.rating}) | Themes: ${puzzle.themes}",
                    style = MaterialTheme.typography.bodyMedium,
                    color = colors.fgPrimary,
                )
                Text(
                    text = "License: ${puzzle.sourceLicense} | FEN: ${puzzle.fen}",
                    style = MaterialTheme.typography.labelMedium,
                    color = colors.fgSecondary,
                )
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    OutlinedTextField(
                        value = moveInput,
                        onValueChange = { moveInput = it.take(10) },
                        singleLine = true,
                        label = { Text("Solution move (UCI e.g. e2e4)") },
                        modifier = Modifier.weight(1f),
                    )
                    TactileButton(
                        label = "Submit",
                        primary = true,
                        onClick = {
                            onSubmitAttempt(moveInput)
                            moveInput = ""
                        },
                    )
                }
            }

            Text(
                text = state.puzzles.statusMessage,
                style = MaterialTheme.typography.labelMedium,
                color = colors.fgSecondary,
            )
        }
    }
}

@Composable
fun OpeningsPanel(
    state: AppUiState,
    onSelectLine: (Int) -> Unit,
    onGradeQuality: (Int) -> Unit,
    onImportOpeningPack: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = LocalParlorColors.current
    val lines = state.openings.dueLines
    val active = lines.getOrNull(state.openings.activeLineIndex)

    RaisedChromePanel(modifier = modifier.fillMaxWidth()) {
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text("Opening Repertoire (SM-2)", style = MaterialTheme.typography.titleMedium, color = colors.fgPrimary)
                TactileButton(label = "Import Openings", primary = true, onClick = onImportOpeningPack)
            }

            if (active == null) {
                WorkspaceStateBanner(
                    state = WorkspaceUiState.Empty(
                        title = "No opening lines scheduled yet",
                        detail = "Import a CC0 opening pack or study PGN via the document picker to drill spaced-repetition lines.",
                    ),
                    staticMotion = state.motionPreferences().isStatic,
                    onRetry = onImportOpeningPack,
                    onDismiss = {},
                )
            } else {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    lines.forEachIndexed { idx, line ->
                        TactileButton(
                            label = line.lineId,
                            primary = idx == state.openings.activeLineIndex,
                            onClick = { onSelectLine(idx) },
                        )
                    }
                }

                RecessedWell(modifier = Modifier.fillMaxWidth()) {
                    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Text(active.lineId, style = MaterialTheme.typography.bodyMedium, color = colors.fgPrimary)
                        Text(
                            text = "Reps: ${active.repetitions} | Interval: ${active.intervalDays}d | Ease: ${"%.2f".format(active.easeFactor)}",
                            style = MaterialTheme.typography.labelMedium,
                            color = colors.fgSecondary,
                        )
                    }
                }

                Text("Grade recall (SM-2 0..5)", style = MaterialTheme.typography.labelMedium, color = colors.fgSecondary)
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    listOf(
                        0 to "0 Blackout",
                        1 to "1 Hint",
                        2 to "2 Familiar",
                        3 to "3 Hard",
                        4 to "4 Good",
                        5 to "5 Perfect",
                    ).forEach { (q, lbl) ->
                        TactileButton(label = lbl, primary = q >= 4, onClick = { onGradeQuality(q) })
                    }
                }
            }

            if (state.openings.lastReviewSummary != null) {
                Text(
                    text = state.openings.lastReviewSummary,
                    style = MaterialTheme.typography.labelMedium,
                    color = colors.statusSuccessFg,
                )
            }
        }
    }
}

@Composable
fun BoardEditorPanel(
    state: AppUiState,
    onFenChange: (String) -> Unit,
    onValidateFen: () -> Unit,
    onResetStart: () -> Unit,
    onSelectPalettePiece: (String?) -> Unit,
    onPlayFromFen: () -> Unit,
    onAnalyzeFromFen: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = LocalParlorColors.current
    val palettePieces = listOf(
        "wK", "wQ", "wR", "wB", "wN", "wP",
        "bK", "bQ", "bR", "bB", "bN", "bP",
    )

    RaisedChromePanel(modifier = modifier.fillMaxWidth()) {
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text("Board Editor (Strict FEN)", style = MaterialTheme.typography.titleMedium, color = colors.fgPrimary)

            OutlinedTextField(
                value = state.editor.fenInput,
                onValueChange = onFenChange,
                singleLine = true,
                label = { Text("FEN string (max 128 chars)") },
                modifier = Modifier.fillMaxWidth(),
            )

            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                TactileButton(label = "Validate FEN", primary = true, onClick = onValidateFen)
                TactileButton(label = "Starting Pos", onClick = onResetStart)
                TactileButton(label = "Play Position", onClick = onPlayFromFen)
                TactileButton(label = "Analyze Position", onClick = onAnalyzeFromFen)
            }

            if (state.editor.validationError != null) {
                RecessedWell(modifier = Modifier.fillMaxWidth()) {
                    Text(
                        text = state.editor.validationError,
                        style = MaterialTheme.typography.bodyMedium,
                        color = colors.statusDangerFg,
                    )
                }
            } else if (state.editor.validationOk) {
                Text(
                    text = "FEN passes strict king, pawn-rank, and turn-check validation.",
                    style = MaterialTheme.typography.labelMedium,
                    color = colors.statusSuccessFg,
                )
            }

            Text("2D Piece Palette (crescent-finial Staunton)", style = MaterialTheme.typography.labelMedium, color = colors.fgSecondary)
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                TactileButton(
                    label = "Clear",
                    primary = state.editor.selectedPalettePiece == null,
                    onClick = { onSelectPalettePiece(null) },
                )
                palettePieces.forEach { code ->
                    val selected = state.editor.selectedPalettePiece == code
                    val shape = RoundedCornerShape(6.dp)
                    val res = pieceDrawableRes(code)
                    Box(
                        modifier = Modifier
                            .size(48.dp)
                            .clip(shape)
                            .background(if (selected) colors.accentPrimary else colors.bgRecessed)
                            .border(1.dp, if (selected) colors.focusRing else colors.borderControl, shape)
                            .clickable(
                                role = Role.Button,
                                onClickLabel = "Select palette piece $code",
                                onClick = { onSelectPalettePiece(code) },
                            ),
                        contentAlignment = Alignment.Center,
                    ) {
                        if (res != null) {
                            Image(
                                painter = painterResource(id = res),
                                contentDescription = code,
                                modifier = Modifier.size(34.dp),
                            )
                        }
                    }
                }
            }
        }
    }
}
