import {
  calculateHaversineKm,
  computeRmScorecardMetrics,
  parseMonthWindow,
} from './scorecard.helper';

describe('scorecard.helper', () => {
  describe('computeRmScorecardMetrics', () => {
    it('awards Top Closer, Rising Hustler, and Cleanest Files to high-performing clean RM', () => {
      const result = computeRmScorecardMetrics({
        attendanceDays: 22,
        leadsCreated: 18,
        visitsLogged: 16,
        docsUploaded: 72,
        withCustomerPhotoCount: 16,
        submittedOrDecided: 10,
        bmQueryCount: 0,
        rejectedCount: 0,
        sentToPartnerCount: 6,
        routedVolume: 6500000,
        targetLeads: 15,
        targetPartnerRouted: 5,
        targetVolume: 5000000,
        targetWorkingDays: 22,
      });

      expect(result.effortScore).toBe(30);
      expect(result.qualityScore).toBe(33);
      expect(result.conversionScore).toBe(35);
      expect(result.totalScore).toBe(98);
      expect(result.badges).toEqual(
        expect.arrayContaining([
          'Top Closer',
          'Rising Hustler',
          'Cleanest Files',
        ]),
      );
      expect(result.alerts).toHaveLength(0);
    });

    it('flags zero-output attendance days when RM has 3+ attendance days and 0 leads/visits', () => {
      const result = computeRmScorecardMetrics({
        attendanceDays: 5,
        leadsCreated: 0,
        visitsLogged: 0,
        docsUploaded: 0,
        withCustomerPhotoCount: 0,
        submittedOrDecided: 0,
        bmQueryCount: 0,
        rejectedCount: 0,
        sentToPartnerCount: 0,
        routedVolume: 0,
        targetLeads: 15,
        targetPartnerRouted: 5,
        targetVolume: 5000000,
        targetWorkingDays: 20,
      });

      expect(result.qualityScore).toBe(0);
      expect(result.conversionScore).toBe(0);
      expect(result.alerts).toEqual(
        expect.arrayContaining([
          expect.stringContaining('Zero output: 5 attendance day(s)'),
        ]),
      );
      expect(result.badges).toHaveLength(0);
    });

    it('flags high BM query/rejection ratio and missing live customer selfies', () => {
      const result = computeRmScorecardMetrics({
        attendanceDays: 8,
        leadsCreated: 4,
        visitsLogged: 2,
        docsUploaded: 8,
        withCustomerPhotoCount: 0,
        submittedOrDecided: 4,
        bmQueryCount: 2,
        rejectedCount: 1,
        sentToPartnerCount: 1,
        routedVolume: 500000,
        targetLeads: 15,
        targetPartnerRouted: 5,
        targetVolume: 5000000,
        targetWorkingDays: 20,
      });

      expect(result.photoCompliancePct).toBe(0);
      expect(result.cleanFileRatePct).toBe(25);
      expect(result.alerts).toEqual(
        expect.arrayContaining([
          'High BM query/rejection ratio (>= 50%)',
          'Missing RM+Customer live verification photos',
        ]),
      );
    });
  });

  describe('calculateHaversineKm', () => {
    it('returns 0 for identical coordinates and null for missing/zero values', () => {
      expect(calculateHaversineKm(19.2211, 72.8574, 19.2211, 72.8574)).toBe(0);
      expect(calculateHaversineKm(null, 72.8574, 19.2211, 72.8574)).toBeNull();
      expect(calculateHaversineKm(0, 0, 19.2211, 72.8574)).toBeNull();
    });

    it('measures Mumbai suburbs (< 15 km) and inter-city distances (> 15 km) accurately', () => {
      const nearby = calculateHaversineKm(19.2307, 72.8567, 19.1136, 72.8697); // Borivali <-> Andheri
      expect(nearby).not.toBeNull();
      expect(nearby).toBeGreaterThan(10);
      expect(nearby).toBeLessThan(15);

      const far = calculateHaversineKm(19.076, 72.8777, 18.5204, 73.8567); // Mumbai <-> Pune
      expect(far).not.toBeNull();
      expect(far).toBeGreaterThan(100);
    });
  });

  describe('parseMonthWindow', () => {
    it('parses YYYY-MM bounds including February end date', () => {
      const win = parseMonthWindow('2026-02');
      expect(win.month).toBe('2026-02');
      expect(win.monthStartDate).toBe('2026-02-01');
      expect(win.monthEndDate).toBe('2026-02-28');
      expect(win.monthStartBound).toBe('2026-02-01 00:00:00.000000');
      expect(win.monthEndBound).toBe('2026-02-28 23:59:59.999999');
    });
  });
});
