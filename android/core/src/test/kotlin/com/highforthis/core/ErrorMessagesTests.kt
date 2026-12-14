package com.highforthis.core

import com.highforthis.core.api.GraphQLErrorException
import com.highforthis.core.api.MissingDataException
import com.highforthis.core.model.PaginationException
import com.highforthis.core.model.messageResource
import java.io.IOException
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class ErrorMessagesTests {
    @Test
    fun onlyCatalogErrorsCanShowDetails() {
        assertEquals(R.string.missing_data, MissingDataException().messageResource())
        assertEquals(R.string.could_not_load_next_page, PaginationException().messageResource())
        assertNull(GraphQLErrorException("Internal server error").messageResource())
        assertNull(IOException("Network unavailable").messageResource())
    }
}
