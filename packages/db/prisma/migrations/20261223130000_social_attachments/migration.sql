-- Files on social posts and design requests (23 Dec 2026)
CREATE TABLE "SocialAttachment" (
    "id" TEXT NOT NULL,
    "postId" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "contentType" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "uploadedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SocialAttachment_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "SocialAttachment_postId_idx" ON "SocialAttachment"("postId");

ALTER TABLE "SocialAttachment" ADD CONSTRAINT "SocialAttachment_postId_fkey" FOREIGN KEY ("postId") REFERENCES "SocialPost"("id") ON DELETE CASCADE ON UPDATE CASCADE;
