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
            latestVersion.removePrefix("v") != currentVersion.removePrefix("v")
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
        private const val KEY_THEME = "visual_theme"
        private const val KEY_ACCELERATED_CYCLE = "accelerated_cycle"
        const val DEFAULT_GITHUB_REPO = "fleet4302/kunt-fm"
        const val DEFAULT_THEME = "forest"
    }

    private val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    private val _updateState = MutableStateFlow(
        UpdateUiState(
            githubRepo = prefs.getString(KEY_GITHUB_REPO, DEFAULT_GITHUB_REPO)
                ?.ifBlank { DEFAULT_GITHUB_REPO } ?: DEFAULT_GITHUB_REPO
        )
    )
    val updateState: StateFlow<UpdateUiState> = _updateState.asStateFlow()

    private val _selectedTheme = MutableStateFlow(
        prefs.getString(KEY_THEME, DEFAULT_THEME) ?: DEFAULT_THEME
    )
    val selectedTheme: StateFlow<String> = _selectedTheme.asStateFlow()

    private val _acceleratedCycle = MutableStateFlow(
        prefs.getBoolean(KEY_ACCELERATED_CYCLE, false)
    )
    val acceleratedCycle: StateFlow<Boolean> = _acceleratedCycle.asStateFlow()

    fun saveTheme(themeId: String) {
        prefs.edit().putString(KEY_THEME, themeId).apply()
        _selectedTheme.value = themeId
    }

    fun saveAcceleratedCycle(enabled: Boolean) {
        prefs.edit().putBoolean(KEY_ACCELERATED_CYCLE, enabled).apply()
        _acceleratedCycle.value = enabled
    }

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
                val upToDate = latestClean.isBlank() || latestClean == BuildConfig.VERSION_NAME.removePrefix("v")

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
                        while (true) {
                            val read = input.read(buf)
                            if (read <= 0) break
                            output.write(buf, 0, read)
                            copied += read
                            _updateState.value = _updateState.value.copy(
                                downloadProgress = (copied.toFloat() / total.toFloat()).coerceIn(0f, 1f)
                            )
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
