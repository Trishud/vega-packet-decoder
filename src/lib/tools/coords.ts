export interface ConvertedCoords {
  dd: string;
  ddm: string;
  dms: string;
  gt06Hex: string;
  teltonikaHex: string;
  lat: number;
  lon: number;
}

function toInt32Hex(n: number): string {
  const b = new Uint8Array(4);
  new DataView(b.buffer).setInt32(0, Math.round(n), false);
  return Array.from(b, (x) => x.toString(16).toUpperCase().padStart(2, "0")).join(" ");
}

function formatDdm(val: number, pos: string, neg: string, degWidth: number): string {
  const dir = val >= 0 ? pos : neg;
  const abs = Math.abs(val);
  const deg = Math.floor(abs);
  const min = (abs - deg) * 60;
  return `${String(deg).padStart(degWidth, "0")}${min.toFixed(4).padStart(7, "0")},${dir}`;
}

function formatDms(val: number, pos: string, neg: string): string {
  const dir = val >= 0 ? pos : neg;
  const abs = Math.abs(val);
  const deg = Math.floor(abs);
  const minFull = (abs - deg) * 60;
  const min = Math.floor(minFull);
  const sec = (minFull - min) * 60;
  return `${deg}° ${min}' ${sec.toFixed(2)}" ${dir}`;
}

export function convertCoords(lat: number, lon: number): ConvertedCoords {
  return {
    lat,
    lon,
    dd: `${lat.toFixed(6)}, ${lon.toFixed(6)}`,
    ddm: `${formatDdm(lat, "N", "S", 2)}  ${formatDdm(lon, "E", "W", 3)}`,
    dms: `${formatDms(lat, "N", "S")}  ${formatDms(lon, "E", "W")}`,
    gt06Hex: `${toInt32Hex(Math.abs(lat) * 1800000)}  |  ${toInt32Hex(Math.abs(lon) * 1800000)}`,
    teltonikaHex: `${toInt32Hex(lat * 1e7)}  |  ${toInt32Hex(lon * 1e7)}`,
  };
}

export function haversineKmAndBearing(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): { distanceKm: number; bearingDeg: number } {
  const R = 6371.0088;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const rLat1 = toRad(lat1);
  const rLat2 = toRad(lat2);

  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rLat1) * Math.cos(rLat2) * Math.sin(dLon / 2) ** 2;
  const distanceKm = 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  const y = Math.sin(dLon) * Math.cos(rLat2);
  const x =
    Math.cos(rLat1) * Math.sin(rLat2) -
    Math.sin(rLat1) * Math.cos(rLat2) * Math.cos(dLon);
  const bearingDeg = ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;

  return {
    distanceKm: Number(distanceKm.toFixed(3)),
    bearingDeg: Number(bearingDeg.toFixed(1)),
  };
}
