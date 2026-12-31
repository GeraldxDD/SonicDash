package com.tensei.ytxtube

import android.content.Context
import androidx.annotation.OptIn
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Slider
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.media3.common.C
import androidx.media3.common.audio.AudioProcessor
import androidx.media3.common.audio.BaseAudioProcessor
import androidx.media3.common.util.UnstableApi
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.roundToInt

internal object PlaybackSound {
    private val prefs by lazy {
        YTXTubeApplication.appContext.getSharedPreferences("sonicdash_sound", Context.MODE_PRIVATE)
    }
    private var loaded = false
    var mix by mutableStateOf(SoundMix())
        private set

    // The playback thread reads an immutable snapshot, independent of Compose state.
    @Volatile var playbackMix = SoundMix()
        private set

    fun load() {
        if (loaded) return
        loaded = true
        update(SoundMix(
            prefs.getInt("volume", 100).coerceIn(0, 300),
            sonicBands.map { prefs.getInt("dsp_${it.second}", 0).coerceIn(-10, 10) },
        ))
    }

    fun setVolume(value: Int) = update(mix.copy(volume = value.coerceIn(0, 300)))

    fun setBand(index: Int, value: Int) {
        val gains = mix.gains.toMutableList().apply { this[index] = value.coerceIn(-10, 10) }
        update(mix.copy(gains = gains))
    }

    fun reset() = update(SoundMix())

    private fun update(next: SoundMix) {
        mix = next
        playbackMix = next
        prefs.edit().apply {
            putInt("volume", next.volume)
            sonicBands.forEachIndexed { i, band -> putInt("dsp_${band.second}", next.gains[i]) }
        }.apply()
    }
}

@OptIn(UnstableApi::class)
internal class SonicDashAudioProcessor : BaseAudioProcessor() {
    private lateinit var dsp: SoundDsp
    private var channel = 0

    override fun onConfigure(inputAudioFormat: AudioProcessor.AudioFormat): AudioProcessor.AudioFormat {
        if (inputAudioFormat.encoding != C.ENCODING_PCM_16BIT) {
            throw AudioProcessor.UnhandledAudioFormatException(inputAudioFormat)
        }
        return inputAudioFormat
    }

    override fun onFlush(streamMetadata: AudioProcessor.StreamMetadata) {
        dsp = SoundDsp(inputAudioFormat.sampleRate, inputAudioFormat.channelCount)
        channel = 0
    }

    override fun queueInput(source: ByteBuffer) {
        dsp.configure(PlaybackSound.playbackMix)
        val output = replaceOutputBuffer(source.remaining())
        if (dsp.isNeutral) {
            output.put(source)
        } else {
            source.order(ByteOrder.LITTLE_ENDIAN)
            output.order(ByteOrder.LITTLE_ENDIAN)
            while (source.remaining() >= Short.SIZE_BYTES) {
                output.putShort(dsp.sample(source.short, channel))
                channel = (channel + 1) % inputAudioFormat.channelCount
            }
        }
        output.flip()
    }
}

@Composable
internal fun PlaybackSoundOptions() {
    val mix = PlaybackSound.mix
    Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp)) {
        Text("Volumen · ${mix.volume}%", style = MaterialTheme.typography.titleSmall)
        Slider(value = mix.volume.toFloat(), valueRange = 0f..300f,
            onValueChange = { PlaybackSound.setVolume(it.roundToInt()) },
            modifier = Modifier.semantics { contentDescription = "Volumen" })
        Text("Ecualizador", style = MaterialTheme.typography.titleSmall)
        sonicBands.forEachIndexed { index, (label, hz) ->
            Text("$label · $hz Hz · ${mix.gains[index]} dB")
            Slider(value = mix.gains[index].toFloat(), valueRange = -10f..10f,
                onValueChange = { PlaybackSound.setBand(index, it.roundToInt()) },
                modifier = Modifier.semantics { contentDescription = label })
        }
        TextButton(onClick = PlaybackSound::reset) { Text("Restablecer sonido") }
    }
}
