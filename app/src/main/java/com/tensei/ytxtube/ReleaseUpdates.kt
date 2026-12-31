package com.tensei.ytxtube

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInfo
import android.content.pm.PackageInstaller
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.content.pm.PackageInfoCompat
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import okhttp3.Request
import org.json.JSONObject
import java.io.File
import java.security.MessageDigest
import java.util.concurrent.TimeUnit

internal class IncompatibleRelease : Exception("La APK publicada no coincide con la firma o versión de esta instalación.")

internal enum class UpdatePhase { Idle, Downloading, Ready, Installing, Confirm, Failed }

internal data class ReleaseStatus(
    val phase: UpdatePhase = UpdatePhase.Idle,
    val info: UpdateInfo? = null,
    val progress: Float = 0f,
    val versionCode: Long = 0,
)

internal object ReleaseUpdates {
    private const val MAX_APK_BYTES = 64L * 1024 * 1024
    private const val REPO = "GeraldxDD/SonicDash"
    private val downloadHosts = setOf("github.com", "release-assets.githubusercontent.com", "objects.githubusercontent.com")
    private val mutex = Mutex()
    private val mutableStatus = MutableStateFlow(ReleaseStatus())
    val status = mutableStatus.asStateFlow()

    private fun prefs(context: Context) = context.getSharedPreferences("android_release_update", Context.MODE_PRIVATE)
    private fun folder(context: Context) = File(context.filesDir, "release-update").apply { mkdirs() }
    private fun apk(context: Context) = File(folder(context), "SonicDash.apk")
    private fun installer(context: Context) = context.packageManager.packageInstaller
    private val connected = Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()

    // The callback intent is used only after a user taps the cloud while the activity is visible.
    private var confirmationIntent: Intent? = null

    private fun workManager(context: Context): WorkManager? = try {
        WorkManager.getInstance(context.applicationContext)
    } catch (error: Exception) {
        android.util.Log.w("SonicDash", "Background updates unavailable", error)
        null
    } catch (error: LinkageError) {
        android.util.Log.w("SonicDash", "Background updates unavailable", error)
        null
    }

    fun schedule(context: Context) {
        val work = workManager(context) ?: return
        work.enqueueUniquePeriodicWork("sonicdash-release-periodic", ExistingPeriodicWorkPolicy.KEEP,
            PeriodicWorkRequestBuilder<ReleaseUpdateWorker>(1, TimeUnit.HOURS)
                .setConstraints(connected).setInitialDelay(1, TimeUnit.HOURS).build())
        checkSoon(context)
    }

    fun checkSoon(context: Context) {
        workManager(context)?.enqueueUniqueWork("sonicdash-release-now", ExistingWorkPolicy.KEEP,
            OneTimeWorkRequestBuilder<ReleaseUpdateWorker>().setConstraints(connected).build())
    }

    suspend fun restore(context: Context) = withContext(Dispatchers.IO) { mutex.withLock {
        if (mutableStatus.value.phase != UpdatePhase.Idle) return@withLock
        val prefs = prefs(context)
        val info = prefs.getString("metadata", null)?.let(::decode) ?: return@withLock
        val code = prefs.getLong("versionCode", 0)
        if (code <= BuildConfig.VERSION_CODE || !apk(context).isFile) {
            clear(context)
        } else {
            val sessionId = prefs.getInt("session", -1)
            if (sessionId >= 0 && installer(context).getSessionInfo(sessionId) != null) {
                // If the old process lost a confirmation callback, allow a tap to restart it.
                mutableStatus.value = ReleaseStatus(UpdatePhase.Confirm, info, versionCode = code)
            } else {
                mutableStatus.value = ReleaseStatus(UpdatePhase.Ready, info, versionCode = code)
            }
        }
    } }

    suspend fun check(context: Context): ReleaseStatus = withContext(Dispatchers.IO) { mutex.withLock {
        val before = mutableStatus.value
        if (before.phase in setOf(UpdatePhase.Installing, UpdatePhase.Confirm)) return@withLock before
        var partial: File? = null
        try {
            val update = latest() ?: return@withLock before
            if (!isNewerVersion(update.version, BuildConfig.VERSION_NAME)) return@withLock before
            if (prefs(context).getString("rejected_tag", null) == update.tag) throw IncompatibleRelease()
            if (before.info?.version == update.version && apk(context).isFile &&
                before.phase in setOf(UpdatePhase.Ready, UpdatePhase.Failed)) return@withLock before
            mutableStatus.value = ReleaseStatus(UpdatePhase.Downloading, update)
            val temp = File.createTempFile("SonicDash-", ".part", folder(context))
            partial = temp
            download(update, temp)
            val code = try {
                verifyApk(context, temp, update.version)
            } catch (_: Exception) {
                prefs(context).edit().putString("rejected_tag", update.tag).apply()
                throw IncompatibleRelease()
            }
            check(temp.renameTo(apk(context)))
            check(prefs(context).edit().putString("metadata", encode(update)).putLong("versionCode", code)
                .remove("session").commit())
            ReleaseStatus(UpdatePhase.Ready, update, versionCode = code).also { mutableStatus.value = it }
        } catch (e: CancellationException) {
            mutableStatus.value = before
            throw e
        } catch (e: Exception) {
            mutableStatus.value = before
            throw e
        } finally {
            partial?.delete()
        }
    } }

    private fun latest(): UpdateInfo? {
        val request = Request.Builder().url("https://api.github.com/repos/$REPO/releases/latest")
            .header("Accept", "application/vnd.github+json").build()
        return Net.client.newCall(request).execute().use { response ->
            if (response.code == 404) return null
            check(response.isSuccessful) { "Release HTTP ${response.code}" }
            val json = JSONObject(checkNotNull(response.body).string())
            parseRelease(json)
        }
    }

    internal fun parseRelease(json: JSONObject): UpdateInfo? {
        if (json.optBoolean("draft") || json.optBoolean("prerelease")) return null
        val tag = json.optString("tag_name")
        if (!Regex("""v[0-9]{1,6}\.[0-9]{1,6}\.[0-9]{1,6}""").matches(tag)) return null
        val assets = json.optJSONArray("assets") ?: return null
        val url = "https://github.com/$REPO/releases/download/$tag/SonicDash.apk"
        for (i in 0 until assets.length()) {
            val asset = assets.optJSONObject(i) ?: continue
            if (asset.optString("name") != "SonicDash.apk" || asset.optString("browser_download_url") != url) continue
            val size = asset.optLong("size")
            if (size !in 1..MAX_APK_BYTES) return null
            val digest = asset.optString("digest").takeUnless { it.isBlank() || it == "null" }
            if (digest != null && !Regex("sha256:[a-fA-F0-9]{64}").matches(digest)) return null
            return UpdateInfo(tag.drop(1), tag, json.optString("body").take(8000), url, size, digest)
        }
        return null
    }

    private suspend fun download(info: UpdateInfo, file: File) {
        val request = Request.Builder().url(info.apkUrl).build()
        Net.client.newCall(request).execute().use { response ->
            check(response.isSuccessful && response.request.url.isHttps && response.request.url.host in downloadHosts)
            val body = checkNotNull(response.body)
            val digest = MessageDigest.getInstance("SHA-256")
            body.byteStream().use { input ->
                file.outputStream().use { output ->
                    val buffer = ByteArray(64 * 1024)
                    var count = 0L
                    var previous = -1
                    while (true) {
                        currentCoroutineContext().ensureActive()
                        val bytes = input.read(buffer)
                        if (bytes < 0) break
                        count += bytes
                        check(count <= info.sizeBytes)
                        output.write(buffer, 0, bytes)
                        digest.update(buffer, 0, bytes)
                        val percent = (count * 100 / info.sizeBytes).toInt()
                        if (percent != previous) {
                            previous = percent
                            mutableStatus.value = ReleaseStatus(UpdatePhase.Downloading, info, percent / 100f)
                        }
                    }
                    check(count == info.sizeBytes)
                }
            }
            info.digest?.let { expected ->
                val actual = digest.digest().joinToString("") { "%02x".format(it.toInt() and 255) }
                check(expected.equals("sha256:$actual", ignoreCase = true))
            }
        }
    }

    @Suppress("DEPRECATION")
    private fun verifyApk(context: Context, file: File, version: String): Long {
        val manager = context.packageManager
        val flags = if (Build.VERSION.SDK_INT >= 28) PackageManager.GET_SIGNING_CERTIFICATES else PackageManager.GET_SIGNATURES
        fun signatures(pkg: PackageInfo) = if (Build.VERSION.SDK_INT >= 28) {
            pkg.signingInfo?.apkContentsSigners.orEmpty().toSet()
        } else pkg.signatures.orEmpty().toSet()
        val installed = manager.getPackageInfo(context.packageName, flags)
        val candidate = checkNotNull(manager.getPackageArchiveInfo(file.path, flags))
        val certs = signatures(installed)
        check(candidate.packageName == context.packageName && candidate.versionName == version)
        check(certs.isNotEmpty() && certs == signatures(candidate))
        return PackageInfoCompat.getLongVersionCode(candidate).also {
            check(it > PackageInfoCompat.getLongVersionCode(installed))
        }
    }

    fun allowed(context: Context): Boolean =
        Build.VERSION.SDK_INT < 26 || context.packageManager.canRequestPackageInstalls()

    suspend fun submit(context: Context, ready: ReleaseStatus, allowSilent: Boolean) =
        withContext(Dispatchers.IO) { mutex.withLock {
            if (ready != mutableStatus.value || !allowed(context)) return@withLock
            val info = ready.info ?: return@withLock
            val prefs = prefs(context)
            val installer = installer(context)
            val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL).apply {
                setAppPackageName(context.packageName)
                setSize(info.sizeBytes)
                if (Build.VERSION.SDK_INT >= 31) setRequireUserAction(
                    if (allowSilent) PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED
                    else PackageInstaller.SessionParams.USER_ACTION_REQUIRED
                )
            }
            var id = -1
            try {
                val existing = prefs.getInt("session", -1)
                if (existing >= 0) runCatching { installer.abandonSession(existing) }
                confirmationIntent = null
                val file = apk(context)
                check(verifyApk(context, file, info.version) == ready.versionCode)
                id = installer.createSession(params)
                val callback = Intent(context, UpdateInstallReceiver::class.java)
                    .setAction("${context.packageName}.RELEASE_INSTALL")
                val flags = PendingIntent.FLAG_CANCEL_CURRENT or
                    (if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0)
                val pending = PendingIntent.getBroadcast(context, id, callback, flags)
                installer.openSession(id).use { session ->
                    session.openWrite("base.apk", 0, file.length()).use { output ->
                        file.inputStream().use { it.copyTo(output) }
                        session.fsync(output)
                    }
                    check(prefs.edit().putInt("session", id).commit())
                    mutableStatus.value = ready.copy(phase = UpdatePhase.Installing)
                    session.commit(pending.intentSender)
                }
            } catch (_: Exception) {
                if (id >= 0) runCatching { installer.abandonSession(id) }
                prefs.edit().remove("session").apply()
                mutableStatus.value = ready.copy(phase = UpdatePhase.Failed)
            }
        } }

    fun takeConfirmation(): Intent? = confirmationIntent.also { confirmationIntent = null }

    @Suppress("DEPRECATION")
    fun onInstallResult(context: Context, intent: Intent) {
        if (intent.action != "${context.packageName}.RELEASE_INSTALL") return
        val prefs = prefs(context)
        val session = prefs.getInt("session", -1)
        if (session < 0 || intent.getIntExtra(PackageInstaller.EXTRA_SESSION_ID, -2) != session) return
        val info = prefs.getString("metadata", null)?.let(::decode)
        val code = prefs.getLong("versionCode", 0)
        when (intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)) {
            PackageInstaller.STATUS_PENDING_USER_ACTION -> {
                confirmationIntent = if (Build.VERSION.SDK_INT >= 33) intent.getParcelableExtra(Intent.EXTRA_INTENT, Intent::class.java)
                else intent.getParcelableExtra(Intent.EXTRA_INTENT)
                mutableStatus.value = ReleaseStatus(UpdatePhase.Confirm, info, versionCode = code)
            }
            PackageInstaller.STATUS_SUCCESS -> clear(context)
            else -> {
                prefs.edit().remove("session").apply()
                mutableStatus.value = ReleaseStatus(UpdatePhase.Failed, info, versionCode = code)
            }
        }
    }

    private fun clear(context: Context) {
        apk(context).delete()
        prefs(context).edit().clear().apply()
        confirmationIntent = null
        mutableStatus.value = ReleaseStatus()
    }

    private fun encode(info: UpdateInfo) = JSONObject().put("version", info.version).put("tag", info.tag)
        .put("notes", info.notes).put("url", info.apkUrl).put("size", info.sizeBytes)
        .put("digest", info.digest).toString()

    private fun decode(raw: String): UpdateInfo? = runCatching {
        val json = JSONObject(raw)
        UpdateInfo(json.getString("version"), json.getString("tag"), json.optString("notes"),
            json.getString("url"), json.getLong("size"), json.optString("digest").ifBlank { null })
    }.getOrNull()
}

class ReleaseUpdateWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result = try {
        ReleaseUpdates.restore(applicationContext)
        ReleaseUpdates.check(applicationContext)
        Result.success()
    } catch (e: CancellationException) {
        throw e
    } catch (_: IncompatibleRelease) {
        Result.failure()
    } catch (_: Exception) {
        if (runAttemptCount < 2) Result.retry() else Result.failure()
    }
}

class UpdateInstallReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) = ReleaseUpdates.onInstallResult(context, intent)
}
