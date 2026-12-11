-- Adds the Advanced SEO, Meta Ads and Content departments. Additive only: existing rows are untouched.
ALTER TYPE "Department" ADD VALUE IF NOT EXISTS 'ADVANCED_SEO';
ALTER TYPE "Department" ADD VALUE IF NOT EXISTS 'META_ADS';
ALTER TYPE "Department" ADD VALUE IF NOT EXISTS 'CONTENT';
