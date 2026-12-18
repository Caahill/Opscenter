// Office holidays for the seed. Kept free of Prisma imports so the web app's
// e2e tests can use it without a generated Prisma client (the Railway web build type-checks them).
/**
 * SySpree's office holidays (Mumbai), as listed by the office for 2026 and 2027. Festival dates
 * follow the Maharashtra calendar and move every year: HR checks them against the state
 * notification and adds the next year's list in Leave -> Office holidays (paste a full list).
 */
const OFFICE_HOLIDAYS: Record<number, Array<[string, string]>> = {
  2026: [
    ['01-01', 'New Year'],
    ['01-26', 'Republic Day'],
    ['03-03', 'Holi'],
    ['03-19', 'Gudi Padwa'],
    ['04-03', 'Good Friday'],
    ['05-01', 'Maharashtra Day'],
    ['08-15', 'Independence Day'],
    ['09-14', 'Ganesh Chaturthi'],
    ['10-02', 'Gandhi Jayanti'],
    ['10-20', 'Dussehra'],
    ['11-08', 'Diwali (Lakshmi Pujan)'],
    ['12-25', 'Christmas'],
  ],
  2027: [
    ['01-01', 'New Year'],
    ['01-26', 'Republic Day'],
    ['03-22', 'Holi'],
    ['03-26', 'Good Friday'],
    ['04-07', 'Gudi Padwa'],
    ['05-01', 'Maharashtra Day'],
    ['08-15', 'Independence Day'],
    ['09-04', 'Ganesh Chaturthi'],
    ['10-02', 'Gandhi Jayanti'],
    ['10-09', 'Dussehra'],
    ['10-29', 'Diwali (Lakshmi Pujan)'],
    ['12-25', 'Christmas'],
  ],
};

export const SEED_HOLIDAYS: Array<{ date: string; location: string; name: string }> = Object.entries(OFFICE_HOLIDAYS).flatMap(([year, days]) =>
  days.map(([md, name]) => ({ date: `${year}-${md}`, location: 'IN', name })),
);
