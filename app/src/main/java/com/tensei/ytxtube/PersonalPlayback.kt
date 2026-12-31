package com.tensei.ytxtube

/** Rank only candidates from the user's searches or listening history; never add starter content. */
internal fun rankPersonalPlayback(
    results: List<VideoItem>,
    history: List<VideoItem>,
    searches: List<String>,
): List<VideoItem> {
    fun words(text: String): Set<String> = text.lowercase()
        .split(Regex("[^\\p{L}\\p{N}]+")).filter { it.length >= 3 }.toSet()
    val tastes = searches.take(8).map(::words)
    val recent = history.take(20).mapIndexed { index, item -> item.id to (20 - index) }.toMap()
    return (results + history).distinctBy { it.id }.sortedByDescending { item ->
        val terms = words("${item.title} ${item.channel}")
        val score = tastes.mapIndexed { index, query ->
            if (query.isNotEmpty() && terms.containsAll(query)) (8 - index) * 4 else 0
        }.sum()
        score + (recent[item.id] ?: 0)
    }.take(16)
}
