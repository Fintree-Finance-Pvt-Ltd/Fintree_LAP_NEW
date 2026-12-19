/**
 * Great-circle Haversine distance in kilometers between two GPS points.
 */
export function calcHaversineKm(lat1, lng1, lat2, lng2) {
  const isPresent = (v) =>
    v !== null && v !== undefined && String(v).trim() !== "";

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

  const toRad = (deg) => (deg * Math.PI) / 180;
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

/**
 * Builds a clean wa.me link prefilled with pending KYC / verification items.
 */
export function buildPendingDocsWhatsAppUrl({
  mobile,
  customerName,
  applicationNumber,
  missingItems = [],
  bmRemarks = "",
}) {
  const digits = String(mobile || "").replace(/\D/g, "");
  if (digits.length < 10) return null;
  const normalizedPhone = digits.length === 10 ? `91${digits}` : digits;

  const greetingName = customerName ? `Dear ${customerName}` : "Hello";
  const leadRef = applicationNumber ? ` (${applicationNumber})` : "";
  const itemsList =
    Array.isArray(missingItems) && missingItems.length > 0
      ? missingItems.map((item, idx) => `${idx + 1}. ${item}`).join("\n")
      : [
          "1. PAN & Aadhaar Card (Clear Photo / PDF)",
          "2. Latest 6 Months Bank Statement (PDF)",
          "3. Property Ownership / Chain Documents",
        ].join("\n");

  const lines = [
    `${greetingName},`,
    ``,
    `Greetings from Fintree! To move your loan application${leadRef} forward quickly, please share the following pending items:`,
    ``,
    itemsList,
  ];

  if (bmRemarks) {
    lines.push("", `Note: ${bmRemarks}`);
  }

  lines.push("", "Please reply here on WhatsApp or call us if you need any assistance.");

  return `https://wa.me/${normalizedPhone}?text=${encodeURIComponent(lines.join("\n"))}`;
}
