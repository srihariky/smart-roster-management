import { getDayOfWeek, getMonthDates } from './dateUtils';
import type {
  Brand,
  DemandResult,
  DemandSlot,
  ISODate,
  ProcessDemandSummary,
  PublicHoliday,
  SchedulingWorld,
  YearMonth,
} from './types';

export function findHolidayForPod(
  date: ISODate,
  podId: string,
  holidays: PublicHoliday[],
): PublicHoliday | undefined {
  return holidays.find((h) => h.date === date && (!h.podId || h.podId === podId));
}

/**
 * Computes daily headcount demand for every process in the given month based strictly
 * on each process's operating calendar and applicable public holidays.
 * Distinct from employee rosters.
 */
export function computeDemand(month: YearMonth, world: SchedulingWorld): DemandResult {
  const dates = getMonthDates(month);
  const brandById = new Map<string, Brand>(world.brands.map((b) => [b.id, b]));
  const slots: DemandSlot[] = [];
  const summaryByProcess: Record<string, ProcessDemandSummary> = {};

  for (const process of world.processes) {
    const brand = brandById.get(process.brandId);
    if (!brand) {
      throw new Error(`Process "${process.id}" references unknown brand "${process.brandId}".`);
    }
    summaryByProcess[process.id] = {
      processId: process.id,
      brandId: brand.id,
      operatingDays: 0,
      publicHolidayOperatingDays: 0,
      totalRequiredPersonDays: 0,
    };
  }

  let totalRequiredPersonDays = 0;

  for (const date of dates) {
    const dayOfWeek = getDayOfWeek(date);

    for (const process of world.processes) {
      const brand = brandById.get(process.brandId)!;
      const holiday = findHolidayForPod(date, brand.podId, world.publicHolidays);
      const isPublicHoliday = Boolean(holiday);
      const isScheduledWeekday = process.operatingCalendar.operatingDays.includes(dayOfWeek);

      let isOperating = false;
      let closedReason: DemandSlot['closedReason'];

      if (!isScheduledWeekday) {
        isOperating = false;
        closedReason = 'NON_OPERATING_DAY';
      } else if (isPublicHoliday && !process.operatingCalendar.operatesOnPublicHolidays) {
        isOperating = false;
        closedReason = 'PUBLIC_HOLIDAY';
      } else {
        isOperating = true;
      }

      const requiredHeadcount = isOperating ? Math.max(0, process.requiredHeadcount) : 0;

      slots.push({
        date,
        dayOfWeek,
        processId: process.id,
        brandId: brand.id,
        podId: brand.podId,
        isOperating,
        isPublicHoliday,
        holidayId: holiday?.id,
        closedReason,
        requiredHeadcount,
      });

      if (isOperating) {
        const summary = summaryByProcess[process.id];
        summary.operatingDays += 1;
        if (isPublicHoliday) {
          summary.publicHolidayOperatingDays += 1;
        }
        summary.totalRequiredPersonDays += requiredHeadcount;
        totalRequiredPersonDays += requiredHeadcount;
      }
    }
  }

  return {
    month,
    dates,
    slots,
    summaryByProcess,
    totalRequiredPersonDays,
  };
}
