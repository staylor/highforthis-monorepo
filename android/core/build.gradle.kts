plugins {
    alias(libs.plugins.android.library)
    alias(libs.plugins.apollo)
    alias(libs.plugins.kotlin.serialization)
}

fun gradleStringProperty(
    name: String,
    defaultValue: String,
): String = (project.findProperty(name) as String?)?.takeIf { it.isNotBlank() } ?: defaultValue

fun escapeForBuildConfig(value: String): String = value.replace("\\", "\\\\").replace("\"", "\\\"")

android {
    namespace = "com.highforthis.core"
    compileSdk {
        version =
            release(37) {
                minorApiLevel = 2
            }
    }

    defaultConfig {
        minSdk = 26
        consumerProguardFiles("consumer-rules.pro")

        val graphqlEndpoint =
            gradleStringProperty(
                "GRAPHQL_ENDPOINT",
                "https://graphql.highforthis.com/graphql",
            )
        val uploadsUrl =
            gradleStringProperty(
                "UPLOADS_URL",
                "https://storage.googleapis.com/wonderboymusic",
            )
        buildConfigField("String", "GRAPHQL_ENDPOINT", "\"${escapeForBuildConfig(graphqlEndpoint)}\"")
        buildConfigField("String", "UPLOADS_URL", "\"${escapeForBuildConfig(uploadsUrl)}\"")
    }

    buildFeatures {
        buildConfig = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    lint {
        abortOnError = true
        warningsAsErrors = true
        // Reported without failing: a release of a library would otherwise stop every build until it's adopted.
        informational += setOf("AndroidGradlePluginVersion", "GradleDependency")
    }
}

// StringsTests reads the apps' sources, so the tests have to run again when those change
tasks.withType<Test>().configureEach {
    inputs
        .files(rootProject.fileTree(rootDir) { include("*/src/**/*.kt", "*/src/**/*.xml") })
        .withPropertyName("stringSources")
        .withPathSensitivity(PathSensitivity.RELATIVE)
}

apollo {
    service("highForThis") {
        packageName.set("com.highforthis.api")
        schemaFiles.from(rootProject.file("../graphql/schema.graphql"))
        srcDir(rootProject.file("../shared/graphql"))
        codegenModels.set("operationBased")
    }
}

dependencies {
    api(libs.apollo.runtime)
    api(libs.apollo.normalized.cache)
    api(libs.okhttp)
    api(libs.kotlinx.coroutines.core)
    api(libs.kotlinx.coroutines.android)
    api(libs.androidx.media3.common)
    api(libs.androidx.media3.session)
    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.media3.exoplayer)
    implementation(libs.kotlinx.coroutines.guava)
    implementation(libs.kotlinx.serialization.json)

    testImplementation(libs.junit)
    testImplementation(libs.kotlinx.coroutines.test)
}
