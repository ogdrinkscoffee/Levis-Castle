package com.leviscastle.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import com.leviscastle.data.core.CoreMoveTier
import com.leviscastle.ui.components.RaisedChromePanel
import com.leviscastle.ui.components.RecessedWell
import com.leviscastle.ui.components.TactileButton
import com.leviscastle.ui.theme.LocalParlorColors
import com.leviscastle.ui.theme.MoveTierColors
import com.leviscastle.ui.viewmodel.AppUiState

fun tierColor(tier: CoreMoveTier): Color = when (tier) {
    CoreMoveTier.BOOK -> MoveTierColors.Book
    CoreMoveTier.BRILLIANT -> MoveTierColors.Brilliant
    CoreMoveTier.GREAT -> MoveTierColors.Great
    CoreMoveTier.BEST -> MoveTierColors.Best
    CoreMoveTier.EXCELLENT -> MoveTierColors.Excellent
    CoreMoveTier.GOOD -> MoveTierColors.Good
    CoreMoveTier.INACCURACY -> MoveTierColors.Inaccuracy
    CoreMoveTier.MISTAKE -> MoveTierColors.Mistake
    CoreMoveTier.BLUNDER -> MoveTierColors.Blunder
}

@Composable
fun ReviewPanel(
    state: AppUiState,
    onRunReview: () -> Unit,
    onCancelReview: () -> Unit,
    onSelectPly: (Int) -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = LocalParlorColors.current
    val review = state.review
    val activePlies = if (review.plies.isNotEmpty()) review.plies else state.activeMatch.moves
    val selectedRow = activePlies.getOrNull((review.selectedPly - 1).coerceAtLeast(0))
    val whiteBarRatio = (selectedRow?.winProbAfter ?: 0.5).toFloat().coerceIn(0.05f, 0.95f)

    RaisedChromePanel(modifier = modifier.fillMaxWidth()) {
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text("Post-Game Review", style = MaterialTheme.typography.titleMedium, color = colors.fgPrimary)
                if (review.running) {
                    TactileButton(label = "Cancel Review", primary = true, onClick = onCancelReview)
                } else {
                    TactileButton(label = "Run Stockfish Review", primary = true, onClick = onRunReview)
                }
            }

            if (review.errorBanner != null) {
                RecessedWell(modifier = Modifier.fillMaxWidth()) {
                    Text(
                        text = review.errorBanner,
                        style = MaterialTheme.typography.bodyMedium,
                        color = colors.statusDangerFg,
                    )
                }
            }

            // White/Black Win-Probability Evaluation Bar
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(14.dp)
                    .clip(RoundedCornerShape(6.dp))
                    .border(1.dp, colors.borderSubtle, RoundedCornerShape(6.dp)),
            ) {
                Box(
                    modifier = Modifier
                        .fillMaxHeight()
                        .weight(whiteBarRatio)
                        .background(colors.boardLight),
                )
                Box(
                    modifier = Modifier
                        .fillMaxHeight()
                        .weight(1f - whiteBarRatio)
                        .background(colors.boardDark),
                )
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Text(
                    text = "White Accuracy: ${review.whiteAccuracyPct?.let { "%.1f%%".format(it) } ?: "—"}",
                    style = MaterialTheme.typography.labelMedium,
                    color = colors.fgPrimary,
                )
                Text(
                    text = "Black Accuracy: ${review.blackAccuracyPct?.let { "%.1f%%".format(it) } ?: "—"}",
                    style = MaterialTheme.typography.labelMedium,
                    color = colors.fgPrimary,
                )
            }

            if (activePlies.isEmpty()) {
                RecessedWell(modifier = Modifier.fillMaxWidth()) {
                    Text(
                        text = "No moves available to inspect yet. Play or import a PGN game first.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = colors.fgSecondary,
                    )
                }
            } else {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    activePlies.forEach { mv ->
                        val tier = mv.tier
                        TactileButton(
                            label = buildString {
                                append("${mv.ply}. ${mv.san}")
                                if (tier != null) append(" [${tier.symbol}]")
                            },
                            primary = review.selectedPly == mv.ply,
                            onClick = { onSelectPly(mv.ply) },
                        )
                    }
                }

                if (selectedRow != null && selectedRow.tier != null) {
                    val col = tierColor(selectedRow.tier)
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(8.dp))
                            .background(colors.bgRecessed)
                            .border(1.dp, col, RoundedCornerShape(8.dp))
                            .padding(10.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            text = "${selectedRow.tier.symbol} ${selectedRow.tier.label}",
                            style = MaterialTheme.typography.titleMedium,
                            color = col,
                        )
                        Text(
                            text = "Eval: ${selectedRow.evalCp ?: 0} cp",
                            style = MaterialTheme.typography.bodyMedium,
                            color = colors.fgPrimary,
                        )
                    }
                }
            }
        }
    }
}
