package com.highforthis.core.model

import com.highforthis.api.PlacesQuery
import com.highforthis.api.type.EstablishmentType
import java.text.Collator
import java.util.Locale

/** The restaurants and bars, or one of the two, as the website's pages have them. [path] is the page's under /places. */
enum class PlaceKind(
    val path: String?,
) {
    ALL(null),
    EATS("eats"),
    DRINKS("drinks"),
}

/** A cuisine or a neighborhood. */
data class PlaceTerm(
    val slug: String,
    val name: String,
)

/** What the places can be narrowed by. */
enum class PlaceTermKind {
    CUISINE,
    NEIGHBORHOOD,
}

data class PlaceTermCount(
    val term: PlaceTerm,
    val count: Int,
)

/** For a restaurant whose cuisine has no emoji of its own. */
const val PLATE_EMOJI = "🍽️"

/** A restaurant or a bar we like. Everything but its name can be missing. */
data class Establishment(
    val id: String,
    val slug: String,
    val title: String,
    val isBar: Boolean,
    val address: String? = null,
    val hasStreetAddress: Boolean = false,
    val description: String? = null,
    val website: String? = null,
    val point: MapPoint? = null,
    val cuisine: PlaceTerm? = null,
    val neighborhood: PlaceTerm? = null,
) {
    // The formatted address can be just a city or postal code. Never navigate to that instead of the pin.
    val drivingDirectionsUri: String?
        get() = Directions.drivingDirectionsUri(address.takeIf { hasStreetAddress }, point?.latitude, point?.longitude)

    /**
     * The emoji for what it serves: a drink for a bar, a dish for a restaurant's cuisine, or a plate for a cuisine that
     * has none here, as one newly added in the admin.
     */
    val emoji: String
        get() =
            if (isBar) {
                "🍸"
            } else {
                when (cuisine?.slug) {
                    "african", "hungarian", "irish", "korean" -> "🍲"
                    "american", "chicken", "fried-chicken", "soul-food", "southern", "wings" -> "🍗"
                    "argentinian", "brazilian", "steakhouse" -> "🥩"
                    "asian", "asian-fusion", "pan-asian" -> "🥢"
                    "austrian", "german" -> "🥨"
                    "bagels" -> "🥯"
                    "bakery" -> "🍞"
                    "bangladeshi", "indian", "nepalese", "pakistani", "sri-lankan" -> "🍛"
                    "barbecue", "bbq" -> "🍖"
                    "breakfast", "brunch", "diner" -> "🥞"
                    "british", "fish-and-chips", "peruvian", "portuguese", "scandinavian" -> "🐟"
                    "burgers" -> "🍔"
                    "cafe", "coffee" -> "☕"
                    "cajun", "creole" -> "🦐"
                    "cantonese", "chinese", "sichuan", "szechuan", "taiwanese" -> "🥡"
                    "caribbean", "jamaican", "trinidadian" -> "🥥"
                    "colombian", "ethiopian", "salvadoran", "venezuelan" -> "🫓"
                    "cuban", "deli", "delicatessen", "sandwiches" -> "🥪"
                    "dessert", "desserts" -> "🍰"
                    "dim-sum", "dumplings", "georgian", "polish", "russian", "tibetan", "ukrainian" -> "🥟"
                    "dominican", "filipino", "hawaiian", "indonesian", "poke", "puerto-rican" -> "🍚"
                    "donuts", "doughnuts" -> "🍩"
                    "egyptian", "falafel", "israeli", "lebanese", "middle-eastern", "palestinian", "syrian", "yemeni" -> "🧆"
                    "french" -> "🥐"
                    "greek", "gyros", "halal", "kebab", "persian", "turkish" -> "🥙"
                    "hot-dogs" -> "🌭"
                    "ice-cream" -> "🍦"
                    "italian", "pasta" -> "🍝"
                    "japanese", "sushi" -> "🍣"
                    "latin", "latin-american" -> "🫔"
                    "malaysian", "noodles", "ramen", "singaporean", "thai", "vietnamese" -> "🍜"
                    "mediterranean" -> "🫒"
                    "mexican", "tacos", "tex-mex" -> "🌮"
                    "moroccan", "spanish", "tapas" -> "🥘"
                    "pizza" -> "🍕"
                    "salad", "salads", "vegan", "vegetarian" -> "🥗"
                    "seafood" -> "🦞"
                    else -> PLATE_EMOJI
                }
            }

    fun term(kind: PlaceTermKind): PlaceTerm? =
        when (kind) {
            PlaceTermKind.CUISINE -> cuisine
            PlaceTermKind.NEIGHBORHOOD -> neighborhood
        }

    companion object {
        fun from(node: PlacesQuery.Node): Establishment =
            Establishment(
                id = node.id,
                slug = node.slug,
                title = node.title,
                isBar = node.type == EstablishmentType.BAR,
                address = node.address?.trim()?.takeIf { it.isNotEmpty() },
                hasStreetAddress = !node.streetAddress.isNullOrBlank(),
                description = node.description?.trim()?.takeIf { it.isNotEmpty() },
                website = node.website,
                point = MapPoint.of(node.coordinates?.latitude, node.coordinates?.longitude),
                cuisine = node.cuisine?.let { PlaceTerm(slug = it.slug, name = it.name) },
                neighborhood = node.neighborhood?.let { PlaceTerm(slug = it.slug, name = it.name) },
            )
    }
}

/** The slugs of the cuisine and the neighborhood that a list is narrowed to. */
data class PlaceFilters(
    val cuisine: String? = null,
    val neighborhood: String? = null,
) {
    val isEmpty: Boolean
        get() = cuisine == null && neighborhood == null

    operator fun get(kind: PlaceTermKind): String? =
        when (kind) {
            PlaceTermKind.CUISINE -> cuisine
            PlaceTermKind.NEIGHBORHOOD -> neighborhood
        }

    fun with(
        kind: PlaceTermKind,
        slug: String?,
    ): PlaceFilters =
        when (kind) {
            PlaceTermKind.CUISINE -> copy(cuisine = slug)
            PlaceTermKind.NEIGHBORHOOD -> copy(neighborhood = slug)
        }

    /** Without the ones that none of [places] has, which a link can name. */
    fun knownIn(places: List<Establishment>): PlaceFilters =
        PlaceTermKind.entries.fold(this) { filters, kind ->
            if (places.any { it.term(kind)?.slug == filters[kind] }) filters else filters.with(kind, null)
        }
}

/** The places of one neighborhood, or those without one, whose [neighborhood] is null. */
data class PlaceGroup(
    val neighborhood: PlaceTerm?,
    val places: List<Establishment>,
)

fun List<Establishment>.ofKind(kind: PlaceKind): List<Establishment> =
    when (kind) {
        PlaceKind.ALL -> this
        PlaceKind.EATS -> filterNot { it.isBar }
        PlaceKind.DRINKS -> filter { it.isBar }
    }

fun List<Establishment>.matching(filters: PlaceFilters): List<Establishment> =
    filter { place ->
        PlaceTermKind.entries.all { kind -> filters[kind].let { it == null || place.term(kind)?.slug == it } }
    }

/** The cuisines or the neighborhoods to browse by, those with the most places first. */
fun List<Establishment>.termCounts(
    kind: PlaceTermKind,
    locale: Locale,
): List<PlaceTermCount> {
    val names = Collator.getInstance(locale)
    return mapNotNull { it.term(kind) }
        .groupBy { it.slug }
        .values
        .map { PlaceTermCount(term = it.first(), count = it.size) }
        .sortedWith(compareByDescending<PlaceTermCount> { it.count }.thenBy(names) { it.term.name }.thenBy { it.term.slug })
}

/** What there is to pick in a menu, by name: only what the other menu leaves, and what's picked now. */
fun List<Establishment>.choices(
    kind: PlaceTermKind,
    filters: PlaceFilters,
    locale: Locale,
): List<PlaceTerm> {
    val picked = filters[kind]?.let { slug -> firstNotNullOfOrNull { place -> place.term(kind)?.takeIf { it.slug == slug } } }
    return (matching(filters.with(kind, null)).mapNotNull { it.term(kind) } + listOfNotNull(picked))
        .distinctBy { it.slug }
        .sortedWith(compareBy<PlaceTerm, String>(Collator.getInstance(locale)) { it.name }.thenBy { it.slug })
}

/** Every place by its neighborhood, in the order of their names. Those without one are last. */
fun List<Establishment>.byNeighborhood(locale: Locale): List<PlaceGroup> {
    val (without, within) =
        groupBy { it.neighborhood?.slug }
            .values
            .map { PlaceGroup(neighborhood = it.first().neighborhood, places = it) }
            .partition { it.neighborhood == null }
    return within.sortedWith(
        compareBy<PlaceGroup, String>(Collator.getInstance(locale)) { it.neighborhood?.name.orEmpty() }
            .thenBy { it.neighborhood?.slug.orEmpty() },
    ) + without
}

/** The neighborhoods and the cuisines that a car's list has room for. */
data class CarPlaceTerms(
    val neighborhoods: List<PlaceTermCount>,
    val cuisines: List<PlaceTermCount>,
)

/**
 * What to browse the places by in a car, in no more than [limit] rows. A car shows only so many, so those with the most
 * places come first, and the neighborhoods before the cuisines, since a driver is going somewhere.
 */
fun List<Establishment>.carTerms(
    limit: Int,
    locale: Locale,
): CarPlaceTerms {
    val neighborhoods = termCounts(PlaceTermKind.NEIGHBORHOOD, locale).take(limit.coerceAtLeast(0))
    val cuisines = termCounts(PlaceTermKind.CUISINE, locale).take((limit - neighborhoods.size).coerceAtLeast(0))
    return CarPlaceTerms(neighborhoods, cuisines)
}

/** Some of a list, as many as a car shows at once. [next] is where the rest starts, or null when there's no more. */
data class CarPage<T>(
    val items: List<T>,
    val next: Int?,
)

/** A slice of a long place list for a car screen, labelled by the titles it spans. */
data class CarPlaceBucket(
    val label: String,
    val places: List<Establishment>,
)

/** Reserve the last row for Load More only when another page is needed. */
fun <T> List<T>.carPage(
    start: Int,
    limit: Int,
): CarPage<T> {
    require(limit >= 2)
    val next = if (size - start > limit) start + limit - 1 else null
    return CarPage(subList(start, next ?: size), next)
}

/** Offer ranges instead of scrolling through more than three pages. A range can itself have ranges. */
fun List<Establishment>.carBuckets(
    limit: Int,
    locale: Locale,
): List<CarPlaceBucket> {
    if (limit < 2 || size <= 3 * (limit - 1) + 1) return emptyList()
    val bucketCount = ((size + limit - 1) / limit).coerceIn(2, limit)
    val base = size / bucketCount
    val extra = size % bucketCount
    val slices =
        buildList<List<Establishment>>(bucketCount) {
            var index = 0
            for (i in 0 until bucketCount) {
                val count = base + if (i < extra) 1 else 0
                add(this@carBuckets.subList(index, index + count))
                index += count
            }
        }
    return slices.mapIndexed { index, slice ->
        val startLength =
            if (index == 0) {
                1
            } else {
                distinguishingPrefixLength(slices[index - 1].last().title, slice.first().title, locale)
            }
        val endLength =
            if (index == slices.lastIndex) {
                1
            } else {
                distinguishingPrefixLength(slice.last().title, slices[index + 1].first().title, locale)
            }
        val startToken = rangeToken(slice.first().title, startLength, locale)
        val endToken = rangeToken(slice.last().title, endLength, locale)
        val label = if (startToken == endToken) startToken else "$startToken–$endToken"
        CarPlaceBucket(label = label, places = slice)
    }
}

private fun distinguishingPrefixLength(
    first: String,
    second: String,
    locale: Locale,
): Int {
    val left = first.trim().lowercase(locale)
    val right = second.trim().lowercase(locale)
    val minLength = minOf(left.length, right.length)
    var shared = 0
    while (shared < minLength && left[shared] == right[shared]) {
        shared++
    }
    return shared + 1
}

private fun rangeToken(
    title: String,
    minLength: Int,
    locale: Locale,
): String {
    val trimmed = title.trim()
    if (trimmed.isEmpty()) return ""
    var end = minLength.coerceIn(1, trimmed.length)
    while (end < trimmed.length && trimmed[end - 1].isWhitespace()) {
        end++
    }
    if (end < trimmed.length && trimmed[end - 1].isHighSurrogate()) {
        end++
    }
    val raw = trimmed.substring(0, end)
    return if (end == 1) raw.uppercase(locale) else raw
}
