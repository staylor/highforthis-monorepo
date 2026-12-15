package com.highforthis.core.api

import com.apollographql.apollo.ApolloClient
import com.apollographql.apollo.api.Query
import com.apollographql.apollo.network.okHttpCallFactory
import com.apollographql.cache.normalized.FetchPolicy
import com.apollographql.cache.normalized.api.CacheKey
import com.apollographql.cache.normalized.api.CacheKeyGenerator
import com.apollographql.cache.normalized.api.CacheKeyGeneratorContext
import com.apollographql.cache.normalized.api.DefaultCacheResolver
import com.apollographql.cache.normalized.apolloStore
import com.apollographql.cache.normalized.doNotStore
import com.apollographql.cache.normalized.fetchPolicy
import com.apollographql.cache.normalized.isFromCache
import com.apollographql.cache.normalized.memory.MemoryCacheFactory
import com.apollographql.cache.normalized.normalizedCache
import com.highforthis.core.config.AppConfiguration
import com.highforthis.core.fixtures.UITestFixtures
import java.io.Closeable
import java.util.concurrent.TimeUnit
import java.util.logging.Level
import java.util.logging.Logger
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.withContext
import okhttp3.Call
import okhttp3.OkHttpClient

enum class CachePolicy {
    CACHE_FIRST,
    NETWORK_ONLY,
}

class GraphQLErrorException(
    message: String,
) : Exception(message)

/** A response with neither errors nor the data that was asked for. */
class MissingDataException : Exception("The response had no errors and no data")

/**
 * Generates normalized cache keys scoped by `__typename` and entity `id` for every type except
 * `AppleMusicData`, whose `id` is an Apple Music catalog ID that multiple artist records can share.
 */
object HighForThisCacheKeyGenerator : CacheKeyGenerator {
    override fun cacheKeyForObject(
        obj: Map<String, Any?>,
        context: CacheKeyGeneratorContext,
    ): CacheKey? {
        val typename = (obj["__typename"] as? String)?.takeIf { it.isNotEmpty() } ?: return null
        if (typename == "AppleMusicData") return null
        val id = (obj["id"] as? String)?.takeIf { it.isNotEmpty() } ?: return null
        return CacheKey(typename, id)
    }
}

/**
 * Wraps ApolloClient with an in-memory normalized cache that never caches GraphQL error
 * responses as successful empty hits.
 *
 * Screens call this from the main thread. The store does its work on the thread that calls it,
 * and a year of shows or the stats take long enough to drop frames, so it is called on
 * [Dispatchers.IO].
 */
class HighForThisClient(
    val apolloClient: ApolloClient,
) : Closeable {
    suspend fun <D : Query.Data> data(
        query: Query<D>,
        cachePolicy: CachePolicy = CachePolicy.CACHE_FIRST,
    ): D {
        val apolloPolicy =
            when (cachePolicy) {
                CachePolicy.CACHE_FIRST -> FetchPolicy.CacheFirst
                CachePolicy.NETWORK_ONLY -> FetchPolicy.NetworkOnly
            }
        val response =
            apolloClient
                .query(query)
                .fetchPolicy(apolloPolicy)
                .doNotStore(true)
                .execute()

        currentCoroutineContext().ensureActive()

        val failure =
            response.errors?.firstOrNull()?.let { GraphQLErrorException(it.message) }
                ?: response.exception
                ?: if (response.data == null) MissingDataException() else null
        if (failure != null) {
            logger.log(Level.WARNING, "Couldn't load ${query.name()}", failure)
            throw failure
        }
        val data = checkNotNull(response.data)

        if (!response.isFromCache) {
            try {
                withContext(Dispatchers.IO) { apolloClient.apolloStore.writeOperation(query, data) }
            } catch (ce: CancellationException) {
                throw ce
            } catch (t: Throwable) {
                logger.log(Level.WARNING, "Couldn't cache ${query.name()}", t)
            }
        }

        currentCoroutineContext().ensureActive()
        return data
    }

    suspend fun clearCache() {
        withContext(Dispatchers.IO) { apolloClient.apolloStore.clearAll() }
    }

    internal fun missingData(query: Query<*>): Nothing {
        val failure = MissingDataException()
        logger.log(Level.WARNING, "Couldn't load ${query.name()}", failure)
        throw failure
    }

    override fun close() {
        apolloClient.close()
    }

    companion object {
        private val logger = Logger.getLogger("HighForThisClient")
        private const val REQUEST_TIMEOUT_SECONDS = 30L
        private const val CACHE_MAX_BYTES = 10 * 1024 * 1024
        const val USER_AGENT = "HighForThis/1.0 (+https://highforthis.com)"

        private val sharedOkHttpClient: OkHttpClient by lazy {
            OkHttpClient
                .Builder()
                .connectTimeout(REQUEST_TIMEOUT_SECONDS, TimeUnit.SECONDS)
                .readTimeout(REQUEST_TIMEOUT_SECONDS, TimeUnit.SECONDS)
                .writeTimeout(REQUEST_TIMEOUT_SECONDS, TimeUnit.SECONDS)
                .callTimeout(REQUEST_TIMEOUT_SECONDS, TimeUnit.SECONDS)
                .addInterceptor { chain ->
                    val request =
                        if (chain.request().header("User-Agent") == null) {
                            chain
                                .request()
                                .newBuilder()
                                .header("User-Agent", USER_AGENT)
                                .build()
                        } else {
                            chain.request()
                        }
                    chain.proceed(request)
                }.build()
        }

        @Volatile
        private var sharedInstance: HighForThisClient? = null

        val shared: HighForThisClient
            get() =
                sharedInstance ?: synchronized(this) {
                    sharedInstance ?: makeDefault().also { sharedInstance = it }
                }

        fun resetShared(client: HighForThisClient? = null) {
            val previous: HighForThisClient?
            synchronized(this) {
                previous = sharedInstance
                sharedInstance = client
            }
            if (previous != null && previous !== client) {
                try {
                    previous.close()
                } catch (_: Throwable) {
                }
            }
        }

        fun makeDefault(): HighForThisClient {
            if (UITestFixtures.isEnabled) {
                return UITestFixtures.client()
            }
            return create(
                serverUrl = AppConfiguration.graphQLEndpoint,
                callFactory = ::defaultOkHttpClient,
            )
        }

        fun create(
            serverUrl: String,
            okHttpClient: OkHttpClient,
        ): HighForThisClient = create(serverUrl) { okHttpClient }

        /** [callFactory] is called for the first request, away from the main thread, as an OkHttpClient is slow to build. */
        private fun create(
            serverUrl: String,
            callFactory: () -> Call.Factory,
        ): HighForThisClient {
            val apollo =
                ApolloClient
                    .Builder()
                    .serverUrl(serverUrl)
                    .okHttpCallFactory(callFactory)
                    .normalizedCache(
                        normalizedCacheFactory = MemoryCacheFactory(maxSizeBytes = CACHE_MAX_BYTES),
                        cacheKeyGenerator = HighForThisCacheKeyGenerator,
                        cacheResolver = DefaultCacheResolver,
                    ).build()
            return HighForThisClient(apollo)
        }

        fun defaultOkHttpClient(): OkHttpClient = sharedOkHttpClient

        fun imageOkHttpClient(): OkHttpClient =
            if (UITestFixtures.isEnabled) {
                UITestFixtures.imageOkHttpClient(sharedOkHttpClient)
            } else {
                sharedOkHttpClient
            }
    }
}
