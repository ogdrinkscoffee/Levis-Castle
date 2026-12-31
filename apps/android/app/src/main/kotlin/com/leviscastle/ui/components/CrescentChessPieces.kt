package com.leviscastle.ui.components

import androidx.compose.foundation.Canvas
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import com.leviscastle.ui.theme.LocalParlorColors
import com.leviscastle.ui.theme.ParlorColors

private data class PieceVectorSpec(
    val bodies: List<Path>,
    val details: List<Path>,
)

private object CrescentPiecePaths {
    private fun parseAll(vararg paths: String): List<Path> =
        paths.map { PathParser().parsePathString(it).toPath() }

    val pawn = PieceVectorSpec(
        bodies = parseAll(
            "M 50 34 C 42 34 38 40 38 46 C 38 51 41 55 45 57 L 36 74 L 64 74 L 55 57 C 59 55 62 51 62 46 C 62 40 58 34 50 34 Z",
            "M 38 58 L 62 58 L 60 62 L 40 62 Z",
            "M 27 80 L 73 80 L 68 74 L 32 74 Z",
            "M 22 88 L 78 88 L 76 80 L 24 80 Z",
        ),
        details = parseAll(
            "M 45 41 C 43 43 43 47 45 49",
            "M 33 84 L 67 84",
        ),
    )

    val rook = PieceVectorSpec(
        bodies = parseAll(
            "M 28 28 L 36 28 L 36 35 L 44 35 L 44 28 L 56 28 L 56 35 L 64 35 L 64 28 L 72 28 L 72 41 L 64 47 L 64 74 L 36 74 L 36 47 L 28 41 Z",
            "M 33 46 L 67 46 L 66 50 L 34 50 Z",
            "M 27 80 L 73 80 L 68 74 L 32 74 Z",
            "M 22 88 L 78 88 L 76 80 L 24 80 Z",
        ),
        details = parseAll(
            "M 41 54 L 41 70",
            "M 31 84 L 69 84",
        ),
    )

    val knight = PieceVectorSpec(
        bodies = parseAll(
            "M 34 74 L 66 74 L 64 60 C 66 47 64 32 54 25 L 50 23 L 47 28 C 39 28 33 34 29 44 C 27 49 27 54 31 56 L 37 56 C 41 56 44 52 46 49 C 47 54 43 59 37 64 Z",
            "M 27 80 L 73 80 L 68 74 L 32 74 Z",
            "M 22 88 L 78 88 L 76 80 L 24 80 Z",
        ),
        details = parseAll(
            "M 52 33 C 58 39 59 51 58 67",
            "M 36 40 C 37 39 39 39 40 40",
            "M 31 84 L 69 84",
        ),
    )

    val bishop = PieceVectorSpec(
        bodies = parseAll(
            "M 50 18 C 46 18 44 21 44 24 C 44 26 45 27 46 28 C 37 33 34 42 36 50 C 37 54 40 57 43 58 L 35 74 L 65 74 L 57 58 C 60 57 63 54 64 50 C 66 42 63 33 54 28 C 55 27 56 26 56 24 C 56 21 54 18 50 18 Z",
            "M 37 58 L 63 58 L 61 62 L 39 62 Z",
            "M 27 80 L 73 80 L 68 74 L 32 74 Z",
            "M 22 88 L 78 88 L 76 80 L 24 80 Z",
        ),
        details = parseAll(
            "M 45 36 L 56 47",
            "M 44 43 L 44 52",
            "M 31 84 L 69 84",
        ),
    )

    val queen = PieceVectorSpec(
        bodies = parseAll(
            "M 24 26 L 34 42 L 39 20 L 45 40 L 50 14 L 55 40 L 61 20 L 66 42 L 76 26 L 68 58 L 64 74 L 36 74 L 32 58 Z",
            "M 33 58 L 67 58 L 65 62 L 35 62 Z",
            "M 27 80 L 73 80 L 68 74 L 32 74 Z",
            "M 22 88 L 78 88 L 76 80 L 24 80 Z",
        ),
        details = parseAll(
            "M 24 24 A 2.5 2.5 0 1 0 24.01 24",
            "M 39 18 A 2.5 2.5 0 1 0 39.01 18",
            "M 50 12 A 2.8 2.8 0 1 0 50.01 12",
            "M 61 18 A 2.5 2.5 0 1 0 61.01 18",
            "M 76 24 A 2.5 2.5 0 1 0 76.01 24",
            "M 31 84 L 69 84",
        ),
    )

    val king = PieceVectorSpec(
        bodies = parseAll(
            "M 40 10 A 11 11 0 1 0 60 10 A 8.2 8.2 0 1 1 40 10 Z",
            "M 44 23 L 56 23 L 56 28 L 44 28 Z",
            "M 50 27 C 37 27 29 36 29 48 C 29 53 31 57 35 59 L 35 74 L 65 74 L 65 59 C 69 57 71 53 71 48 C 71 36 63 27 50 27 Z",
            "M 33 58 L 67 58 L 65 62 L 35 62 Z",
            "M 27 80 L 73 80 L 68 74 L 32 74 Z",
            "M 22 88 L 78 88 L 76 80 L 24 80 Z",
        ),
        details = parseAll(
            "M 40 37 C 36 42 36 50 40 54",
            "M 50 32 L 50 54",
            "M 30 84 L 70 84",
        ),
    )

    fun specForRole(roleChar: Char): PieceVectorSpec? = when (roleChar.uppercaseChar()) {
        'P' -> pawn
        'R' -> rook
        'N' -> knight
        'B' -> bishop
        'Q' -> queen
        'K' -> king
        else -> null
    }
}

/**
 * Renders canonical crescent-finial 2D chess pieces with explicit theme-mapped colors
 * (zero cross finials, zero ColorFilter inversion hacks).
 */
@Composable
fun CrescentChessPiece(
    code: String,
    modifier: Modifier = Modifier,
    colors: ParlorColors = LocalParlorColors.current,
    contentDescription: String? = null,
) {
    if (code.length < 2) return
    val isWhite = code[0] == 'w' || code[0] == 'W'
    val spec = CrescentPiecePaths.specForRole(code[1]) ?: return

    val fill = if (isWhite) colors.pieceWhiteFill else colors.pieceBlackFill
    val stroke = if (isWhite) colors.pieceWhiteStroke else colors.pieceBlackStroke
    val detail = if (isWhite) colors.pieceWhiteDetail else colors.pieceBlackDetail
    val outlineStroke = Stroke(
        width = if (isWhite) 2.6f else 2.4f,
        cap = StrokeCap.Round,
        join = StrokeJoin.Round,
    )
    val detailStroke = Stroke(
        width = 2.0f,
        cap = StrokeCap.Round,
        join = StrokeJoin.Round,
    )

    val semanticModifier = if (contentDescription != null) {
        modifier.semantics { this.contentDescription = contentDescription }
    } else {
        modifier
    }

    Canvas(modifier = semanticModifier) {
        val uniformScale = size.minDimension / 100f
        if (uniformScale <= 0f) return@Canvas
        val offsetX = (size.width - size.minDimension) / 2f
        val offsetY = (size.height - size.minDimension) / 2f
        scale(
            scaleX = uniformScale,
            scaleY = uniformScale,
            pivot = androidx.compose.ui.geometry.Offset(offsetX, offsetY),
        ) {
            spec.bodies.forEach { path ->
                drawPath(path = path, color = fill)
                drawPath(path = path, color = stroke, style = outlineStroke)
            }
            spec.details.forEach { path ->
                drawPath(path = path, color = detail, style = detailStroke)
            }
        }
    }
}
