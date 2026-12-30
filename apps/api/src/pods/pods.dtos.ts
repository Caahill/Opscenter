// Pods DTOs (PRD 9). Field rules in packages/policy fields.ts under podSpace.*, podBooking.*, podDay.*,
// podNow.*, podFree.* and podsChanged.*. The candidate is HR and Admin only.
import { defineDto } from '@opshub/policy';

export const PodSpaceDto = defineDto('PodSpace', {
  id: 'podSpace.id',
  name: 'podSpace.name',
  active: 'podSpace.active',
  sortOrder: 'podSpace.sortOrder',
});

export const PodBookingDto = defineDto('PodBooking', {
  id: 'podBooking.id',
  spaceId: 'podBooking.spaceId',
  spaceName: 'podBooking.spaceName',
  startsAt: 'podBooking.startsAt',
  endsAt: 'podBooking.endsAt',
  kind: 'podBooking.kind',
  bookedById: 'podBooking.bookedById',
  bookedByName: 'podBooking.bookedByName',
  fromInterview: 'podBooking.fromInterview',
  interviewId: 'podBooking.interviewId',
  candidateName: 'podBooking.candidateName',
  canChange: 'podBooking.canChange',
});

export const PodDayDto = defineDto('PodDay', {
  date: 'podDay.date',
  open: 'podDay.open',
  holiday: 'podDay.holiday',
  opens: 'podDay.opens',
  closes: 'podDay.closes',
  spaces: 'podDay.spaces',
  bookings: 'podDay.bookings',
});

export const PodNowDto = defineDto('PodNow', {
  spaceId: 'podNow.spaceId',
  spaceName: 'podNow.spaceName',
  state: 'podNow.state',
  until: 'podNow.until',
  nextFreeAt: 'podNow.nextFreeAt',
  watching: 'podNow.watching',
});

export const PodFreeDto = defineDto('PodFree', {
  date: 'podFree.date',
  startsAt: 'podFree.startsAt',
  endsAt: 'podFree.endsAt',
  closedReason: 'podFree.closedReason',
  spaces: 'podFree.spaces',
});

export const PodsChangedDto = defineDto('PodsChanged', { dates: 'podsChanged.dates' });
