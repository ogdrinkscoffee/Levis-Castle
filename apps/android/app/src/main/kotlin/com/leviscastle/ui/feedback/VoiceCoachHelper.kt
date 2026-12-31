package com.leviscastle.ui.feedback

import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.speech.tts.TextToSpeech
import java.util.Locale

/**
 * Offline hands-free spoken move announcer (`TextToSpeech`) and voice-entry matcher.
 * Always call [shutdown] when the owning lifecycle terminates (`RULE-06`).
 */
class VoiceCoachHelper(
    context: Context,
    private val onTranscript: (String) -> Unit,
    private val onVoiceError: (String) -> Unit,
) : TextToSpeech.OnInitListener {
    private val appContext = context.applicationContext
    private var tts: TextToSpeech? = TextToSpeech(appContext, this)
    private var ttsReady: Boolean = false
    private var recognizer: SpeechRecognizer? = null

    override fun onInit(status: Int) {
        if (status == TextToSpeech.SUCCESS) {
            val langResult = tts?.setLanguage(Locale.US)
            ttsReady = langResult != TextToSpeech.LANG_MISSING_DATA &&
                langResult != TextToSpeech.LANG_NOT_SUPPORTED
        } else {
            ttsReady = false
        }
    }

    /** Speaks a chess move aloud (e.g., `"Nf3+" -> "Knight to f3, check"`). */
    fun speakMove(san: String) {
        if (!ttsReady) return
        val spoken = san
            .replace("O-O-O", "castles queenside")
            .replace("O-O", "castles kingside")
            .replace("x", " takes ")
            .replace("+", ", check")
            .replace("#", ", checkmate")
            .replace("N", "Knight ")
            .replace("B", "Bishop ")
            .replace("R", "Rook ")
            .replace("Q", "Queen ")
            .replace("K", "King ")
        tts?.speak(spoken, TextToSpeech.QUEUE_FLUSH, null, "lc-move")
    }

    /** Starts single-utterance speech recognition when supported on device. */
    fun startListening() {
        if (!SpeechRecognizer.isRecognitionAvailable(appContext)) {
            onVoiceError("Voice input is unavailable on this device.")
            return
        }
        stopListening()
        val sr = SpeechRecognizer.createSpeechRecognizer(appContext)
        sr.setRecognitionListener(object : RecognitionListener {
            override fun onReadyForSpeech(params: Bundle?) = Unit
            override fun onBeginningOfSpeech() = Unit
            override fun onRmsChanged(rmsdB: Float) = Unit
            override fun onBufferReceived(buffer: ByteArray?) = Unit
            override fun onEndOfSpeech() = Unit
            override fun onPartialResults(partialResults: Bundle?) = Unit
            override fun onEvent(eventType: Int, params: Bundle?) = Unit
            override fun onError(error: Int) {
                onVoiceError("Couldn't catch that move. Try saying it again.")
            }
            override fun onResults(results: Bundle?) {
                val matches = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                val top = matches?.firstOrNull()?.trim()
                if (!top.isNullOrEmpty()) {
                    onTranscript(top)
                }
            }
        })
        val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
            putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
            putExtra(RecognizerIntent.EXTRA_LANGUAGE, Locale.US.toLanguageTag())
        }
        recognizer = sr
        sr.startListening(intent)
    }

    fun stopListening() {
        recognizer?.stopListening()
        recognizer?.destroy()
        recognizer = null
    }

    fun shutdown() {
        stopListening()
        tts?.stop()
        tts?.shutdown()
        tts = null
        ttsReady = false
    }
}
