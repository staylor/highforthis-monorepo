package com.highforthis.core.model

import com.highforthis.api.PostsQuery
import com.highforthis.core.config.AppConfiguration

data class PostArtworkImage(
    val id: String,
    val url: String,
)

object PostArtwork {
    const val MAX_IMAGES = 5
    const val DEFAULT_WIDTH = 300
    const val LARGE_TEXT_WIDTH = 640

    fun select(
        post: PostsQuery.Node,
        width: Int = DEFAULT_WIDTH,
        seed: String = "",
        uploadsRoot: String = AppConfiguration.uploadsUrl,
    ): List<PostArtworkImage> {
        fun images(width: Int) =
            shuffleAndLimit(
                collectCovers(post, width, uploadsRoot).ifEmpty { collectFeatured(post, width, uploadsRoot) },
                seed,
            )

        val images = images(width)
        // A collage of five draws all but the first half as tall
        return if (images.size < MAX_IMAGES) images else images.take(1) + images(width / 2).drop(1)
    }

    internal fun shuffleAndLimit(
        images: List<PostArtworkImage>,
        seed: String,
    ): List<PostArtworkImage> =
        images
            .mapIndexed { index, image -> IndexedArtwork(image, index, fnv1a32("$seed:${image.id}")) }
            .sortedWith(compareBy<IndexedArtwork> { it.hash }.thenBy { it.index })
            .take(MAX_IMAGES)
            .map { it.image }

    /**
     * FNV-1a 32-bit unsigned hash over UTF-16 code units, matching the website and Apple app.
     */
    internal fun fnv1a32(input: String): UInt {
        var hash = 2_166_136_261u
        for (unit in input) {
            hash = hash xor unit.code.toUInt()
            hash *= 16_777_619u
        }
        return hash
    }

    private fun collectCovers(
        post: PostsQuery.Node,
        width: Int,
        uploadsRoot: String,
    ): List<PostArtworkImage> {
        val children =
            post.editorState
                ?.root
                ?.children
                .orEmpty()
        val seen = mutableSetOf<String>()
        val result = mutableListOf<PostArtworkImage>()

        for (child in children) {
            if (child == null) continue
            child.onAlbumNode?.album?.let { album ->
                val url = Artwork.sizedUrl(album.artwork.artwork_artwork, maximumWidth = width)
                if (url != null) {
                    val key = "album-${album.id}"
                    if (seen.add(key)) {
                        result.add(PostArtworkImage(id = key, url = url))
                    }
                }
            }
            child.onImageNode?.image?.let { image ->
                val chosenFile =
                    ImageRendition.best(image.crops, width) { it.width }?.fileName
                        ?: image.fileName
                val url = AppConfiguration.uploadUrl(image.destination, chosenFile, uploadsRoot)
                if (url != null && seen.add(image.id)) {
                    result.add(PostArtworkImage(id = image.id, url = url))
                }
            }
        }
        return result
    }

    private fun collectFeatured(
        post: PostsQuery.Node,
        width: Int,
        uploadsRoot: String,
    ): List<PostArtworkImage> {
        val media = post.featuredMedia.orEmpty()
        val seen = mutableSetOf<String>()
        val result = mutableListOf<PostArtworkImage>()

        for (item in media) {
            val upload = item.onImageUpload ?: continue
            val chosenFile =
                ImageRendition.best(upload.crops, width) { it.width }?.fileName
                    ?: upload.fileName
            val url = AppConfiguration.uploadUrl(upload.destination, chosenFile, uploadsRoot)
            if (url != null && seen.add(item.id)) {
                result.add(PostArtworkImage(id = item.id, url = url))
            }
        }
        return result
    }

    private data class IndexedArtwork(
        val image: PostArtworkImage,
        val index: Int,
        val hash: UInt,
    )
}
