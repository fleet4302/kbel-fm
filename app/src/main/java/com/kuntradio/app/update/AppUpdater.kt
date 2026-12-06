package com.kuntradio.app.update

import android.content.Context
import android.content.Intent
import androidx.core.content.FileProvider
import com.google.gson.Gson
import com.google.gson.annotations.SerializedName
import com.kuntradio.app.BuildConfig
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import okhttp3.Request
import java.io.File

data class UpdateUiState(
    val githubRepo: String = "",
    val currentVersion: String = BuildConfig.VERSION_NAME,
    val latestVersion: String? = null,
    val downloadUrl: String? = null,
    val releaseNotes: String? = null,
    val isChecking: Boolean = false,
    val isDownloading: Boolean = false,
    val downloadProgress: Float = 0f,
    val statusText: String? = null
) {
    val hasUpdate: Boolean
        get() = !latestVersion.isNullOrBlank() &&
            !downloadUrl.isNullOrBlank() &&
            isNewerVersion(latestVersion, currentVersion)
}

/** Semantic "a > b" for tags like v3.3.1 / 3.4.0 (never offers a downgrade). */
internal fun isNewerVersion(a: String, b: String): Boolean {
    fun parts(v: String) = v.trim().removePrefix("v").split('.', '-')
        .map { it.takeWhile(Char::isDigit).toIntOrNull() ?: 0 }
    val pa = parts(a)
    val pb = parts(b)
    for (i in 0 until maxOf(pa.size, pb.size)) {
        val x = pa.getOrElse(i) { 0 }
        val y = pb.getOrElse(i) { 0 }
        if (x != y) return x > y
    }
    return false
}

private data class GitHubRelease(
    @SerializedName("tag_name") val tagName: String? = null,
    val body: String? = null,
    val assets: List<GitHubAsset> = emptyList()
)

private data class GitHubAsset(
    val name: String? = null,
    @SerializedName("browser_download_url") val browserDownloadUrl: String? = null
)

class AppUpdater(
    private val context: Context,
    private val httpClient: OkHttpClient = OkHttpClient(),
    private val gson: Gson = Gson()
) {
    companion object {
        private const val PREFS_NAME = "kunt_fm_prefs"
        private const val KEY_GITHUB_REPO = "github_repo"
        const val DEFAULT_GITHUB_REPO = "fleet4302/kbel-fm"
        /** The repo's name before the KBEL FM rename (v3.5.0); GitHub redirects it, but we store the new one. */
        const val LEGACY_GITHUB_REPO = "fleet4302/kunt-fm"

        /** Stored release source → the one to use: blank or the pre-rename default becomes the current default. */
        fun resolveGithubRepo(stored: String?): String {
            val s = stored?.trim().orEmpty()
            return if (s.isBlank() || s.equals(LEGACY_GITHUB_REPO, ignoreCase = true)) DEFAULT_GITHUB_REPO else s
        }
    }

    private val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    private val _updateState = MutableStateFlow(
        UpdateUiState(
            githubRepo = resolveGithubRepo(prefs.getString(KEY_GITHUB_REPO, null))
        )
    )
    val updateState: StateFlow<UpdateUiState> = _updateState.asStateFlow()

    fun saveGithubRepo(repo: String) {
        val cleaned = repo.trim()
            .removePrefix("https://github.com/")
            .removePrefix("http://github.com/")
            .trim('/')
        prefs.edit().putString(KEY_GITHUB_REPO, cleaned).apply()
        _updateState.value = _updateState.value.copy(githubRepo = cleaned, statusText = null)
    }

    suspend fun checkForUpdate() = withContext(Dispatchers.IO) {
        val repo = _updateState.value.githubRepo.trim()
        if (repo.isBlank() || !repo.contains("/")) {
            _updateState.value = _updateState.value.copy(
                statusText = "Enter a GitHub repo as owner/repo first."
            )
            return@withContext
        }

        _updateState.value = _updateState.value.copy(isChecking = true, statusText = "Checking GitHub Releases…")
        try {
            val req = Request.Builder()
                .url("https://api.github.com/repos/$repo/releases/latest")
                .header("Accept", "application/vnd.github+json")
                .header("User-Agent", "KuntFM-Android")
                .get()
                .build()

            httpClient.newCall(req).execute().use { resp ->
                val body = resp.body?.string().orEmpty()
                if (!resp.isSuccessful) {
                    _updateState.value = _updateState.value.copy(
                        isChecking = false,
                        statusText = "No release found (${resp.code})."
                    )
                    return@withContext
                }
                val rel = gson.fromJson(body, GitHubRelease::class.java)
                val tag = rel.tagName.orEmpty().trim()
                val apkAsset = rel.assets.firstOrNull { it.name?.endsWith(".apk", ignoreCase = true) == true }
                val latestClean = tag.removePrefix("v")
                val upToDate = latestClean.isBlank() || !isNewerVersion(latestClean, BuildConfig.VERSION_NAME)

                _updateState.value = _updateState.value.copy(
                    isChecking = false,
                    latestVersion = tag.ifBlank { null },
                    downloadUrl = apkAsset?.browserDownloadUrl,
                    releaseNotes = rel.body,
                    statusText = when {
                        apkAsset == null -> "Release $tag has no APK attached."
                        upToDate -> "You're on the latest version (v${BuildConfig.VERSION_NAME})."
                        else -> "Update $tag is ready to install!"
                    }
                )
            }
        } catch (e: Exception) {
            _updateState.value = _updateState.value.copy(
                isChecking = false,
                statusText = "Check failed: ${e.message}"
            )
        }
    }

    suspend fun downloadAndInstall(activityContext: Context) = withContext(Dispatchers.IO) {
        val url = _updateState.value.downloadUrl ?: return@withContext
        _updateState.value = _updateState.value.copy(
            isDownloading = true,
            downloadProgress = 0f,
            statusText = "Downloading update…"
        )
        try {
            val updatesDir = File(context.cacheDir, "updates").apply { mkdirs() }
            val apkFile = File(updatesDir, "kunt-fm-update.apk")

            val req = Request.Builder().url(url).header("User-Agent", "KuntFM-Android").get().build()
            httpClient.newCall(req).execute().use { resp ->
                if (!resp.isSuccessful) throw IllegalStateException("Download failed (${resp.code})")
                val body = resp.body ?: throw IllegalStateException("Empty APK response")
                val total = body.contentLength().coerceAtLeast(1L)
                body.byteStream().use { input ->
                    apkFile.outputStream().use { output ->
                        val buf = ByteArray(16 * 1024)
                        var copied = 0L
                        var lastPercent = -1
                        while (true) {
                            val read = input.read(buf)
                            if (read <= 0) break
                            output.write(buf, 0, read)
                            copied += read
                            // Emit at most ~100 progress updates instead of one per 16 KB chunk
                            val percent = ((copied * 100) / total).toInt().coerceIn(0, 100)
                            if (percent != lastPercent) {
                                lastPercent = percent
                                _updateState.value = _updateState.value.copy(downloadProgress = percent / 100f)
                            }
                        }
                    }
                }
            }

            _updateState.value = _updateState.value.copy(
                isDownloading = false,
                downloadProgress = 1f,
                statusText = "Opening Android installer…"
            )

            withContext(Dispatchers.Main) {
                val uri = FileProvider.getUriForFile(
                    activityContext,
                    "${activityContext.packageName}.fileprovider",
                    apkFile
                )
                val installIntent = Intent(Intent.ACTION_VIEW).apply {
                    setDataAndType(uri, "application/vnd.android.package-archive")
                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                activityContext.startActivity(installIntent)
            }
        } catch (e: Exception) {
            _updateState.value = _updateState.value.copy(
                isDownloading = false,
                statusText = "Install failed: ${e.message}"
            )
        }
    }
}
