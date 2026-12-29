-- Sign in with Google.
--
-- Additive: every existing account keeps its password and gets a null
-- "googleId". "passwordHash" becomes optional because an account created with
-- Google has none until its owner sets one through the reset form.
--
-- Rolling the app back past this migration is safe only while no such account
-- exists: older code expects every user to have a password hash.

-- AlterTable
ALTER TABLE "User" ALTER COLUMN "passwordHash" DROP NOT NULL,
ADD COLUMN "googleId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "User_googleId_key" ON "User"("googleId");
