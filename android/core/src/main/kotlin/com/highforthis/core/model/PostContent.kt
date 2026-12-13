package com.highforthis.core.model

import com.highforthis.api.PostQuery
import com.highforthis.api.fragment.Video_video
import com.highforthis.api.type.HeadingTag
import com.highforthis.api.type.ListType
import com.highforthis.core.config.AppConfiguration
import com.highforthis.core.config.WebUrls
import okhttp3.HttpUrl

object LexicalFormat {
    const val BOLD = 1
    const val ITALIC = 2
    const val STRIKETHROUGH = 4
    const val UNDERLINE = 8
    const val CODE = 16

    fun isBold(format: Int): Boolean = (format and BOLD) != 0

    fun isItalic(format: Int): Boolean = (format and ITALIC) != 0

    fun isStrikethrough(format: Int): Boolean = (format and STRIKETHROUGH) != 0

    fun isUnderline(format: Int): Boolean = (format and UNDERLINE) != 0

    fun isCode(format: Int): Boolean = (format and CODE) != 0
}

data class TextRun(
    val text: String,
    val format: Int = 0,
) {
    val isBold: Boolean get() = LexicalFormat.isBold(format)
    val isItalic: Boolean get() = LexicalFormat.isItalic(format)
    val isStrikethrough: Boolean get() = LexicalFormat.isStrikethrough(format)
    val isUnderline: Boolean get() = LexicalFormat.isUnderline(format)
    val isCode: Boolean get() = LexicalFormat.isCode(format)
}

data class ListItemBlock(
    val runs: List<TextRun>,
    val lists: List<ListBlock> = emptyList(),
) {
    val plainText: String
        get() = runs.joinToString("") { it.text }
}

data class ListBlock(
    val numbered: Boolean,
    val start: Int = 1,
    val items: List<ListItemBlock>,
)

data class AlbumBlock(
    val id: String,
    val artistName: String?,
    val albumName: String?,
    val url: String,
    val coverUrl: String?,
) {
    val hasTitledHeader: Boolean
        get() = !artistName.isNullOrEmpty() && !albumName.isNullOrEmpty()

    /** Plain text representation matching `"$artistName – $albumName"` (en-dash). */
    val plainTitle: String?
        get() = if (hasTitledHeader) "$artistName \u2013 $albumName" else null
}

data class ImageBlock(
    val url: String,
    val aspectRatio: Double,
    val altText: String,
)

sealed interface PostBlock {
    val extraTopSpacingDp: Int
        get() = 0

    data class Heading(
        val level: Int,
        val runs: List<TextRun>,
    ) : PostBlock {
        override val extraTopSpacingDp: Int
            get() = if (level == 3) 28 else 8

        val plainText: String
            get() = runs.joinToString("") { it.text }
    }

    data class Paragraph(
        val runs: List<TextRun>,
    ) : PostBlock {
        val plainText: String
            get() = runs.joinToString("") { it.text }
    }

    data class Quote(
        val runs: List<TextRun>,
    ) : PostBlock {
        val plainText: String
            get() = runs.joinToString("") { it.text }
    }

    data class Code(
        val runs: List<TextRun>,
    ) : PostBlock {
        val plainText: String
            get() = runs.joinToString("") { it.text }
    }

    data class BulletOrNumberList(
        val list: ListBlock,
    ) : PostBlock

    data class Album(
        val album: AlbumBlock,
    ) : PostBlock {
        override val extraTopSpacingDp: Int
            get() = 28
    }

    data class Image(
        val image: ImageBlock,
    ) : PostBlock

    data class Video(
        val video: Video_video,
    ) : PostBlock
}

object PostContent {
    const val IMAGE_TARGET_WIDTH = 640

    fun blocks(
        post: PostQuery.Post,
        uploadsRoot: String = AppConfiguration.uploadsUrl,
    ): List<PostBlock> =
        post.editorState?.root?.children.orEmpty().mapNotNull { child ->
            if (child == null) null else convertChild(child, uploadsRoot)
        }

    private fun convertChild(
        child: PostQuery.Child,
        uploadsRoot: String,
    ): PostBlock? {
        child.onAlbumNode?.let { albumNode ->
            val albumId = albumNode.albumId?.takeIf { it.isNotEmpty() } ?: return null
            val live = albumNode.album
            val artist = (live?.artistName ?: albumNode.artistName)?.takeIf { it.isNotEmpty() }
            val name = (live?.name ?: albumNode.name)?.takeIf { it.isNotEmpty() }
            val url =
                WebUrls.parseWebUrl(live?.url)
                    ?: WebUrls.parseWebUrl(albumNode.url)
                    ?: HttpUrl
                        .Builder()
                        .scheme("https")
                        .host("music.apple.com")
                        .addPathSegment("us")
                        .addPathSegment("album")
                        .addPathSegment(albumId)
                        .build()
                        .toString()
            val coverUrl = WebUrls.parseWebUrl(live?.cover)
            return PostBlock.Album(
                AlbumBlock(
                    id = albumId,
                    artistName = artist,
                    albumName = name,
                    url = url,
                    coverUrl = coverUrl,
                ),
            )
        }

        child.onImageNode?.let { imageNode ->
            val image = imageNode.image ?: return null
            val block = convertImage(image, uploadsRoot) ?: return null
            return PostBlock.Image(block)
        }

        child.onVideoNode?.let { videoNode ->
            val video = videoNode.video?.video_video ?: return null
            return PostBlock.Video(video)
        }

        child.onListNode?.let { listNode ->
            val list = convertList(listNode) ?: return null
            return PostBlock.BulletOrNumberList(list)
        }

        val element = child.onElementNodeType ?: return null
        val runs = collectRuns(element.children)
        if (runs.none { it.text.trim().isNotEmpty() }) return null

        child.onHeadingNode?.let { headingNode ->
            val level = headingNode.tag.level()
            return PostBlock.Heading(level = level, runs = runs)
        }

        return when (element.type) {
            "paragraph" -> PostBlock.Paragraph(runs)
            "quote" -> PostBlock.Quote(runs)
            "code" -> PostBlock.Code(runs)
            else -> null
        }
    }

    private fun convertImage(
        image: PostQuery.Image,
        uploadsRoot: String,
    ): ImageBlock? {
        val altText = image.altText.orEmpty()
        val validCrops = image.crops.filter { it.height > 0 && it.width > 0 }
        val chosenCrop = ImageRendition.best(validCrops, IMAGE_TARGET_WIDTH) { it.width }
        if (chosenCrop != null) {
            val url = AppConfiguration.uploadUrl(image.destination, chosenCrop.fileName, uploadsRoot)
            if (url != null) {
                return ImageBlock(
                    url = url,
                    aspectRatio = chosenCrop.width.toDouble() / chosenCrop.height.toDouble(),
                    altText = altText,
                )
            }
        }
        val width = image.width ?: return null
        val height = image.height ?: return null
        if (width <= 0 || height <= 0) return null
        val url = AppConfiguration.uploadUrl(image.destination, image.fileName, uploadsRoot) ?: return null
        return ImageBlock(
            url = url,
            aspectRatio = width.toDouble() / height.toDouble(),
            altText = altText,
        )
    }

    private fun convertList(listNode: PostQuery.OnListNode): ListBlock? {
        val entries = listNode.entries
        if (entries.isEmpty()) return null

        val childrenByParent = HashMap<Int?, MutableList<Int>>()
        for (i in entries.indices) {
            val parent = entries[i].parentIndex?.takeIf { it in 0 until i }
            childrenByParent.getOrPut(parent) { mutableListOf() }.add(i)
        }

        val rootItems = buildListItems(entries, childrenByParent, parentIndex = null)
        if (rootItems.isEmpty()) return null
        return ListBlock(
            numbered = listNode.listType == ListType.number,
            start = listNode.start ?: 1,
            items = rootItems,
        )
    }

    private fun buildListItems(
        entries: List<PostQuery.Entry>,
        childrenByParent: Map<Int?, List<Int>>,
        parentIndex: Int?,
    ): List<ListItemBlock> {
        val childIndices = childrenByParent[parentIndex].orEmpty()
        val items = mutableListOf<ListItemBlock>()

        for (entryIndex in childIndices) {
            val entry = entries[entryIndex]
            if (entry.type != "listitem") continue
            val subIndices = childrenByParent[entryIndex].orEmpty()

            val allNestedLists = subIndices.isNotEmpty() && subIndices.all { entries[it].type == "list" }
            if (allNestedLists && items.isNotEmpty()) {
                val mergedLists = subIndices.mapNotNull { buildNestedList(entries, childrenByParent, it) }
                if (mergedLists.isNotEmpty()) {
                    val prev = items.last()
                    items[items.lastIndex] = prev.copy(lists = prev.lists + mergedLists)
                }
                continue
            }

            val runs = mutableListOf<TextRun>()
            val nestedLists = mutableListOf<ListBlock>()
            for (subIndex in subIndices) {
                val sub = entries[subIndex]
                when (sub.type) {
                    "list" -> {
                        buildNestedList(entries, childrenByParent, subIndex)?.let { nestedLists.add(it) }
                    }

                    "linebreak" -> {
                        runs.add(TextRun("\n", 0))
                    }

                    "text", "tab" -> {
                        val text = sub.text
                        if (!text.isNullOrEmpty()) {
                            runs.add(TextRun(text = text, format = sub.format ?: 0))
                        }
                    }
                }
            }

            val hasText = runs.any { it.text.trim().isNotEmpty() }
            if (hasText || nestedLists.isNotEmpty()) {
                items.add(
                    ListItemBlock(
                        runs = if (hasText) runs else emptyList(),
                        lists = nestedLists,
                    ),
                )
            }
        }
        return items
    }

    private fun buildNestedList(
        entries: List<PostQuery.Entry>,
        childrenByParent: Map<Int?, List<Int>>,
        listEntryIndex: Int,
    ): ListBlock? {
        val entry = entries[listEntryIndex]
        val items = buildListItems(entries, childrenByParent, listEntryIndex)
        if (items.isEmpty()) return null
        return ListBlock(
            numbered = entry.listType == ListType.number,
            start = entry.start ?: 1,
            items = items,
        )
    }

    private fun collectRuns(children: List<PostQuery.Child1?>?): List<TextRun> {
        val runs = mutableListOf<TextRun>()
        for (child in children.orEmpty()) {
            if (child == null) continue
            if (child.onLinebreakNode != null) {
                runs.add(TextRun("\n", 0))
            }
            child.onTextNode?.let { textNode ->
                val text = textNode.text
                if (!text.isNullOrEmpty()) {
                    runs.add(TextRun(text = text, format = textNode.format ?: 0))
                }
            }
        }
        return runs
    }

    private fun HeadingTag?.level(): Int =
        when (this) {
            HeadingTag.h1 -> 1
            HeadingTag.h2 -> 2
            HeadingTag.h3 -> 3
            HeadingTag.h4 -> 4
            HeadingTag.h5 -> 5
            HeadingTag.h6 -> 6
            else -> 3
        }
}
