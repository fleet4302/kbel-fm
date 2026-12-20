package com.kuntradio.app.spotify

import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.util.Base64
import androidx.browser.customtabs.CustomTabsIntent
import com.google.gson.Gson
import com.google.gson.annotations.SerializedName
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import okhttp3.FormBody
import okhttp3.OkHttpClient
import okhttp3.Request
import java.security.MessageDigest
import java.security.SecureRandom

data class AuthState(
    val clientId: String = "",
    val isLoggedIn: Boolean = false,
    val displayName: String? = null,
    val isPremium: Boolean = true,
    val error: String? = null
)

private data class TokenResponse(
    @SerializedName("access_token") val accessToken: String,
    @SerializedName("token_type") val tokenType: String,
    @SerializedName("expires_in") val expiresIn: Long,
    @SerializedName("refresh_token") val refreshToken: String?,
    @SerializedName("scope") val scope: String?
)

class SpotifyAuthManager(
    private val context: Context,
    private val httpClient: OkHttpClient = OkHttpClient(),
    private val gson: Gson = Gson()
) {
    companion object {
        const val DEFAULT_CLIENT_ID = "1e7c9f14ab5c488782183a1ac7e1ec78"
        const val REDIRECT_URI = "kuntradio://callback"
        private const val PREFS_NAME = "kunt_radio_auth"
        private const val KEY_CLIENT_ID = "client_id"
        private const val KEY_ACCESS_TOKEN = "access_token"
        private const val KEY_REFRESH_TOKEN = "refresh_token"
        private const val KEY_EXPIRES_AT = "expires_at"
        private const val KEY_CODE_VERIFIER = "code_verifier"
        private const val KEY_OAUTH_STATE = "oauth_state"
        private const val KEY_DISPLAY_NAME = "display_name"
        private const val KEY_IS_PREMIUM = "is_premium"

        private val SCOPES = listOf(
            "user-library-read",
            "playlist-read-private",
            "playlist-read-collaborative",
            "user-read-playback-position",
            "user-read-playback-state",
            "user-modify-playback-state",
            "user-read-private",
            "app-remote-control"
        ).joinToString(" ")
    }

    private val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    /**
     * Only one token refresh at a time (M1). Spotify can rotate the refresh token on each use,
     * so two parallel refreshes with the same old token made one of them fail with 400 and
     * the app logged the user out.
     */
    private val refreshMutex = Mutex()

    private val _authState = MutableStateFlow(loadInitialState())
    val authState: StateFlow<AuthState> = _authState.asStateFlow()

    private fun loadInitialState(): AuthState {
        val clientId = prefs.getString(KEY_CLIENT_ID, DEFAULT_CLIENT_ID)?.ifBlank { DEFAULT_CLIENT_ID } ?: DEFAULT_CLIENT_ID
        val hasToken = !prefs.getString(KEY_ACCESS_TOKEN, null).isNullOrBlank() ||
            !prefs.getString(KEY_REFRESH_TOKEN, null).isNullOrBlank()
        return AuthState(
            clientId = clientId,
            isLoggedIn = hasToken && clientId.isNotBlank(),
            displayName = prefs.getString(KEY_DISPLAY_NAME, null),
            isPremium = prefs.getBoolean(KEY_IS_PREMIUM, true)
        )
    }

    fun getClientId(): String =
        prefs.getString(KEY_CLIENT_ID, DEFAULT_CLIENT_ID)?.trim()?.ifBlank { DEFAULT_CLIENT_ID } ?: DEFAULT_CLIENT_ID

    fun saveClientId(clientId: String) {
        val cleaned = clientId.trim()
        prefs.edit().putString(KEY_CLIENT_ID, cleaned).apply()
        _authState.value = _authState.value.copy(clientId = cleaned, error = null)
    }

    @Synchronized fun startLogin(activityContext: Context) {
        val clientId = getClientId()
        if (clientId.isBlank()) {
            _authState.value = _authState.value.copy(error = "Enter your Spotify Client ID first.")
            return
        }

        val verifier = generateCodeVerifier()
        val challenge = generateCodeChallenge(verifier)
        val state = generateCodeVerifier().take(32)
        prefs.edit()
            .putString(KEY_CODE_VERIFIER, verifier)
            .putString(KEY_OAUTH_STATE, state)
            .commit()

        val uri = Uri.Builder()
            .scheme("https")
            .authority("accounts.spotify.com")
            .appendPath("authorize")
            .appendQueryParameter("client_id", clientId)
            .appendQueryParameter("response_type", "code")
            .appendQueryParameter("redirect_uri", REDIRECT_URI)
            .appendQueryParameter("code_challenge_method", "S256")
            .appendQueryParameter("code_challenge", challenge)
            .appendQueryParameter("state", state)
            .appendQueryParameter("scope", SCOPES)
            .appendQueryParameter("show_dialog", "true")
            .build()

        val customTabsIntent = CustomTabsIntent.Builder()
            .setShowTitle(true)
            .build()
        try {
            customTabsIntent.launchUrl(activityContext, uri)
        } catch (_: Exception) {
            val fallback = Intent(Intent.ACTION_VIEW, uri).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            activityContext.startActivity(fallback)
        }
    }

    suspend fun handleAuthCallback(uri: Uri): Result<Unit> = withContext(Dispatchers.IO) {
        val error = uri.getQueryParameter("error")
        if (!error.isNullOrBlank()) {
            val msg = "Spotify sign-in cancelled or denied: $error"
            _authState.value = _authState.value.copy(error = msg)
            return@withContext Result.failure(IllegalStateException(msg))
        }

        val code = uri.getQueryParameter("code")
        if (code.isNullOrBlank()) {
            return@withContext Result.failure(IllegalArgumentException("Missing authorization code."))
        }

        // L3: reject callbacks that didn't come from the login we started
        val expectedState = prefs.getString(KEY_OAUTH_STATE, null)
        val returnedState = uri.getQueryParameter("state")
        if (expectedState.isNullOrBlank() || expectedState != returnedState) {
            val msg = "Sign-in response didn't match this login attempt. Please try again."
            _authState.value = _authState.value.copy(error = msg)
            return@withContext Result.failure(IllegalStateException(msg))
        }

        val verifier = prefs.getString(KEY_CODE_VERIFIER, null)
            ?: return@withContext Result.failure(IllegalStateException("Missing PKCE verifier. Please retry login."))
        val clientId = getClientId()

        val body = FormBody.Builder()
            .add("grant_type", "authorization_code")
            .add("code", code)
            .add("redirect_uri", REDIRECT_URI)
            .add("client_id", clientId)
            .add("code_verifier", verifier)
            .build()

        val request = Request.Builder()
            .url("https://accounts.spotify.com/api/token")
            .post(body)
            .build()

        try {
            httpClient.newCall(request).execute().use { response ->
                val text = response.body?.string().orEmpty()
                if (!response.isSuccessful) {
                    val msg = "Token exchange failed (${response.code}): $text"
                    _authState.value = _authState.value.copy(error = msg)
                    return@withContext Result.failure(IllegalStateException(msg))
                }
                val token = gson.fromJson(text, TokenResponse::class.java)
                synchronized(this@SpotifyAuthManager) {
                    if (prefs.getString(KEY_CODE_VERIFIER, null) != verifier) {
                        return@withContext Result.failure(IllegalStateException("Sign-in expired"))
                    }
                    saveTokens(token)
                    prefs.edit().remove(KEY_CODE_VERIFIER).remove(KEY_OAUTH_STATE).apply()
                    _authState.value = _authState.value.copy(isLoggedIn = true, error = null)
                }
                Result.success(Unit)
            }
        } catch (e: Exception) {
            _authState.value = _authState.value.copy(error = e.message ?: "Network error during login")
            Result.failure(e)
        }
    }

    suspend fun getValidAccessToken(): String? = withContext(Dispatchers.IO) {
        currentTokenIfFresh()?.let { return@withContext it }
        refreshMutex.withLock {
            // Another caller may have refreshed while we waited for the lock
            currentTokenIfFresh() ?: refreshAccessToken()
        }
    }

    private fun currentTokenIfFresh(): String? {
        val token = prefs.getString(KEY_ACCESS_TOKEN, null)
        val expiresAt = prefs.getLong(KEY_EXPIRES_AT, 0L)
        return if (!token.isNullOrBlank() && System.currentTimeMillis() < expiresAt - 60_000L) token else null
    }

    private fun refreshAccessToken(): String? {
        val refreshToken = prefs.getString(KEY_REFRESH_TOKEN, null) ?: return null
        val clientId = getClientId()
        if (clientId.isBlank()) return null

        val body = FormBody.Builder()
            .add("grant_type", "refresh_token")
            .add("refresh_token", refreshToken)
            .add("client_id", clientId)
            .build()

        val request = Request.Builder()
            .url("https://accounts.spotify.com/api/token")
            .post(body)
            .build()

        return try {
            httpClient.newCall(request).execute().use { response ->
                val text = response.body?.string().orEmpty()
                if (!response.isSuccessful) {
                    // Only a revoked/expired refresh token means "signed out"; anything else
                    // (rate limit, server hiccup) is transient and must not log the user out.
                    if (response.code == 400 && text.contains("invalid_grant")) {
                        synchronized(this) {
                            if (prefs.getString(KEY_REFRESH_TOKEN, null) == refreshToken) logout()
                        }
                    }
                    return null
                }
                val token = gson.fromJson(text, TokenResponse::class.java)
                synchronized(this) {
                    if (prefs.getString(KEY_REFRESH_TOKEN, null) != refreshToken) return null
                    saveTokens(token)
                    token.accessToken
                }
            }
        } catch (_: Exception) {
            null
        }
    }

    @Synchronized fun updateProfile(displayName: String?, isPremium: Boolean) {
        if (!_authState.value.isLoggedIn) return
        prefs.edit()
            .putString(KEY_DISPLAY_NAME, displayName)
            .putBoolean(KEY_IS_PREMIUM, isPremium)
            .apply()
        _authState.value = _authState.value.copy(
            displayName = displayName,
            isPremium = isPremium
        )
    }

    @Volatile var onLogout: (() -> Unit)? = null

    @Synchronized fun logout() {
        prefs.edit()
            .remove(KEY_ACCESS_TOKEN)
            .remove(KEY_REFRESH_TOKEN)
            .remove(KEY_EXPIRES_AT)
            .remove(KEY_CODE_VERIFIER)
            .remove(KEY_OAUTH_STATE)
            .remove(KEY_DISPLAY_NAME)
            .remove(KEY_IS_PREMIUM)
            .apply()
        _authState.value = AuthState(clientId = getClientId(), isLoggedIn = false)
        onLogout?.invoke()
    }

    private fun saveTokens(token: TokenResponse) {
        val expiresAt = System.currentTimeMillis() + token.expiresIn * 1000L
        prefs.edit().apply {
            putString(KEY_ACCESS_TOKEN, token.accessToken)
            putLong(KEY_EXPIRES_AT, expiresAt)
            if (!token.refreshToken.isNullOrBlank()) {
                putString(KEY_REFRESH_TOKEN, token.refreshToken)
            }
            apply()
        }
    }

    private fun generateCodeVerifier(): String {
        val bytes = ByteArray(64)
        SecureRandom().nextBytes(bytes)
        return Base64.encodeToString(bytes, Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING)
    }

    private fun generateCodeChallenge(verifier: String): String {
        val digest = MessageDigest.getInstance("SHA-256").digest(verifier.toByteArray(Charsets.US_ASCII))
        return Base64.encodeToString(digest, Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING)
    }

    fun getAppSha1Fingerprint(): String {
        return try {
            val pm = context.packageManager
            val signatures = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                val info = pm.getPackageInfo(context.packageName, PackageManager.GET_SIGNING_CERTIFICATES)
                info.signingInfo?.apkContentsSigners
            } else {
                @Suppress("DEPRECATION")
                pm.getPackageInfo(context.packageName, PackageManager.GET_SIGNATURES).signatures
            }
            val cert = signatures?.firstOrNull()?.toByteArray() ?: return "Unavailable"
            val md = MessageDigest.getInstance("SHA-1").digest(cert)
            md.joinToString(":") { "%02X".format(it) }
        } catch (_: Exception) {
            "Unavailable"
        }
    }
}
