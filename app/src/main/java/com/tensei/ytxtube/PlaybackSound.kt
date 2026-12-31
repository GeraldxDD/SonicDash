package com.tensei.ytxtube

import android.content.Context
import android.media.audiofx.Equalizer
import android.media.audiofx.LoudnessEnhancer
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Slider
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp

/** Owns the platform effects for the service's active audio session. No effect uses session 0. */
internal object PlaybackSound {
    data class Band(val hz: Int, val level: Int)
    private var eq: Equalizer? = null
    private var boost: LoudnessEnhancer? = null
    private var sessionId = 0
    private val prefs by lazy {
        YTXTubeApplication.appContext.getSharedPreferences("sonicdash_sound", Context.MODE_PRIVATE)
    }
    var bands by mutableStateOf(emptyList<Band>())
        private set
    var volume by mutableStateOf(100)
        private set
    var boostAvailable by mutableStateOf(false)
        private set
    var range by mutableStateOf(-1000..1000)
        private set

    fun attach(id: Int) {
        if (id == sessionId) return
        release()
        if (id <= 0) return
        sessionId = id
        eq = runCatching { Equalizer(0, id) }.getOrNull()
        boost = runCatching { LoudnessEnhancer(id) }.getOrNull()
        boostAvailable = boost != null
        val wanted = prefs.getInt("volume", 100)
        setBoostLevel(wanted)
        val effect = eq ?: return
        runCatching {
            val limits = effect.bandLevelRange
            range = limits[0].toInt()..limits[1].toInt()
            bands = List(effect.numberOfBands.toInt()) { index ->
                val hz = effect.getCenterFreq(index.toShort()) / 1000
                Band(hz, prefs.getInt("band_$hz", 0).coerceIn(range))
            }
            bands.forEachIndexed { index, band -> effect.setBandLevel(index.toShort(), band.level.toShort()) }
            effect.enabled = bands.any { it.level != 0 }
        }.onFailure { bands = emptyList() }
    }

    fun setBoostLevel(value: Int) {
        val effect = boost ?: return
        runCatching {
            effect.setTargetGain(if (value == 300) 954 else 0)
            effect.enabled = value == 300
            volume = value
            prefs.edit().putInt("volume", value).apply()
        }.onFailure {
            boostAvailable = false
            volume = 100
        }
    }

    fun setBand(index: Int, level: Int) {
        val effect = eq ?: return
        val band = bands.getOrNull(index) ?: return
        val value = level.coerceIn(range)
        runCatching {
            effect.setBandLevel(index.toShort(), value.toShort())
            val updated = bands.toMutableList().also { it[index] = band.copy(level = value) }
            effect.enabled = updated.any { it.level != 0 }
            bands = updated
            prefs.edit().putInt("band_${band.hz}", value).apply()
        }.onFailure { bands = emptyList() }
    }

    fun release() {
        runCatching { eq?.release() }
        runCatching { boost?.release() }
        eq = null
        boost = null
        bands = emptyList()
        boostAvailable = false
        volume = 100
        sessionId = 0
    }
}

@Composable
internal fun PlaybackSoundOptions() {
    Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp)) {
        Text("Volumen")
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            FilterChip(selected = PlaybackSound.volume == 100, onClick = { PlaybackSound.setBoostLevel(100) },
                label = { Text("100%") })
            FilterChip(selected = PlaybackSound.volume == 300, onClick = { PlaybackSound.setBoostLevel(300) },
                enabled = PlaybackSound.boostAvailable, label = { Text("300%") })
        }
        Text("Ecualizador")
        if (PlaybackSound.bands.isEmpty()) Text("No disponible para la salida de audio actual.")
        PlaybackSound.bands.forEachIndexed { index, band ->
            Text("${band.hz} Hz · ${band.level / 100f} dB")
            Slider(
                value = band.level.toFloat(),
                onValueChange = { PlaybackSound.setBand(index, it.toInt()) },
                valueRange = PlaybackSound.range.let { it.first.toFloat()..it.last.toFloat() },
            )
        }
    }
}
