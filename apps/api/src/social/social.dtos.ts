// Social Media Tracker DTOs (PRD 1.5). Field rules in packages/policy fields.ts under social.* .
import { defineDto } from '@opshub/policy';

export const SocialPostDto = defineDto('SocialPost', {
  id: 'social.id',
  month: 'social.month',
  clientId: 'social.clientId',
  clientName: 'social.clientName',
  title: 'social.title',
  kind: 'social.kind',
  designRequest: 'social.designRequest',
  step: 'social.step',
  stepAt: 'social.stepAt',
  designerId: 'social.designerId',
  designerName: 'social.designerName',
  reviewerId: 'social.reviewerId',
  reviewerName: 'social.reviewerName',
  dueDate: 'social.dueDate',
  postOn: 'social.postOn',
  link: 'social.link',
  note: 'social.note',
  clientRequest: 'social.clientRequest',
  clientRequestAt: 'social.clientRequestAt',
  history: 'social.history',
  files: 'social.files',
});

export const SocialReminderDto = defineDto('SocialReminder', {
  hour: 'socialReminder.hour',
  days: 'socialReminder.days',
});

export const SocialMonthDto = defineDto('SocialMonth', {
  month: 'socialMonth.month',
  posts: 'socialMonth.posts',
  reports: 'socialMonth.reports',
  clients: 'socialMonth.clients',
  people: 'socialMonth.people',
});
