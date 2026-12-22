import com.android.build.api.dsl.ApplicationExtension
import org.jetbrains.kotlin.gradle.dsl.JvmTarget
import org.jetbrains.kotlin.gradle.tasks.KotlinCompile

plugins {
    alias(libs.plugins.android.application) apply false
    alias(libs.plugins.android.library) apply false
    alias(libs.plugins.kotlin.compose) apply false
    alias(libs.plugins.kotlin.serialization) apply false
    alias(libs.plugins.apollo) apply false
    alias(libs.plugins.spotless)
}

spotless {
    kotlin {
        target("**/*.kt")
        targetExclude("**/build/**/*.kt")
        ktlint(libs.versions.ktlint.get()).editorConfigOverride(
            mapOf(
                "ktlint_code_style" to "ktlint_official",
                // Plain alphabetical order: ktlint otherwise puts java, javax, kotlin and aliases last
                "ij_kotlin_imports_layout" to "*",
                "ktlint_function_naming_ignore_when_annotated_with" to "Composable",
            ),
        )
    }
    kotlinGradle {
        target("**/*.gradle.kts")
        targetExclude("**/build/**/*.gradle.kts")
        ktlint(libs.versions.ktlint.get()).editorConfigOverride(
            mapOf(
                "ktlint_code_style" to "ktlint_official",
                // Plain alphabetical order: ktlint otherwise puts java, javax, kotlin and aliases last
                "ij_kotlin_imports_layout" to "*",
            ),
        )
    }
}

subprojects {
    tasks.withType<KotlinCompile>().configureEach {
        compilerOptions {
            jvmTarget.set(JvmTarget.JVM_17)
            allWarningsAsErrors.set(true)
        }
    }
    plugins.withId("com.android.application") {
        extensions.configure<ApplicationExtension> {
            // The catalog's languages: the libraries' own strings come in over 80
            androidResources.localeFilters +=
                fileTree(rootDir.resolve("core/src/main/res")) { include("values-*/strings.xml") }
                    .map { it.parentFile.name.removePrefix("values-") }
            // OkHttp reads the public suffix list only for cookies: it has to come back with a CookieJar
            androidResources.ignoreAssetsPatterns += "PublicSuffixDatabase.list"
            packaging.resources.excludes +=
                setOf(
                    "/META-INF/{AL2.0,LGPL2.1}",
                    // One copy of the Apache licence is enough
                    "/META-INF/androidx/{collection,concurrent,lifecycle,wear/protolayout/protolayout-proto,wear/tiles}/**LICENSE.txt",
                    "/DebugProbesKt.bin",
                    "/kotlin/**.kotlin_builtins",
                )
        }
    }
}
