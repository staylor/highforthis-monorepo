CREATE TABLE IF NOT EXISTS "DashboardSettings" (
  "id" TEXT NOT NULL DEFAULT 'dashboard',
  "googleClientId" TEXT,
  "googleTrackingId" TEXT,

  CONSTRAINT "DashboardSettings_pkey" PRIMARY KEY ("id")
);
