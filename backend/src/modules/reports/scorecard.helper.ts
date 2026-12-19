export interface ScorecardMetricInput {
  attendanceDays: number;
  leadsCreated: number;
  visitsLogged: number;
  docsUploaded: number;
  withCustomerPhotoCount: number;
  submittedOrDecided: number;
  bmQueryCount: number;
  rejectedCount: number;
  sentToPartnerCount: number;
  routedVolume: number;
  targetLeads: number;
  targetPartnerRouted: number;
  targetVolume: number;
  targetWorkingDays?: number;
}

export interface ScorecardComputedResult {
  effortScore: number;
  qualityScore: number;
  conversionScore: number;
  totalScore: number;
  leadsAchievementPct: number;
  routedAchievementPct: number;
  volumeAchievementPct: number;
  photoCompliancePct: number;
  cleanFileRatePct: number;
  badges: string[];
  alerts: string[];
}

export function getCurrentIstMonth(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
  })
    .format(new Date())
    .slice(0, 7);
}

export function parseMonthWindow(monthInput?: string | null): {
  month: string;
  monthStartDate: string;
  monthEndDate: string;
  monthStartBound: string;
  monthEndBound: string;
  expectedWorkingDays: number;
} {
  const clean = String(monthInput || '').trim();
  const match = /^(\d{4})-(\d{2})$/.exec(clean);
  const fallback = getCurrentIstMonth();
  const [yearStr, monStr] = match
    ? [match[1], match[2]]
    : fallback.split('-');

  const year = Number(yearStr);
  const monthNum = Math.min(12, Math.max(1, Number(monStr)));
  const paddedMonth = String(monthNum).padStart(2, '0');
  const lastDay = new Date(year, monthNum, 0).getDate();
  const paddedLastDay = String(lastDay).padStart(2, '0');
  const month = `${year}-${paddedMonth}`;

  const currentMonth = getCurrentIstMonth();
  let expectedWorkingDays = 22;
  if (month === currentMonth) {
    const todayIst = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
    const dom = Number(todayIst.slice(8, 10)) || 1;
    // Count ~6/7 working days elapsed so far this month, minimum 1
    expectedWorkingDays = Math.max(1, Math.min(22, Math.ceil((dom * 6) / 7)));
  }

  return {
    month,
    monthStartDate: `${month}-01`,
    monthEndDate: `${month}-${paddedLastDay}`,
    monthStartBound: `${month}-01 00:00:00.000000`,
    monthEndBound: `${month}-${paddedLastDay} 23:59:59.999999`,
    expectedWorkingDays,
  };
}

/**
 * Computes weighted RM scorecard out of 100:
 * - Effort (30): Attendance regularity (10) + Leads created vs target (12) + Field visits (8)
 * - Quality (35): Live RM+Customer photo compliance (15) + Avg docs per lead (10) + Clean BM review rate (10)
 * - Conversion (35): Partner-routed cases vs target (25) + Routed loan volume vs target (10)
 */
export function computeRmScorecardMetrics(
  input: ScorecardMetricInput,
): ScorecardComputedResult {
  const attendanceDays = Math.max(0, Number(input.attendanceDays || 0));
  const leadsCreated = Math.max(0, Number(input.leadsCreated || 0));
  const visitsLogged = Math.max(0, Number(input.visitsLogged || 0));
  const docsUploaded = Math.max(0, Number(input.docsUploaded || 0));
  const withCustomerPhotoCount = Math.max(
    0,
    Number(input.withCustomerPhotoCount || 0),
  );
  const submittedOrDecided = Math.max(0, Number(input.submittedOrDecided || 0));
  const bmQueryCount = Math.max(0, Number(input.bmQueryCount || 0));
  const rejectedCount = Math.max(0, Number(input.rejectedCount || 0));
  const sentToPartnerCount = Math.max(0, Number(input.sentToPartnerCount || 0));
  const routedVolume = Math.max(0, Number(input.routedVolume || 0));

  const targetWorkingDays = Math.max(1, Number(input.targetWorkingDays || 22));
  const targetLeads = Math.max(1, Number(input.targetLeads || 15));
  const targetPartnerRouted = Math.max(
    1,
    Number(input.targetPartnerRouted || 5),
  );
  const targetVolume = Math.max(0, Number(input.targetVolume || 0));

  // Effort (max 30)
  const attendancePts = Math.min(10, (attendanceDays / targetWorkingDays) * 10);
  const leadsPts = Math.min(12, (leadsCreated / targetLeads) * 12);
  const visitsPts = Math.min(8, (visitsLogged / targetLeads) * 8);
  const effortScore = Math.min(
    30,
    Math.round(attendancePts + leadsPts + visitsPts),
  );

  // Quality (max 35)
  const photoCompliancePct =
    leadsCreated > 0
      ? Math.min(100, Math.round((withCustomerPhotoCount / leadsCreated) * 100))
      : 0;
  const cleanFileRatePct =
    submittedOrDecided > 0
      ? Math.max(
          0,
          Math.min(
            100,
            Math.round(
              ((submittedOrDecided - bmQueryCount - rejectedCount) /
                submittedOrDecided) *
                100,
            ),
          ),
        )
      : 0;

  let qualityScore = 0;
  if (leadsCreated > 0) {
    const photoPts = Math.min(15, (withCustomerPhotoCount / leadsCreated) * 15);
    const avgDocs = docsUploaded / leadsCreated;
    const docsPts = Math.min(10, (avgDocs / 4) * 10);
    const cleanPts =
      submittedOrDecided > 0
        ? Math.max(
            0,
            Math.min(
              10,
              ((submittedOrDecided - bmQueryCount - rejectedCount) /
                submittedOrDecided) *
                10,
            ),
          )
        : 0;
    qualityScore = Math.min(35, Math.round(photoPts + docsPts + cleanPts));
  }

  // Conversion (max 35)
  const routedPts = Math.min(
    25,
    (sentToPartnerCount / targetPartnerRouted) * 25,
  );
  const volumePts =
    targetVolume > 0
      ? Math.min(10, (routedVolume / targetVolume) * 10)
      : Math.min(10, (sentToPartnerCount / targetPartnerRouted) * 10);
  const conversionScore = Math.min(35, Math.round(routedPts + volumePts));

  const totalScore = Math.min(
    100,
    effortScore + qualityScore + conversionScore,
  );

  const leadsAchievementPct = Math.round((leadsCreated / targetLeads) * 100);
  const routedAchievementPct = Math.round(
    (sentToPartnerCount / targetPartnerRouted) * 100,
  );
  const volumeAchievementPct =
    targetVolume > 0 ? Math.round((routedVolume / targetVolume) * 100) : 0;

  const badges: string[] = [];
  if (
    sentToPartnerCount >= 2 &&
    (routedAchievementPct >= 100 || totalScore >= 75)
  ) {
    badges.push('Top Closer');
  }
  if (effortScore >= 20 && leadsCreated >= 5) {
    badges.push('Rising Hustler');
  }
  if (
    submittedOrDecided >= 3 &&
    bmQueryCount + rejectedCount === 0 &&
    photoCompliancePct >= 70
  ) {
    badges.push('Cleanest Files');
  }

  const alerts: string[] = [];
  if (attendanceDays >= 3 && leadsCreated === 0 && visitsLogged === 0) {
    alerts.push(
      `Zero output: ${attendanceDays} attendance day(s) with 0 leads & 0 visits`,
    );
  }
  if (
    submittedOrDecided >= 3 &&
    (bmQueryCount + rejectedCount) / submittedOrDecided >= 0.5
  ) {
    alerts.push('High BM query/rejection ratio (>= 50%)');
  }
  if (leadsCreated >= 2 && withCustomerPhotoCount === 0) {
    alerts.push('Missing RM+Customer live verification photos');
  }

  return {
    effortScore,
    qualityScore,
    conversionScore,
    totalScore,
    leadsAchievementPct,
    routedAchievementPct,
    volumeAchievementPct,
    photoCompliancePct,
    cleanFileRatePct,
    badges,
    alerts,
  };
}

/**
 * Great-circle Haversine distance in kilometers between two lat/lng coordinates.
 */
export function calculateHaversineKm(
  lat1?: number | string | null,
  lng1?: number | string | null,
  lat2?: number | string | null,
  lng2?: number | string | null,
): number | null {
  const isPresent = (v: unknown) =>
    v !== null && v !== undefined && String(v).trim() !== '';

  if (
    !isPresent(lat1) ||
    !isPresent(lng1) ||
    !isPresent(lat2) ||
    !isPresent(lng2)
  ) {
    return null;
  }

  const aLat = Number(lat1);
  const aLng = Number(lng1);
  const bLat = Number(lat2);
  const bLng = Number(lng2);

  if (
    !Number.isFinite(aLat) ||
    !Number.isFinite(aLng) ||
    !Number.isFinite(bLat) ||
    !Number.isFinite(bLng) ||
    (aLat === 0 && aLng === 0) ||
    (bLat === 0 && bLng === 0)
  ) {
    return null;
  }

  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(bLat - aLat);
  const dLng = toRad(bLng - aLng);
  const h =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(aLat)) *
      Math.cos(toRad(bLat)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  return Number((R * c).toFixed(2));
}
