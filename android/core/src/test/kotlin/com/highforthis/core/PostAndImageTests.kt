package com.highforthis.core

import com.highforthis.api.PostQuery
import com.highforthis.api.PostsQuery
import com.highforthis.api.fragment.Artwork_artwork
import com.highforthis.api.fragment.Video_video
import com.highforthis.api.type.HeadingTag
import com.highforthis.api.type.ListType
import com.highforthis.core.config.AppConfiguration
import com.highforthis.core.config.WebUrls
import com.highforthis.core.model.Artwork
import com.highforthis.core.model.ArtworkTemplate
import com.highforthis.core.model.Directions
import com.highforthis.core.model.ImageRendition
import com.highforthis.core.model.LexicalFormat
import com.highforthis.core.model.PostArtwork
import com.highforthis.core.model.PostArtworkImage
import com.highforthis.core.model.PostBlock
import com.highforthis.core.model.PostContent
import com.highforthis.core.model.Videos
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class PostAndImageTests {
    @Test
    fun webUrlAndUploadUrlRejectUnsafeInputs() {
        assertEquals("https://highforthis.com/shows", WebUrls.parseWebUrl("https://highforthis.com/shows"))
        assertNull(WebUrls.parseWebUrl("javascript:alert(1)"))
        assertNull(WebUrls.parseWebUrl("file:///etc/passwd"))
        assertNull(WebUrls.parseWebUrl("https://user:pass@highforthis.com/"))
        assertNull(WebUrls.parseWebUrl("relative/path"))

        val root = "https://storage.googleapis.com/wonderboymusic"
        assertEquals(
            "$root/images/2025/photo.jpg",
            AppConfiguration.uploadUrl("images/2025", "photo.jpg", root),
        )
        assertNull(AppConfiguration.uploadUrl("../secret", "photo.jpg", root))
        assertNull(AppConfiguration.uploadUrl("images", "../photo.jpg", root))
        assertNull(AppConfiguration.uploadUrl("images", "a/b.jpg", root))
        assertNull(AppConfiguration.uploadUrl("images\\bad", "photo.jpg", root))
        assertNull(AppConfiguration.uploadUrl("", "photo.jpg", root))
    }

    @Test
    fun artworkSizingBoundsBothDimensionsAndNeverUpscales() {
        val landscape = Artwork_artwork(height = 2000, url = "https://img.test/{w}x{h}.jpg", width = 3000)
        assertEquals("https://img.test/1500x1000.jpg", Artwork.sizedUrl(landscape, maximumWidth = 2400))
        assertEquals("https://img.test/600x400.jpg", Artwork.sizedUrl(landscape, maximumWidth = 600))

        val portrait = Artwork_artwork(height = 3000, url = "https://img.test/{w}x{h}.jpg", width = 1500)
        assertEquals("https://img.test/750x1500.jpg", Artwork.sizedUrl(portrait, maximumWidth = 2000))

        val small = Artwork_artwork(height = 300, url = "https://img.test/{w}x{h}.jpg", width = 400)
        assertEquals("https://img.test/400x300.jpg", Artwork.sizedUrl(small, maximumWidth = 1000))

        assertNull(Artwork.sizedUrl(Artwork_artwork(height = 0, url = "https://img.test/{w}x{h}.jpg", width = 400)))

        val template = ArtworkTemplate.from(landscape)!!
        assertEquals("https://img.test/300x200.jpg", template.fillingSquare(sideDp = 100f, density = 2f))
        assertEquals("https://img.test/300x200.jpg", template.fittingHeight(maxHeightDp = 100f, density = 2f))
    }

    @Test
    fun imageRenditionBestSelectsSmallestAtLeastTargetElseWidest() {
        val widths = listOf(0, -10, 200, 480, 640, 1200)
        assertEquals(480, ImageRendition.best(widths, targetWidth = 480) { it })
        assertEquals(640, ImageRendition.best(widths, targetWidth = 500) { it })
        assertEquals(1200, ImageRendition.best(widths, targetWidth = 2000) { it })
        assertNull(ImageRendition.best(listOf(0, -5), targetWidth = 300) { it })
    }

    @Test
    fun postArtworkCoversReplaceFeaturedDedupeCapAtFiveAndShuffleDeterministically() {
        val root = "https://storage.googleapis.com/wonderboymusic"
        val albumArt = Artwork_artwork(height = 1000, url = "https://img.test/{w}x{h}.jpg", width = 1000)
        val children =
            (1..6).map { idx ->
                PostsQuery.Child(
                    __typename = "ImageNode",
                    onAlbumNode = null,
                    onImageNode =
                        PostsQuery.OnImageNode(
                            image =
                                PostsQuery.Image(
                                    id = "img-$idx",
                                    destination = "uploads",
                                    fileName = "orig-$idx.jpg",
                                    crops = listOf(300, 150).map { PostsQuery.Crop(fileName = "${it}x$it-$idx.jpg", width = it) },
                                ),
                        ),
                )
            } +
                listOf(
                    // Duplicate img-1 should be deduped
                    PostsQuery.Child(
                        __typename = "ImageNode",
                        onAlbumNode = null,
                        onImageNode =
                            PostsQuery.OnImageNode(
                                image = PostsQuery.Image("img-1", "uploads", "orig-1.jpg", emptyList()),
                            ),
                    ),
                    PostsQuery.Child(
                        __typename = "AlbumNode",
                        onAlbumNode =
                            PostsQuery.OnAlbumNode(
                                album =
                                    PostsQuery.Album(
                                        id = "alb-1",
                                        artwork = PostsQuery.Artwork("AppleMusicArtwork", albumArt),
                                    ),
                            ),
                        onImageNode = null,
                    ),
                )

        val post =
            PostsQuery.Node(
                id = "p1",
                date = 1_762_300_800_000.0,
                slug = "post-1",
                title = "Post 1",
                editorState = PostsQuery.EditorState(PostsQuery.Root(children)),
                featuredMedia =
                    listOf(
                        PostsQuery.FeaturedMedium(
                            __typename = "ImageUpload",
                            id = "feat-1",
                            onImageUpload = PostsQuery.OnImageUpload("uploads", "feat.jpg", emptyList()),
                        ),
                    ),
            )

        val firstRun = PostArtwork.select(post, width = 300, seed = "seed-A", uploadsRoot = root)
        val secondRun = PostArtwork.select(post, width = 300, seed = "seed-A", uploadsRoot = root)
        assertEquals(5, firstRun.size)
        assertEquals(firstRun, secondRun)
        assertTrue(firstRun.none { it.id == "feat-1" })
        assertEquals(firstRun.map { it.id }.distinct().size, firstRun.size)

        // The four small tiles of a full collage take pictures half as wide, and a smaller collage has none
        fun widths(images: List<PostArtworkImage>) = images.map { it.url.substringAfterLast('/').substringBefore('x') }
        assertEquals(listOf("300", "150", "150", "150", "150"), widths(firstRun))
        val four = post.copy(editorState = PostsQuery.EditorState(PostsQuery.Root(children.take(4))))
        assertEquals(List(4) { "300" }, widths(PostArtwork.select(four, width = 300, seed = "seed-A", uploadsRoot = root)))

        // Fallback to featured when no valid editor covers exist
        val fallbackPost = post.copy(editorState = PostsQuery.EditorState(PostsQuery.Root(emptyList())))
        val fallback = PostArtwork.select(fallbackPost, width = 300, seed = "seed-A", uploadsRoot = root)
        assertEquals(listOf("feat-1"), fallback.map { it.id })
        assertEquals("$root/uploads/feat.jpg", fallback[0].url)
    }

    @Test
    fun postContentParsesFormattingAlbumsImagesListsAndDropsUnsupported() {
        val root = "https://storage.googleapis.com/wonderboymusic"
        val post =
            PostQuery.Post(
                id = "p1",
                date = 1_762_300_800_000.0,
                title = "Title",
                editorState =
                    PostQuery.EditorState(
                        PostQuery.Root(
                            listOf(
                                // Album with live override + invalid URL falling back to Apple Music link
                                PostQuery.Child(
                                    __typename = "AlbumNode",
                                    onElementNodeType = null,
                                    onHeadingNode = null,
                                    onListNode = null,
                                    onAlbumNode =
                                        PostQuery.OnAlbumNode(
                                            albumId = "999",
                                            artistName = "Old Artist",
                                            name = "Old Album",
                                            url = "javascript:bad()",
                                            album =
                                                PostQuery.Album(
                                                    id = "999",
                                                    artistName = "Live Artist",
                                                    cover = "https://img.test/cover.jpg",
                                                    name = "Live Album",
                                                    url = null,
                                                ),
                                        ),
                                    onImageNode = null,
                                    onVideoNode = null,
                                ),
                                // Formatted paragraph with combined bold+italic+code and linebreak
                                PostQuery.Child(
                                    __typename = "ElementNode",
                                    onElementNodeType =
                                        PostQuery.OnElementNodeType(
                                            type = "paragraph",
                                            children =
                                                listOf(
                                                    PostQuery.Child1(
                                                        __typename = "TextNode",
                                                        onLinebreakNode = null,
                                                        onTextNode =
                                                            PostQuery.OnTextNode(
                                                                format = LexicalFormat.BOLD or LexicalFormat.ITALIC or LexicalFormat.CODE,
                                                                text = "Hello",
                                                            ),
                                                    ),
                                                    PostQuery.Child1(
                                                        __typename = "LinebreakNode",
                                                        onLinebreakNode = PostQuery.OnLinebreakNode("LinebreakNode"),
                                                        onTextNode = null,
                                                    ),
                                                ),
                                        ),
                                    onHeadingNode = null,
                                    onListNode = null,
                                    onAlbumNode = null,
                                    onImageNode = null,
                                    onVideoNode = null,
                                ),
                                // Heading h3 has 28dp extra spacing
                                PostQuery.Child(
                                    __typename = "HeadingNode",
                                    onElementNodeType =
                                        PostQuery.OnElementNodeType(
                                            type = "heading",
                                            children =
                                                listOf(
                                                    PostQuery.Child1("TextNode", null, PostQuery.OnTextNode(0, "Album Heading")),
                                                ),
                                        ),
                                    onHeadingNode = PostQuery.OnHeadingNode(HeadingTag.h3),
                                    onListNode = null,
                                    onAlbumNode = null,
                                    onImageNode = null,
                                    onVideoNode = null,
                                ),
                                // Crop-less image without dimensions is dropped
                                PostQuery.Child(
                                    __typename = "ImageNode",
                                    onElementNodeType = null,
                                    onHeadingNode = null,
                                    onListNode = null,
                                    onAlbumNode = null,
                                    onImageNode =
                                        PostQuery.OnImageNode(
                                            PostQuery.Image("img-no-dim", "alt", "uploads", "a.jpg", null, null, emptyList()),
                                        ),
                                    onVideoNode = null,
                                ),
                                // Crop-less image with dimensions is kept
                                PostQuery.Child(
                                    __typename = "ImageNode",
                                    onElementNodeType = null,
                                    onHeadingNode = null,
                                    onListNode = null,
                                    onAlbumNode = null,
                                    onImageNode =
                                        PostQuery.OnImageNode(
                                            PostQuery.Image("img-dim", "Photo", "uploads", "b.jpg", 400, 800, emptyList()),
                                        ),
                                    onVideoNode = null,
                                ),
                                // Unsupported table node is dropped
                                PostQuery.Child(
                                    __typename = "ElementNode",
                                    onElementNodeType =
                                        PostQuery.OnElementNodeType(
                                            type = "table",
                                            children =
                                                listOf(
                                                    PostQuery.Child1("TextNode", null, PostQuery.OnTextNode(0, "Cell")),
                                                ),
                                        ),
                                    onHeadingNode = null,
                                    onListNode = null,
                                    onAlbumNode = null,
                                    onImageNode = null,
                                    onVideoNode = null,
                                ),
                                // Check list renders bulleted; numbered list preserves start=3
                                PostQuery.Child(
                                    __typename = "ListNode",
                                    onElementNodeType = null,
                                    onHeadingNode = null,
                                    onListNode =
                                        PostQuery.OnListNode(
                                            listType = ListType.check,
                                            start = 1,
                                            entries =
                                                listOf(
                                                    PostQuery.Entry(null, null, null, null, null, "listitem"),
                                                    PostQuery.Entry(0, null, 0, null, "Check item", "text"),
                                                    // Invalid self/forward parentIndex is safely treated as root
                                                    PostQuery.Entry(null, null, 99, null, null, "listitem"),
                                                    PostQuery.Entry(0, null, 2, null, "Recovered", "text"),
                                                ),
                                        ),
                                    onAlbumNode = null,
                                    onImageNode = null,
                                    onVideoNode = null,
                                ),
                            ),
                        ),
                    ),
            )

        val blocks = PostContent.blocks(post, uploadsRoot = root)
        assertEquals(5, blocks.size)

        val album = (blocks[0] as PostBlock.Album).album
        assertEquals("Live Artist \u2013 Live Album", album.plainTitle)
        assertEquals("https://music.apple.com/us/album/999", album.url)
        assertEquals(28, blocks[0].extraTopSpacingDp)

        val para = blocks[1] as PostBlock.Paragraph
        assertTrue(para.runs[0].isBold)
        assertTrue(para.runs[0].isItalic)
        assertTrue(para.runs[0].isCode)
        assertFalse(para.runs[0].isUnderline)
        assertEquals("Hello\n", para.plainText)

        val heading = blocks[2] as PostBlock.Heading
        assertEquals(3, heading.level)
        assertEquals(28, heading.extraTopSpacingDp)

        val image = (blocks[3] as PostBlock.Image).image
        assertEquals("$root/uploads/b.jpg", image.url)
        assertEquals(2.0, image.aspectRatio, 0.001)
        assertEquals("Photo", image.altText)

        val list = (blocks[4] as PostBlock.BulletOrNumberList).list
        assertFalse(list.numbered)
        assertEquals(listOf("Check item", "Recovered"), list.items.map { it.plainText })
    }

    @Test
    fun videosAndDirectionsBuildValidUris() {
        assertEquals("https://www.youtube.com/watch?v=abc123", Videos.youtubeWatchUrl("abc123"))
        assertNull(Videos.youtubeWatchUrl("   "))

        val video =
            Video_video(
                id = "v1",
                dataId = "abc",
                title = "Live",
                thumbnails =
                    listOf(
                        Video_video.Thumbnail("https://img.test/320.jpg", 320),
                        Video_video.Thumbnail("https://img.test/640.jpg", 640),
                    ),
            )
        assertEquals("https://img.test/640.jpg", Videos.bestThumbnailUrl(video))

        assertNotNull(Directions.geoUri("Sample Hall", "123 Music St", 40.719, -73.938))
        assertEquals(
            "geo:0,0?q=123%20Music%20St",
            Directions.drivingDirectionsUri("123 Music St"),
        )
        assertEquals(
            "geo:0,0?q=3730%20N%20Clark%20St%2C%20Chicago%2C%20IL%2060613",
            Directions.drivingDirectionsUri("3730 N Clark St\nChicago, IL 60613"),
        )
        assertEquals(
            "https://maps.google.com/?q=3730%20N%20Clark%20St%2C%20Chicago%2C%20IL%2060613",
            Directions.webMapsUrl("Metro", "3730 N Clark St\n\n  Chicago, IL 60613  "),
        )
        assertNull(Directions.drivingDirectionsUri("   "))
        assertEquals("geo:0,0?q=123%20Music%20St", Directions.drivingDirectionsUri("123 Music St", 40.719, -73.938))
        assertEquals("geo:40.719,-73.938", Directions.drivingDirectionsUri(" ", 40.719, -73.938))
        assertNull(Directions.drivingDirectionsUri(null, 40.719, null))
    }
}
