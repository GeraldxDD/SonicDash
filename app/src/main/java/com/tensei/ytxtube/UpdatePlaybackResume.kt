package com.tensei.ytxtube

import android.content.Context
import org.json.JSONObject

internal data class UpdatePlaybackResume(
    val item: VideoItem,
    val position: Long,
    val play: Boolean,
    val music: Boolean,
    val expanded: Boolean,
    val tab: String,
)

internal object UpdateResumeStore {
    private fun prefs(context: Context) = context.getSharedPreferences("updated_player", Context.MODE_PRIVATE)

    fun save(context: Context, target: Long, resume: UpdatePlaybackResume?): Boolean {
        val editor = prefs(context).edit().clear()
        if (resume != null) {
            val item = resume.item
            editor.putString("checkpoint", JSONObject()
                .put("target", target).put("time", System.currentTimeMillis()).put("id", item.id)
                .put("title", item.title).put("channel", item.channel).put("thumbnail", item.thumbnail)
                .put("localUri", item.localUri).put("duration", item.durationSec)
                .put("live", item.isLive).put("position", resume.position).put("play", resume.play)
                .put("music", resume.music).put("expanded", resume.expanded).put("tab", resume.tab)
                .toString())
        }
        return editor.commit()
    }

    fun take(context: Context): UpdatePlaybackResume? {
        val prefs = prefs(context)
        val raw = prefs.getString("checkpoint", null) ?: return null
        return runCatching {
            val json = JSONObject(raw)
            if (json.getLong("target") > BuildConfig.VERSION_CODE) return null
            prefs.edit().remove("checkpoint").apply()
            if (System.currentTimeMillis() - json.getLong("time") !in 0..604_800_000) return null
            val item = VideoItem(
                id = json.getString("id"), title = json.getString("title"), channel = json.getString("channel"),
                channelUrl = null, thumbnail = json.optString("thumbnail").takeIf { it.isNotBlank() },
                avatar = null, durationSec = json.optLong("duration"), views = -1L, uploaded = null,
                localUri = json.optString("localUri").takeIf { it.isNotBlank() },
                isLive = json.optBoolean("live"),
            )
            UpdatePlaybackResume(item, json.optLong("position").coerceAtLeast(0), json.optBoolean("play"),
                json.optBoolean("music"), json.optBoolean("expanded"), json.optString("tab"))
        }.getOrNull()
    }
}
