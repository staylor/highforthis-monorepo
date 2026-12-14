package com.highforthis.tv

import android.app.Application
import android.content.Context
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.LifecycleOwner
import androidx.lifecycle.ProcessLifecycleOwner
import coil3.ImageLoader
import coil3.SingletonImageLoader
import coil3.disk.DiskCache
import coil3.memory.MemoryCache
import coil3.network.okhttp.OkHttpNetworkFetcherFactory
import com.highforthis.core.api.HighForThisClient
import com.highforthis.core.model.FreshnessPolicy
import com.highforthis.core.settings.AppLanguage
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import okio.Path.Companion.toOkioPath

class TvApplication :
    Application(),
    SingletonImageLoader.Factory {
    private val appScope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)

    val freshnessPolicy: FreshnessPolicy by lazy {
        FreshnessPolicy(
            clearCache = { HighForThisClient.shared.clearCache() },
        )
    }

    override fun onCreate() {
        super.onCreate()
        AppLanguage.migrate(this)
        ProcessLifecycleOwner.get().lifecycle.addObserver(
            object : DefaultLifecycleObserver {
                override fun onStart(owner: LifecycleOwner) {
                    appScope.launch { freshnessPolicy.markActive() }
                }

                override fun onStop(owner: LifecycleOwner) {
                    freshnessPolicy.markAway()
                }
            },
        )
    }

    override fun newImageLoader(context: Context): ImageLoader =
        ImageLoader
            .Builder(context)
            .memoryCache {
                MemoryCache
                    .Builder()
                    .maxSizeBytes(32L * 1024L * 1024L)
                    .build()
            }.diskCache {
                DiskCache
                    .Builder()
                    .directory(context.cacheDir.resolve("image_cache").toOkioPath())
                    .maxSizeBytes(256L * 1024L * 1024L)
                    .build()
            }.components {
                add(OkHttpNetworkFetcherFactory(callFactory = { HighForThisClient.imageOkHttpClient() }))
            }.build()
}
