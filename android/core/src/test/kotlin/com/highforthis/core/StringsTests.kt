package com.highforthis.core

import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Lint doesn't report an unused resource in a library, and the apps' strings are all in this one,
 * so these say when a string is left behind.
 */
class StringsTests {
    // Gradle runs a module's tests in the module's directory
    private val android = File("..").canonicalFile
    private val apps = listOf("app", "tv", "wear")

    private fun declared(module: String): Set<String> {
        val file = File(android, "$module/src/main/res/values/strings.xml")
        if (!file.exists()) return emptySet()
        return Regex("""<(?:string|plurals) name="(\w+)"""").findAll(file.readText()).map { it.groupValues[1] }.toSet()
    }

    @Test
    fun everyStringIsUsed() {
        val reference = Regex("""\bR\.(?:string|plurals)\.(\w+)|@string/(\w+)""")
        val used =
            (apps + listOf("core", "map"))
                .flatMap { File(android, "$it/src").walkTopDown() }
                .filter { it.extension == "kt" || it.extension == "xml" }
                .flatMap { reference.findAll(it.readText()) }
                .map { it.groupValues[1].ifEmpty { it.groupValues[2] } }
                .toSet()

        assertTrue(declared("core").isNotEmpty())
        assertEquals(emptySet<String>(), declared("core") - used)
    }

    @Test
    fun appsDeclareOnlyOverrides() {
        for (app in apps) {
            assertEquals("$app declares strings that :core doesn't", emptySet<String>(), declared(app) - declared("core"))
        }
    }
}
