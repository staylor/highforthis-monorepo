package com.highforthis.core.model

import com.highforthis.api.fragment.Video_video
import com.highforthis.core.config.WebUrls
import okhttp3.HttpUrl

object Videos {
    const val THUMBNAIL_TARGET_WIDTH = 480

    fun youtubeWatchUrl(dataId: String): String? {
        val trimmed = dataId.trim()
        if (trimmed.isEmpty()) return null
        return HttpUrl
            .Builder()
            .scheme("https")
            .host("www.youtube.com")
            .addPathSegment("watch")
            .addQueryParameter("v", trimmed)
            .build()
            .toString()
    }

    fun bestThumbnailUrl(
        video: Video_video,
        targetWidth: Int = THUMBNAIL_TARGET_WIDTH,
    ): String? {
        val chosen = ImageRendition.best(video.thumbnails, targetWidth) { it.width } ?: return null
        return WebUrls.parseWebUrl(chosen.url)
    }
}
