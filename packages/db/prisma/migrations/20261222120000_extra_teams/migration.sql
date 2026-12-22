-- A person can be in more than one team (22 Dec 2026). Additive only: the main team stays on User.teamId.
-- CreateTable
CREATE TABLE "_TeamExtraMembers" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_TeamExtraMembers_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateIndex
CREATE INDEX "_TeamExtraMembers_B_index" ON "_TeamExtraMembers"("B");

-- AddForeignKey
ALTER TABLE "_TeamExtraMembers" ADD CONSTRAINT "_TeamExtraMembers_A_fkey" FOREIGN KEY ("A") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_TeamExtraMembers" ADD CONSTRAINT "_TeamExtraMembers_B_fkey" FOREIGN KEY ("B") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

