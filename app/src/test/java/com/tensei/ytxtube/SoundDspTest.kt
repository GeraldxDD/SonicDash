package com.tensei.ytxtube

import kotlin.math.PI
import kotlin.math.sin
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class SoundDspTest {
    @Test fun volumeAttenuatesAmplifiesAndClamps() {
        val dsp = SoundDsp(48000, 2)
        assertEquals(7000, dsp.sample(7000, 0).toInt())
        dsp.configure(SoundMix(volume = 0))
        assertEquals(0, dsp.sample(7000, 0).toInt())
        dsp.configure(SoundMix(volume = 35))
        assertEquals(2450, dsp.sample(7000, 0).toInt())
        dsp.configure(SoundMix(volume = 300))
        assertEquals(21000, dsp.sample(7000, 0).toInt())
        assertTrue(dsp.sample(Short.MAX_VALUE, 0) > 30000)
        assertTrue(dsp.sample(Short.MIN_VALUE, 0) < -30000)
    }

    @Test fun voiceBandRaisesVoiceMoreThanBassWithoutCrossingChannels() {
        fun peak(frequency: Int): Int {
            val dsp = SoundDsp(48000, 2)
            dsp.configure(SoundMix(gains = listOf(0, 0, 6, 0, 0)))
            return (0 until 4800).maxOf { i ->
                val tone = (3000 * sin(2 * PI * frequency * i / 48000)).toInt().toShort()
                val left = dsp.sample(tone, 0)
                assertEquals(0, dsp.sample(0, 1).toInt())
                left.toInt()
            }
        }
        assertTrue(peak(1000) > peak(80) * 1.7)
    }
}
