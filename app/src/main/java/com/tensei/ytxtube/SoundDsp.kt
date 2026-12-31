package com.tensei.ytxtube

import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.pow
import kotlin.math.sin
import kotlin.math.tanh

internal val sonicBands = listOf(
    "Bajo" to 80,
    "Graves" to 250,
    "Voz" to 1000,
    "Presencia" to 3500,
    "Brillo" to 10000,
)

internal data class SoundMix(val volume: Int = 100, val gains: List<Int> = List(sonicBands.size) { 0 })

/** Processes decoded samples. Each channel has its own filter history. */
internal class SoundDsp(private val sampleRate: Int, private val channelCount: Int) {
    private var mix = SoundMix()
    private var filters: List<List<PeakFilter>> = emptyList()

    fun configure(next: SoundMix) {
        if (next.gains != mix.gains) {
            filters = List(channelCount) {
                sonicBands.zip(next.gains).filter { (band, gain) ->
                    gain != 0 && band.second < sampleRate / 2
                }.map { (band, gain) -> PeakFilter(band.second, sampleRate, gain) }
            }
        }
        mix = next
    }

    val isNeutral get() = mix.volume == 100 && mix.gains.all { it == 0 }

    fun sample(value: Short, channel: Int): Short {
        if (mix.volume == 0) return 0
        if (isNeutral) return value
        var signal = value / 32768.0
        filters.getOrNull(channel)?.forEach { signal = it.process(signal) }
        signal *= mix.volume / 100.0
        // Keep extra gain and EQ boosts within the PCM output range.
        if (signal > 0.92) signal = 0.92 + 0.08 * tanh((signal - 0.92) / 0.08)
        else if (signal < -0.92) signal = -0.92 + 0.08 * tanh((signal + 0.92) / 0.08)
        return (signal * 32768.0).toInt().coerceIn(-32768, 32767).toShort()
    }
}

private class PeakFilter(frequency: Int, sampleRate: Int, gain: Int) {
    private val a = 10.0.pow(gain / 40.0)
    private val w = 2.0 * PI * frequency / sampleRate
    private val alpha = sin(w) / 2.0
    private val a0 = 1.0 + alpha / a
    private val b0 = (1.0 + alpha * a) / a0
    private val b1 = -2.0 * cos(w) / a0
    private val b2 = (1.0 - alpha * a) / a0
    private val a2 = (1.0 - alpha / a) / a0
    private var z1 = 0.0
    private var z2 = 0.0

    fun process(input: Double): Double {
        val output = input * b0 + z1
        z1 = input * b1 + z2 - b1 * output
        z2 = input * b2 - a2 * output
        return output
    }
}
