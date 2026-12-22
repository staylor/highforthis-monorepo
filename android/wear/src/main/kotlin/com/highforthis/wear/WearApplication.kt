package com.highforthis.wear

import android.app.Application
import androidx.annotation.OptIn
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.LifecycleOwner
import androidx.lifecycle.ProcessLifecycleOwner
import androidx.media3.common.util.UnstableApi
import androidx.media3.ui.WearUnsuitableOutputPlaybackSuppressionResolverListener
import com.highforthis.core.api.HighForThisClient
import com.highforthis.core.model.FreshnessPolicy
import com.highforthis.core.playback.PodcastPlaybackService
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch

class WearApplication : Application() {
    private val appScope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)

    val freshnessPolicy: FreshnessPolicy by lazy {
        FreshnessPolicy(
            clearCache = { HighForThisClient.shared.clearCache() },
        )
    }

    @OptIn(UnstableApi::class)
    override fun onCreate() {
        super.onCreate()
        PodcastPlaybackService.outputResolver = ::WearUnsuitableOutputPlaybackSuppressionResolverListener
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
}
