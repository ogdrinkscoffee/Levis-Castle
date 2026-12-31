package com.leviscastle.ui.viewmodel

import android.app.Application
import android.net.Uri
import android.os.Bundle
import android.os.PowerManager
import android.util.Log
import androidx.lifecycle.AbstractSavedStateViewModelFactory
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import androidx.savedstate.SavedStateRegistryOwner
import com.leviscastle.data.core.ChessCoreClient
import com.leviscastle.data.core.CoreAppException
import com.leviscastle.data.core.CoreBoardSnapshot
import com.leviscastle.data.core.CoreConstants
import com.leviscastle.data.core.CoreEngineKind
import com.leviscastle.data.core.CoreGameOutcome
import com.leviscastle.data.core.CoreStrengthSelection
import com.leviscastle.data.core.CoreTimeControlKind
import com.leviscastle.data.core.PARLOR_BOTS
import com.leviscastle.data.core.UniFfiChessCoreClient
import com.leviscastle.data.db.DatabaseOpenResult
import com.leviscastle.data.db.GameEntity
import com.leviscastle.data.db.GameMoveEntity
import com.leviscastle.data.db.InstalledPackEntity
import com.leviscastle.data.db.PuzzleAttemptEntity
import com.leviscastle.data.db.StatsSnapshotEntity
import com.leviscastle.data.repository.DashboardStats
import com.leviscastle.data.repository.LevisCastleRepository
import com.leviscastle.data.repository.PersistedSettings
import com.leviscastle.data.saf.SafBundleManager
import com.leviscastle.engine.AndroidEngineConfig
import com.leviscastle.engine.EngineCoordinator
import com.leviscastle.engine.Maia3PackManager
import com.leviscastle.engine.Maia3PackState
import com.leviscastle.ui.components.WorkspaceUiState
import com.leviscastle.ui.components.initialShellBoard
import com.leviscastle.ui.theme.AnimationSpeed
import com.leviscastle.ui.theme.BoardPaletteChoice
import com.leviscastle.ui.theme.MotionPreferences
import com.leviscastle.ui.theme.ParlorThemeMode
import java.util.UUID
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

/**
 * Single UDF ViewModel for Levi's Castle Android (`M4b`).
 *
 * - Owns `ChessCoreClient` (`UniFFI`), `LevisCastleRepository` (`Dispatchers.IO`),
 *   `SafBundleManager`, `Maia3PackManager`, and `EngineCoordinator`.
 * - ZERO DAO/I/O inside Composables (`RULE-08`).
 * - ZERO fake game legality, puzzle data, opening data, or engine replies (`RULE-03`).
 * - Persists critical nav/picker state in `SavedStateHandle` across rotate/fold/recreation.
 */
class LevisCastleViewModel(
    application: Application,
    private val savedState: SavedStateHandle,
) : AndroidViewModel(application) {

    private val chessCore: ChessCoreClient = UniFfiChessCoreClient()
    private val repository = LevisCastleRepository(application)
    private val safManager = SafBundleManager(application, chessCore)
    private val maia3Manager = Maia3PackManager(application, safManager, AndroidEngineConfig())
    private val engineCoordinator = EngineCoordinator(
        chessCore = chessCore,
        maia3PackManager = maia3Manager,
        config = AndroidEngineConfig(),
        scope = viewModelScope,
    )

    private val clockMutex = Mutex()
    private var clockJob: Job? = null
    private var reviewJob: Job? = null
    private var coreSessionHandle: Long? = null

    private val _uiState = MutableStateFlow(restoreInitialState())
    val uiState: StateFlow<AppUiState> = _uiState.asStateFlow()

    init {
        bootstrap()
    }

    private fun restoreInitialState(): AppUiState {
        val route = AppRoute.entries.firstOrNull {
            it.name == savedState.get<String>(KEY_ROUTE)
        } ?: AppRoute.Home
        val flipped = savedState.get<Boolean>(KEY_FLIPPED) ?: false
        val zen = savedState.get<Boolean>(KEY_ZEN) ?: false
        val elo = (savedState.get<Int>(KEY_ELO) ?: 1400).coerceIn(
            CoreConstants.STOCKFISH_ELO_MIN,
            CoreConstants.STOCKFISH_ELO_MAX,
        )
        val humanLike = savedState.get<Boolean>(KEY_HUMAN_LIKE) ?: true
        val botIdx = (savedState.get<Int>(KEY_BOT_INDEX) ?: 4).coerceIn(0, PARLOR_BOTS.lastIndex)
        val pickerTab = PickerTab.entries.firstOrNull {
            it.name == savedState.get<String>(KEY_PICKER_TAB)
        } ?: PickerTab.BotRoster
        val timeControl = CoreTimeControlKind.entries.firstOrNull {
            it.name == savedState.get<String>(KEY_TIME_CONTROL)
        } ?: CoreTimeControlKind.BLITZ_5_0
        val editorFen = savedState.get<String>(KEY_EDITOR_FEN) ?: ActiveMatchUiState.START_FEN

        val appCtx = getApplication<Application>()
        val reducedOs = MotionPreferences.readsReducedFromSystem(appCtx)
        val powerSave = isSystemPowerSave(appCtx)

        return AppUiState(
            route = route,
            osReducedMotion = reducedOs,
            systemPowerSave = powerSave,
            boardFlipped = flipped,
            zenMode = zen,
            pickerTab = pickerTab,
            selectedBotIndex = botIdx,
            humanLikeMaia3 = humanLike,
            customEloSlider = elo,
            timeControl = timeControl,
            coreLinked = chessCore.isNativeCoreAvailable(),
            editor = BoardEditorUiState(fenInput = editorFen),
        )
    }

    private fun isSystemPowerSave(app: Application): Boolean {
        val pm = app.getSystemService(PowerManager::class.java)
        return pm?.isPowerSaveMode == true
    }

    private fun bootstrap() {
        viewModelScope.launch {
            val openResult = repository.openOrInspect()
            val maiaState = maia3Manager.inspectManifestAndWeights()
            when (openResult) {
                is DatabaseOpenResult.Quarantined -> {
                    _uiState.update {
                        it.copy(
                            maia3State = maiaState,
                            quarantineRecoveryVisible = true,
                            quarantineSummary = "Saved game data could not be read safely.",
                            quarantineHasBackup = openResult.hasBackup,
                            workspaceBanner = WorkspaceUiState.QuarantineRecovery(
                                "Saved game data could not be read safely.",
                            ),
                            toastMessage = "Saved game data needs attention. Choose Restore Backup or Start Fresh.",
                        )
                    }
                    return@launch
                }
                is DatabaseOpenResult.ReadOnlyNewerSchema -> {
                    _uiState.update {
                        it.copy(
                            maia3State = maiaState,
                            readOnlyNewerSchema = true,
                            newerSchemaVersion = openResult.onDiskVersion,
                            workspaceBanner = WorkspaceUiState.Error(
                                code = "NEWER_SCHEMA_READ_ONLY",
                                userMessage = "Saved data was created by a newer version of this app and opened read-only.",
                                traceId = "db-read-only",
                            ),
                        )
                    }
                }
                is DatabaseOpenResult.Ready -> {
                    _uiState.update {
                        it.copy(
                            maia3State = maiaState,
                            quarantineRecoveryVisible = false,
                            readOnlyNewerSchema = false,
                            workspaceBanner = bannerForStates(maiaState, chessCore.isNativeCoreAvailable()),
                        )
                    }
                }
            }
            refreshAllPersistedViews()
            initializeCoreSession(initialFen = null)
        }
    }

    private fun bannerForStates(maiaState: Maia3PackState, coreLinked: Boolean): WorkspaceUiState =
        when {
            !coreLinked -> WorkspaceUiState.Error(
                code = "CORE_UNIFFI_NOT_LINKED",
                userMessage = "Chess rules are unavailable right now.",
                traceId = "uniffi-boot",
            )
            maiaState is Maia3PackState.LockedManifest -> WorkspaceUiState.Ready
            maiaState is Maia3PackState.VerificationFailed -> WorkspaceUiState.Error(
                code = "MAIA3_SHA_MISMATCH",
                userMessage = "Maia-3 is unavailable right now.",
                traceId = "maia3-sha",
            )
            else -> WorkspaceUiState.Ready
        }

    private suspend fun refreshAllPersistedViews() {
        val settings = repository.loadSettings().getOrDefault(PersistedSettings())
        val stats = repository.loadDashboardStats().getOrDefault(DashboardStats())
        val ongoing = repository.findLatestOngoingGame().getOrNull()
        val firstHistory = repository.listHistoryPage(null, null, 50).getOrNull()
        val packs = repository.listInstalledPacks().getOrDefault(emptyList())
        val dueOpenings = repository.listDueOpenings(todayEpochDay()).getOrDefault(emptyList())
        val nextPuzzle = repository.nextPuzzleNear(stats.puzzleRating.toInt()).getOrNull()
        val maiaState = maia3Manager.inspectManifestAndWeights()

        _uiState.update { state ->
            state.copy(
                themeMode = ParlorThemeMode.fromStorageKey(settings.themeMode),
                boardPalette = BoardPaletteChoice.fromStorageKey(settings.boardPalette),
                animationSpeed = AnimationSpeed.entries.firstOrNull { it.name == settings.animationSpeed }
                    ?: AnimationSpeed.Normal,
                lowBatteryMode = settings.lowBatteryMode,
                hashMb = settings.hashMb,
                threads = settings.threads,
                humanLikeMaia3 = settings.humanLikeMaia3,
                customEloSlider = settings.targetElo,
                stats = stats,
                resumeCandidate = ongoing,
                history = HistoryUiState(
                    items = firstHistory?.items.orEmpty(),
                    hasMore = firstHistory?.hasMore ?: false,
                ),
                installedPacks = packs,
                openings = OpeningUiState(dueLines = dueOpenings),
                puzzles = state.puzzles.copy(
                    activePuzzle = nextPuzzle,
                    totalLoaded = stats.puzzlesLoaded,
                    statusMessage = if (nextPuzzle == null) {
                        "No puzzles imported yet. Import a puzzle pack to begin."
                    } else {
                        "Puzzle rating ${nextPuzzle.rating} ready."
                    },
                ),
                maia3State = maiaState,
            )
        }
    }

    private fun initializeCoreSession(initialFen: String?): Boolean {
        coreSessionHandle?.let { old -> chessCore.releaseSession(old) }
        coreSessionHandle = null
        val created = chessCore.createSession(initialFen)
        return created.fold(
            onSuccess = { handle ->
                coreSessionHandle = handle
                val snapRes = chessCore.snapshotSession(handle)
                snapRes.onSuccess { snap -> applySnapshotToActiveMatch(snap) }
                true
            },
            onFailure = { err ->
                val appErr = err as? CoreAppException
                _uiState.update {
                    it.copy(
                        toastMessage = appErr?.userMessage ?: "Couldn't start this game right now.",
                    )
                }
                false
            },
        )
    }

    private fun applySnapshotToActiveMatch(snapshot: CoreBoardSnapshot) {
        val groupedDests = snapshot.legalMoves.groupBy { it.from }.mapValues { (_, list) ->
            list.map { it.to }.distinct()
        }
        _uiState.update { state ->
            state.copy(
                activeMatch = state.activeMatch.copy(
                    pieces = snapshot.pieces,
                    fen = snapshot.fen,
                    turnWhite = snapshot.turnWhite,
                    isCheck = snapshot.isCheck,
                    isCheckmate = snapshot.isCheckmate,
                    kingSquare = snapshot.kingSquare,
                    outcome = snapshot.outcome,
                    legalMovesCount = snapshot.legalMoves.size,
                    canClaimDraw = snapshot.canClaimDraw,
                    legalDestByOrigin = groupedDests,
                ),
            )
        }
    }

    // -------------------------------------------------------------------------
    // Navigation, Theme, Motion, Zen, Quick-Action Sheet & Hardware Keys
    // -------------------------------------------------------------------------

    fun navigate(route: AppRoute) {
        savedState[KEY_ROUTE] = route.name
        _uiState.update { it.copy(route = route, zenMode = if (route != AppRoute.Play) false else it.zenMode) }
        savedState[KEY_ZEN] = _uiState.value.zenMode
    }

    /** Predictive Back hierarchy: Modals -> Zen Mode -> Non-Home Route -> allow activity exit. */
    fun handleSystemBack(): Boolean {
        val s = _uiState.value
        return when {
            s.quickAction.visible -> {
                toggleQuickAction(false)
                true
            }
            s.wipeModal.visible -> {
                dismissWipeModal()
                true
            }
            s.legalModalVisible -> {
                dismissLegalModal()
                true
            }
            s.activeMatch.pendingPromotion != null -> {
                cancelPromotion()
                true
            }
            s.zenMode -> {
                toggleZenMode()
                true
            }
            s.route != AppRoute.Home -> {
                navigate(AppRoute.Home)
                setToast("Returned to Home.")
                true
            }
            else -> false
        }
    }

    fun toggleTheme() {
        val next = _uiState.value.themeMode.toggle()
        selectTheme(next)
    }

    fun selectTheme(mode: ParlorThemeMode) {
        _uiState.update { it.copy(themeMode = mode, toastMessage = "Theme switched to ${mode.displayName}.") }
        persistCurrentSettings()
    }

    fun selectBoardPalette(choice: BoardPaletteChoice) {
        _uiState.update { it.copy(boardPalette = choice, toastMessage = "Board palette: ${choice.displayName}.") }
        persistCurrentSettings()
    }

    fun cycleAnimationSpeed() {
        val next = when (_uiState.value.animationSpeed) {
            AnimationSpeed.Normal -> AnimationSpeed.Fast
            AnimationSpeed.Fast -> AnimationSpeed.Instant
            AnimationSpeed.Instant -> AnimationSpeed.Normal
        }
        _uiState.update { it.copy(animationSpeed = next, toastMessage = "Animation speed: ${next.name}.") }
        persistCurrentSettings()
    }

    fun toggleLowBatteryMode() {
        val next = !_uiState.value.lowBatteryMode
        _uiState.update {
            it.copy(
                lowBatteryMode = next,
                toastMessage = if (next) "Low Battery Mode enabled (static motion)." else "Low Battery Mode off.",
            )
        }
        persistCurrentSettings()
    }

    fun refreshSystemMotionFlags() {
        val app = getApplication<Application>()
        _uiState.update {
            it.copy(
                osReducedMotion = MotionPreferences.readsReducedFromSystem(app),
                systemPowerSave = isSystemPowerSave(app),
            )
        }
    }

    fun toggleBoardFlip() {
        val next = !_uiState.value.boardFlipped
        savedState[KEY_FLIPPED] = next
        _uiState.update {
            it.copy(
                boardFlipped = next,
                toastMessage = if (next) "Black pieces oriented at bottom." else "White pieces oriented at bottom.",
            )
        }
    }

    fun toggleZenMode() {
        val next = !_uiState.value.zenMode
        savedState[KEY_ZEN] = next
        _uiState.update {
            it.copy(
                zenMode = next,
                toastMessage = if (next) "Zen Mode enabled (Esc or Back to exit)." else "Zen Mode exited.",
            )
        }
    }

    fun toggleQuickAction(show: Boolean? = null) {
        val target = show ?: !_uiState.value.quickAction.visible
        _uiState.update { it.copy(quickAction = QuickActionUiState(visible = target, query = "")) }
    }

    fun updateQuickActionQuery(query: String) {
        _uiState.update { it.copy(quickAction = it.quickAction.copy(query = query.take(64))) }
    }

    fun dismissBanner() {
        _uiState.update { it.copy(workspaceBanner = WorkspaceUiState.Ready, toastMessage = "Notice dismissed.") }
    }

    fun retryStatusChecks() {
        viewModelScope.launch {
            refreshSystemMotionFlags()
            val maia = maia3Manager.inspectManifestAndWeights()
            _uiState.update {
                it.copy(
                    maia3State = maia,
                    coreLinked = chessCore.isNativeCoreAvailable(),
                    workspaceBanner = bannerForStates(maia, chessCore.isNativeCoreAvailable()),
                    toastMessage = "Status refreshed.",
                )
            }
        }
    }

    // -------------------------------------------------------------------------
    // Merged Engine Picker & Match Startup
    // -------------------------------------------------------------------------

    fun selectPickerTab(tab: PickerTab) {
        savedState[KEY_PICKER_TAB] = tab.name
        _uiState.update { it.copy(pickerTab = tab) }
    }

    fun selectBotIndex(index: Int) {
        val clamped = index.coerceIn(0, PARLOR_BOTS.lastIndex)
        savedState[KEY_BOT_INDEX] = clamped
        val bot = PARLOR_BOTS[clamped]
        _uiState.update {
            it.copy(
                selectedBotIndex = clamped,
                toastMessage = "Selected ${bot.name} (${bot.elo}).",
            )
        }
    }

    fun setHumanLikeMaia3(enabled: Boolean) {
        savedState[KEY_HUMAN_LIKE] = enabled
        val clampedElo = if (enabled) {
            CoreConstants.clampMaia3Elo(_uiState.value.customEloSlider)
        } else {
            CoreConstants.clampStockfishElo(_uiState.value.customEloSlider)
        }
        savedState[KEY_ELO] = clampedElo
        _uiState.update {
            it.copy(
                humanLikeMaia3 = enabled,
                customEloSlider = clampedElo,
                customMaxStrength = if (enabled) false else it.customMaxStrength,
                toastMessage = if (enabled) "Human-style (Maia-3) active: 600–2600 Elo." else "Stockfish mode active: 250–3190 + Max.",
            )
        }
        persistCurrentSettings()
    }

    fun setCustomElo(elo: Int) {
        val s = _uiState.value
        val clamped = if (s.humanLikeMaia3) {
            CoreConstants.clampMaia3Elo(elo)
        } else {
            CoreConstants.clampStockfishElo(elo)
        }
        savedState[KEY_ELO] = clamped
        _uiState.update { it.copy(customEloSlider = clamped, customMaxStrength = false) }
        persistCurrentSettings()
    }

    fun setCustomMaxStrength(enabled: Boolean) {
        if (_uiState.value.humanLikeMaia3 && enabled) {
            setToast("Turn off Human-style (Maia-3) to select Max strength.")
            return
        }
        _uiState.update {
            it.copy(
                customMaxStrength = enabled,
                toastMessage = if (enabled) "Stockfish Max strength selected." else "Numeric Elo slider active.",
            )
        }
    }

    fun setSideChoice(choice: SideChoice) {
        _uiState.update { it.copy(sideChoice = choice) }
    }

    fun setTimeControl(tc: CoreTimeControlKind) {
        savedState[KEY_TIME_CONTROL] = tc.name
        _uiState.update { it.copy(timeControl = tc, toastMessage = "Time control: ${tc.label}.") }
    }

    fun startEngineMatch(initialFen: String? = null) {
        val s = _uiState.value
        val (engine, targetElo, isMax, oppName) = when (s.pickerTab) {
            PickerTab.BotRoster -> {
                val bot = s.selectedBot()
                Quad(bot.engine, bot.elo, bot.engine == CoreEngineKind.STOCKFISH19 && bot.elo >= CoreConstants.STOCKFISH_ELO_MAX, "${bot.name} (${bot.elo})")
            }
            PickerTab.CustomElo -> {
                val eng = if (s.humanLikeMaia3) CoreEngineKind.MAIA3 else CoreEngineKind.STOCKFISH19
                val label = if (!s.humanLikeMaia3 && s.customMaxStrength) {
                    "Stockfish 19 (Max)"
                } else {
                    "${if (eng == CoreEngineKind.MAIA3) "Maia-3" else "Stockfish 19"} (${s.customEloSlider})"
                }
                Quad(eng, s.customEloSlider, s.customMaxStrength, label)
            }
        }

        val humanIsWhite = when (s.sideChoice) {
            SideChoice.White -> true
            SideChoice.Black -> false
            SideChoice.Random -> (System.nanoTime() and 1L) == 0L
        }
        val baseMs = s.timeControl.defaultBaseMs
        val newGameId = "game_${UUID.randomUUID()}"

        clockJob?.cancel()
        val ok = initializeCoreSession(initialFen)
        savedState[KEY_FLIPPED] = !humanIsWhite
        _uiState.update {
            it.copy(
                route = AppRoute.Play,
                boardFlipped = !humanIsWhite,
                activeMatch = ActiveMatchUiState(
                    gameId = newGameId,
                    mode = MatchMode.Engine,
                    whiteLabel = if (humanIsWhite) "You" else oppName,
                    blackLabel = if (humanIsWhite) oppName else "You",
                    humanIsWhite = humanIsWhite,
                    engineKind = engine,
                    targetElo = if (isMax) null else targetElo,
                    timeControl = s.timeControl,
                    whiteClockMs = baseMs,
                    blackClockMs = baseMs,
                    clockActive = s.timeControl != CoreTimeControlKind.UNTIMED,
                    fen = initialFen ?: ActiveMatchUiState.START_FEN,
                ),
                toastMessage = if (ok) "Started match vs $oppName." else "Couldn't start move validation right now.",
            )
        }
        savedState[KEY_ROUTE] = AppRoute.Play.name
        if (s.timeControl != CoreTimeControlKind.UNTIMED && ok) {
            startClockTicker()
        }
        if (ok && !humanIsWhite) {
            triggerEngineReply()
        }
    }

    fun startPassAndPlayMatch(initialFen: String? = null) {
        val s = _uiState.value
        val baseMs = s.timeControl.defaultBaseMs
        val newGameId = "game_${UUID.randomUUID()}"
        clockJob?.cancel()
        val ok = initializeCoreSession(initialFen)
        savedState[KEY_FLIPPED] = false
        _uiState.update {
            it.copy(
                route = AppRoute.Play,
                boardFlipped = false,
                activeMatch = ActiveMatchUiState(
                    gameId = newGameId,
                    mode = MatchMode.PassAndPlay,
                    whiteLabel = "Player 1 (White)",
                    blackLabel = "Player 2 (Black)",
                    humanIsWhite = true,
                    engineKind = null,
                    targetElo = null,
                    timeControl = s.timeControl,
                    whiteClockMs = baseMs,
                    blackClockMs = baseMs,
                    clockActive = s.timeControl != CoreTimeControlKind.UNTIMED,
                    fen = initialFen ?: ActiveMatchUiState.START_FEN,
                ),
                toastMessage = if (ok) "Pass & Play match started." else "Couldn't start move validation right now.",
            )
        }
        savedState[KEY_ROUTE] = AppRoute.Play.name
        if (s.timeControl != CoreTimeControlKind.UNTIMED && ok) {
            startClockTicker()
        }
    }

    fun resumeOngoingGame() {
        val ongoing = _uiState.value.resumeCandidate ?: run {
            setToast("No unfinished saved game found.")
            return
        }
        viewModelScope.launch {
            val loaded = repository.loadGameWithMoves(ongoing.id)
            loaded.fold(
                onSuccess = { (game, moveEntities) ->
                    val ok = initializeCoreSession(game.initialFen.ifBlank { null })
                    if (ok) {
                        val handle = coreSessionHandle
                        if (handle != null) {
                            moveEntities.forEach { mv ->
                                chessCore.applyMove(handle, mv.uci)
                            }
                            chessCore.snapshotSession(handle).onSuccess { applySnapshotToActiveMatch(it) }
                        }
                    }
                    val restoredMoves = moveEntities.map {
                        RecordedMoveUi(
                            ply = it.ply,
                            uci = it.uci,
                            san = it.san,
                            fenAfter = game.finalFen,
                            evalCp = it.evalCp,
                        )
                    }
                    val tc = CoreTimeControlKind.entries.firstOrNull { it.label == game.timeControl }
                        ?: CoreTimeControlKind.UNTIMED
                    val engKind = when (game.engineKind) {
                        "Maia3" -> CoreEngineKind.MAIA3
                        "Stockfish19" -> CoreEngineKind.STOCKFISH19
                        else -> null
                    }
                    _uiState.update {
                        it.copy(
                            route = AppRoute.Play,
                            activeMatch = it.activeMatch.copy(
                                gameId = game.id,
                                mode = if (engKind != null) MatchMode.Engine else MatchMode.PassAndPlay,
                                whiteLabel = game.whiteLabel,
                                blackLabel = game.blackLabel,
                                engineKind = engKind,
                                targetElo = game.targetElo?.toInt(),
                                timeControl = tc,
                                moves = restoredMoves,
                            ),
                            toastMessage = "Resumed ${game.whiteLabel} vs ${game.blackLabel}.",
                        )
                    }
                },
                onFailure = { err -> setToast(err.message ?: "Could not load saved game.") },
            )
        }
    }

    // -------------------------------------------------------------------------
    // Live Gameplay, Premoves, Promotion, Coordinate Moves & Clocks
    // -------------------------------------------------------------------------

    fun onCoordinateInputChange(value: String) {
        _uiState.update { it.copy(coordinateInput = value.take(12)) }
    }

    fun submitCoordinateMove() {
        val raw = _uiState.value.coordinateInput.trim()
        if (raw.isEmpty()) {
            setToast("Enter a move (e.g. Nf3 or e2e4), or a square (e2).")
            return
        }
        val handle = coreSessionHandle
        if (handle == null) {
            setToast("Couldn't play that move right now.")
            return
        }
        if (raw.length == 2 && raw[0] in 'a'..'h' && raw[1] in '1'..'8') {
            onSquareTap(raw.lowercase())
            _uiState.update { it.copy(coordinateInput = "") }
            return
        }
        attemptPlayMoveString(raw)
        _uiState.update { it.copy(coordinateInput = "") }
    }

    fun onSquareTap(sq: String) {
        val match = _uiState.value.activeMatch
        if (match.outcome != CoreGameOutcome.Ongoing || match.reviewPlyIndex != null) return

        // Premove queueing when waiting on AI turn.
        if (match.mode == MatchMode.Engine && match.turnWhite != match.humanIsWhite) {
            val origin = match.selectedSquare
            if (origin == null) {
                if (match.pieces.containsKey(sq)) {
                    _uiState.update { it.copy(activeMatch = it.activeMatch.copy(selectedSquare = sq)) }
                }
            } else if (origin == sq) {
                _uiState.update { it.copy(activeMatch = it.activeMatch.copy(selectedSquare = null)) }
            } else {
                _uiState.update {
                    it.copy(
                        activeMatch = it.activeMatch.copy(
                            selectedSquare = null,
                            premove = origin to sq,
                        ),
                        toastMessage = "Queued premove $origin -> $sq.",
                    )
                }
            }
            return
        }

        val origin = match.selectedSquare
        if (origin != null && origin != sq) {
            val legalTargets = match.legalDestByOrigin[origin].orEmpty()
            if (legalTargets.contains(sq)) {
                val pieceCode = match.pieces[origin]
                val needsPromo = (pieceCode == "wP" && sq.endsWith("8")) ||
                    (pieceCode == "bP" && sq.endsWith("1"))
                if (needsPromo) {
                    _uiState.update {
                        it.copy(
                            activeMatch = it.activeMatch.copy(
                                selectedSquare = null,
                                pendingPromotion = PendingPromotionUi(from = origin, to = sq),
                            ),
                        )
                    }
                } else {
                    attemptPlayMoveString("$origin$sq")
                }
                return
            }
        }

        val nextSelected = if (origin == sq) null else if (match.pieces.containsKey(sq)) sq else null
        _uiState.update { it.copy(activeMatch = it.activeMatch.copy(selectedSquare = nextSelected)) }
    }

    fun choosePromotion(promoChar: String) {
        val pending = _uiState.value.activeMatch.pendingPromotion ?: return
        _uiState.update { it.copy(activeMatch = it.activeMatch.copy(pendingPromotion = null)) }
        attemptPlayMoveString("${pending.from}${pending.to}${promoChar.lowercase()}")
    }

    fun cancelPromotion() {
        _uiState.update { it.copy(activeMatch = it.activeMatch.copy(pendingPromotion = null)) }
    }

    fun clearPremove() {
        _uiState.update {
            it.copy(
                activeMatch = it.activeMatch.copy(premove = null),
                toastMessage = "Premove cleared.",
            )
        }
    }

    private fun attemptPlayMoveString(moveInput: String) {
        val handle = coreSessionHandle ?: run {
            setToast("Couldn't play that move right now.")
            return
        }
        val prevMatch = _uiState.value.activeMatch
        val res = chessCore.applyMove(handle, moveInput)
        res.fold(
            onSuccess = { step ->
                val fromSq = step.uci.take(2)
                val toSq = step.uci.drop(2).take(2)
                val updatedMoves = prevMatch.moves + RecordedMoveUi(
                    ply = prevMatch.moves.size + 1,
                    uci = step.uci,
                    san = step.san,
                    fenAfter = step.snapshot.fen,
                    piecesAfter = step.snapshot.pieces,
                )
                applySnapshotToActiveMatch(step.snapshot)
                _uiState.update { s ->
                    val announcement = buildMoveAnnouncement(step.san, step.snapshot)
                    s.copy(
                        activeMatch = s.activeMatch.copy(
                            moves = updatedMoves,
                            lastMove = fromSq to toSq,
                            selectedSquare = null,
                        ),
                        toastMessage = "Played ${step.san}.",
                        talkBackAnnouncement = announcement,
                    )
                }
                persistActiveGame()

                val matchNow = _uiState.value.activeMatch
                if (matchNow.outcome != CoreGameOutcome.Ongoing) {
                    clockJob?.cancel()
                } else if (matchNow.mode == MatchMode.Engine && matchNow.turnWhite != matchNow.humanIsWhite) {
                    triggerEngineReply()
                } else if (matchNow.mode == MatchMode.Engine && matchNow.turnWhite == matchNow.humanIsWhite) {
                    val queued = matchNow.premove
                    if (queued != null) {
                        clearPremove()
                        attemptPlayMoveString("${queued.first}${queued.second}")
                    }
                }
            },
            onFailure = { err ->
                setToast(err.message ?: "Illegal or unrecognized move.")
            },
        )
    }

    fun triggerEngineReply() {
        val match = _uiState.value.activeMatch
        val engine = match.engineKind ?: return
        if (match.outcome != CoreGameOutcome.Ongoing || match.engineBusy) return

        val strength = when {
            match.targetElo != null -> CoreStrengthSelection.Elo(match.targetElo)
            else -> CoreStrengthSelection.Max
        }
        _uiState.update { it.copy(activeMatch = it.activeMatch.copy(engineBusy = true)) }

        viewModelScope.launch {
            val res = engineCoordinator.requestEngineMove(
                fen = match.fen,
                engine = engine,
                strength = strength,
                hashMb = _uiState.value.hashMb,
                threads = _uiState.value.threads,
            )
            _uiState.update { it.copy(activeMatch = it.activeMatch.copy(engineBusy = false)) }
            res.fold(
                onSuccess = { out -> attemptPlayMoveString(out.bestMoveUci) },
                onFailure = { err ->
                    Log.e("LevisCastle", "Opponent move failed", err)
                    setToast("Couldn't make a move right now.")
                },
            )
        }
    }

    fun undoMove() {
        val handle = coreSessionHandle ?: run {
            setToast("Couldn't undo that move right now.")
            return
        }
        chessCore.undoMove(handle).fold(
            onSuccess = { snap ->
                applySnapshotToActiveMatch(snap)
                _uiState.update { s ->
                    val nextMoves = s.activeMatch.moves.dropLast(1)
                    val lastPair = nextMoves.lastOrNull()?.let { it.uci.take(2) to it.uci.drop(2).take(2) }
                    s.copy(
                        activeMatch = s.activeMatch.copy(
                            moves = nextMoves,
                            lastMove = lastPair,
                            statusOverride = null,
                        ),
                        toastMessage = "Undid last move.",
                    )
                }
                persistActiveGame()
            },
            onFailure = { err -> setToast(err.message ?: "No moves to take back.") },
        )
    }

    fun claimDraw() {
        val handle = coreSessionHandle ?: return
        chessCore.claimDraw(handle).fold(
            onSuccess = { outcome ->
                clockJob?.cancel()
                _uiState.update {
                    it.copy(
                        activeMatch = it.activeMatch.copy(
                            outcome = outcome,
                            statusOverride = "Draw claimed.",
                        ),
                        toastMessage = "Draw claimed.",
                    )
                }
                persistActiveGame()
            },
            onFailure = { err -> setToast(err.message ?: "Draw is not currently claimable.") },
        )
    }

    fun resignGame() {
        clockJob?.cancel()
        val match = _uiState.value.activeMatch
        val winnerWhite = !match.turnWhite
        _uiState.update {
            it.copy(
                activeMatch = it.activeMatch.copy(
                    outcome = CoreGameOutcome.Checkmate(winnerWhite),
                    statusOverride = if (winnerWhite) "White won by resignation." else "Black won by resignation.",
                ),
                toastMessage = "Game resigned.",
            )
        }
        persistActiveGame()
    }

    private fun startClockTicker() {
        clockJob?.cancel()
        clockJob = viewModelScope.launch {
            while (isActive) {
                delay(1000L)
                clockMutex.withLock {
                    val m = _uiState.value.activeMatch
                    if (!m.clockActive || m.outcome != CoreGameOutcome.Ongoing || m.timeControl == CoreTimeControlKind.UNTIMED) {
                        return@launch
                    }
                    val stepRes = chessCore.stepClock(
                        whiteMs = m.whiteClockMs,
                        blackMs = m.blackClockMs,
                        activeWhite = m.turnWhite,
                        elapsedMs = 1000L,
                        kind = m.timeControl,
                        incrementMs = 0L,
                    )
                    stepRes.onSuccess { clk ->
                        if (clk.flaggedSide != null) {
                            val flaggingWhite = clk.flaggedSide == "WHITE"
                            val flagOutcome = chessCore.evaluateFlagDraw(m.fen, flaggingWhite)
                                .getOrDefault(CoreGameOutcome.Checkmate(winnerWhite = !flaggingWhite))
                            val label = when (flagOutcome) {
                                is CoreGameOutcome.Draw -> "Time expired — Draw."
                                is CoreGameOutcome.Checkmate -> if (flagOutcome.winnerWhite) {
                                    "Black flagged — White wins on time."
                                } else {
                                    "White flagged — Black wins on time."
                                }
                                CoreGameOutcome.Ongoing -> "Time expired."
                            }
                            _uiState.update {
                                it.copy(
                                    activeMatch = it.activeMatch.copy(
                                        whiteClockMs = clk.whiteMs,
                                        blackClockMs = clk.blackMs,
                                        outcome = flagOutcome,
                                        statusOverride = label,
                                    ),
                                    toastMessage = label,
                                )
                            }
                            persistActiveGame()
                            return@launch
                        } else {
                            _uiState.update {
                                it.copy(
                                    activeMatch = it.activeMatch.copy(
                                        whiteClockMs = clk.whiteMs,
                                        blackClockMs = clk.blackMs,
                                    ),
                                )
                            }
                        }
                    }
                }
            }
        }
    }

    private fun persistActiveGame() {
        val m = _uiState.value.activeMatch
        if (_uiState.value.readOnlyNewerSchema || _uiState.value.quarantineRecoveryVisible) return
        viewModelScope.launch {
            val resultStr = when (m.outcome) {
                CoreGameOutcome.Ongoing -> "*"
                is CoreGameOutcome.Checkmate -> if (m.outcome.winnerWhite) "1-0" else "0-1"
                is CoreGameOutcome.Draw -> "1/2-1/2"
            }
            val pgn = chessCore.exportPgn(
                initialFen = ActiveMatchUiState.START_FEN,
                movesUci = m.moves.map { it.uci },
                whiteLabel = m.whiteLabel,
                blackLabel = m.blackLabel,
                result = resultStr,
            ).getOrDefault(m.moves.joinToString(" ") { it.san })

            val now = System.currentTimeMillis()
            val entity = GameEntity(
                id = m.gameId,
                whiteLabel = m.whiteLabel,
                blackLabel = m.blackLabel,
                engineKind = m.engineKind?.wireId,
                targetElo = m.targetElo?.toLong(),
                result = resultStr,
                termination = m.statusOverride ?: when (m.outcome) {
                    CoreGameOutcome.Ongoing -> "InProgress"
                    is CoreGameOutcome.Checkmate -> "Checkmate"
                    is CoreGameOutcome.Draw -> m.outcome.reason
                },
                timeControl = m.timeControl.label,
                initialFen = ActiveMatchUiState.START_FEN,
                finalFen = m.fen,
                pgnText = pgn,
                playedAt = now,
                createdAt = now,
            )
            val moveRows = m.moves.map { mv ->
                GameMoveEntity(
                    gameId = m.gameId,
                    ply = mv.ply,
                    uci = mv.uci,
                    san = mv.san,
                    evalCp = mv.evalCp,
                    moveTier = mv.tier?.name,
                    clockMsLeft = if (mv.ply % 2 == 1) m.whiteClockMs else m.blackClockMs,
                )
            }
            repository.saveGameWithMoves(entity, moveRows)
            refreshAllPersistedViews()
        }
    }

    // -------------------------------------------------------------------------
    // Post-Game Review (Cancelable SF19 Worker + 9-Tier Move Classification)
    // -------------------------------------------------------------------------

    fun runPostGameReview() {
        val m = _uiState.value.activeMatch
        if (m.moves.isEmpty()) {
            setToast("Play or load a game before running Review.")
            return
        }
        reviewJob?.cancel()
        _uiState.update {
            it.copy(
                review = ReviewUiState(
                    running = true,
                    reviewedGameId = m.gameId,
                    plies = m.moves,
                    errorBanner = null,
                ),
                toastMessage = "Starting post-game review...",
            )
        }
        reviewJob = viewModelScope.launch {
            val fensBefore = listOf(ActiveMatchUiState.START_FEN) + m.moves.dropLast(1).map { it.fenAfter }
            val pairs = m.moves.map { it.uci to it.san }
            val res = engineCoordinator.reviewMovesWithStockfish(
                fensAfterEachPly = pairs,
                positionFensBeforeEachPly = fensBefore,
                hashMb = _uiState.value.hashMb,
                threads = _uiState.value.threads,
            ) { progress ->
                _uiState.update { s ->
                    val updated = s.review.plies.map { row ->
                        if (row.ply == progress.ply) {
                            row.copy(
                                evalCp = progress.evalCp,
                                tier = progress.classification.tier,
                                winProbAfter = progress.classification.winProbAfter,
                            )
                        } else {
                            row
                        }
                    }
                    s.copy(review = s.review.copy(plies = updated))
                }
            }
            res.fold(
                onSuccess = { finished ->
                    val wLoss = finished.filter { it.ply % 2 == 1 }.map { it.classification.winProbLoss }
                    val bLoss = finished.filter { it.ply % 2 == 0 }.map { it.classification.winProbLoss }
                    val wAcc = if (wLoss.isEmpty()) 100.0 else (100.0 * (1.0 - wLoss.average())).coerceIn(0.0, 100.0)
                    val bAcc = if (bLoss.isEmpty()) 100.0 else (100.0 * (1.0 - bLoss.average())).coerceIn(0.0, 100.0)
                    _uiState.update {
                        it.copy(
                            review = it.review.copy(
                                running = false,
                                whiteAccuracyPct = wAcc,
                                blackAccuracyPct = bAcc,
                            ),
                            toastMessage = "Post-game review finished.",
                        )
                    }
                },
                onFailure = { err ->
                    Log.e("LevisCastle", "Review failed", err)
                    val msg = "Couldn't finish reviewing this game right now."
                    _uiState.update {
                        it.copy(
                            review = it.review.copy(running = false, errorBanner = msg),
                            toastMessage = msg,
                        )
                    }
                },
            )
        }
    }

    fun cancelPostGameReview() {
        reviewJob?.cancel()
        engineCoordinator.cancelActiveSearch()
        _uiState.update {
            it.copy(
                review = it.review.copy(running = false),
                toastMessage = "Post-game review cancelled.",
            )
        }
    }

    fun selectReviewPly(ply: Int) {
        val maxPly = _uiState.value.review.plies.size
        _uiState.update { it.copy(review = it.review.copy(selectedPly = ply.coerceIn(0, maxPly))) }
    }

    // -------------------------------------------------------------------------
    // Puzzles (Glicko-2 + Streak), Openings (SM-2), Board Editor & History
    // -------------------------------------------------------------------------

    fun submitPuzzleMoveAttempt(candidateUci: String) {
        val pState = _uiState.value.puzzles
        val puzzle = pState.activePuzzle ?: run {
            setToast("Import a puzzle pack first.")
            return
        }
        val expectedMoves = puzzle.solutionUci.trim().split(Regex("\\s+")).filter { it.isNotEmpty() }
        val expected = expectedMoves.getOrNull(pState.solutionStepIndex) ?: return
        val solvedMove = candidateUci.trim().equals(expected, ignoreCase = true)
        val finished = solvedMove && (pState.solutionStepIndex + 1 >= expectedMoves.size)

        if (solvedMove && !finished) {
            _uiState.update {
                it.copy(
                    puzzles = it.puzzles.copy(
                        solutionStepIndex = it.solutionStepIndex + 1,
                        statusMessage = "Good move! Find the follow-up.",
                    ),
                )
            }
            return
        }

        viewModelScope.launch {
            val stats = _uiState.value.stats
            val glicko = chessCore.updateGlicko2(
                rating = stats.puzzleRating,
                rd = stats.puzzleRd,
                volatility = stats.puzzleVolatility,
                opponentRating = puzzle.rating.toDouble(),
                score = if (solvedMove) 1.0 else 0.0,
            )
            glicko.fold(
                onSuccess = { nextGlicko ->
                    val nextStreak = if (solvedMove) stats.currentStreak + 1 else 0
                    val longest = maxOf(stats.longestStreak, nextStreak)
                    val now = System.currentTimeMillis()
                    repository.recordPuzzleAttempt(
                        attempt = PuzzleAttemptEntity(
                            id = "att_${UUID.randomUUID()}",
                            puzzleId = puzzle.id,
                            solved = if (solvedMove) 1 else 0,
                            elapsedMs = 1500L,
                            ratingBefore = stats.puzzleRating,
                            ratingAfter = nextGlicko.rating,
                            attemptedAt = now,
                        ),
                        nextRatingSnapshot = StatsSnapshotEntity(
                            id = "snap_${UUID.randomUUID()}",
                            metricGroup = "puzzle",
                            rating = nextGlicko.rating,
                            rd = nextGlicko.rd,
                            volatility = nextGlicko.volatility,
                            streakCurrent = nextStreak,
                            streakLongest = longest,
                            capturedAt = now,
                        ),
                    )
                    refreshAllPersistedViews()
                    _uiState.update {
                        it.copy(
                            puzzles = it.puzzles.copy(
                                solutionStepIndex = 0,
                                statusMessage = if (solvedMove) {
                                    "Solved! Rating -> ${nextGlicko.rating.toInt()} (streak $nextStreak)."
                                } else {
                                    "Incorrect (expected $expected). Rating -> ${nextGlicko.rating.toInt()}."
                                },
                            ),
                            toastMessage = if (solvedMove) "Puzzle solved." else "Puzzle missed.",
                        )
                    }
                },
                onFailure = { err ->
                    Log.e("LevisCastle", "Puzzle rating update failed", err)
                    setToast("Couldn't update your puzzle rating right now.")
                },
            )
        }
    }

    fun selectOpeningLine(index: Int) {
        val count = _uiState.value.openings.dueLines.size
        if (count == 0) return
        _uiState.update {
            it.copy(openings = it.openings.copy(activeLineIndex = index.coerceIn(0, count - 1)))
        }
    }

    fun gradeOpeningRecall(quality: Int) {
        val oState = _uiState.value.openings
        val line = oState.dueLines.getOrNull(oState.activeLineIndex) ?: run {
            setToast("Import an opening pack or PGN first.")
            return
        }
        viewModelScope.launch {
            val today = todayEpochDay()
            chessCore.sm2Next(
                repetitions = line.repetitions,
                intervalDays = line.intervalDays,
                easeFactor = line.easeFactor,
                dueEpochDay = line.dueEpochDay,
                quality = quality.coerceIn(0, 5),
                todayEpochDay = today,
            ).fold(
                onSuccess = { nextCard ->
                    val updated = line.copy(
                        repetitions = nextCard.repetitions,
                        intervalDays = nextCard.intervalDays,
                        easeFactor = nextCard.easeFactor,
                        dueEpochDay = nextCard.dueEpochDay,
                        updatedAt = System.currentTimeMillis(),
                    )
                    repository.upsertOpeningProgress(updated)
                    refreshAllPersistedViews()
                    _uiState.update {
                        it.copy(
                            openings = it.openings.copy(
                                lastReviewSummary = "Scheduled ${line.lineId} in ${nextCard.intervalDays} day(s).",
                            ),
                            toastMessage = "Opening graded ($quality/5).",
                        )
                    }
                },
                onFailure = { err ->
                    Log.e("LevisCastle", "Opening schedule failed", err)
                    setToast("Couldn't save opening progress right now.")
                },
            )
        }
    }

    fun onEditorFenChange(fen: String) {
        val clean = fen.take(128)
        savedState[KEY_EDITOR_FEN] = clean
        _uiState.update { it.copy(editor = it.editor.copy(fenInput = clean)) }
    }

    fun validateEditorFen() {
        val fen = _uiState.value.editor.fenInput.trim()
        chessCore.validateBoardEditorFen(fen).fold(
            onSuccess = { snap ->
                _uiState.update {
                    it.copy(
                        editor = it.editor.copy(
                            pieces = snap.pieces,
                            validationError = null,
                            validationOk = true,
                        ),
                        toastMessage = "Valid position.",
                    )
                }
            },
            onFailure = { err ->
                _uiState.update {
                    it.copy(
                        editor = it.editor.copy(
                            validationError = err.message ?: "Invalid FEN.",
                            validationOk = false,
                        ),
                        toastMessage = err.message ?: "Invalid FEN.",
                    )
                }
            },
        )
    }

    fun setEditorResetStart() {
        onEditorFenChange(ActiveMatchUiState.START_FEN)
        _uiState.update {
            it.copy(
                editor = it.editor.copy(pieces = initialShellBoard(), validationError = null, validationOk = true),
                toastMessage = "Editor reset to starting position.",
            )
        }
    }

    fun setEditorPalettePiece(pieceCode: String?) {
        _uiState.update { it.copy(editor = it.editor.copy(selectedPalettePiece = pieceCode)) }
    }

    fun onEditorSquareTap(sq: String) {
        val selected = _uiState.value.editor.selectedPalettePiece
        val current = _uiState.value.editor.pieces.toMutableMap()
        if (selected == null) {
            current.remove(sq)
        } else if (current[sq] == selected) {
            current.remove(sq)
        } else {
            current[sq] = selected
        }
        val fenDraft = boardMapToFen(current)
        savedState[KEY_EDITOR_FEN] = fenDraft
        _uiState.update {
            it.copy(
                editor = it.editor.copy(
                    pieces = current,
                    fenInput = fenDraft,
                    validationError = null,
                    validationOk = false,
                ),
                toastMessage = "Updated $sq. Tap Validate FEN to check legality.",
            )
        }
    }

    private fun boardMapToFen(pieces: Map<String, String>): String {
        val ranks = (8 downTo 1).joinToString("/") { rank ->
            val sb = StringBuilder()
            var empty = 0
            for (file in 'a'..'h') {
                val p = pieces["$file$rank"]
                if (p == null) {
                    empty++
                } else {
                    if (empty > 0) {
                        sb.append(empty)
                        empty = 0
                    }
                    val ch = when (p.getOrNull(1)) {
                        'P' -> 'p'
                        'N' -> 'n'
                        'B' -> 'b'
                        'R' -> 'r'
                        'Q' -> 'q'
                        'K' -> 'k'
                        else -> '?'
                    }
                    sb.append(if (p.startsWith("w")) ch.uppercaseChar() else ch)
                }
            }
            if (empty > 0) sb.append(empty)
            sb.toString()
        }
        return "$ranks w - - 0 1"
    }

    fun loadHistoryGame(gameId: String, openInReview: Boolean) {
        viewModelScope.launch {
            repository.loadGameWithMoves(gameId).fold(
                onSuccess = { (game, moveRows) ->
                    val plies = moveRows.map { mv ->
                        RecordedMoveUi(
                            ply = mv.ply,
                            uci = mv.uci,
                            san = mv.san,
                            fenAfter = game.finalFen,
                            evalCp = mv.evalCp,
                        )
                    }
                    _uiState.update {
                        it.copy(
                            route = if (openInReview) AppRoute.Review else AppRoute.Play,
                            activeMatch = it.activeMatch.copy(
                                gameId = game.id,
                                whiteLabel = game.whiteLabel,
                                blackLabel = game.blackLabel,
                                moves = plies,
                                fen = game.finalFen,
                            ),
                            review = it.review.copy(
                                reviewedGameId = game.id,
                                plies = plies,
                            ),
                            toastMessage = "Loaded ${game.whiteLabel} vs ${game.blackLabel}.",
                        )
                    }
                },
                onFailure = { err -> setToast(err.message ?: "Failed to load saved game.") },
            )
        }
    }

    fun loadNextHistoryPage() {
        val current = _uiState.value.history
        val tail = current.items.lastOrNull() ?: return
        if (!current.hasMore || current.loading) return
        viewModelScope.launch {
            _uiState.update { it.copy(history = it.history.copy(loading = true)) }
            repository.listHistoryPage(tail.playedAt, tail.id, 50).fold(
                onSuccess = { page ->
                    _uiState.update {
                        it.copy(
                            history = HistoryUiState(
                                items = it.history.items + page.items,
                                hasMore = page.hasMore,
                                loading = false,
                            ),
                        )
                    }
                },
                onFailure = { err ->
                    _uiState.update { it.copy(history = it.history.copy(loading = false)) }
                    setToast(err.message ?: "Failed to load next page.")
                },
            )
        }
    }

    // -------------------------------------------------------------------------
    // Settings, Mobile Resource Caps, SAF Import/Export, Diagnostics, Legal & Wipe
    // -------------------------------------------------------------------------

    fun setEngineResourceCaps(hashMb: Int, threads: Int) {
        val safeHash = engineCoordinator.clampMobileHashMb(hashMb)
        val safeThreads = engineCoordinator.clampMobileThreads(threads)
        _uiState.update {
            it.copy(
                hashMb = safeHash,
                threads = safeThreads,
                toastMessage = "Engine settings updated.",
            )
        }
        persistCurrentSettings()
    }

    fun requestSaf(request: SafRequest) {
        _uiState.update { it.copy(pendingSafRequest = request) }
    }

    fun clearPendingSaf() {
        _uiState.update { it.copy(pendingSafRequest = null) }
    }

    fun handleSafResult(request: SafRequest, uri: Uri?) {
        clearPendingSaf()
        if (uri == null) {
            setToast("File selection cancelled.")
            return
        }
        viewModelScope.launch {
            when (request) {
                SafRequest.ImportPgn -> {
                    safManager.importSinglePgnFromUri(uri).fold(
                        onSuccess = { bundle ->
                            repository.saveGameWithMoves(bundle.game, bundle.moves)
                            repository.recordAuditEvent("PGN_IMPORT", "INFO", "Imported PGN game via SAF.")
                            refreshAllPersistedViews()
                            setToast("Imported PGN: ${bundle.game.whiteLabel} vs ${bundle.game.blackLabel}.")
                        },
                        onFailure = { err -> setToast(err.message ?: "PGN import failed.") },
                    )
                }
                SafRequest.ImportContentPack -> {
                    safManager.importContentPackFromUri(uri).fold(
                        onSuccess = { packRes ->
                            if (packRes.puzzles.isNotEmpty()) {
                                repository.importPuzzles(packRes.puzzles, packRes.pack)
                            }
                            if (packRes.openings.isNotEmpty()) {
                                repository.importOpenings(packRes.openings, packRes.pack)
                            }
                            repository.recordAuditEvent("PACK_IMPORT", "INFO", "Imported verified content pack.")
                            refreshAllPersistedViews()
                            setToast("Imported pack (${packRes.puzzles.size} puzzles, ${packRes.openings.size} openings).")
                        },
                        onFailure = { err ->
                            Log.e("LevisCastle", "Pack import failed", err)
                            setToast("Could not import this pack.")
                        },
                    )
                }
                SafRequest.ImportMaia3Weights -> {
                    maia3Manager.importWeightsFromSaf(uri).fold(
                        onSuccess = { ready ->
                            repository.upsertInstalledPack(
                                InstalledPackEntity(
                                    packId = "maia3_5m_fp16",
                                    version = "5m-fp16",
                                    sha256 = ready.sha256,
                                    sizeBytes = ready.sizeBytes,
                                    status = "VERIFIED_READY",
                                    installedAt = System.currentTimeMillis(),
                                ),
                            )
                            refreshAllPersistedViews()
                            setToast("Maia-3 is ready.")
                        },
                        onFailure = { err ->
                            Log.e("LevisCastle", "Maia-3 import failed", err)
                            setToast("Could not load Maia-3.")
                        },
                    )
                }
                SafRequest.ExportPgn -> {
                    val m = _uiState.value.activeMatch
                    val res = chessCore.exportPgn(
                        initialFen = ActiveMatchUiState.START_FEN,
                        movesUci = m.moves.map { it.uci },
                        whiteLabel = m.whiteLabel,
                        blackLabel = m.blackLabel,
                        result = when (m.outcome) {
                            CoreGameOutcome.Ongoing -> "*"
                            is CoreGameOutcome.Checkmate -> if (m.outcome.winnerWhite) "1-0" else "0-1"
                            is CoreGameOutcome.Draw -> "1/2-1/2"
                        },
                    )
                    res.fold(
                        onSuccess = { pgnText ->
                            safManager.writeTextToUri(uri, pgnText).fold(
                                onSuccess = { setToast("Exported active game PGN.") },
                                onFailure = { e -> setToast(e.message ?: "Failed writing PGN.") },
                            )
                        },
                        onFailure = { err ->
                            Log.e("LevisCastle", "PGN export failed", err)
                            setToast("Could not export PGN right now.")
                        },
                    )
                }
                SafRequest.ExportBundleJson -> {
                    val games = repository.listAllGamesForExport().getOrDefault(emptyList())
                    val json = safManager.buildChecksummedExportJson(games, _uiState.value.stats)
                    safManager.writeTextToUri(uri, json).fold(
                        onSuccess = { setToast("Exported ${games.size} games.") },
                        onFailure = { e ->
                            Log.e("LevisCastle", "Export failed", e)
                            setToast("Failed exporting games.")
                        },
                    )
                }
                SafRequest.ExportDiagnosticsJson -> {
                    val maiaLabel = _uiState.value.maia3State.toString()
                    val json = repository.buildRedactedDiagnosticJson(
                        maia3Status = maiaLabel,
                        coreLinked = chessCore.isNativeCoreAvailable(),
                    ).getOrElse { "{}" }
                    safManager.writeTextToUri(uri, json).fold(
                        onSuccess = { setToast("Saved report.") },
                        onFailure = { e ->
                            Log.e("LevisCastle", "Report export failed", e)
                            setToast("Failed saving report.")
                        },
                    )
                }
            }
        }
    }

    fun openLegalModal(tab: LegalDocTab) {
        _uiState.update { it.copy(legalDocTab = tab, legalModalVisible = true) }
    }

    fun dismissLegalModal() {
        _uiState.update { it.copy(legalModalVisible = false) }
    }

    fun openWipeModal() {
        _uiState.update {
            it.copy(wipeModal = WipeModalUiState(visible = true, acknowledged = false, phraseInput = "", error = null))
        }
    }

    fun dismissWipeModal() {
        _uiState.update { it.copy(wipeModal = WipeModalUiState(visible = false)) }
    }

    fun updateWipeAck(acknowledged: Boolean) {
        _uiState.update { it.copy(wipeModal = it.wipeModal.copy(acknowledged = acknowledged, error = null)) }
    }

    fun updateWipePhrase(phrase: String) {
        _uiState.update { it.copy(wipeModal = it.wipeModal.copy(phraseInput = phrase.take(40), error = null)) }
    }

    fun confirmEraseAllLocalData() {
        val w = _uiState.value.wipeModal
        viewModelScope.launch {
            repository.eraseAllLocalData(w.phraseInput, w.acknowledged).fold(
                onSuccess = {
                    clockJob?.cancel()
                    reviewJob?.cancel()
                    engineCoordinator.cancelActiveSearch()
                    initializeCoreSession(null)
                    refreshAllPersistedViews()
                    _uiState.update {
                        it.copy(
                            wipeModal = WipeModalUiState(visible = false),
                            route = AppRoute.Home,
                            toastMessage = "Game data reset.",
                        )
                    }
                },
                onFailure = { err ->
                    _uiState.update {
                        it.copy(wipeModal = it.wipeModal.copy(error = err.message ?: "Confirmation did not match."))
                    }
                },
            )
        }
    }

    fun restoreQuarantinedBackup() {
        viewModelScope.launch {
            repository.restoreFromBackup().fold(
                onSuccess = {
                    refreshAllPersistedViews()
                    _uiState.update {
                        it.copy(
                            quarantineRecoveryVisible = false,
                            workspaceBanner = WorkspaceUiState.Ready,
                            toastMessage = "Restored saved games from backup.",
                        )
                    }
                },
                onFailure = { err -> setToast(err.message ?: "Backup restore failed.") },
            )
        }
    }

    fun startFreshFromQuarantine() {
        viewModelScope.launch {
            repository.startFreshAfterQuarantine().fold(
                onSuccess = {
                    refreshAllPersistedViews()
                    _uiState.update {
                        it.copy(
                            quarantineRecoveryVisible = false,
                            workspaceBanner = WorkspaceUiState.Ready,
                            toastMessage = "Started fresh with a new game archive.",
                        )
                    }
                },
                onFailure = { err -> setToast(err.message ?: "Fresh database initialization failed.") },
            )
        }
    }

    fun setToast(message: String) {
        _uiState.update { it.copy(toastMessage = message) }
    }

    private fun persistCurrentSettings() {
        val s = _uiState.value
        if (s.readOnlyNewerSchema || s.quarantineRecoveryVisible) return
        viewModelScope.launch {
            repository.saveSettings(
                PersistedSettings(
                    themeMode = s.themeMode.storageKey,
                    boardPalette = s.boardPalette.storageKey,
                    animationSpeed = s.animationSpeed.name,
                    lowBatteryMode = s.lowBatteryMode,
                    hashMb = s.hashMb,
                    threads = s.threads,
                    humanLikeMaia3 = s.humanLikeMaia3,
                    targetElo = s.customEloSlider,
                ),
            )
        }
    }

    private fun buildMoveAnnouncement(san: String, snap: CoreBoardSnapshot): String {
        val suffix = when {
            snap.isCheckmate -> ", checkmate"
            snap.isCheck -> ", check"
            else -> ""
        }
        return "$san$suffix"
    }

    private fun todayEpochDay(): Long = TimeUnit.MILLISECONDS.toDays(System.currentTimeMillis())

    override fun onCleared() {
        clockJob?.cancel()
        reviewJob?.cancel()
        coreSessionHandle?.let { chessCore.releaseSession(it) }
        coreSessionHandle = null
        engineCoordinator.close()
        super.onCleared()
    }

    private data class Quad<A, B, C, D>(val first: A, val second: B, val third: C, val fourth: D)

    class Factory(
        private val application: Application,
        owner: SavedStateRegistryOwner,
        defaultArgs: Bundle? = null,
    ) : AbstractSavedStateViewModelFactory(owner, defaultArgs) {
        @Suppress("UNCHECKED_CAST")
        override fun <T : ViewModel> create(
            key: String,
            modelClass: Class<T>,
            handle: SavedStateHandle,
        ): T = LevisCastleViewModel(application, handle) as T
    }

    companion object {
        private const val KEY_ROUTE = "route"
        private const val KEY_FLIPPED = "board_flipped"
        private const val KEY_ZEN = "zen_mode"
        private const val KEY_ELO = "custom_elo"
        private const val KEY_HUMAN_LIKE = "human_like_maia3"
        private const val KEY_BOT_INDEX = "selected_bot_index"
        private const val KEY_PICKER_TAB = "picker_tab"
        private const val KEY_TIME_CONTROL = "time_control"
        private const val KEY_EDITOR_FEN = "editor_fen"
    }
}
