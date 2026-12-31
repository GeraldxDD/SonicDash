package com.tensei.ytxtube

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ReleaseUpdatesTest {
    private val official = "https://github.com/GeraldxDD/SonicDash/releases/download/v2.4.3/SonicDash.apk"
    private fun release(url: String = official, name: String = "SonicDash.apk", size: Long = 4_000_000L) =
        JSONObject().put("tag_name", "v2.4.3").put("assets", JSONArray().put(
            JSONObject().put("name", name).put("size", size).put("browser_download_url", url),
        ))

    @Test fun selectsOnlyAnOfficialNewerRelease() {
        val update = checkNotNull(ReleaseUpdates.parseRelease(release()))
        assertEquals(official, update.apkUrl)
        assertTrue(isNewerVersion(update.version, "2.4.2"))
        assertNull(ReleaseUpdates.parseRelease(release().put("prerelease", true)))
        assertNull(ReleaseUpdates.parseRelease(release().put("tag_name", "v2.4.3-beta.1")))
    }

    @Test fun rejectsOtherReposAssetsAndOversizeDownloads() {
        assertNull(ReleaseUpdates.parseRelease(release(official.replace("GeraldxDD", "another-owner"))))
        assertNull(ReleaseUpdates.parseRelease(release(official.replace("https:", "http:"))))
        assertNull(ReleaseUpdates.parseRelease(release(name = "SonicDash-prueba.apk")))
        assertNull(ReleaseUpdates.parseRelease(release(size = 70L * 1024 * 1024)))
    }
}
