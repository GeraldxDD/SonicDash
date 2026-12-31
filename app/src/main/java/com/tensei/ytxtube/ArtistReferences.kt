package com.tensei.ytxtube

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CancellationException

internal fun artistKey(name: String): String = java.text.Normalizer.normalize(name.lowercase(), java.text.Normalizer.Form.NFKD)
    .replace(Regex("\\p{M}+"), "").replace(Regex("(?:\\s*-\\s*topic|vevo)$"), "")
    .replace(Regex("[^\\p{L}\\p{N}]"), "")

@Composable
internal fun ArtistReferences(item: VideoItem, existing: List<VideoItem>, music: Boolean, onOpen: (VideoItem) -> Unit) {
    var found by remember(item.id) { mutableStateOf(emptyList<VideoItem>()) }
    var loading by remember(item.id) { mutableStateOf(true) }
    val artist = artistKey(item.channel)
    LaunchedEffect(item.id, item.channel, music) {
        loading = true
        try {
            found = if (artist.isBlank() || artist in setOf("youtube", "youtubecreator")) emptyList()
                else if (music) YouTube.searchMusic(item.channel) else YouTube.search(item.channel)
        } catch (e: CancellationException) { throw e }
        catch (_: Exception) { found = emptyList() }
        finally { loading = false }
    }
    val matches = (existing + found).distinctBy { it.id }
        .filter { it.id != item.id && artist.isNotBlank() && artistKey(it.channel) == artist }.take(8)
    Column(Modifier.fillMaxWidth().padding(12.dp)) {
        Text(if (item.channel.isBlank()) "Del mismo artista" else "Más de ${item.channel}")
        if (matches.isEmpty()) Text(if (loading) "Buscando contenido…" else "No hay coincidencias de este artista.")
        matches.forEach { video ->
            TextButton(onClick = { onOpen(video) }) { Text(video.title) }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun ArtistReferencesSheet(item: VideoItem, existing: List<VideoItem>, music: Boolean, onClose: () -> Unit, onOpen: (VideoItem) -> Unit) {
    ModalBottomSheet(onDismissRequest = onClose) {
        Column(Modifier.heightIn(max = 475.dp).verticalScroll(rememberScrollState())) {
            ArtistReferences(item, existing, music, onOpen)
        }
    }
}
