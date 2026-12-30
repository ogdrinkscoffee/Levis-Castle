package com.leviscastle.ui.components

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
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
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import com.leviscastle.R
import com.leviscastle.ui.theme.ChoreographyEffect
import com.leviscastle.ui.theme.KingCueState
import com.leviscastle.ui.theme.LocalParlorColors
import com.leviscastle.ui.theme.MotionPreferences
import com.leviscastle.ui.viewmodel.PendingPromotionUi
import kotlin.math.roundToInt

/** Standard chess starting placement code (`"wP"`, `"bK"`, etc.). */
fun initialShellBoard(): Map<String, String> = mapOf(
    "a8" to "bR", "b8" to "bN", "c8" to "bB", "d8" to "bQ", "e8" to "bK", "f8" to "bB", "g8" to "bN", "h8" to "bR",
    "a7" to "bP", "b7" to "bP", "c7" to "bP", "d7" to "bP", "e7" to "bP", "f7" to "bP", "g7" to "bP", "h7" to "bP",
    "a2" to "wP", "b2" to "wP", "c2" to "wP", "d2" to "wP", "e2" to "wP", "f2" to "wP", "g2" to "wP", "h2" to "wP",
    "a1" to "wR", "b1" to "wN", "c1" to "wB", "d1" to "wQ", "e1" to "wK", "f1" to "wB", "g1" to "wN", "h1" to "wR",
)

fun pieceDrawableRes(code: String): Int? = when (code) {
    "wP" -> R.drawable.ic_piece_wp
    "wR" -> R.drawable.ic_piece_wr
    "wN" -> R.drawable.ic_piece_wn
    "wB" -> R.drawable.ic_piece_wb
    "wQ" -> R.drawable.ic_piece_wq
    "wK" -> R.drawable.ic_piece_wk
    "bP" -> R.drawable.ic_piece_bp
    "bR" -> R.drawable.ic_piece_br
    "bN" -> R.drawable.ic_piece_bn
    "bB" -> R.drawable.ic_piece_bb
    "bQ" -> R.drawable.ic_piece_bq
    "bK" -> R.drawable.ic_piece_bk
    else -> null
}

private fun pieceAccessibilityLabel(code: String?): String = when (code) {
    "wP" -> "White pawn"
    "wR" -> "White rook"
    "wN" -> "White knight"
    "wB" -> "White bishop"
    "wQ" -> "White queen"
    "wK" -> "White king"
    "bP" -> "Black pawn"
    "bR" -> "Black rook"
    "bN" -> "Black knight"
    "bB" -> "Black bishop"
    "bQ" -> "Black queen"
    "bK" -> "Black king"
    else -> "empty"
}

/** Computes missing standard pieces as compact capture badges without altering core board state. */
fun computeCapturedPieces(pieces: Map<String, String>): Pair<List<String>, List<String>> {
    val startCounts = mapOf(
        "P" to 8,
        "N" to 2,
        "B" to 2,
        "R" to 2,
        "Q" to 1,
    )
    val capturedBlack = mutableListOf<String>() // White captured black pieces
    val capturedWhite = mutableListOf<String>() // Black captured white pieces
    listOf("Q", "R", "B", "N", "P").forEach { role ->
        val expected = startCounts[role] ?: 0
        val onBoardBlack = pieces.values.count { it == "b$role" }
        val onBoardWhite = pieces.values.count { it == "w$role" }
        repeat((expected - onBoardBlack).coerceAtLeast(0)) { capturedBlack.add("b$role") }
        repeat((expected - onBoardWhite).coerceAtLeast(0)) { capturedWhite.add("w$role") }
    }
    return capturedBlack to capturedWhite
}

/**
 * Strictly flat 2D chessboard rendering canonical crescent-finial VectorDrawable pieces
 * (`R.drawable.ic_piece_*`), oiled walnut frame, four brushed-brass corner pins,
 * legal destination indicators, premove tint, check/checkmate cues, capture trays,
 * 2D promotion selector, and `WCAG 2.5.7` coordinate/SAN input parity.
 *
 * Zero 3D perspective, zero cross finials on Kings, zero blur over live canvas.
 */
@Composable
fun ChessBoard2D(
    pieces: Map<String, String>,
    flipped: Boolean,
    selectedSquare: String?,
    lastMove: Pair<String, String>?,
    legalTargets: Set<String> = emptySet(),
    premove: Pair<String, String>? = null,
    kingSquare: String? = null,
    kingCue: KingCueState = KingCueState(),
    motion: MotionPreferences = MotionPreferences(),
    pendingPromotion: PendingPromotionUi? = null,
    onChoosePromotion: (String) -> Unit = {},
    onCancelPromotion: () -> Unit = {},
    coordinateInput: String,
    onCoordinateInputChange: (String) -> Unit,
    onSubmitCoordinate: () -> Unit,
    onSquareTap: (String) -> Unit,
    talkBackAnnouncement: String = "",
    showCoordinateInput: Boolean = true,
    showCaptureTray: Boolean = true,
    modifier: Modifier = Modifier,
) {
    val colors = LocalParlorColors.current
    var dragOrigin by remember { mutableStateOf<String?>(null) }
    var dragOffset by remember { mutableStateOf(Offset.Zero) }

    val (capturedByWhite, capturedByBlack) = remember(pieces) { computeCapturedPieces(pieces) }
    val topCaptures = if (flipped) capturedByWhite else capturedByBlack
    val bottomCaptures = if (flipped) capturedByBlack else capturedByWhite

    Column(
        modifier = modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(8.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        if (talkBackAnnouncement.isNotEmpty()) {
            Box(
                modifier = Modifier
                    .size(1.dp)
                    .semantics {
                        liveRegion = LiveRegionMode.Polite
                        contentDescription = talkBackAnnouncement
                    },
            )
        }

        if (showCaptureTray && topCaptures.isNotEmpty()) {
            CaptureTrayRow(codes = topCaptures)
        }

        BoxWithConstraints(
            modifier = Modifier
                .fillMaxWidth()
                .aspectRatio(1f)
                .clip(RoundedCornerShape(10.dp))
                .background(colors.boardFrame)
                .border(1.dp, colors.borderSubtle, RoundedCornerShape(10.dp))
                .padding(10.dp),
        ) {
            val boardSideDp = maxWidth.coerceAtMost(maxHeight)
            val squarePx = with(LocalDensity.current) { (boardSideDp / 8f).toPx() }
            val activeCue = kingCue.activeEffect()

            Column(modifier = Modifier.fillMaxSize()) {
                for (rowIdx in 0 until 8) {
                    Row(modifier = Modifier.weight(1f).fillMaxWidth()) {
                        for (colIdx in 0 until 8) {
                            val fileIdx = if (flipped) 7 - colIdx else colIdx
                            val rankIdx = if (flipped) rowIdx else 7 - rowIdx
                            val fileChar = ('a' + fileIdx)
                            val rankNum = rankIdx + 1
                            val sq = "$fileChar$rankNum"
                            val piece = pieces[sq]
                            val isLight = (fileIdx + rankIdx) % 2 == 1
                            val isSelected = selectedSquare == sq
                            val isLast = lastMove != null && (lastMove.first == sq || lastMove.second == sq)
                            val isLegalDest = legalTargets.contains(sq)
                            val isPremove = premove != null && (premove.first == sq || premove.second == sq)
                            val isKingAlert = kingSquare == sq && activeCue != null

                            val bgColor = when {
                                isKingAlert -> colors.statusDangerFg.copy(alpha = 0.38f)
                                isSelected -> colors.accentPrimary
                                isPremove -> colors.statusWarnFg.copy(alpha = 0.35f)
                                isLast -> colors.accentHover
                                isLight -> colors.boardLight
                                else -> colors.boardDark
                            }

                            val a11yText = buildString {
                                append("$sq, ${pieceAccessibilityLabel(piece)}")
                                if (isLegalDest) append(", legal target")
                                if (isKingAlert) append(", in check")
                            }

                            Box(
                                modifier = Modifier
                                    .weight(1f)
                                    .aspectRatio(1f)
                                    .background(bgColor)
                                    .then(
                                        if (isSelected) Modifier.border(2.dp, colors.focusRing)
                                        else if (isKingAlert) Modifier.border(2.dp, colors.statusDangerFg)
                                        else Modifier,
                                    )
                                    .clickable(
                                        role = Role.Button,
                                        onClickLabel = "Select $sq",
                                        onClick = { onSquareTap(sq) },
                                    )
                                    .pointerInput(sq, piece) {
                                        if (piece != null) {
                                            detectDragGestures(
                                                onDragStart = {
                                                    dragOrigin = sq
                                                    dragOffset = Offset.Zero
                                                },
                                                onDrag = { change, dragAmount ->
                                                    change.consume()
                                                    dragOffset += dragAmount
                                                },
                                                onDragCancel = {
                                                    dragOrigin = null
                                                    dragOffset = Offset.Zero
                                                },
                                                onDragEnd = {
                                                    val colDelta = (dragOffset.x / squarePx).roundToInt()
                                                    val rowDelta = (dragOffset.y / squarePx).roundToInt()
                                                    val destCol = (colIdx + colDelta).coerceIn(0, 7)
                                                    val destRow = (rowIdx + rowDelta).coerceIn(0, 7)
                                                    val dFile = if (flipped) 7 - destCol else destCol
                                                    val dRank = if (flipped) destRow else 7 - destRow
                                                    val destSq = "${'a' + dFile}${dRank + 1}"
                                                    if (destSq != sq) {
                                                        onSquareTap(sq)
                                                        onSquareTap(destSq)
                                                    }
                                                    dragOrigin = null
                                                    dragOffset = Offset.Zero
                                                },
                                            )
                                        }
                                    }
                                    .semantics { contentDescription = a11yText },
                                contentAlignment = Alignment.Center,
                            ) {
                                if (isLegalDest && piece == null) {
                                    Box(
                                        modifier = Modifier
                                            .size(10.dp)
                                            .clip(CircleShape)
                                            .background(colors.accentPrimary.copy(alpha = 0.72f)),
                                    )
                                } else if (isLegalDest && piece != null) {
                                    Box(
                                        modifier = Modifier
                                            .fillMaxSize(0.92f)
                                            .border(2.dp, colors.accentPrimary, CircleShape),
                                    )
                                }

                                val resId = piece?.let(::pieceDrawableRes)
                                if (resId != null) {
                                    val ghostModifier = if (dragOrigin == sq) {
                                        Modifier.offset {
                                            IntOffset(dragOffset.x.roundToInt(), dragOffset.y.roundToInt())
                                        }
                                    } else {
                                        Modifier
                                    }
                                    val tiltModifier = if (
                                        isKingAlert &&
                                        activeCue == ChoreographyEffect.DefeatedKingTilt
                                    ) {
                                        Modifier.rotate(if (motion.isStatic) 90f else 72f)
                                    } else {
                                        Modifier
                                    }
                                    Image(
                                        painter = painterResource(id = resId),
                                        contentDescription = null,
                                        modifier = ghostModifier.then(tiltModifier).fillMaxSize(0.88f),
                                    )
                                }
                            }
                        }
                    }
                }
            }

            // Four flat brushed-brass corner inlay pins inside the walnut border.
            val pinModifier = Modifier
                .size(6.dp)
                .clip(CircleShape)
                .background(colors.boardBrassPin)
                .border(1.dp, colors.boardFrame, CircleShape)
            Box(modifier = pinModifier.align(Alignment.TopStart).offset(x = (-6).dp, y = (-6).dp))
            Box(modifier = pinModifier.align(Alignment.TopEnd).offset(x = 6.dp, y = (-6).dp))
            Box(modifier = pinModifier.align(Alignment.BottomStart).offset(x = (-6).dp, y = 6.dp))
            Box(modifier = pinModifier.align(Alignment.BottomEnd).offset(x = 6.dp, y = 6.dp))

            // Opaque 2D Pawn Promotion Overlay (Zero blur over live board).
            if (pendingPromotion != null) {
                val promoPrefix = if (pendingPromotion.to.endsWith("8")) "w" else "b"
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .background(colors.bgCanvas.copy(alpha = 0.88f)),
                    contentAlignment = Alignment.Center,
                ) {
                    RaisedChromePanel {
                        Column(
                            verticalArrangement = Arrangement.spacedBy(10.dp),
                            horizontalAlignment = Alignment.CenterHorizontally,
                        ) {
                            Text(
                                text = "Promote pawn on ${pendingPromotion.to}",
                                style = MaterialTheme.typography.titleMedium,
                                color = colors.fgPrimary,
                            )
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                listOf("q" to "Q", "r" to "R", "b" to "B", "n" to "N").forEach { (code, upper) ->
                                    val res = pieceDrawableRes("$promoPrefix$upper")
                                    Column(
                                        horizontalAlignment = Alignment.CenterHorizontally,
                                        modifier = Modifier
                                            .clip(RoundedCornerShape(8.dp))
                                            .background(colors.bgSurfaceRaised)
                                            .border(1.dp, colors.borderControl, RoundedCornerShape(8.dp))
                                            .clickable(
                                                role = Role.Button,
                                                onClickLabel = "Promote to $upper",
                                                onClick = { onChoosePromotion(code) },
                                            )
                                            .padding(10.dp),
                                    ) {
                                        if (res != null) {
                                            Image(
                                                painter = painterResource(id = res),
                                                contentDescription = "Promote to $upper",
                                                modifier = Modifier.size(40.dp),
                                            )
                                        }
                                        Text(upper, style = MaterialTheme.typography.labelMedium, color = colors.fgPrimary)
                                    }
                                }
                            }
                            TactileButton(label = "Cancel", onClick = onCancelPromotion)
                        }
                    }
                }
            }
        }

        if (showCaptureTray && bottomCaptures.isNotEmpty()) {
            CaptureTrayRow(codes = bottomCaptures)
        }

        if (showCoordinateInput) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                OutlinedTextField(
                    value = coordinateInput,
                    onValueChange = { onCoordinateInputChange(it.take(12)) },
                    singleLine = true,
                    label = {
                        Text(
                            text = "Move (SAN e.g. Nf3, e2e4, or e2)",
                            style = MaterialTheme.typography.bodyMedium,
                        )
                    },
                    modifier = Modifier.weight(1f),
                )
                TactileButton(
                    label = "Play",
                    primary = true,
                    onClick = onSubmitCoordinate,
                )
            }
        }
    }
}

@Composable
private fun CaptureTrayRow(codes: List<String>) {
    val colors = LocalParlorColors.current
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(6.dp))
            .background(colors.bgRecessed)
            .padding(horizontal = 8.dp, vertical = 4.dp),
        horizontalArrangement = Arrangement.spacedBy(4.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        codes.forEach { code ->
            val res = pieceDrawableRes(code)
            if (res != null) {
                Image(
                    painter = painterResource(id = res),
                    contentDescription = pieceAccessibilityLabel(code),
                    modifier = Modifier.size(20.dp),
                )
            }
        }
    }
}
