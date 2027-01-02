package com.highforthis.core.fixtures

import com.highforthis.core.api.HighForThisClient
import com.highforthis.core.model.PLATE_EMOJI
import java.io.File
import java.io.IOException
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicInteger
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonArray
import kotlinx.serialization.json.putJsonObject
import okhttp3.Interceptor
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Protocol
import okhttp3.Response
import okhttp3.ResponseBody.Companion.toResponseBody
import okio.Buffer

/**
 * Debug-only in-process GraphQL fixture transport and local silent WAV generator.
 * Absent from Release builds (`src/release` supplies an empty no-op stub).
 */
object UITestFixtures {
    @Volatile
    var isEnabled: Boolean = false

    @Volatile
    var scenario: String = SCENARIO_NORMAL

    @Volatile
    var forceDark: Boolean? = null

    @Volatile
    var widgetDeepLink: String? = null

    /** Has the app keep its own language, as it does before Android 13, whatever the device runs. */
    @Volatile
    var appKeepsLanguage: Boolean = false

    /** A test can hold the response until it has navigated to another Places screen. */
    @Volatile
    var beforePlacesPage: (() -> Unit)? = null

    @Volatile
    private var audioCacheDir: File? = null

    const val SCENARIO_NORMAL = "normal"
    const val SCENARIO_LONG_PLACE = "longPlace"
    const val SCENARIO_PLACE_MOVES = "placeMoves"

    /** A search finds a place that was added after the list of them loaded. */
    const val SCENARIO_NEW_PLACE = "newPlace"
    const val SCENARIO_EMPTY = "empty"
    const val SCENARIO_EMPTY_YEAR = "emptyYear"
    const val SCENARIO_FAIL_ONCE = "failOnce"
    const val SCENARIO_FAIL_SHOW_ONCE = "failShowOnce"
    const val SCENARIO_FAIL_SEARCH_ONCE = "failSearchOnce"
    const val SCENARIO_FAIL_NEXT_PAGE_ONCE = "failNextPageOnce"

    /** Whatever has loaded fails the first time that it's asked for again. */
    const val SCENARIO_FAIL_REFRESH_ONCE = "failRefreshOnce"
    const val SCENARIO_GRAPHQL_ERROR = "graphqlError"
    const val SCENARIO_BROKEN_AUDIO = "brokenAudio"

    /** Every request waits until whoever made it gives up. */
    const val SCENARIO_NO_ANSWER = "noAnswer"

    /** The stats' last tier has one name, centered, with no name straight under either end of the tier above. */
    const val SCENARIO_LONE_ARTIST = "loneArtist"

    fun configure(
        enabled: Boolean,
        scenario: String = SCENARIO_NORMAL,
        forceDark: Boolean? = null,
        widgetDeepLink: String? = null,
        cacheDir: File? = null,
    ) {
        this.isEnabled = enabled
        this.scenario = scenario
        this.forceDark = forceDark
        this.widgetDeepLink = widgetDeepLink
        if (cacheDir != null) {
            this.audioCacheDir = cacheDir
        }
        if (enabled) {
            HighForThisClient.resetShared(client(scenario))
        } else {
            HighForThisClient.resetShared(null)
        }
    }

    private const val WAV_SAMPLE_COUNT = 8_000 * 120
    private const val WAV_PCM_BYTE_COUNT = WAV_SAMPLE_COUNT * 2
    private const val EXPECTED_WAV_BYTES = 44L + WAV_PCM_BYTE_COUNT

    fun client(scenario: String = this.scenario): HighForThisClient {
        val okHttp =
            HighForThisClient
                .defaultOkHttpClient()
                .newBuilder()
                .addInterceptor(FixtureInterceptor(scenario))
                .build()
        return HighForThisClient.create(
            serverUrl = "https://fixtures.highforthis.test/graphql",
            okHttpClient = okHttp,
        )
    }

    fun imageOkHttpClient(baseClient: OkHttpClient): OkHttpClient =
        baseClient
            .newBuilder()
            .addInterceptor { chain ->
                Response
                    .Builder()
                    .request(chain.request())
                    .protocol(Protocol.HTTP_1_1)
                    .code(404)
                    .message("Offline UI test fixture")
                    .body(ByteArray(0).toResponseBody("application/octet-stream".toMediaType()))
                    .build()
            }.build()

    fun mediaUri(fileName: String): String {
        val dir = audioCacheDir ?: File(System.getProperty("java.io.tmpdir") ?: "/tmp")
        if (fileName != "fixture.wav") {
            return File(dir, "missing-highforthis-fixture.wav").toURI().toString()
        }
        val wavFile = File(dir, "highforthis-test-audio.wav")
        if (!wavFile.exists() || wavFile.length() != EXPECTED_WAV_BYTES) {
            writeSilentWav(wavFile)
        }
        return wavFile.toURI().toString()
    }

    @Synchronized
    private fun writeSilentWav(target: File) {
        if (target.exists() && target.length() == EXPECTED_WAV_BYTES) return
        val byteCount = WAV_PCM_BYTE_COUNT
        val buffer = ByteBuffer.allocate(44 + byteCount).order(ByteOrder.LITTLE_ENDIAN)
        buffer.put("RIFF".toByteArray(Charsets.US_ASCII))
        buffer.putInt(byteCount + 36)
        buffer.put("WAVEfmt ".toByteArray(Charsets.US_ASCII))
        buffer.putInt(16)
        buffer.putShort(1)
        buffer.putShort(1)
        buffer.putInt(8_000)
        buffer.putInt(16_000)
        buffer.putShort(2)
        buffer.putShort(16)
        buffer.put("data".toByteArray(Charsets.US_ASCII))
        buffer.putInt(byteCount)
        val parent = target.parentFile
        parent?.mkdirs()
        val tempFile = File.createTempFile("highforthis-test-audio-", ".tmp", parent)
        tempFile.writeBytes(buffer.array())
        if (!tempFile.renameTo(target)) {
            target.writeBytes(buffer.array())
            tempFile.delete()
        }
    }
}

private class FixtureInterceptor(
    private val scenario: String,
) : Interceptor {
    private val json = Json { ignoreUnknownKeys = true }
    private val attempts = ConcurrentHashMap<String, AtomicInteger>()

    override fun intercept(chain: Interceptor.Chain): Response {
        val request = chain.request()
        val bodyBuffer = Buffer()
        request.body?.writeTo(bodyBuffer)
        val parsed = json.parseToJsonElement(bodyBuffer.readUtf8()).jsonObject
        val operation = parsed["operationName"]?.jsonPrimitive?.content ?: error("Missing operationName")
        val variables = parsed["variables"] as? JsonObject ?: JsonObject(emptyMap())

        if (scenario == UITestFixtures.SCENARIO_NO_ANSWER) {
            while (!chain.call().isCanceled()) Thread.sleep(50L)
            throw IOException("Canceled")
        }

        val isNextPage = (variables["after"] as? JsonPrimitive)?.isString == true
        if (operation == "Places" && !isNextPage) UITestFixtures.beforePlacesPage?.invoke()
        val attempt = attempts.computeIfAbsent("$operation:$isNextPage") { AtomicInteger(0) }.incrementAndGet()

        val fails =
            when (scenario) {
                UITestFixtures.SCENARIO_FAIL_ONCE -> operation == "Shows" && attempt == 1
                UITestFixtures.SCENARIO_FAIL_SHOW_ONCE -> operation == "Show" && attempt == 1
                UITestFixtures.SCENARIO_FAIL_SEARCH_ONCE -> operation == "Search" && attempt == 1
                UITestFixtures.SCENARIO_FAIL_NEXT_PAGE_ONCE -> isNextPage && attempt == 1
                UITestFixtures.SCENARIO_FAIL_REFRESH_ONCE -> !isNextPage && attempt == 2
                UITestFixtures.SCENARIO_GRAPHQL_ERROR -> true
                else -> false
            }
        val payload: JsonObject =
            if (fails) {
                buildJsonObject {
                    putJsonObject("data") {
                        put("__typename", "Query")
                        put("shows", JsonNull)
                    }
                    putJsonArray("errors") {
                        add(
                            buildJsonObject {
                                put("message", "Temporary fixture failure")
                            },
                        )
                    }
                }
            } else {
                buildJsonObject {
                    put("data", buildData(operation, variables, scenario, attempt))
                }
            }

        return Response
            .Builder()
            .request(request)
            .protocol(Protocol.HTTP_1_1)
            .code(200)
            .message("OK")
            .header("Content-Type", "application/json")
            .body(payload.toString().toResponseBody("application/json".toMediaType()))
            .build()
    }

    private fun buildData(
        operation: String,
        variables: JsonObject,
        scenario: String,
        attempt: Int,
    ): JsonObject {
        val after = (variables["after"] as? JsonPrimitive)?.takeIf { it.isString }?.content
        val requestedYear = (variables["year"] as? JsonPrimitive)?.intOrNull
        val year = requestedYear ?: 2025
        val emptyYear = scenario == UITestFixtures.SCENARIO_EMPTY_YEAR && requestedYear != null
        val shows =
            if (scenario == UITestFixtures.SCENARIO_EMPTY || emptyYear) {
                emptyList()
            } else {
                (0 until 5).map { showJson(it, year = year) }
            }
        val showConnection = connectionJson("Show", shows, after = after, years = listOf(2025, 2019))

        return buildJsonObject {
            put("__typename", "Query")
            when (operation) {
                "NextShow" -> {
                    put("shows", connectionJson("Show", shows.take(1)))
                }

                "Shows" -> {
                    put("shows", showConnection)
                }

                "Show" -> {
                    val id = (variables["id"] as? JsonPrimitive)?.content
                    put("show", if (id == "missing") JsonNull else showJson(0))
                }

                "Artist" -> {
                    put("artist", artistJson())
                    put("shows", showConnection)
                    put("attended", showConnection)
                }

                "Venue" -> {
                    put("venue", venueJson())
                    put("shows", showConnection)
                    put("attended", showConnection)
                }

                "Videos" -> {
                    val videos =
                        if (scenario == UITestFixtures.SCENARIO_EMPTY) {
                            emptyList()
                        } else {
                            (0 until 5).map { videoJson(it) }
                        }
                    put("videos", connectionJson("Video", videos, after = after, years = listOf(2025, 2019)))
                }

                "Podcasts" -> {
                    val podcasts =
                        if (scenario == UITestFixtures.SCENARIO_EMPTY) {
                            emptyList()
                        } else {
                            (0 until 4).map { podcastJson(it) }
                        }
                    put("podcasts", connectionJson("Podcast", podcasts, after = after))
                }

                "Podcast" -> {
                    val rawId = (variables["id"] as? JsonPrimitive)?.content.orEmpty()
                    val index = rawId.removePrefix("podcast-").toIntOrNull() ?: 0
                    put("podcast", podcastJson(index, brokenAudio = scenario == UITestFixtures.SCENARIO_BROKEN_AUDIO))
                }

                "Posts" -> {
                    val posts =
                        if (scenario == UITestFixtures.SCENARIO_EMPTY) {
                            emptyList()
                        } else {
                            (0 until 4).map { postJson(it) }
                        }
                    put("posts", connectionJson("Post", posts, after = after))
                }

                "Post" -> {
                    val rawSlug = (variables["slug"] as? JsonPrimitive)?.content.orEmpty()
                    val index = rawSlug.removePrefix("post-").toIntOrNull() ?: 0
                    put("post", postJson(index))
                }

                "Places" -> {
                    val moved = scenario == UITestFixtures.SCENARIO_PLACE_MOVES && attempt > 1
                    val places =
                        when (scenario) {
                            UITestFixtures.SCENARIO_EMPTY -> emptyList()
                            UITestFixtures.SCENARIO_NEW_PLACE -> placesJson(moved).drop(1)
                            else -> placesJson(moved)
                        }
                    put("establishments", connectionJson("Establishment", places, after = after, pageSize = 4))
                }

                "ShowStats" -> {
                    val leaders = (variables["leaders"] as? JsonPrimitive)?.intOrNull ?: 20
                    val artists =
                        when (scenario) {
                            UITestFixtures.SCENARIO_EMPTY -> emptyList()
                            UITestFixtures.SCENARIO_LONE_ARTIST -> statsArtistsJson().dropLast(1)
                            else -> statsArtistsJson()
                        }
                    val venues = if (scenario == UITestFixtures.SCENARIO_EMPTY) emptyList() else statsVenuesJson()
                    put("artistLeaders", JsonArray(artists.take(leaders)))
                    put("artists", JsonArray(artists))
                    put("venueLeaders", JsonArray(venues.take(leaders)))
                    put("venues", JsonArray(venues))
                    putJsonObject("showTotals") {
                        put("__typename", "ShowTotals")
                        put("artists", artists.size)
                        put("venues", venues.size)
                        put("shows", 30)
                        if (artists.isEmpty()) {
                            put("firstLocalDate", JsonNull)
                        } else {
                            put("firstLocalDate", "2019-11-05")
                        }
                    }
                }

                "Search" -> {
                    put("search", searchJson(variables, after))
                }

                else -> {
                    error("Unknown fixture operation: $operation")
                }
            }
        }
    }

    /**
     * "nothing" finds nothing, and a misspelled "sampel" only the names most like it. Anything else finds everything:
     * six shows, more than the search screen has room for, and one or two of the rest.
     */
    private fun searchJson(
        variables: JsonObject,
        after: String?,
    ): JsonObject {
        val query = (variables["query"] as? JsonPrimitive)?.content.orEmpty()
        val isFuzzy = query.startsWith("sampel", ignoreCase = true)

        fun results(
            type: String,
            kind: String,
            items: List<JsonElement>,
        ): JsonObject {
            val size = (variables[kind] as? JsonPrimitive)?.intOrNull ?: 0
            // A page here has at most two, as the lists' have, so View All has more to load.
            return connectionJson(
                type,
                if (query == "nothing") emptyList() else items,
                after = after,
                pageSize = if (size > 4) 2 else size,
            )
        }

        return buildJsonObject {
            put("__typename", "SearchResults")
            put("fuzzy", isFuzzy)
            put("artists", results("Artist", "artists", listOf(artistJson())))
            put("venues", results("Venue", "venues", listOf(venueJson())))
            val places = if (isFuzzy) emptyList() else placesJson(moved = false).take(1)
            put("establishments", results("Establishment", "establishments", places))
            put("shows", results("Show", "shows", if (isFuzzy) emptyList() else (0 until 6).map { showJson(it) }))
            put("videos", results("Video", "videos", if (isFuzzy) emptyList() else listOf(videoJson(0))))
            put("posts", results("Post", "posts", if (isFuzzy) emptyList() else (0 until 2).map { postJson(it) }))
            put("podcasts", results("Podcast", "podcasts", if (isFuzzy) emptyList() else listOf(podcastJson(0))))
        }
    }

    private fun artistJson(): JsonObject =
        buildJsonObject {
            put("__typename", "Artist")
            put("id", "artist")
            put("name", "Sample Artist")
            put("slug", "sample-artist")
            put("website", "https://example.com/artist")
            put("appleMusic", JsonNull)
        }

    private fun venueJson(): JsonObject =
        buildJsonObject {
            put("__typename", "Venue")
            put("id", "venue")
            put("name", "Sample Hall")
            put("slug", "sample-hall")
            put("address", "123 Music Street")
            put("capacity", "1,000")
            put("website", "https://example.com/venue")
            put("city", "Brooklyn")
            put("state", "NY")
            putJsonObject("coordinates") {
                put("__typename", "VenueCoordinates")
                put("latitude", 40.719)
                put("longitude", -73.938)
            }
            put("mapPreviewPath", "maps/venue/v1/40.71900,-73.93800")
        }

    /**
     * Four places in one city, the last without anything but its name, and one far from the others. Two pages of them,
     * which the app loads together.
     */
    private fun placesJson(moved: Boolean): List<JsonObject> {
        val emoji = mapOf("American" to "🍗", "Pizza" to "🍕", "Thai" to "🍜")

        fun term(
            type: String,
            name: String?,
        ): JsonElement =
            if (name == null) {
                JsonNull
            } else {
                buildJsonObject {
                    put("__typename", type)
                    put("id", name.lowercase())
                    put("name", name)
                    put("slug", name.lowercase())
                    if (type == "Cuisine") put("emoji", emoji[name] ?: PLATE_EMOJI)
                }
            }

        fun place(
            title: String,
            type: String = "RESTAURANT",
            cuisine: String? = null,
            neighborhood: String? = null,
            coordinates: Pair<Double, Double>? = null,
            details: Boolean = false,
        ): JsonObject {
            val slug = title.lowercase().replace(" ", "-")
            return buildJsonObject {
                put("__typename", "Establishment")
                put("id", slug)
                put("slug", slug)
                put("title", title)
                put("type", type)
                put("city", coordinates?.let { "Brooklyn" })
                val street = if (details && moved) "99 New Street" else "123 Dinner Street"
                put("streetAddress", coordinates?.let { street })
                put("address", coordinates?.let { "$street\nBrooklyn, NY 11211" })
                put(
                    "description",
                    when {
                        !details -> null
                        scenario == UITestFixtures.SCENARIO_LONG_PLACE -> "Get the square slice. ".repeat(150)
                        else -> "Get the square slice."
                    },
                )
                put("website", if (details) "https://example.com/pizza" else null)
                put(
                    "coordinates",
                    if (coordinates == null) {
                        JsonNull
                    } else {
                        buildJsonObject {
                            put("__typename", "EstablishmentCoordinates")
                            put("latitude", coordinates.first)
                            put("longitude", coordinates.second)
                        }
                    },
                )
                put("emoji", if (type == "BAR") "🍸" else cuisine?.let { emoji[it] ?: PLATE_EMOJI } ?: PLATE_EMOJI)
                put("cuisine", term("Cuisine", cuisine))
                put("neighborhood", term("Neighborhood", neighborhood))
            }
        }

        return listOf(
            place(
                "Corner Pizza",
                cuisine = "Pizza",
                neighborhood = "Williamsburg",
                coordinates = (if (moved) 40.775 else 40.715) to -73.958,
                details = true,
            ),
            place("Far Diner", cuisine = "American", coordinates = 34.052 to -118.244),
            place("Night Bar", type = "BAR", neighborhood = "Williamsburg", coordinates = 40.715 to -73.958),
            place("Noodle Room", cuisine = "Thai", neighborhood = "Williamsburg", coordinates = 40.715 to -73.958),
            place("Old Bar", type = "BAR"),
            place("Second Slice", cuisine = "Pizza", neighborhood = "Bushwick", coordinates = 40.700 to -73.920),
        )
    }

    private fun videoJson(index: Int): JsonObject =
        buildJsonObject {
            put("__typename", "Video")
            put("id", "video-$index")
            put("dataId", "video$index")
            put("title", "Sample Artist \u2014 A Long Song Title, Live at Sample Hall")
            putJsonArray("thumbnails") {}
        }

    private fun showJson(
        index: Int,
        year: Int = 2025,
    ): JsonObject =
        buildJsonObject {
            put("__typename", "Show")
            put("id", "show-$year-$index")
            put("title", "Evening Set ${index + 1}")
            putJsonObject("schedule") {
                put("__typename", "ShowSchedule")
                put("localDate", "$year-11-05")
                put("localTime", "20:00")
            }
            put("url", "https://example.com/tickets")
            putJsonArray("artists") { add(artistJson()) }
            put("venue", venueJson())
        }

    private fun connectionJson(
        type: String,
        items: List<JsonElement>,
        after: String? = null,
        years: List<Int> = emptyList(),
        pageSize: Int = 2,
    ): JsonObject {
        val offset = after?.toIntOrNull() ?: 0
        val page = items.drop(offset).take(pageSize)
        return buildJsonObject {
            put("__typename", "${type}Connection")
            put("count", items.size)
            putJsonArray("years") {
                for (y in years) add(JsonPrimitive(y))
            }
            putJsonArray("edges") {
                for (item in page) {
                    add(
                        buildJsonObject {
                            put("__typename", "${type}Edge")
                            put("node", item)
                        },
                    )
                }
            }
            putJsonObject("pageInfo") {
                put("__typename", "PageInfo")
                if (page.isEmpty()) {
                    put("endCursor", JsonNull)
                } else {
                    put("endCursor", (offset + page.size).toString())
                }
                put("hasNextPage", offset + page.size < items.size)
            }
        }
    }

    private fun statJson(
        entity: JsonObject,
        count: Int,
    ): JsonObject =
        buildJsonObject {
            put("__typename", "ShowStat")
            put("count", count)
            put("entity", entity)
            put("firstLocalDate", "2019-11-05")
            put("lastLocalDate", "2025-11-05")
        }

    private fun statsArtistsJson(): List<JsonObject> {
        val counts = listOf(12, 10, 9, 9, 8, 7, 7, 6, 6, 5, 5, 5, 4, 4, 4, 3, 3, 3, 3, 2, 2, 2, 1, 1)
        return counts.mapIndexed { index, count ->
            val entity =
                if (index == 0) {
                    artistJson()
                } else {
                    buildJsonObject {
                        put("__typename", "Artist")
                        put("id", "artist-${index + 1}")
                        put("name", "Artist ${index + 1}")
                        put("slug", "artist-${index + 1}")
                        put("appleMusic", JsonNull)
                    }
                }
            statJson(entity, count)
        }
    }

    private fun statsVenuesJson(): List<JsonObject> {
        val first = statJson(venueJson(), 20)
        val rest =
            (2..4).map { index ->
                statJson(
                    buildJsonObject {
                        put("__typename", "Venue")
                        put("id", "venue-$index")
                        put("name", "Venue $index")
                        put("slug", "venue-$index")
                        if (index == 4) put("city", JsonNull) else put("city", "New York")
                        put("state", "NY")
                    },
                    count = 6 - index,
                )
            }
        return listOf(first) + rest
    }

    private fun podcastJson(
        index: Int,
        brokenAudio: Boolean = false,
    ): JsonObject =
        buildJsonObject {
            put("__typename", "Podcast")
            put("id", "podcast-$index")
            put("date", 1_762_300_800_000.0)
            // The last one is long enough to run over several lines.
            val subtitle = if (index == 3) ": ${"The Shows We Saw and the Records We Heard. ".repeat(6).trim()}" else ""
            put("title", "Listening Notes ${index + 1}$subtitle")
            put("description", "A conversation about music, recordings, and live shows.")
            if (index == 1) {
                put("audio", JsonNull)
            } else {
                putJsonObject("audio") {
                    put("__typename", "AudioUpload")
                    put("id", "audio-$index")
                    put("duration", 120.0)
                    put("destination", "ui-test")
                    put("fileName", if (brokenAudio) "missing.wav" else "fixture.wav")
                }
            }
        }

    private fun textNodeJson(text: String): JsonObject =
        buildJsonObject {
            put("__typename", "TextNode")
            put("text", text)
            put("format", 0)
            put("type", "text")
        }

    private fun listNodeJson(
        listType: String,
        items: List<Pair<String, List<String>>>,
    ): JsonObject {
        val entries = mutableListOf<JsonObject>()

        fun addEntry(
            type: String,
            parent: Int?,
            text: String? = null,
            nestedListType: String? = null,
        ): Int {
            entries.add(
                buildJsonObject {
                    put("__typename", "ListEntry")
                    put("type", type)
                    if (parent == null) put("parentIndex", JsonNull) else put("parentIndex", parent)
                    if (text == null) {
                        put("text", JsonNull)
                        put("format", JsonNull)
                    } else {
                        put("text", text)
                        put("format", 0)
                    }
                    if (nestedListType == null) {
                        put("listType", JsonNull)
                        put("start", JsonNull)
                    } else {
                        put("listType", nestedListType)
                        put("start", 1)
                    }
                },
            )
            return entries.lastIndex
        }

        for ((text, indented) in items) {
            val itemIdx = addEntry("listitem", parent = null)
            addEntry("text", parent = itemIdx, text = text)
            if (indented.isNotEmpty()) {
                val wrapperItem = addEntry("listitem", parent = null)
                val nestedList = addEntry("list", parent = wrapperItem, nestedListType = "bullet")
                for (subText in indented) {
                    val subItem = addEntry("listitem", parent = nestedList)
                    addEntry("text", parent = subItem, text = subText)
                }
            }
        }

        return buildJsonObject {
            put("__typename", "ListNode")
            put("type", "list")
            put("listType", listType)
            put("start", 1)
            put("entries", JsonArray(entries))
        }
    }

    private fun imageNodeJson(
        width: Int,
        height: Int,
    ): JsonObject =
        buildJsonObject {
            put("__typename", "ImageNode")
            putJsonObject("image") {
                put("__typename", "ImageUpload")
                put("id", "image")
                put("altText", "A record sleeve")
                put("destination", "ui-test")
                put("fileName", "sleeve.jpg")
                put("width", width)
                put("height", height)
                putJsonArray("crops") {}
            }
        }

    private fun postJson(index: Int): JsonObject {
        val albumNode =
            buildJsonObject {
                put("__typename", "AlbumNode")
                put("albumId", "123")
                put("artistName", "The Quartet")
                put("name", "Side Two")
                put("url", "https://music.apple.com/us/album/123")
                putJsonObject("album") {
                    put("__typename", "AppleMusicAlbum")
                    put("id", "123")
                    put("name", "Side Two")
                    put("artistName", "The Quartet")
                    put("url", "https://music.apple.com/us/album/123")
                    put("cover", "https://fixtures.highforthis.test/cover.jpg")
                    putJsonObject("artwork") {
                        put("__typename", "AppleMusicArtwork")
                        put("url", "https://fixtures.highforthis.test/{w}x{h}.jpg")
                        put("width", 640)
                        put("height", 640)
                    }
                }
            }

        val children =
            buildList<JsonObject> {
                if (index == 1) add(albumNode)
                add(
                    buildJsonObject {
                        put("__typename", "HeadingNode")
                        put("type", "heading")
                        put("tag", "h2")
                        putJsonArray("children") { add(textNodeJson("A second listen")) }
                    },
                )
                add(
                    buildJsonObject {
                        put("__typename", "ElementNode")
                        put("type", "paragraph")
                        putJsonArray("children") {
                            add(textNodeJson("A record rewards a second listen. ".repeat(12)))
                        }
                    },
                )
                add(
                    buildJsonObject {
                        put("__typename", "HeadingNode")
                        put("type", "heading")
                        put("tag", "h3")
                        putJsonArray("children") { add(textNodeJson("The live recording")) }
                    },
                )
                add(
                    buildJsonObject {
                        put("__typename", "QuoteNode")
                        put("type", "quote")
                        putJsonArray("children") { add(textNodeJson("Music brings people together.")) }
                    },
                )
                add(
                    buildJsonObject {
                        put("__typename", "CodeNode")
                        put("type", "code")
                        putJsonArray("children") { add(textNodeJson("side A\nside B")) }
                    },
                )
                add(
                    listNodeJson(
                        "number",
                        listOf("The opening track" to emptyList(), "The encore" to emptyList()),
                    ),
                )
                add(
                    listNodeJson(
                        "bullet",
                        listOf("Vinyl" to listOf("Original pressing", "Reissue"), "Tape" to emptyList()),
                    ),
                )
                if (index == 3) {
                    add(imageNodeJson(width = 1_000, height = 1_000))
                    add(
                        buildJsonObject {
                            put("__typename", "VideoNode")
                            put("video", videoJson(0))
                        },
                    )
                }
            }

        return buildJsonObject {
            put("__typename", "Post")
            put("id", "post-$index")
            put("slug", "post-$index")
            put("title", "Records Worth Hearing ${index + 1}")
            put("summary", "The records we keep going back to, and why they reward a second listen.")
            put("date", 1_762_300_800_000.0)
            putJsonArray("featuredMedia") {}
            putJsonObject("editorState") {
                put("__typename", "EditorState")
                putJsonObject("root") {
                    put("__typename", "ElementNode")
                    put("type", "root")
                    put("children", JsonArray(children))
                }
            }
        }
    }
}
