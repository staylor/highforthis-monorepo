package com.highforthis.core

import com.apollographql.apollo.ApolloClient
import com.apollographql.apollo.network.okHttpClient
import com.apollographql.cache.normalized.api.CacheKey
import com.apollographql.cache.normalized.api.CacheKeyGenerator
import com.apollographql.cache.normalized.api.CacheKeyGeneratorContext
import com.apollographql.cache.normalized.api.DefaultCacheResolver
import com.apollographql.cache.normalized.memory.MemoryCacheFactory
import com.apollographql.cache.normalized.normalizedCache
import com.highforthis.api.ArtistQuery
import com.highforthis.api.NextShowQuery
import com.highforthis.api.PostQuery
import com.highforthis.api.ShowsQuery
import com.highforthis.core.api.CachePolicy
import com.highforthis.core.api.Feeds
import com.highforthis.core.api.GraphQLErrorException
import com.highforthis.core.api.HighForThisCacheKeyGenerator
import com.highforthis.core.api.HighForThisClient
import com.highforthis.core.api.ShowFilter
import com.highforthis.core.api.ShowKind
import com.highforthis.core.api.Unfiltered
import com.highforthis.core.api.VideoFilter
import com.highforthis.core.api.buildShowsQuery
import com.highforthis.core.fixtures.UITestFixtures
import com.highforthis.core.model.PostBlock
import com.highforthis.core.model.PostContent
import java.util.concurrent.CopyOnWriteArraySet
import java.util.concurrent.atomic.AtomicInteger
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.test.runTest
import okhttp3.Interceptor
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Protocol
import okhttp3.Response
import okhttp3.ResponseBody.Companion.toResponseBody
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class APIClientTests {
    @Test
    fun graphQLErrorIsNeverCachedAsSuccessfulEmptyHit() =
        runTest {
            val client = UITestFixtures.client(UITestFixtures.SCENARIO_FAIL_ONCE)
            val query = buildShowsQuery(ShowFilter(kind = ShowKind.UPCOMING))

            val error = runCatching { client.data(query, CachePolicy.CACHE_FIRST) }.exceptionOrNull()
            assertTrue("Expected GraphQLErrorException, got $error", error is GraphQLErrorException)

            // Second CACHE_FIRST call must hit the network again rather than returning a cached null.
            val recovered = client.data(query, CachePolicy.CACHE_FIRST)
            assertEquals(2, recovered.shows?.edges?.size)
        }

    @Test
    fun validResponseIsCachedAndClearCacheForcesRefetch() =
        runTest {
            val networkCalls = AtomicInteger(0)
            val okHttp =
                OkHttpClient
                    .Builder()
                    .addInterceptor(
                        Interceptor { chain ->
                            networkCalls.incrementAndGet()
                            val body =
                                """
                                {
                                  "data": {
                                    "__typename": "Query",
                                    "shows": {
                                      "__typename": "ShowConnection",
                                      "edges": [
                                        {
                                          "__typename": "ShowEdge",
                                          "node": {
                                            "__typename": "Show",
                                            "id": "show-1",
                                            "title": "Opening Night",
                                            "artists": [{"__typename": "Artist", "id": "a1", "name": "Band"}],
                                            "schedule": {"__typename": "ShowSchedule", "localDate": "2026-11-05"},
                                            "venue": {"__typename": "Venue", "id": "v1", "name": "Hall"}
                                          }
                                        }
                                      ]
                                    }
                                  }
                                }
                                """.trimIndent()
                            Response
                                .Builder()
                                .request(chain.request())
                                .protocol(Protocol.HTTP_1_1)
                                .code(200)
                                .message("OK")
                                .header("Content-Type", "application/json")
                                .body(body.toResponseBody("application/json".toMediaType()))
                                .build()
                        },
                    ).build()
            val client = HighForThisClient.create("https://example.test/graphql", okHttp)

            val first = client.data(NextShowQuery(), CachePolicy.CACHE_FIRST)
            val cached = client.data(NextShowQuery(), CachePolicy.CACHE_FIRST)
            assertEquals(first, cached)
            assertEquals(1, networkCalls.get())

            client.data(NextShowQuery(), CachePolicy.NETWORK_ONLY)
            assertEquals(2, networkCalls.get())

            client.clearCache()
            client.data(NextShowQuery(), CachePolicy.CACHE_FIRST)
            assertEquals(3, networkCalls.get())
        }

    /** Screens load from the main thread, where saving a long response would drop frames. */
    @Test
    fun responsesAreSavedAwayFromTheCallersThread() {
        val savedOn = CopyOnWriteArraySet<Thread>()
        val okHttp =
            HighForThisClient
                .defaultOkHttpClient()
                .newBuilder()
                .addInterceptor(
                    Interceptor { chain ->
                        Response
                            .Builder()
                            .request(chain.request())
                            .protocol(Protocol.HTTP_1_1)
                            .code(200)
                            .message("OK")
                            .body(
                                """{"data": {"__typename": "Query", "shows": {"__typename": "ShowConnection", "edges": []}}}"""
                                    .toResponseBody("application/json".toMediaType()),
                            ).build()
                    },
                ).build()
        val client =
            HighForThisClient(
                ApolloClient
                    .Builder()
                    .serverUrl("https://example.test/graphql")
                    .okHttpClient(okHttp)
                    .normalizedCache(
                        normalizedCacheFactory = MemoryCacheFactory(),
                        cacheKeyGenerator =
                            object : CacheKeyGenerator {
                                override fun cacheKeyForObject(
                                    obj: Map<String, Any?>,
                                    context: CacheKeyGeneratorContext,
                                ): CacheKey? {
                                    savedOn += Thread.currentThread()
                                    return null
                                }
                            },
                        cacheResolver = DefaultCacheResolver,
                    ).build(),
            )

        val caller =
            runBlocking {
                client.data(NextShowQuery(), CachePolicy.NETWORK_ONLY)
                Thread.currentThread()
            }

        assertTrue("The response was not saved", savedOn.isNotEmpty())
        assertFalse("The response was saved on the caller's thread", caller in savedOn)
    }

    @Test
    fun appleMusicDataIsExcludedFromEntityIdCacheNormalization() {
        val dummyContext =
            com.apollographql.cache.normalized.api.CacheKeyGeneratorContext(
                field = ArtistQuery.ROOT_FIELD,
                variables =
                    com.apollographql.apollo.api.Executable
                        .Variables(emptyMap()),
            )
        assertNull(
            HighForThisCacheKeyGenerator.cacheKeyForObject(
                mapOf("__typename" to "AppleMusicData", "id" to "12345"),
                dummyContext,
            ),
        )
        val artistKey =
            HighForThisCacheKeyGenerator.cacheKeyForObject(
                mapOf("__typename" to "Artist", "id" to "entity-1"),
                dummyContext,
            )
        val venueKey =
            HighForThisCacheKeyGenerator.cacheKeyForObject(
                mapOf("__typename" to "Venue", "id" to "entity-1"),
                dummyContext,
            )
        assertNotNull(artistKey)
        assertNotNull(venueKey)
        assertTrue(artistKey != venueKey)
    }

    @Test
    fun showsQueryVariablesFollowFilterRules() {
        val upcoming = buildShowsQuery(ShowFilter(kind = ShowKind.UPCOMING))
        assertEquals(50, upcoming.first)
        assertEquals(true, upcoming.latest.getOrNull())
        assertNull(upcoming.attended.getOrNull())
        assertFalse(upcoming.includeYears)
        assertNull(upcoming.mostRecentYear.getOrNull())

        val historyDefault = buildShowsQuery(ShowFilter(kind = ShowKind.HISTORY))
        assertEquals(100, historyDefault.first)
        assertEquals(true, historyDefault.attended.getOrNull())
        assertEquals(true, historyDefault.mostRecentYear.getOrNull())
        assertTrue(historyDefault.includeYears)

        val historySelectedYear = buildShowsQuery(ShowFilter(kind = ShowKind.HISTORY, year = 2019), refresh = false)
        assertEquals(100, historySelectedYear.first)
        assertEquals(2019, historySelectedYear.year.getOrNull())
        assertNull(historySelectedYear.mostRecentYear.getOrNull())
        assertFalse(historySelectedYear.includeYears)

        val historySelectedYearInitialNeedsYears =
            buildShowsQuery(
                ShowFilter(kind = ShowKind.HISTORY, year = 2019),
                refresh = false,
                needsYears = true,
            )
        assertTrue(historySelectedYearInitialNeedsYears.includeYears)

        val historySelectedYearRefresh = buildShowsQuery(ShowFilter(kind = ShowKind.HISTORY, year = 2019), refresh = true)
        assertTrue(historySelectedYearRefresh.includeYears)

        val artistHistory = buildShowsQuery(ShowFilter(kind = ShowKind.HISTORY, artist = "sample-artist"))
        assertEquals(50, artistHistory.first)
        assertEquals(
            "sample-artist",
            artistHistory.artist
                .getOrNull()
                ?.slug
                ?.getOrNull(),
        )
        assertNull(artistHistory.mostRecentYear.getOrNull())
        assertTrue(artistHistory.includeYears)
    }

    @Test
    fun feedsPageCompletelyAndHistoryKeepsYearsOnEmptyYear() =
        runTest {
            val client = UITestFixtures.client(UITestFixtures.SCENARIO_NORMAL)

            val showFeed = Feeds.shows(client)
            showFeed.load(ShowFilter(kind = ShowKind.HISTORY))
            while (showFeed.hasNextPage) showFeed.loadMore()
            assertEquals(5, showFeed.items.size)
            assertEquals(listOf(2025, 2019), showFeed.years)

            val videoFeed = Feeds.videos(client)
            videoFeed.load(VideoFilter())
            while (videoFeed.hasNextPage) videoFeed.loadMore()
            assertEquals(5, videoFeed.items.size)

            val postFeed = Feeds.posts(client)
            postFeed.load(Unfiltered)
            while (postFeed.hasNextPage) postFeed.loadMore()
            assertEquals(4, postFeed.items.size)

            val podcastFeed = Feeds.podcasts(client)
            podcastFeed.load(Unfiltered)
            while (podcastFeed.hasNextPage) podcastFeed.loadMore()
            assertEquals(4, podcastFeed.items.size)

            val emptyYearClient = UITestFixtures.client(UITestFixtures.SCENARIO_EMPTY_YEAR)
            val emptyYearFeed = Feeds.shows(emptyYearClient)
            emptyYearFeed.load(ShowFilter(kind = ShowKind.HISTORY))
            assertEquals(listOf(2025, 2019), emptyYearFeed.years)
            emptyYearFeed.load(ShowFilter(kind = ShowKind.HISTORY, year = 2019))
            assertTrue(emptyYearFeed.items.isEmpty())
            assertEquals(listOf(2025, 2019), emptyYearFeed.years)
        }

    @Test
    fun postFixtureRoundTripsThroughRealApolloParser() =
        runTest {
            val client = UITestFixtures.client(UITestFixtures.SCENARIO_NORMAL)
            val post = client.data(PostQuery(slug = "post-1")).post
            assertNotNull(post)
            val blocks = PostContent.blocks(post!!)
            assertTrue(blocks.first() is PostBlock.Album)
            assertTrue(blocks.any { it is PostBlock.Heading && it.level == 2 && it.plainText == "A second listen" })
            assertTrue(blocks.any { it is PostBlock.Quote && it.plainText == "Music brings people together." })
            assertTrue(blocks.any { it is PostBlock.Code && it.plainText == "side A\nside B" })
            val bulletList = blocks.filterIsInstance<PostBlock.BulletOrNumberList>().last().list
            assertEquals(2, bulletList.items.size)
            assertEquals("Vinyl", bulletList.items[0].plainText)
            assertEquals(1, bulletList.items[0].lists.size)
            assertEquals(
                listOf("Original pressing", "Reissue"),
                bulletList.items[0]
                    .lists[0]
                    .items
                    .map { it.plainText },
            )
        }
}
