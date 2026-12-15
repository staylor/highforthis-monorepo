package com.highforthis.core.settings

import android.annotation.SuppressLint
import android.app.Activity
import android.app.LocaleManager
import android.content.Context
import android.content.res.Configuration
import android.os.Build
import android.os.LocaleList
import androidx.core.content.edit
import com.highforthis.core.R
import com.highforthis.core.fixtures.UITestFixtures
import java.util.Locale
import org.xmlpull.v1.XmlPullParser

/**
 * The language a reader chose for the app, over the device's.
 *
 * Android 13 and later keep an app's language themselves: the system puts it in every context the
 * app has, lists the choice in its own settings, and starts the activity again when it changes.
 * Before that the app keeps the choice, and an activity takes it as its base context is attached
 * ([attach]), so there a service's words, such as a notification's, stay in the device's language.
 */
object AppLanguage {
    private const val PREFERENCES = "settings"
    private const val LANGUAGE = "language"
    private const val ANDROID = "http://schemas.android.com/apk/res/android"

    private val systemKeepsIt: Boolean
        get() = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && !UITestFixtures.appKeepsLanguage

    /** The languages the apps are in, as `pnpm strings` lists them from the string catalog. */
    fun supported(context: Context): List<Locale> =
        buildList {
            val parser = context.resources.getXml(R.xml.locales_config)
            try {
                while (parser.next() != XmlPullParser.END_DOCUMENT) {
                    if (parser.eventType == XmlPullParser.START_TAG && parser.name == "locale") {
                        parser.getAttributeValue(ANDROID, "name")?.let { add(Locale.forLanguageTag(it)) }
                    }
                }
            } finally {
                parser.close()
            }
        }

    /** Hand the pre-13 choice to Android once, keeping any choice already made in system settings. */
    fun migrate(context: Context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU || !systemKeepsIt) return
        val language = stored(context) ?: return
        val manager = context.getSystemService(LocaleManager::class.java)
        if (manager.applicationLocales.isEmpty && language in supported(context)) {
            manager.applicationLocales = LocaleList(language)
        }
        context.getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE).edit { remove(LANGUAGE) }
    }

    /** The language the reader chose, or null while the app follows the device's. */
    fun chosen(context: Context): Locale? =
        if (systemKeepsIt) {
            context
                .getSystemService(LocaleManager::class.java)
                .applicationLocales
                .takeUnless { it.isEmpty }
                ?.get(0)
        } else {
            stored(context)
        }

    /** Puts the app in a language, or back in the device's, and starts the activity again in it. */
    fun choose(
        activity: Activity,
        language: Locale?,
    ) {
        if (systemKeepsIt) {
            activity.getSystemService(LocaleManager::class.java).applicationLocales =
                if (language == null) LocaleList.getEmptyLocaleList() else LocaleList(language)
            return
        }
        // apply() updates the in-process preferences before recreate() reads them in attach().
        activity.getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE).edit {
            if (language == null) remove(LANGUAGE) else putString(LANGUAGE, language.toLanguageTag())
        }
        activity.recreate()
    }

    /**
     * An activity's base context, in the chosen language where the app is the one that keeps it:
     * `super.attachBaseContext(AppLanguage.attach(newBase))`. Formatting that asks for the default
     * locale, as Compose's `LocalLocale` does, follows the chosen language too.
     *
     * Lint wants a bundle that isn't split by language for this. The apps' build files turn the
     * split off, which Lint can't see from a library.
     */
    @SuppressLint("AppBundleLocaleChanges")
    fun attach(base: Context): Context {
        if (systemKeepsIt) {
            return base
        }
        val device = base.resources.configuration.locales
        val language = stored(base)
        if (language == null) {
            LocaleList.setDefault(device)
            return base
        }
        val others = List(device.size()) { device[it] }.filter { it != language }
        val locales = LocaleList(language, *others.toTypedArray())
        LocaleList.setDefault(locales)
        val configuration = Configuration(base.resources.configuration)
        configuration.setLocales(locales)
        return base.createConfigurationContext(configuration)
    }

    /** A language's name in that language, as a list of languages has it: Español. */
    fun name(language: Locale): String = language.getDisplayName(language).replaceFirstChar { it.titlecase(language) }

    private fun stored(context: Context): Locale? =
        context
            .getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE)
            .getString(LANGUAGE, null)
            ?.let(Locale::forLanguageTag)
}
