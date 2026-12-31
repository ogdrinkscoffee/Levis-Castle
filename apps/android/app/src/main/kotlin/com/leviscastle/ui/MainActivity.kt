package com.leviscastle.ui

import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.isCtrlPressed
import androidx.compose.ui.input.key.isMetaPressed
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.lifecycle.ViewModelProvider
import com.leviscastle.ui.components.ChessBoard2D
import com.leviscastle.ui.components.LegalNoticesDialog
import com.leviscastle.ui.components.QuarantineRecoveryDialog
import com.leviscastle.ui.components.QuickActionSheetDialog
import com.leviscastle.ui.components.RaisedChromePanel
import com.leviscastle.ui.components.RecessedWell
import com.leviscastle.ui.components.TactileButton
import com.leviscastle.ui.components.WipeConfirmationDialog
import com.leviscastle.ui.components.WorkspaceStateBanner
import com.leviscastle.ui.screens.BoardEditorPanel
import com.leviscastle.ui.screens.HistoryPanel
import com.leviscastle.ui.screens.HomeBoardPreviewPane
import com.leviscastle.ui.screens.HomeDashboardPanel
import com.leviscastle.ui.screens.OpeningsPanel
import com.leviscastle.ui.screens.PlayBoardPane
import com.leviscastle.ui.screens.PlayInspectorPane
import com.leviscastle.ui.screens.PuzzlesPanel
import com.leviscastle.ui.screens.ReviewPanel
import com.leviscastle.ui.screens.SettingsPanel
import com.leviscastle.ui.screens.StatsPanel
import com.leviscastle.ui.screens.TabletopClockScreen
import com.leviscastle.system.QuickResumeTileService
import com.leviscastle.ui.theme.LevisCastleTheme
import com.leviscastle.ui.theme.LocalParlorColors
import com.leviscastle.ui.theme.ParlorThemeMode
import com.leviscastle.ui.viewmodel.AppRoute
import com.leviscastle.ui.viewmodel.LevisCastleViewModel
import com.leviscastle.ui.viewmodel.SafRequest

/**
 * Levi's Castle Android API 36 Edge-to-Edge Jetpack Compose Application (`M4b`).
 *
 * - Pure UDF presentation consuming `StateFlow<AppUiState>` from `LevisCastleViewModel`.
 * - ZERO Room DAO / engine / file I/O calls inside `@Composable` (`RULE-08`).
 * - Nested Predictive Back (`BackHandler`), hardware `Ctrl+K`/`Cmd+K` Quick-Action Sheet,
 *   API 36 SAF contracts, `smallestWidth >= 600dp` split-pane responsive layout,
 *   and zero orientation lock (`docs/RESPONSIVE_LAYOUT.md`).
 */
class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)

        val factory = LevisCastleViewModel.Factory(application, this)
        val viewModel = ViewModelProvider(this, factory)[LevisCastleViewModel::class.java]

        val initialQuickRoute = intent?.getStringExtra(QuickResumeTileService.EXTRA_QUICK_ROUTE)

        setContent {
            val state by viewModel.uiState.collectAsState()

            LevisCastleTheme(
                mode = state.themeMode,
                boardPalette = state.boardPalette,
            ) {
                LevisCastleRootScreen(
                    viewModel = viewModel,
                    initialQuickRoute = initialQuickRoute,
                )
            }
        }
    }
}

@Composable
private fun LevisCastleRootScreen(
    viewModel: LevisCastleViewModel,
    initialQuickRoute: String? = null,
) {
    val state by viewModel.uiState.collectAsState()
    val colors = LocalParlorColors.current
    val context = LocalContext.current
    var showTabletopClock by remember { mutableStateOf(initialQuickRoute == "clock") }

    LaunchedEffect(initialQuickRoute) {
        when (initialQuickRoute) {
            "play" -> viewModel.navigate(AppRoute.Play)
            "puzzles" -> viewModel.navigate(AppRoute.Puzzles)
        }
    }

    // SAF Activity Result Launchers (zero broad external storage permissions).
    val importPgnLauncher = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        viewModel.handleSafResult(SafRequest.ImportPgn, uri)
    }
    val importPackLauncher = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        viewModel.handleSafResult(SafRequest.ImportContentPack, uri)
    }
    val importMaiaLauncher = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        viewModel.handleSafResult(SafRequest.ImportMaia3Weights, uri)
    }
    val exportPgnLauncher = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("application/x-chess-pgn")) { uri ->
        viewModel.handleSafResult(SafRequest.ExportPgn, uri)
    }
    val exportBundleLauncher = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("application/json")) { uri ->
        viewModel.handleSafResult(SafRequest.ExportBundleJson, uri)
    }
    val exportDiagnosticsLauncher = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("application/json")) { uri ->
        viewModel.handleSafResult(SafRequest.ExportDiagnosticsJson, uri)
    }

    LaunchedEffect(state.pendingSafRequest) {
        when (state.pendingSafRequest) {
            SafRequest.ImportPgn -> importPgnLauncher.launch(arrayOf("*/*"))
            SafRequest.ImportContentPack -> importPackLauncher.launch(arrayOf("application/json", "*/*"))
            SafRequest.ImportMaia3Weights -> importMaiaLauncher.launch(arrayOf("*/*"))
            SafRequest.ExportPgn -> exportPgnLauncher.launch("leviscastle-game.pgn")
            SafRequest.ExportBundleJson -> exportBundleLauncher.launch("leviscastle-backup.json")
            SafRequest.ExportDiagnosticsJson -> exportDiagnosticsLauncher.launch("leviscastle-diagnostics.json")
            null -> Unit
        }
    }

    val shouldInterceptBack = state.quickAction.visible ||
        state.wipeModal.visible ||
        state.legalModalVisible ||
        state.activeMatch.pendingPromotion != null ||
        state.zenMode ||
        state.route != AppRoute.Home

    BackHandler(enabled = shouldInterceptBack) {
        viewModel.handleSystemBack()
    }

    val motion = state.motionPreferences()

    if (showTabletopClock) {
        TabletopClockScreen(onExit = { showTabletopClock = false })
        return
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.bgCanvas)
            .windowInsetsPadding(WindowInsets.safeDrawing)
            .onPreviewKeyEvent { keyEvent ->
                if (keyEvent.type == KeyEventType.KeyDown &&
                    keyEvent.key == Key.K &&
                    (keyEvent.isCtrlPressed || keyEvent.isMetaPressed)
                ) {
                    viewModel.toggleQuickAction()
                    true
                } else {
                    false
                }
            },
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(12.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            if (!state.zenMode) {
                RaisedChromePanel(modifier = Modifier.fillMaxWidth()) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            text = "Levi's Castle",
                            style = MaterialTheme.typography.titleLarge,
                            color = colors.fgPrimary,
                        )
                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            TactileButton(
                                label = "Clock",
                                onClick = { showTabletopClock = true },
                            )
                            TactileButton(
                                label = "Actions",
                                onClick = { viewModel.toggleQuickAction(true) },
                            )
                            TactileButton(
                                label = "Theme: ${state.themeMode.displayName}",
                                onClick = viewModel::toggleTheme,
                            )
                            TactileButton(
                                label = "Flip",
                                onClick = viewModel::toggleBoardFlip,
                            )
                        }
                    }
                }

                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    AppRoute.entries.forEach { route ->
                        TactileButton(
                            label = route.label,
                            primary = state.route == route,
                            onClick = { viewModel.navigate(route) },
                        )
                    }
                }

                WorkspaceStateBanner(
                    state = state.workspaceBanner,
                    staticMotion = motion.isStatic,
                    onRetry = viewModel::retryStatusChecks,
                    onDismiss = viewModel::dismissBanner,
                )
            }

            BoxWithConstraints(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth(),
            ) {
                val isSplitPane = maxWidth >= 600.dp

                val leftPane: @Composable (Modifier) -> Unit = { mod ->
                    Column(
                        modifier = mod,
                        verticalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        when (state.route) {
                            AppRoute.Home -> HomeBoardPreviewPane(
                                state = state,
                                onCoordinateInputChange = viewModel::onCoordinateInputChange,
                                onSubmitCoordinate = viewModel::submitCoordinateMove,
                                onSquareTap = viewModel::onSquareTap,
                            )
                            AppRoute.Play -> PlayBoardPane(
                                state = state,
                                onSquareTap = viewModel::onSquareTap,
                                onChoosePromotion = viewModel::choosePromotion,
                                onCancelPromotion = viewModel::cancelPromotion,
                                onCoordinateInputChange = viewModel::onCoordinateInputChange,
                                onSubmitCoordinate = viewModel::submitCoordinateMove,
                                onToggleFlip = viewModel::toggleBoardFlip,
                                onUndo = viewModel::undoMove,
                                onToggleZen = viewModel::toggleZenMode,
                                onClaimDraw = viewModel::claimDraw,
                                onResign = viewModel::resignGame,
                                onClearPremove = viewModel::clearPremove,
                                onTriggerEngineReply = viewModel::triggerEngineReply,
                            )
                            AppRoute.Review -> {
                                val reviewPlies = if (state.review.plies.isNotEmpty()) {
                                    state.review.plies
                                } else {
                                    state.activeMatch.moves
                                }
                                val ply = state.review.selectedPly
                                val previewPieces = when {
                                    ply > 0 -> reviewPlies.getOrNull(ply - 1)
                                        ?.piecesAfter
                                        ?.takeIf { it.isNotEmpty() }
                                        ?: state.activeMatch.pieces
                                    else -> state.activeMatch.pieces
                                }
                                RaisedChromePanel(modifier = Modifier.fillMaxWidth()) {
                                    ChessBoard2D(
                                        pieces = previewPieces,
                                        flipped = state.boardFlipped,
                                        selectedSquare = null,
                                        lastMove = reviewPlies.getOrNull((ply - 1).coerceAtLeast(0))
                                            ?.takeIf { ply > 0 }
                                            ?.let { it.uci.take(2) to it.uci.drop(2).take(2) },
                                        motion = motion,
                                        coordinateInput = state.coordinateInput,
                                        onCoordinateInputChange = viewModel::onCoordinateInputChange,
                                        onSubmitCoordinate = viewModel::submitCoordinateMove,
                                        onSquareTap = { sq -> viewModel.setToast("Inspected square $sq at ply $ply.") },
                                        showCoordinateInput = false,
                                    )
                                }
                            }
                            AppRoute.Editor -> RaisedChromePanel(modifier = Modifier.fillMaxWidth()) {
                                ChessBoard2D(
                                    pieces = state.editor.pieces,
                                    flipped = state.boardFlipped,
                                    selectedSquare = null,
                                    lastMove = null,
                                    motion = motion,
                                    coordinateInput = state.coordinateInput,
                                    onCoordinateInputChange = viewModel::onCoordinateInputChange,
                                    onSubmitCoordinate = viewModel::submitCoordinateMove,
                                    onSquareTap = viewModel::onEditorSquareTap,
                                    showCoordinateInput = false,
                                )
                            }
                            AppRoute.Puzzles -> PuzzlesPanel(
                                state = state,
                                onSubmitAttempt = viewModel::submitPuzzleMoveAttempt,
                                onImportPack = { viewModel.requestSaf(SafRequest.ImportContentPack) },
                            )
                            AppRoute.Openings -> OpeningsPanel(
                                state = state,
                                onSelectLine = viewModel::selectOpeningLine,
                                onGradeQuality = viewModel::gradeOpeningRecall,
                                onImportOpeningPack = { viewModel.requestSaf(SafRequest.ImportContentPack) },
                            )
                            AppRoute.History -> HistoryPanel(
                                state = state,
                                onImportPgn = { viewModel.requestSaf(SafRequest.ImportPgn) },
                                onExportBundle = { viewModel.requestSaf(SafRequest.ExportBundleJson) },
                                onLoadGame = viewModel::loadHistoryGame,
                                onLoadMore = viewModel::loadNextHistoryPage,
                            )
                            AppRoute.Stats -> StatsPanel(
                                state = state,
                                onRefresh = viewModel::retryStatusChecks,
                            )
                            AppRoute.Settings -> SettingsPanel(
                                state = state,
                                onSelectTheme = viewModel::selectTheme,
                                onSelectBoardPalette = viewModel::selectBoardPalette,
                                onCycleSpeed = viewModel::cycleAnimationSpeed,
                                onToggleLowBattery = viewModel::toggleLowBatteryMode,
                                onSetResourceCaps = viewModel::setEngineResourceCaps,
                                onImportMaia3Weights = { viewModel.requestSaf(SafRequest.ImportMaia3Weights) },
                                onImportContentPack = { viewModel.requestSaf(SafRequest.ImportContentPack) },
                                onExportDiagnostics = { viewModel.requestSaf(SafRequest.ExportDiagnosticsJson) },
                                onExportAllData = { viewModel.requestSaf(SafRequest.ExportBundleJson) },
                                onOpenLegal = viewModel::openLegalModal,
                                onOpenWipeModal = viewModel::openWipeModal,
                            )
                        }
                    }
                }

                val rightPane: (@Composable (Modifier) -> Unit)? = when (state.route) {
                    AppRoute.Home -> { mod ->
                        HomeDashboardPanel(
                            state = state,
                            onResumeOngoing = viewModel::resumeOngoingGame,
                            onNavigate = viewModel::navigate,
                            onOpenQuickActions = { viewModel.toggleQuickAction(true) },
                            modifier = mod,
                        )
                    }
                    AppRoute.Play -> { mod ->
                        PlayInspectorPane(
                            state = state,
                            onSelectTab = viewModel::selectPickerTab,
                            onSelectBot = viewModel::selectBotIndex,
                            onToggleHumanLike = viewModel::setHumanLikeMaia3,
                            onChangeElo = viewModel::setCustomElo,
                            onToggleMaxStrength = viewModel::setCustomMaxStrength,
                            onSelectSide = viewModel::setSideChoice,
                            onSelectTimeControl = viewModel::setTimeControl,
                            onStartEngineMatch = { viewModel.startEngineMatch(null) },
                            onStartPassAndPlay = { viewModel.startPassAndPlayMatch(null) },
                            onNavigate = viewModel::navigate,
                            onExportActivePgn = { viewModel.requestSaf(SafRequest.ExportPgn) },
                            modifier = mod,
                        )
                    }
                    AppRoute.Review -> { mod ->
                        ReviewPanel(
                            state = state,
                            onRunReview = viewModel::runPostGameReview,
                            onCancelReview = viewModel::cancelPostGameReview,
                            onSelectPly = viewModel::selectReviewPly,
                            modifier = mod,
                        )
                    }
                    AppRoute.Editor -> { mod ->
                        BoardEditorPanel(
                            state = state,
                            onFenChange = viewModel::onEditorFenChange,
                            onValidateFen = viewModel::validateEditorFen,
                            onResetStart = viewModel::setEditorResetStart,
                            onSelectPalettePiece = viewModel::setEditorPalettePiece,
                            onPlayFromFen = { viewModel.startEngineMatch(state.editor.fenInput) },
                            onAnalyzeFromFen = { viewModel.startPassAndPlayMatch(state.editor.fenInput) },
                            modifier = mod,
                        )
                    }
                    else -> null
                }

                if (isSplitPane && rightPane != null) {
                    Row(
                        modifier = Modifier.fillMaxSize(),
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        leftPane(Modifier.weight(1.05f).verticalScroll(rememberScrollState()))
                        rightPane(Modifier.weight(0.95f).verticalScroll(rememberScrollState()))
                    }
                } else {
                    Column(
                        modifier = Modifier
                            .fillMaxSize()
                            .verticalScroll(rememberScrollState()),
                        verticalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        leftPane(Modifier.fillMaxWidth())
                        rightPane?.invoke(Modifier.fillMaxWidth())
                    }
                }
            }

            if (state.toastMessage.isNotBlank()) {
                RecessedWell(modifier = Modifier.fillMaxWidth()) {
                    Text(
                        text = state.toastMessage,
                        style = MaterialTheme.typography.labelMedium,
                        color = colors.fgSecondary,
                    )
                }
            }
        }

        QuickActionSheetDialog(
            state = state,
            onQueryChange = viewModel::updateQuickActionQuery,
            onDismiss = { viewModel.toggleQuickAction(false) },
            onNavigate = viewModel::navigate,
            onToggleTheme = viewModel::toggleTheme,
            onToggleFlip = viewModel::toggleBoardFlip,
            onToggleZen = viewModel::toggleZenMode,
            onToggleLowBattery = viewModel::toggleLowBatteryMode,
            onStartPassAndPlay = { viewModel.startPassAndPlayMatch(null) },
            onRunReview = viewModel::runPostGameReview,
            onImportPgn = { viewModel.requestSaf(SafRequest.ImportPgn) },
            onExportBundle = { viewModel.requestSaf(SafRequest.ExportBundleJson) },
            onOpenWipe = viewModel::openWipeModal,
        )

        WipeConfirmationDialog(
            state = state,
            onAckChange = viewModel::updateWipeAck,
            onPhraseChange = viewModel::updateWipePhrase,
            onConfirm = viewModel::confirmEraseAllLocalData,
            onDismiss = viewModel::dismissWipeModal,
        )

        QuarantineRecoveryDialog(
            state = state,
            onRestoreBackup = viewModel::restoreQuarantinedBackup,
            onStartFresh = viewModel::startFreshFromQuarantine,
        )

        LegalNoticesDialog(
            state = state,
            onSelectTab = viewModel::openLegalModal,
            onOpenSourceRepo = {
                try {
                    val intent = Intent(Intent.ACTION_VIEW, Uri.parse(LegalNotices.SOURCE_REPO_URL))
                    context.startActivity(Intent.createChooser(intent, "Open Levi's Castle Source"))
                } catch (_: ActivityNotFoundException) {
                    viewModel.setToast("No browser found. Source: ${LegalNotices.SOURCE_REPO_URL}")
                }
            },
            onDismiss = viewModel::dismissLegalModal,
        )
    }
}
