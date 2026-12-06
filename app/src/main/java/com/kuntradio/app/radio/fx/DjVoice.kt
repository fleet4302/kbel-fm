package com.kuntradio.app.radio.fx

import android.content.Context
import android.media.AudioAttributes
import android.os.Bundle
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Deferred
import kotlinx.coroutines.withTimeoutOrNull
import java.util.Locale
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicLong

/**
 * The synthesized DJ: speaks short lines (from [djLines]) in the handover gap via TextToSpeech.
 *
 * The engine is created lazily on [warmUp] (or the first [speak]), never in the constructor.
 * Nothing here throws: a missing, slow or failing engine makes [speak] return false within its
 * time limits. Safe from any thread; does nothing after [release].
 */
class DjVoice(context: Context) {
    private companion object {
        const val WARM_UP_TIMEOUT_MS = 2_000L
        const val PITCH = 0.9f
        const val RATE = 0.95f
        const val ID_PREFIX = "kfm-dj-"
        /** Speech level relative to full scale, so the DJ is not louder than the programme. */
        const val SPEECH_VOLUME = 0.85f
    }

    private val appContext = context.applicationContext
    private val lock = Any()

    // Guarded by [lock]
    private var tts: TextToSpeech? = null
    private var released = false

    /**
     * Completes true when the engine is initialised and configured, false when it failed. Replaced
     * (guarded by [lock]) when [warmUp] retries a failed init.
     */
    @Volatile
    private var initResult = CompletableDeferred<Boolean>()

    /** A failed init is retried once, on the next [warmUp] (guarded by [lock]). */
    private var initRetriesLeft = 1

    /** True once the current [initResult] completed true (guarded by [lock]). */
    private var engineReady = false

    /** Last-utterance id of each in-flight [speak] -> its completion (true = finished speaking). */
    private val pending = ConcurrentHashMap<String, CompletableDeferred<Boolean>>()
    private val batchCounter = AtomicLong()

    private val progressListener = object : UtteranceProgressListener() {
        override fun onStart(utteranceId: String?) = Unit
        override fun onDone(utteranceId: String?) = finish(utteranceId, true)
        @Deprecated("Deprecated in Java")
        override fun onError(utteranceId: String?) = finish(utteranceId, false)
        override fun onError(utteranceId: String?, errorCode: Int) = finish(utteranceId, false)
        override fun onStop(utteranceId: String?, interrupted: Boolean) = finish(utteranceId, false)
    }

    /**
     * Creates the engine if needed and waits (up to 2 s) for it to report init. Idempotent once the
     * engine is ready; if an earlier init failed, the first later call retries it once.
     */
    suspend fun warmUp() {
        ensureEngine(retryFailed = true)
        val init = initResult
        withTimeoutOrNull(WARM_UP_TIMEOUT_MS) { init.await() }
    }

    /**
     * Speaks [sentences] as separate utterances. Returns false at once for an empty list, after
     * release, or when the engine is not ready within [readyTimeoutMs]. Otherwise suspends until the
     * last utterance finishes (true), errors or is stopped (false), or [maxMs] passes (stops, false).
     * Cancelling the caller stops speech.
     */
    suspend fun speak(sentences: List<String>, readyTimeoutMs: Long = 300, maxMs: Long = 4500): Boolean {
        if (sentences.isEmpty()) return false
        ensureEngine()
        if (!awaitReady(initResult, readyTimeoutMs)) return false
        val engine = synchronized(lock) { if (released) null else tts } ?: return false

        val batch = batchCounter.incrementAndGet()
        val lastId = "$ID_PREFIX$batch-${sentences.size - 1}"
        val done = CompletableDeferred<Boolean>()
        pending[lastId] = done
        try {
            val queued = runCatching {
                val params = Bundle().apply { putFloat(TextToSpeech.Engine.KEY_PARAM_VOLUME, SPEECH_VOLUME) }
                sentences.forEachIndexed { i, sentence ->
                    val mode = if (i == 0) TextToSpeech.QUEUE_FLUSH else TextToSpeech.QUEUE_ADD
                    val result = engine.speak(sentence, mode, params, "$ID_PREFIX$batch-$i")
                    check(result == TextToSpeech.SUCCESS) { "speak rejected" }
                }
            }.isSuccess
            if (!queued) {
                stop()
                return false
            }
            val finished = withTimeoutOrNull(maxMs.coerceAtLeast(0L)) { done.await() }
            if (finished == null) {
                stop()
                return false
            }
            return finished
        } catch (e: CancellationException) {
            stop()
            throw e
        } catch (e: Exception) {
            stop()
            return false
        } finally {
            pending.remove(lastId)
        }
    }

    /** Silences speech now and makes any waiting [speak] return false. Safe at any time. */
    fun stop() {
        val engine = synchronized(lock) { tts }
        if (engine != null) runCatching { engine.stop() }
        failAllPending()
    }

    fun release() {
        val engine = synchronized(lock) {
            if (released) return
            released = true
            tts.also { tts = null }
        }
        if (engine != null) {
            runCatching { engine.stop() }
            runCatching { engine.shutdown() }
        }
        initResult.complete(false)
        failAllPending()
    }

    // ---- internals ----

    /**
     * Creates the engine once. With [retryFailed] (only [warmUp]), an init that already failed is
     * retried once: the dead engine is dropped and a fresh one created with a fresh [initResult].
     */
    private fun ensureEngine(retryFailed: Boolean = false) {
        var dead: TextToSpeech? = null
        synchronized(lock) {
            if (released) return
            val failed = initResult.isCompleted && !engineReady
            if (failed && retryFailed && initRetriesLeft > 0) {
                initRetriesLeft--
                dead = tts
                tts = null
                initResult = CompletableDeferred()
            } else if (tts != null || initResult.isCompleted) {
                return
            }
            val result = initResult
            val created = runCatching {
                TextToSpeech(appContext) { status -> onInit(status, result) }
            }.getOrNull()
            if (created == null) {
                result.complete(false)
            } else {
                tts = created
            }
        }
        // A dead engine from a failed init (onInit already shut it down; a second shutdown is harmless)
        dead?.let { runCatching { it.shutdown() } }
    }

    /** [result] is the init deferred of the engine this callback belongs to. */
    private fun onInit(status: Int, result: CompletableDeferred<Boolean>) {
        if (status != TextToSpeech.SUCCESS) {
            // Leave the dead engine in place (so only warmUp's one retry replaces it) but free its binding.
            result.complete(false)
            val dead = synchronized(lock) { if (initResult === result) tts else null }
            if (dead != null) runCatching { dead.shutdown() }
            return
        }
        val engine = synchronized(lock) { if (released || initResult !== result) null else tts }
        if (engine == null) {
            result.complete(false)
            return
        }
        val configured = runCatching {
            // Prefer US English; if its data is missing the engine keeps its own default language.
            engine.setLanguage(Locale.US)
            engine.setPitch(PITCH)
            engine.setSpeechRate(RATE)
            engine.setAudioAttributes(
                AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_MEDIA)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                    .build()
            )
            engine.setOnUtteranceProgressListener(progressListener)
        }.isSuccess
        synchronized(lock) { if (configured && initResult === result) engineReady = true }
        result.complete(configured)
    }

    private fun finish(utteranceId: String?, success: Boolean) {
        if (utteranceId == null) return
        pending.remove(utteranceId)?.complete(success)
    }

    private fun failAllPending() {
        for (key in pending.keys.toList()) pending.remove(key)?.complete(false)
    }
}

/**
 * True when [init] completed true within [timeoutMs]. An init that has already completed is seen
 * even with a timeout of 0 (withTimeoutOrNull(0) would not run its block at all).
 */
internal suspend fun awaitReady(init: Deferred<Boolean>, timeoutMs: Long): Boolean {
    if (init.isCompleted) return runCatching { init.await() }.getOrDefault(false)
    if (timeoutMs <= 0L) return false
    return withTimeoutOrNull(timeoutMs) { init.await() } ?: false
}
