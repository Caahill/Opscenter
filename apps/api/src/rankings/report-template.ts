// Ranking report email wording, copied from SERP Console (backend/reporting/emailDraft.ts) so clients
// get the same email from Ops Hub. Fixed template, no AI; the team edits it before sending.
import type { ReportVariant } from '@opshub/shared';

const SIGNATURE = `Thanks and Regards,
TEAM SySpree
SySpree Digital Pvt. Limited
SySpree Digital PTE. Limited
India | Singapore
Email: support@syspreesolutions.com`;

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** "3rd December 2026", the date style clients already get. Calendar days, read in UTC. */
export function ordinalDate(d: Date): string {
  const day = d.getUTCDate();
  const suffix = day >= 11 && day <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][day % 10] ?? 'th');
  return `${day}${suffix} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

export function reportEmail(variant: ReportVariant, clientName: string, start: Date, end: Date): { subject: string; body: string } {
  const period = `${ordinalDate(start)} - ${ordinalDate(end)}`;
  const subject = `${clientName} Keyword Ranking Report ${period}`;
  if (variant === 'GA') {
    return {
      subject,
      body: `Dear Client,

We are pleased to share with you the website ranking report for ${period}. This report summarizes the development and performance of the search engine rankings for your website during this period.

We would like to emphasize that various variables might affect search engine results, such as user behavior, competition, algorithm upgrades, and website design. However, we've been working hard to optimize your website and improve its standing in search engine rankings.

We would be glad to receive your feedback on how these efforts have impacted your business. Please find the attached ranking report and Google Analytics reports (Traffic Acquisition and Engagement Overview).

The Google Analytics reports show [organic search users] organic search users and [event count] event counts for [month].

Thank you for your continued trust and partnership.

${SIGNATURE}`,
    };
  }
  return {
    subject,
    body: `Dear Client,

Pleased to attach your website ranking report for ${period}. This report summarizes the development and performance of the search engine rankings for your website throughout this time.

We want to stress that there are a number of variables that might affect search engine results, such as user behavior, competition, algorithm upgrades, and website design. But we've been working hard to optimize your website and raise its standing in search engine rankings.

Thank you for your continued trust and partnership.

${SIGNATURE}`,
  };
}

/** "Demo Co - Keyword Ranking Report - 1st December 2026 - 15th December 2026.xlsx", without characters mail clients reject. */
export function reportFileName(clientName: string, start: Date, end: Date): string {
  const safe = clientName.replace(/[\\/:*?"<>|'’‘`]/g, '').trim();
  return `${safe} - Keyword Ranking Report - ${ordinalDate(start)} - ${ordinalDate(end)}.xlsx`;
}
