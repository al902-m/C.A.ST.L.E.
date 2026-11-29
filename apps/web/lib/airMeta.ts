import type { AirAircraft, AirRole } from "@castle/shared";

/** Client-side mirror of API air_meta — fills gaps on older cache payloads. */
const OPERATORS: Record<
  string,
  { operator: string; role: AirRole; purpose: string }
> = {
  FDX: { operator: "FedEx Express", role: "cargo", purpose: "Express parcel / overnight freight" },
  UPS: { operator: "UPS Airlines", role: "cargo", purpose: "Parcel & logistics freighter" },
  GTI: { operator: "Atlas Air", role: "cargo", purpose: "ACMII / heavy freighter charter" },
  CLX: { operator: "Cargolux", role: "cargo", purpose: "Scheduled heavy airfreight" },
  ICV: { operator: "Cargolux Italia", role: "cargo", purpose: "Scheduled heavy airfreight" },
  CAO: { operator: "Air China Cargo", role: "cargo", purpose: "Asia–global freighter network" },
  CKK: { operator: "China Cargo Airlines", role: "cargo", purpose: "Asia freighter network" },
  ABR: { operator: "ASL Airlines", role: "cargo", purpose: "European express / mail freighter" },
  BOX: { operator: "Aerologic", role: "cargo", purpose: "DHL/LH joint express freighter" },
  GEC: { operator: "Lufthansa Cargo", role: "cargo", purpose: "Scheduled belly & freighter freight" },
  DHX: { operator: "DHL (Aero Expreso)", role: "cargo", purpose: "Express parcel network" },
  DHL: { operator: "DHL Aviation", role: "cargo", purpose: "Express parcel network" },
  PAC: { operator: "Polar Air Cargo", role: "cargo", purpose: "Transpacific freighter" },
  MPH: { operator: "Martinair Cargo", role: "cargo", purpose: "KLM freighter affiliate" },
  NCA: { operator: "Nippon Cargo Airlines", role: "cargo", purpose: "Japan–global freighter" },
  CKS: { operator: "Kalitta Air", role: "cargo", purpose: "On-demand heavy freighter" },
  SOO: { operator: "Southern Air", role: "cargo", purpose: "ACMII freighter ops" },
  HHN: { operator: "Hahn Air / cargo ops", role: "mixed", purpose: "Broker / cargo-adjacent ops" },
  QTR: { operator: "Qatar Airways", role: "mixed", purpose: "Passenger + freighter (QR Cargo)" },
  AAL: { operator: "American Airlines", role: "passenger", purpose: "" },
  UAL: { operator: "United Airlines", role: "passenger", purpose: "" },
  DAL: { operator: "Delta Air Lines", role: "passenger", purpose: "" },
  SWA: { operator: "Southwest Airlines", role: "passenger", purpose: "" },
  BAW: { operator: "British Airways", role: "passenger", purpose: "" },
  AFR: { operator: "Air France", role: "passenger", purpose: "" },
  DLH: { operator: "Lufthansa", role: "passenger", purpose: "" },
  ACA: { operator: "Air Canada", role: "passenger", purpose: "" },
  JBU: { operator: "JetBlue", role: "passenger", purpose: "" },
  UAE: { operator: "Emirates", role: "passenger", purpose: "" },
  SIA: { operator: "Singapore Airlines", role: "passenger", purpose: "" },
  CPA: { operator: "Cathay Pacific", role: "mixed", purpose: "Passenger + Cathay Cargo" },
};

function designator(callsign: string | null | undefined): string | null {
  if (!callsign) return null;
  const cs = callsign.trim().toUpperCase();
  const pref = cs.slice(0, 3);
  return /^[A-Z]{3}$/.test(pref) ? pref : null;
}

export function enrichAirClient(a: AirAircraft): AirAircraft {
  if (a.operator && a.role && a.role !== "unknown") return a;
  const des = a.designator || designator(a.callsign);
  const meta = des ? OPERATORS[des] : undefined;
  const role: AirRole =
    a.role && a.role !== "unknown"
      ? a.role
      : meta?.role || (a.cargo ? "cargo" : "unknown");
  const purpose =
    a.shipping_purpose ||
    (role === "cargo" || role === "mixed" ? meta?.purpose || null : null);
  return {
    ...a,
    designator: des,
    operator: a.operator || meta?.operator || null,
    role,
    shipping_purpose: purpose || null,
    cargo: role === "cargo" ? true : role === "passenger" ? false : a.cargo,
  };
}

export function roleLabel(role: AirRole | null | undefined, cargo: boolean): string {
  if (role === "cargo") return "CARGO";
  if (role === "passenger") return "PAX";
  if (role === "mixed") return "MIXED";
  return cargo ? "CARGO?" : "UNK";
}
