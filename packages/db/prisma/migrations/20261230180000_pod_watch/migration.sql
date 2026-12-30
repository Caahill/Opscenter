-- "Tell me when it is free" on the Pods page (PRD 9).
CREATE TABLE "PodWatch" (
    "id" TEXT NOT NULL,
    "spaceId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PodWatch_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "PodWatch_spaceId_userId_key" ON "PodWatch"("spaceId", "userId");
ALTER TABLE "PodWatch" ADD CONSTRAINT "PodWatch_spaceId_fkey" FOREIGN KEY ("spaceId") REFERENCES "PodSpace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PodWatch" ADD CONSTRAINT "PodWatch_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
