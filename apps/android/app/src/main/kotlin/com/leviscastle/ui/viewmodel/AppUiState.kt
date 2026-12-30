package com.leviscastle.ui.viewmodel

import com.leviscastle.data.core.CoreBotDescriptor
import com.leviscastle.data.core.CoreBoardSnapshot
import com.leviscastle.data.core.CoreEngineKind
import com.leviscastle.data.core.CoreGameOutcome
import com.leviscastle.data.core.CoreMoveTier
import com.leviscastle.data.core.CoreTimeControlKind
import com.leviscastle.data.core.PARLOR_BOTS
import com.leviscastle.data.db.GameEntity
import com.leviscastle.data.db.InstalledPackEntity
import com.leviscastle.data.db.OpeningProgressEntity
import com.leviscastle.data.db.PuzzleEntity
import com.leviscastle.data.repository.DashboardStats
import com.leviscastle.engine.Maia3PackState
import com.leviscastle.ui.components.WorkspaceUiState
import com.leviscastle.ui.components.initialShellBoard
import com.leviscastle.ui.theme.AnimationSpeed
import com.leviscastle.ui.theme.KingCueState
import com.leviscastle.ui.theme.MotionPreferences
import com.leviscastle.ui.theme.ParlorThemeMode

enum class AppRoute(val label: String) {
    Home("Home"),
    Play("Play"),
    Review("Review"),
    Puzzles("Puzzles"),
    Openings("Openings"),
    Editor("Editor"),
    History("History"),
    Stats("Stats"),
    Settings("Settings"),
}

enum class PickerTab(val label: String) {
    BotRoster("Bot Roster"),
    CustomElo("Custom Elo"),
}

enum class SideChoice(val label: String) {
    White("White"),
    Random("Random"),
    Black("Black"),
}

enum class MatchMode {
    Engine,
    PassAndPlay,
}

enum class LegalDocTab(val label: String) {
    Privacy("Privacy Policy"),
    Terms("Terms of Service"),
    License("AGPLv3 & Source"),
    ThirdParty("Third-Party Notices"),
}

data class RecordedMoveUi(
    val ply: Int,
    val uci: String,
    val san: String,
    val fenAfter: String,
    val piecesAfter: Map<String, String> = emptyMap(),
    val evalCp: Int? = null,
    val tier: CoreMoveTier? = null,
    val winProbAfter: Double? = null,
)

data class PendingPromotionUi(
    val from: String,
    val to: String,
)

data class ActiveMatchUiState(
    val gameId: String = "unsaved_session",
    val mode: MatchMode = MatchMode.PassAndPlay,
    val whiteLabel: String = "White",
    val blackLabel: String = "Black",
    val humanIsWhite: Boolean = true,
    val engineKind: CoreEngineKind? = null,
    val targetElo: Int? = null,
    val timeControl: CoreTimeControlKind = CoreTimeControlKind.BLITZ_5_0,
    val whiteClockMs: Long = 300_000L,
    val blackClockMs: Long = 300_000L,
    val clockActive: Boolean = false,
    val pieces: Map<String, String> = initialShellBoard(),
    val fen: String = START_FEN,
    val turnWhite: Boolean = true,
    val isCheck: Boolean = false,
    val isCheckmate: Boolean = false,
    val kingSquare: String? = null,
    val outcome: CoreGameOutcome = CoreGameOutcome.Ongoing,
    val legalMovesCount: Int = 20,
    val canClaimDraw: Boolean = false,
    val legalDestByOrigin: Map<String, List<String>> = emptyMap(),
    val moves: List<RecordedMoveUi> = emptyList(),
    val lastMove: Pair<String, String>? = null,
    val selectedSquare: String? = null,
    val premove: Pair<String, String>? = null,
    val pendingPromotion: PendingPromotionUi? = null,
    val statusOverride: String? = null,
    val reviewPlyIndex: Int? = null,
    val engineBusy: Boolean = false,
) {
    fun kingCue(): KingCueState = KingCueState(inCheck = isCheck, checkmated = isCheckmate)

    companion object {
        const val START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"
    }
}

data class ReviewUiState(
    val running: Boolean = false,
    val reviewedGameId: String? = null,
    val whiteAccuracyPct: Double? = null,
    val blackAccuracyPct: Double? = null,
    val selectedPly: Int = 0,
    val plies: List<RecordedMoveUi> = emptyList(),
    val errorBanner: String? = null,
)

data class PuzzleUiState(
    val activePuzzle: PuzzleEntity? = null,
    val pieces: Map<String, String> = emptyMap(),
    val boardFlipped: Boolean = false,
    val solutionStepIndex: Int = 0,
    val statusMessage: String = "Import a verified CC0 puzzle pack via SAF to begin training.",
    val totalLoaded: Int = 0,
)

data class OpeningUiState(
    val dueLines: List<OpeningProgressEntity> = emptyList(),
    val activeLineIndex: Int = 0,
    val lastReviewSummary: String? = null,
)

data class BoardEditorUiState(
    val fenInput: String = ActiveMatchUiState.START_FEN,
    val pieces: Map<String, String> = initialShellBoard(),
    val selectedPalettePiece: String? = "wQ",
    val validationError: String? = null,
    val validationOk: Boolean = true,
)

data class HistoryUiState(
    val items: List<GameEntity> = emptyList(),
    val hasMore: Boolean = false,
    val loading: Boolean = false,
)

data class WipeModalUiState(
    val visible: Boolean = false,
    val acknowledged: Boolean = false,
    val phraseInput: String = "",
    val error: String? = null,
)

data class QuickActionUiState(
    val visible: Boolean = false,
    val query: String = "",
)

sealed interface SafRequest {
    data object ImportPgn : SafRequest
    data object ImportContentPack : SafRequest
    data object ImportMaia3Weights : SafRequest
    data object ExportPgn : SafRequest
    data object ExportBundleJson : SafRequest
    data object ExportDiagnosticsJson : SafRequest
}

data class AppUiState(
    val route: AppRoute = AppRoute.Home,
    val themeMode: ParlorThemeMode = ParlorThemeMode.Dark,
    val animationSpeed: AnimationSpeed = AnimationSpeed.Normal,
    val osReducedMotion: Boolean = false,
    val lowBatteryMode: Boolean = false,
    val systemPowerSave: Boolean = false,
    val boardFlipped: Boolean = false,
    val zenMode: Boolean = false,
    val coordinateInput: String = "",
    val workspaceBanner: WorkspaceUiState = WorkspaceUiState.ModelLocked(
        "Maia-3 weights stay locked fail-closed until official upstream SHA-256 & license are verified in manifest.json.",
    ),
    val coreLinked: Boolean = false,
    val readOnlyNewerSchema: Boolean = false,
    val newerSchemaVersion: Int? = null,
    val quarantineRecoveryVisible: Boolean = false,
    val quarantineSummary: String? = null,
    val quarantineHasBackup: Boolean = false,
    val resumeCandidate: GameEntity? = null,
    val pickerTab: PickerTab = PickerTab.BotRoster,
    val selectedBotIndex: Int = 4, // Maren (1300)
    val humanLikeMaia3: Boolean = true,
    val customEloSlider: Int = 1400,
    val customMaxStrength: Boolean = false,
    val sideChoice: SideChoice = SideChoice.White,
    val timeControl: CoreTimeControlKind = CoreTimeControlKind.BLITZ_5_0,
    val hashMb: Int = 64,
    val threads: Int = 2,
    val activeMatch: ActiveMatchUiState = ActiveMatchUiState(),
    val review: ReviewUiState = ReviewUiState(),
    val puzzles: PuzzleUiState = PuzzleUiState(),
    val openings: OpeningUiState = OpeningUiState(),
    val editor: BoardEditorUiState = BoardEditorUiState(),
    val history: HistoryUiState = HistoryUiState(),
    val stats: DashboardStats = DashboardStats(),
    val installedPacks: List<InstalledPackEntity> = emptyList(),
    val maia3State: Maia3PackState = Maia3PackState.LockedManifest(
        statusCode = "BLOCKED_MANUAL_AWAITING_UPSTREAM_SHA256_AND_LICENSE",
        reason = "Maia-3 5m weights remain locked fail-closed.",
        expectedBytes = 22_550_022L,
    ),
    val legalDocTab: LegalDocTab = LegalDocTab.Privacy,
    val legalModalVisible: Boolean = false,
    val wipeModal: WipeModalUiState = WipeModalUiState(),
    val quickAction: QuickActionUiState = QuickActionUiState(),
    val toastMessage: String = "Parlor ready (local-only storage).",
    val talkBackAnnouncement: String = "",
    val pendingSafRequest: SafRequest? = null,
) {
    fun motionPreferences(): MotionPreferences = MotionPreferences(
        speed = animationSpeed,
        osReducedMotion = osReducedMotion,
        lowBatteryMode = lowBatteryMode || systemPowerSave,
    )

    fun selectedBot(): CoreBotDescriptor =
        PARLOR_BOTS[selectedBotIndex.coerceIn(0, PARLOR_BOTS.lastIndex)]
}
