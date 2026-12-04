-- CreateTable
CREATE TABLE "inquiries" (
    "id" TEXT NOT NULL,
    "audience" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'NEW',
    "submissionKey" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT,
    "companyName" TEXT NOT NULL,
    "website" TEXT,
    "businessType" TEXT,
    "industry" TEXT,
    "monthlyRevenueRange" TEXT,
    "monthlyBudgetRange" TEXT,
    "clientCampaignSpend" TEXT,
    "mainGoal" TEXT,
    "referralSource" TEXT,
    "campaignInterest" TEXT NOT NULL,
    "hasContent" TEXT,
    "ranSimilarCampaigns" TEXT,
    "exampleUrl" TEXT,
    "launchTimeline" TEXT,
    "notes" TEXT,
    "userId" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "inquiries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "inquiries_submissionKey_key" ON "inquiries"("submissionKey");

-- CreateIndex
CREATE INDEX "inquiries_status_createdAt_idx" ON "inquiries"("status", "createdAt");

-- CreateIndex
CREATE INDEX "inquiries_email_idx" ON "inquiries"("email");

-- AddForeignKey
ALTER TABLE "earnings" ADD CONSTRAINT "earnings_creatorId_fkey" FOREIGN KEY ("creatorId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
