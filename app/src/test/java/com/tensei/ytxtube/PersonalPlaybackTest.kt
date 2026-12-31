package com.tensei.ytxtube

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class PersonalPlaybackTest {
    private fun video(id: String, title: String, author: String) =
        VideoItem(id, title, author, null, null, null, 180, 0, null)

    @Test fun matchingSearchOutranksRecentHistoryAndDeduplicates() {
        val match = video("1", "Molinos de viento", "Mägo de Oz")
        val other = video("2", "Jazz en vivo", "Trio Azul")
        val queue = rankPersonalPlayback(listOf(match), listOf(other, match), listOf("Mägo de Oz"))
        assertEquals(listOf("1", "2"), queue.map { it.id })
    }

    @Test fun missingHistoryAndSearchResultsDoesNotAddGenericContent() {
        assertTrue(rankPersonalPlayback(emptyList(), emptyList(), emptyList()).isEmpty())
    }
}
