-- The restaurants and bars the admin keeps, and the cuisines and neighborhoods to pick for them. One
-- that an establishment has can't be deleted, as a venue with shows can't.
CREATE TABLE "Cuisine" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "slug" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "Cuisine_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Neighborhood" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "slug" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "Neighborhood_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Establishment" (
  "id" TEXT NOT NULL,
  "type" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "slug" TEXT NOT NULL,
  "description" TEXT,
  "streetAddress" TEXT,
  "city" TEXT,
  "state" TEXT,
  "postalCode" TEXT,
  "latitude" DOUBLE PRECISION,
  "longitude" DOUBLE PRECISION,
  "website" TEXT,
  "cuisineId" TEXT,
  "neighborhoodId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "Establishment_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "Establishment_cuisineId_fkey" FOREIGN KEY ("cuisineId")
    REFERENCES "Cuisine"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "Establishment_neighborhoodId_fkey" FOREIGN KEY ("neighborhoodId")
    REFERENCES "Neighborhood"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "Cuisine_slug_key" ON "Cuisine"("slug");
CREATE UNIQUE INDEX "Neighborhood_slug_key" ON "Neighborhood"("slug");
CREATE UNIQUE INDEX "Establishment_slug_key" ON "Establishment"("slug");
