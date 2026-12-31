package com.tensei.ytxtube

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.CloudDownload
import androidx.compose.material.icons.rounded.SystemUpdate
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.kyant.backdrop.Backdrop
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch

@Immutable
data class UpdateInfo(
    val version: String,
    val tag: String,
    val notes: String,
    val apkUrl: String,
    val sizeBytes: Long,
    val digest: String? = null,
)

/**
 * Shown when the GitHub release body is empty (or when testing an APK that is
 * newer than the latest published release). Keep this in sync with the build.
 */
internal val RELEASE_NOTES = """
    • Added Caption support: Choose from all available subtitle and caption languages in the player without playback interruption.
    • Fixed bottom bar: Liquid Glass active pill now renders behind tab icons and labels, matches glass blur at rest, and clears on hold.
    • Added multiple Google/YouTube account login: Easily add, switch between, or remove accounts with smooth switching animations.
    • Added landscape video gestures switch: Easily turn on or off volume (right edge) and brightness (left edge) vertical swipes in Settings.
    • Adaptive stream quality: Auto resolution adapts to your measured connection speed to prevent buffering on videos and Shorts.
    • Reorganized Settings: Appearance & Theme followed by General with corrected switch text layouts.
    • Replaced header mark with the official SonicDash app icon.
""".trimIndent()

@Stable
internal class UpdateState(private val scope: CoroutineScope) {
    var status by mutableStateOf(ReleaseUpdates.status.value)
        private set
    val info get() = status.info
    val downloading get() = status.phase == UpdatePhase.Downloading
    val progress get() = status.progress
    var visible by mutableStateOf(false)
        private set
    var confirmOnForeground by mutableStateOf(false)
        private set
    var checking by mutableStateOf(false)
        private set
    var error by mutableStateOf<String?>(null)
        private set
    var message by mutableStateOf<String?>(null)

    init {
        scope.launch { ReleaseUpdates.status.collect { status = it } }
    }

    fun check(context: Context) {
        if (checking) return
        checking = true
        scope.launch {
            try {
                ReleaseUpdates.restore(context)
                val result = ReleaseUpdates.check(context)
                if (result.info != null) visible = true
                else message = "SonicDash está actualizado."
            } catch (e: CancellationException) {
                throw e
            } catch (e: IncompatibleRelease) {
                message = e.message
            } catch (_: Exception) {
                message = "No se pudo consultar la actualización."
            } finally {
                checking = false
            }
        }
    }

    fun install(context: Context, auto: Boolean, checkpoint: () -> UpdatePlaybackResume?) {
        val current = status
        if (current.info == null || current.phase !in setOf(UpdatePhase.Ready, UpdatePhase.Confirm, UpdatePhase.Failed)) return
        if (auto && (Build.VERSION.SDK_INT < 31 || current.phase != UpdatePhase.Ready || !ReleaseUpdates.allowed(context))) return
        if (!ReleaseUpdates.allowed(context)) {
            runCatching { context.startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:${context.packageName}"))) }
            return
        }
        if (!UpdateResumeStore.save(context, current.versionCode, checkpoint())) {
            error = "No se pudo guardar la reproducción. Vuelve a intentar."
            return
        }
        error = null
        visible = false
        val confirmation = if (current.phase == UpdatePhase.Confirm) ReleaseUpdates.takeConfirmation() else null
        confirmOnForeground = !auto && confirmation == null
        if (confirmation != null) {
            runCatching { context.startActivity(confirmation) }.onFailure {
                message = "No se pudo abrir el instalador. Vuelve a tocar la nube."
            }
        } else {
            // On older Android, request confirmation from a user-initiated session.
            scope.launch { ReleaseUpdates.submit(context, current, allowSilent = auto || current.phase == UpdatePhase.Ready) }
        }
    }

    fun dismiss() { visible = false }
}

@Composable
internal fun UpdateCloud(state: UpdateState, modifier: Modifier, onClick: () -> Unit) {
    val phase = state.status.phase
    val active = phase == UpdatePhase.Downloading || phase == UpdatePhase.Installing
    var pulse by remember { mutableStateOf(false) }
    LaunchedEffect(active) {
        pulse = false
        while (active) {
            pulse = !pulse
            delay(2_000)
        }
    }
    val label = when (phase) {
        UpdatePhase.Downloading -> "Descargando actualización: ${(state.progress * 100).toInt()}%"
        UpdatePhase.Installing -> "Instalando actualización"
        UpdatePhase.Confirm -> "Confirmar instalación de SonicDash"
        UpdatePhase.Ready -> "Instalar actualización de SonicDash"
        UpdatePhase.Failed -> "Reintentar actualización de SonicDash"
        UpdatePhase.Idle -> return
    }
    Box(modifier.size(32.dp).clip(CircleShape)
        .background(MaterialTheme.colorScheme.surface.copy(alpha = if (pulse) 0.85f else 0.5f))
        .clickable(enabled = !active, onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        Icon(Icons.Rounded.CloudDownload, contentDescription = label,
            tint = MaterialTheme.colorScheme.onSurface.copy(alpha = if (active && !pulse) 0.45f else 0.95f),
            modifier = Modifier.size(18.dp))
    }
}

fun isNewerVersion(remote: String, current: String): Boolean {
    fun parts(value: String) = value.trim()
        .removePrefix("v")
        .removePrefix("V")
        .substringBefore('-')
        .split('.')
        .map { it.toIntOrNull() ?: 0 }
    val r = parts(remote)
    val c = parts(current)
    for (i in 0 until maxOf(r.size, c.size)) {
        val a = r.getOrElse(i) { 0 }
        val b = c.getOrElse(i) { 0 }
        if (a != b) return a > b
    }
    return false
}

private fun formatUpdateSize(bytes: Long): String = when {
    bytes <= 0L -> ""
    bytes >= 1024L * 1024L -> String.format("%.1f MB", bytes / (1024f * 1024f))
    bytes >= 1024L -> "${bytes / 1024L} KB"
    else -> "$bytes B"
}

@Composable
internal fun UpdateOverlay(state: UpdateState, backdrop: Backdrop, onInstall: () -> Unit) {
    val update = state.info
    val c = MaterialTheme.colorScheme

    AnimatedVisibility(
        visible = state.visible && update != null,
        enter = fadeIn(tween(180)),
        exit = fadeOut(tween(150)),
    ) {
        Box(
            Modifier
                .fillMaxSize()
                .background(Color.Black.copy(alpha = 0.38f))
                .clickable(
                    interactionSource = remember { MutableInteractionSource() },
                    indication = null,
                ) { state.dismiss() },
            contentAlignment = Alignment.Center,
        ) {
            AnimatedVisibility(
                visible = state.visible,
                enter = scaleIn(
                    animationSpec = spring(dampingRatio = 0.78f, stiffness = 380f),
                    initialScale = 0.86f,
                ) + fadeIn(tween(220)),
                exit = scaleOut(tween(140), targetScale = 0.94f) + fadeOut(tween(140)),
            ) {
                Column(
                    modifier = Modifier
                        .padding(22.dp)
                        .widthIn(max = 410.dp)
                        .clip(RoundedCornerShape(30.dp))
                        .liquidGlass(
                            backdrop,
                            glassSpec(
                                shape = RoundedCornerShape(30.dp),
                                tint = glassFill(0.9f),
                                blur = 26.dp,
                                refractionHeight = 16.dp,
                                refractionAmount = 24.dp,
                            ),
                        )
                        .clickable(
                            interactionSource = remember { MutableInteractionSource() },
                            indication = null,
                        ) { }
                        .padding(22.dp),
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Box(
                            Modifier
                                .size(46.dp)
                                .clip(CircleShape)
                                .background(c.primary.copy(alpha = 0.16f)),
                            contentAlignment = Alignment.Center,
                        ) {
                            Icon(
                                Icons.Rounded.SystemUpdate,
                                contentDescription = null,
                                tint = c.primary,
                                modifier = Modifier.size(26.dp),
                            )
                        }
                        Spacer(Modifier.width(13.dp))
                        Column(Modifier.weight(1f)) {
                            Text(
                                "Update available",
                                color = c.onSurface,
                                fontSize = 19.sp,
                                fontWeight = FontWeight.Bold,
                            )
                            Text(
                                "SonicDash ${update?.version.orEmpty()}" +
                                    formatUpdateSize(update?.sizeBytes ?: 0L).let { if (it.isBlank()) "" else " · $it" },
                                color = c.onSurfaceVariant,
                                fontSize = 12.5.sp,
                                fontWeight = FontWeight.Medium,
                            )
                        }
                        Box(
                            Modifier
                                .size(34.dp)
                                .clip(CircleShape)
                                .pressable(onClick = { state.dismiss() }),
                            contentAlignment = Alignment.Center,
                        ) {
                            Icon(
                                Icons.Rounded.Close,
                                contentDescription = "Close update dialog",
                                tint = c.onSurfaceVariant,
                                modifier = Modifier.size(19.dp),
                            )
                        }
                    }

                    Spacer(Modifier.height(16.dp))
                    Text(
                        "What's new",
                        color = c.onSurface,
                        fontSize = 13.sp,
                        fontWeight = FontWeight.Bold,
                    )
                    Spacer(Modifier.height(6.dp))
                    Text(
                        update?.notes?.trim()?.ifBlank { RELEASE_NOTES } ?: RELEASE_NOTES,
                        color = c.onSurface.copy(alpha = 0.92f),
                        fontSize = 13.5.sp,
                        lineHeight = 20.sp,
                        maxLines = 9,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(max = 172.dp)
                            .verticalScroll(rememberScrollState()),
                    )

                    state.error?.let { message ->
                        Spacer(Modifier.height(12.dp))
                        Text(
                            message,
                            color = c.error,
                            fontSize = 12.5.sp,
                            fontWeight = FontWeight.Medium,
                        )
                    }

                    if (state.downloading) {
                        Spacer(Modifier.height(16.dp))
                        LinearProgressIndicator(
                            progress = { state.progress },
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(6.dp)
                                .clip(CircleShape),
                            color = c.primary,
                            trackColor = c.onSurface.copy(alpha = 0.12f),
                        )
                        Spacer(Modifier.height(7.dp))
                        Text(
                            "${(state.progress * 100).toInt()}% · downloading SonicDash.apk",
                            color = c.onSurfaceVariant,
                            fontSize = 11.5.sp,
                            fontWeight = FontWeight.Medium,
                        )
                    }

                    Spacer(Modifier.height(18.dp))
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.End,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        TextButton(
                            onClick = {
                                state.dismiss()
                            },
                        ) {
                            Text(
                                "Cancel",
                                color = c.onSurfaceVariant,
                                fontWeight = FontWeight.SemiBold,
                            )
                        }
                        Spacer(Modifier.width(6.dp))
                        Button(
                            onClick = onInstall,
                            enabled = !state.downloading,
                            colors = ButtonDefaults.buttonColors(
                                containerColor = c.primary,
                                contentColor = c.onPrimary,
                            ),
                        ) {
                            if (state.checking) {
                                CircularProgressIndicator(
                                    modifier = Modifier.size(16.dp),
                                    strokeWidth = 2.dp,
                                    color = c.onPrimary,
                                )
                            } else {
                                Text(
                                    "Install",
                                    fontWeight = FontWeight.Bold,
                                    fontSize = 13.sp,
                                )
                            }
                        }
                    }
                    Spacer(Modifier.height(2.dp))
                    Text(
                        "Downloaded from GitHub Releases · ${update?.tag.orEmpty()}",
                        color = c.onSurfaceVariant.copy(alpha = 0.7f),
                        fontSize = 10.5.sp,
                        textAlign = TextAlign.Center,
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
            }
        }
    }
}
