package com.kuntradio.app.radio

import com.google.gson.Gson
import com.google.gson.annotations.SerializedName
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import okhttp3.Request
import org.xmlpull.v1.XmlPullParser
import org.xmlpull.v1.XmlPullParserFactory
import java.io.FilterInputStream
import java.io.InputStream
import java.net.URLEncoder
import kotlin.math.abs

enum class ChapterSource {
    DESCRIPTION,
    RSS_CHAPTERS,
    TIMER_FALLBACK
}

data class ChapterMarker(
    val startMs: Long,
    val title: String,
    val source: ChapterSource
)

private data class ItunesSearchResponse(val results: List<ItunesPodcastResult> = emptyList())
private data class ItunesPodcastResult(
    val collectionName: String? = null,
    val feedUrl: String? = null
)

private data class PodcastIndexChaptersJson(
    val chapters: List<PodcastIndexChapterItem> = emptyList()
)

private data class PodcastIndexChapterItem(
    @SerializedName("startTime") val startTimeSec: Double = 0.0,
    val title: String? = null
)

class ChapterResolver(
    private val httpClient: OkHttpClient = OkHttpClient(),
    private val gson: Gson = Gson()
) {
    private val timestampRegex = Regex("""(?<!\d)(?:(\d{1,2}):)?(\d{1,2}):(\d{2})(?!\d)""")

    suspend fun resolveChapters(
        showName: String,
        episodeName: String,
        description: String,
        durationMs: Long
    ): List<ChapterMarker> = withContext(Dispatchers.IO) {
        val fromDescription = parseDescriptionTimestamps(description, durationMs, ChapterSource.DESCRIPTION)
        if (fromDescription.size >= 2) {
            return@withContext fromDescription
        }

        // Try public RSS feed lookup via iTunes Search for non-exclusive podcasts
        val fromRss = runCatching { fetchRssChapters(showName, episodeName, durationMs) }
            .getOrDefault(emptyList())
        if (fromRss.size >= 2) {
            return@withContext fromRss
        }

        fromDescription
    }

    fun parseDescriptionTimestamps(
        text: String,
        durationMs: Long,
        source: ChapterSource
    ): List<ChapterMarker> {
        if (text.isBlank()) return emptyList()
        val markers = mutableListOf<ChapterMarker>()

        text.lines().forEach { rawLine ->
            val line = rawLine.trim()
            if (line.isBlank()) return@forEach
            val match = timestampRegex.find(line) ?: return@forEach

            val hours = match.groupValues[1].toLongOrNull() ?: 0L
            val mins = match.groupValues[2].toLongOrNull() ?: return@forEach
            val secs = match.groupValues[3].toLongOrNull() ?: return@forEach
            if (mins >= 60 || secs >= 60) return@forEach

            val ms = ((hours * 3600L) + (mins * 60L) + secs) * 1000L
            if (durationMs > 0L && ms >= durationMs - 5_000L) return@forEach

            val cleanedTitle = line.replace(match.value, "")
                .replace(Regex("""^[\s\-–—:|()\[\]]+"""), "")
                .replace(Regex("""[\s\-–—:|()\[\]]+$"""), "")
                .trim()
                .ifBlank { "Chapter ${markers.size + 1}" }

            markers.add(ChapterMarker(startMs = ms, title = cleanedTitle.take(64), source = source))
        }

        return markers
            .sortedBy { it.startMs }
            .fold(mutableListOf()) { acc, item ->
                if (acc.isEmpty() || abs(item.startMs - acc.last().startMs) >= 15_000L) {
                    acc.add(item)
                }
                acc
            }
    }

    private fun fetchRssChapters(
        showName: String,
        episodeName: String,
        durationMs: Long
    ): List<ChapterMarker> {
        val encoded = URLEncoder.encode(showName, "UTF-8")
        val searchReq = Request.Builder()
            .url("https://itunes.apple.com/search?media=podcast&entity=podcast&limit=3&term=$encoded")
            .get()
            .build()

        val feedUrl = httpClient.newCall(searchReq).execute().use { resp ->
            if (!resp.isSuccessful) return emptyList()
            val parsed = gson.fromJson(resp.body?.string().orEmpty(), ItunesSearchResponse::class.java)
            parsed.results.firstOrNull { !it.feedUrl.isNullOrBlank() }?.feedUrl
        } ?: return emptyList()

        // L6: stream-parse the feed instead of loading it all into a String (some feeds are
        // 10+ MB). Feeds are newest-first, so we usually find the episode early and stop.
        httpClient.newCall(Request.Builder().url(feedUrl).get().build()).execute().use { resp ->
            if (!resp.isSuccessful) return emptyList()
            val stream = resp.body?.byteStream() ?: return emptyList()
            return try {
                parseFeedForEpisode(CappedInputStream(stream, MAX_FEED_BYTES), episodeName, durationMs)
            } catch (_: Exception) {
                emptyList() // malformed feed or size cap reached before a match
            }
        }
    }

    private fun parseFeedForEpisode(
        input: InputStream,
        episodeName: String,
        durationMs: Long
    ): List<ChapterMarker> {
        val targetNorm = normalize(episodeName)
        val factory = XmlPullParserFactory.newInstance().apply { isNamespaceAware = true }
        val parser = factory.newPullParser().apply { setInput(input, null) }

        var inItem = false
        var currentTitle = ""
        var currentDesc = ""
        var chaptersJsonUrl: String? = null
        val podloveChapters = mutableListOf<ChapterMarker>()

        var event = parser.eventType
        while (event != XmlPullParser.END_DOCUMENT) {
            when (event) {
                XmlPullParser.START_TAG -> {
                    val tag = parser.name.lowercase()
                    when {
                        tag == "item" -> {
                            inItem = true
                            currentTitle = ""
                            currentDesc = ""
                            chaptersJsonUrl = null
                            podloveChapters.clear()
                        }
                        inItem && tag == "title" -> {
                            currentTitle = parser.nextText()
                        }
                        inItem && (tag == "description" || tag == "encoded") -> {
                            val txt = parser.nextText()
                            if (txt.length > currentDesc.length) currentDesc = txt
                        }
                        inItem && tag == "chapters" -> {
                            val urlAttr = parser.getAttributeValue(null, "url")
                            if (!urlAttr.isNullOrBlank()) {
                                chaptersJsonUrl = urlAttr
                            }
                        }
                        inItem && tag == "chapter" -> {
                            val startAttr = parser.getAttributeValue(null, "start")
                            val titleAttr = parser.getAttributeValue(null, "title")
                            val ms = parseClockToMs(startAttr)
                            if (ms != null) {
                                podloveChapters.add(
                                    ChapterMarker(
                                        startMs = ms,
                                        title = titleAttr?.take(64).orEmpty().ifBlank { "Chapter" },
                                        source = ChapterSource.RSS_CHAPTERS
                                    )
                                )
                            }
                        }
                    }
                }
                XmlPullParser.END_TAG -> {
                    if (parser.name.lowercase() == "item" && inItem) {
                        inItem = false
                        val normTitle = normalize(currentTitle)
                        val isMatch = normTitle == targetNorm ||
                            (normTitle.length > 12 && targetNorm.contains(normTitle)) ||
                            (targetNorm.length > 12 && normTitle.contains(targetNorm))

                        if (isMatch) {
                            if (podloveChapters.size >= 2) {
                                return podloveChapters.sortedBy { it.startMs }
                            }
                            if (!chaptersJsonUrl.isNullOrBlank()) {
                                val jsonChapters = fetchJsonChapters(chaptersJsonUrl!!)
                                if (jsonChapters.size >= 2) return jsonChapters
                            }
                            val stripped = currentDesc.replace(Regex("<[^>]+>"), "\n")
                            val descChapters = parseDescriptionTimestamps(
                                stripped,
                                durationMs,
                                ChapterSource.RSS_CHAPTERS
                            )
                            if (descChapters.size >= 2) return descChapters
                            return emptyList()
                        }
                    }
                }
            }
            event = parser.next()
        }
        return emptyList()
    }

    private fun fetchJsonChapters(url: String): List<ChapterMarker> {
        return try {
            httpClient.newCall(Request.Builder().url(url).get().build()).execute().use { resp ->
                if (!resp.isSuccessful) return emptyList()
                val parsed = gson.fromJson(resp.body?.string().orEmpty(), PodcastIndexChaptersJson::class.java)
                parsed.chapters.mapIndexed { idx, ch ->
                    ChapterMarker(
                        startMs = (ch.startTimeSec * 1000.0).toLong(),
                        title = ch.title?.take(64).orEmpty().ifBlank { "Chapter ${idx + 1}" },
                        source = ChapterSource.RSS_CHAPTERS
                    )
                }.sortedBy { it.startMs }
            }
        } catch (_: Exception) {
            emptyList()
        }
    }

    private fun parseClockToMs(raw: String?): Long? {
        if (raw.isNullOrBlank()) return null
        val cleaned = raw.substringBefore('.').trim()
        val parts = cleaned.split(":").mapNotNull { it.toLongOrNull() }
        return when (parts.size) {
            3 -> ((parts[0] * 3600L) + (parts[1] * 60L) + parts[2]) * 1000L
            2 -> ((parts[0] * 60L) + parts[1]) * 1000L
            1 -> parts[0] * 1000L
            else -> null
        }
    }

    private fun normalize(s: String): String =
        s.lowercase().replace(Regex("[^a-z0-9]"), "")

    private companion object {
        const val MAX_FEED_BYTES = 6L * 1024 * 1024
    }

    /** Ends the stream (as EOF-with-error) once [limit] bytes have been read. */
    private class CappedInputStream(input: InputStream, private val limit: Long) : FilterInputStream(input) {
        private var count = 0L
        override fun read(): Int {
            if (count >= limit) throw java.io.IOException("Feed exceeds size cap")
            val b = super.read()
            if (b >= 0) count++
            return b
        }
        override fun read(b: ByteArray, off: Int, len: Int): Int {
            if (count >= limit) throw java.io.IOException("Feed exceeds size cap")
            val n = super.read(b, off, minOf(len.toLong(), limit - count).toInt())
            if (n > 0) count += n
            return n
        }
    }
}
